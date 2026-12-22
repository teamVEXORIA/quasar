import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, evidence, questionBank } from "@/lib/db/schema";
import { scoreToAssessmentConfidence } from "@/lib/proof/config";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { appendAuditLog } from "@/lib/audit/logger";

const SubmitSchema = z.object({
  answers: z.record(z.string(), z.number()),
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
    const { id: attemptId } = await context.params;
    const body = SubmitSchema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [attempt] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, attemptId))
        .limit(1);

      if (!attempt || attempt.studentId !== session.studentId) {
        return { errorStatus: 404 as const, errorMessage: "Test attempt not found." };
      }

      if (attempt.kind !== "skill_test" || !attempt.skillId) {
        return { errorStatus: 400 as const, errorMessage: "Attempt is not a skill test." };
      }

      if (attempt.finishedAt !== null) {
        return { errorStatus: 409 as const, errorMessage: "This test attempt has already been submitted." };
      }

      const questionIds = ((attempt.detail?.questionIds as string[]) ?? []);
      if (questionIds.length === 0) {
        return { errorStatus: 400 as const, errorMessage: "Test attempt has no questions." };
      }

      const questions = await tx
        .select()
        .from(questionBank)
        .where(inArray(questionBank.id, questionIds));

      const qMap = new Map(questions.map((q) => [q.id, q]));
      let correct = 0;
      const topicMap = new Map<string, { correct: number; total: number }>();
      const missed: Array<{
        prompt: string;
        topic: string;
        yourAnswer: string;
        rightAnswer: string;
        explanation: string;
      }> = [];

      for (const qId of questionIds) {
        const q = qMap.get(qId);
        if (!q) continue;
        const chosen = body.answers[qId];
        const isRight = chosen === q.answerIndex;
        const t = topicMap.get(q.topic) ?? { correct: 0, total: 0 };
        t.total += 1;
        if (isRight) {
          correct += 1;
          t.correct += 1;
        } else {
          missed.push({
            prompt: q.prompt,
            topic: q.topic,
            yourAnswer: typeof chosen === "number" ? q.options[chosen] ?? "Not answered" : "Not answered",
            rightAnswer: q.options[q.answerIndex],
            explanation: q.explanation,
          });
        }
        topicMap.set(q.topic, t);
      }

      const total = Math.max(1, questionIds.length);
      const scorePercent = Math.round((correct / total) * 100);
      const baseConfidence = scoreToAssessmentConfidence(scorePercent);
      const now = new Date();

      await tx
        .update(attempts)
        .set({
          finishedAt: now,
          score: correct,
          maxScore: total,
          detail: {
            ...attempt.detail,
            scorePercent,
            topicBreakdown: Array.from(topicMap.entries()).map(([topic, stats]) => ({
              topic,
              ...stats,
            })),
          },
          updatedAt: now,
        })
        .where(eq(attempts.id, attemptId));

      const skillId = attempt.skillId;
      const skillName = SKILL_BY_ID.get(skillId)?.name ?? skillId;

      if (baseConfidence > 0) {
        await tx.insert(evidence).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId: session.studentId!,
          skillId,
          type: "assessment",
          sourceUrl: null,
          capturedAt: now,
          strength: "strong",
          baseConfidence,
          summary: {
            scorePercent,
            correct,
            total,
            attemptId,
            skillName,
          },
        });
      }

      const skillResult = await recomputeSkillState({
        tx,
        tenantId: session.tenantId,
        studentId: session.studentId!,
        skillId,
        actorType: "student",
        actorId: session.userId,
        source: "assessment",
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "skill_test_submitted",
        subjectType: "attempt",
        subjectId: attemptId,
        purpose: "profile_building",
        payload: { skillId, scorePercent, correct, total, afterState: skillResult.state },
      });

      return {
        skillId,
        skillName,
        correct,
        total,
        scorePercent,
        baseConfidence,
        topicBreakdown: Array.from(topicMap.entries()).map(([topic, stats]) => ({
          topic,
          ...stats,
        })),
        missed,
        skillResult,
      };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit test" },
      { status: 400 }
    );
  }
}
