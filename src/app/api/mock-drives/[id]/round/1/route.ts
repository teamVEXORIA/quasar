import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, mockDrives, questionBank } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { MOCK_DRIVE_MAX_SCORES } from "@/lib/mock-drive/content";

const Round1Schema = z.object({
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
    const { id } = await context.params;
    const body = Round1Schema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [drive] = await tx.select().from(mockDrives).where(eq(mockDrives.id, id)).limit(1);
      if (!drive || drive.studentId !== session.studentId || !drive.round1AttemptId) {
        return { errorStatus: 404 as const, errorMessage: "Mock drive not found." };
      }

      const [attempt] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, drive.round1AttemptId))
        .limit(1);
      if (!attempt) {
        return { errorStatus: 404 as const, errorMessage: "Round 1 attempt not found." };
      }
      if (attempt.finishedAt !== null) {
        return { errorStatus: 409 as const, errorMessage: "Round 1 has already been submitted." };
      }

      const questionIds = ((attempt.detail?.questionIds as string[]) ?? []);
      const questions = questionIds.length
        ? await tx.select().from(questionBank).where(inArray(questionBank.id, questionIds))
        : [];
      const qMap = new Map(questions.map((q) => [q.id, q]));

      let correct = 0;
      const topicMap = new Map<string, { correct: number; total: number }>();

      for (const qId of questionIds) {
        const q = qMap.get(qId);
        if (!q) continue;
        const chosen = body.answers[qId];
        const t = topicMap.get(q.topic) ?? { correct: 0, total: 0 };
        t.total += 1;
        if (chosen === q.answerIndex) {
          correct += 1;
          t.correct += 1;
        }
        topicMap.set(q.topic, t);
      }

      const total = Math.max(1, questionIds.length);
      const maxScore = MOCK_DRIVE_MAX_SCORES.aptitude;
      const score = Math.round((correct / total) * maxScore);
      const topicBreakdown = Array.from(topicMap.entries()).map(([topic, stats]) => ({
        topic,
        ...stats,
      }));
      const now = new Date();

      await tx
        .update(attempts)
        .set({
          finishedAt: now,
          score,
          maxScore,
          detail: {
            ...attempt.detail,
            correct,
            total: questionIds.length,
            topicBreakdown,
          },
          updatedAt: now,
        })
        .where(eq(attempts.id, attempt.id));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "mock_drive_round1_submitted",
        subjectType: "mock_drive",
        subjectId: id,
        purpose: "mock_analytics",
        payload: { score, maxScore, correct, total: questionIds.length },
      });

      return { score, maxScore, correct, total: questionIds.length, topicBreakdown };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not submit Round 1" },
      { status: 400 }
    );
  }
}
