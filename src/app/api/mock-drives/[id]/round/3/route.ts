import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, evidence, mockDrives } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { RubricScoreSchema, runAiTask } from "@/lib/adapters/ai";
import {
  buildMockDriveReport,
  getDefaultInterviewQuestions,
  MOCK_DRIVE_MAX_SCORES,
  scoreInterviewAnswer,
} from "@/lib/mock-drive/content";
import { recomputeSkillState } from "@/lib/proof/recompute";

const Round3Schema = z.object({
  answers: z.record(z.string(), z.string()),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = Round3Schema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [drive] = await tx.select().from(mockDrives).where(eq(mockDrives.id, id)).limit(1);
      if (!drive || drive.studentId !== session.studentId || !drive.round3AttemptId) {
        return { errorStatus: 404 as const, errorMessage: "Mock drive not found." };
      }

      const [r3] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, drive.round3AttemptId))
        .limit(1);
      if (!r3) {
        return { errorStatus: 404 as const, errorMessage: "Round 3 attempt not found." };
      }
      if (r3.finishedAt !== null) {
        return { errorStatus: 409 as const, errorMessage: "Round 3 has already been submitted." };
      }

      const questions = getDefaultInterviewQuestions(drive.role);
      const feedback: Array<{
        questionId: string;
        topic: string;
        coveredIndices: number[];
        totalRubric: number;
        coveredLabels: string[];
        missedLabels: string[];
        evidenceQuotes: string[];
      }> = [];

      let totalCovered = 0;
      let totalRubricItems = 0;

      for (const q of questions) {
        const answerText = body.answers[q.id] ?? "";
        const scored = await runAiTask({
          task: "interview_rubric_score",
          input: { prompt: q.prompt, answer: answerText },
          schema: RubricScoreSchema,
          fixtureFn: () => scoreInterviewAnswer(answerText, q.rubric),
        });

        const coveredSet = new Set(scored.data.coveredIndices);
        totalCovered += coveredSet.size;
        totalRubricItems += q.rubric.length;

        feedback.push({
          questionId: q.id,
          topic: q.topic,
          coveredIndices: Array.from(coveredSet),
          totalRubric: q.rubric.length,
          coveredLabels: q.rubric.filter((_, idx) => coveredSet.has(idx)).map((r) => r.label),
          missedLabels: q.rubric.filter((_, idx) => !coveredSet.has(idx)).map((r) => r.label),
          evidenceQuotes: scored.data.evidenceQuotes,
        });
      }

      const interviewMax = MOCK_DRIVE_MAX_SCORES.interview;
      const interviewScore = Math.round(
        (totalCovered / Math.max(1, totalRubricItems)) * interviewMax
      );
      const now = new Date();

      await tx
        .update(attempts)
        .set({
          finishedAt: now,
          score: interviewScore,
          maxScore: interviewMax,
          detail: {
            ...r3.detail,
            answers: body.answers,
            feedback,
            covered: totalCovered,
            totalRubricItems,
          },
          updatedAt: now,
        })
        .where(eq(attempts.id, r3.id));

      // Load Round 1 & Round 2 scores for scorecard compilation
      const [r1] = drive.round1AttemptId
        ? await tx.select().from(attempts).where(eq(attempts.id, drive.round1AttemptId)).limit(1)
        : [];
      const [r2] = drive.round2AttemptId
        ? await tx.select().from(attempts).where(eq(attempts.id, drive.round2AttemptId)).limit(1)
        : [];

      const [prevMock] = await tx
        .select({ report: mockDrives.report })
        .from(mockDrives)
        .where(
          and(
            eq(mockDrives.studentId, session.studentId!),
            ne(mockDrives.id, id),
            isNotNull(mockDrives.report)
          )
        )
        .orderBy(desc(mockDrives.createdAt))
        .limit(1);

      let previousTotal: number | undefined;
      if (prevMock?.report) {
        const pr = prevMock.report as {
          aptitude?: { score?: number };
          machine?: { score?: number };
          interview?: { score?: number };
        };
        if (
          typeof pr.aptitude?.score === "number" &&
          typeof pr.machine?.score === "number" &&
          typeof pr.interview?.score === "number"
        ) {
          previousTotal = pr.aptitude.score + pr.machine.score + pr.interview.score;
        }
      }

      const aptitudeTopics = ((r1?.detail?.topicBreakdown as Array<{ topic: string; correct: number; total: number }>) ?? []);
      const machineTopic = typeof r2?.detail?.topic === "string" ? r2.detail.topic : "Algorithms";

      const report = buildMockDriveReport({
        role: drive.role,
        aptitudeScore: r1?.score ?? 0,
        aptitudeMax: r1?.maxScore ?? MOCK_DRIVE_MAX_SCORES.aptitude,
        aptitudeTopics,
        machineScore: r2?.score ?? 0,
        machineMax: r2?.maxScore ?? MOCK_DRIVE_MAX_SCORES.machine,
        machineTopic,
        interviewScore,
        interviewMax,
        interviewTopics: feedback.map((f) => ({
          topic: f.topic,
          covered: f.coveredIndices.length,
          total: f.totalRubric,
        })),
        previousTotal,
      });

      await tx
        .update(mockDrives)
        .set({
          report: report as unknown as Record<string, unknown>,
          updatedAt: now,
        })
        .where(eq(mockDrives.id, id));

      // Record interview walkthrough evidence when student covers >= 50% of rubric items
      const interviewRatio = totalCovered / Math.max(1, totalRubricItems);
      if (interviewRatio >= 0.5) {
        await tx.insert(evidence).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId: session.studentId!,
          skillId: "communication",
          type: "walkthrough",
          sourceUrl: null,
          capturedAt: now,
          strength: interviewRatio >= 0.7 ? "strong" : "weak",
          baseConfidence: interviewRatio >= 0.7 ? 0.7 : 0.4,
          summary: {
            mockDriveId: id,
            role: drive.role,
            covered: totalCovered,
            totalRubricItems,
          },
        });

        await recomputeSkillState({
          tx,
          tenantId: session.tenantId,
          studentId: session.studentId!,
          skillId: "communication",
          actorType: "student",
          actorId: session.userId,
          source: "mock_drive_interview",
        });
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "mock_drive_completed",
        subjectType: "mock_drive",
        subjectId: id,
        purpose: "mock_analytics",
        payload: {
          role: drive.role,
          aptitudeScore: report.aptitude.score,
          machineScore: report.machine.score,
          interviewScore: report.interview.score,
          total: report.aptitude.score + report.machine.score + report.interview.score,
        },
      });

      return { score: interviewScore, maxScore: interviewMax, feedback, report };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not submit Round 3" },
      { status: 400 }
    );
  }
}
