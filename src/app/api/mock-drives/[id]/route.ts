import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, mockDrives, questionBank } from "@/lib/db/schema";
import {
  CODING_CHALLENGES,
  getChallengeForRole,
  getDefaultInterviewQuestions,
} from "@/lib/mock-drive/content";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const [drive] = await tx
      .select()
      .from(mockDrives)
      .where(eq(mockDrives.id, id))
      .limit(1);

    if (!drive || drive.studentId !== session.studentId) {
      return null;
    }

    const attemptIds = [
      drive.round1AttemptId,
      drive.round2AttemptId,
      drive.round3AttemptId,
    ].filter((v): v is string => Boolean(v));

    const attemptRows = attemptIds.length
      ? await tx.select().from(attempts).where(inArray(attempts.id, attemptIds))
      : [];
    const byId = new Map(attemptRows.map((a) => [a.id, a]));

    const r1 = drive.round1AttemptId ? byId.get(drive.round1AttemptId) ?? null : null;
    const r2 = drive.round2AttemptId ? byId.get(drive.round2AttemptId) ?? null : null;
    const r3 = drive.round3AttemptId ? byId.get(drive.round3AttemptId) ?? null : null;

    const qIds = ((r1?.detail?.questionIds as string[]) ?? []);
    const aptRows = qIds.length
      ? await tx.select().from(questionBank).where(inArray(questionBank.id, qIds))
      : [];
    const aptById = new Map(aptRows.map((q) => [q.id, q]));
    const aptitudeQuestions = qIds
      .map((qid) => aptById.get(qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => ({
        id: q.id,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
        demoAnswerIndex: process.env.AI_MODE !== "live" ? q.answerIndex : undefined,
      }));

    const challengeId = typeof r2?.detail?.challengeId === "string" ? r2.detail.challengeId : null;
    const challenge =
      CODING_CHALLENGES.find((c) => c.id === challengeId) ?? getChallengeForRole(drive.role);

    const interviewQuestions = getDefaultInterviewQuestions(drive.role).map((q) => ({
      id: q.id,
      topic: q.topic,
      prompt: q.prompt,
      rubricLabels: q.rubric.map((r) => r.label),
    }));

    return {
      mockDrive: drive,
      rounds: {
        round1: {
          attemptId: r1?.id ?? null,
          finished: Boolean(r1?.finishedAt),
          score: r1?.score ?? 0,
          maxScore: r1?.maxScore ?? 30,
          questions: aptitudeQuestions,
          detail: r1?.detail ?? null,
        },
        round2: {
          attemptId: r2?.id ?? null,
          finished: Boolean(r2?.finishedAt),
          score: r2?.score ?? 0,
          maxScore: r2?.maxScore ?? 40,
          challenge,
          detail: r2?.detail ?? null,
        },
        round3: {
          attemptId: r3?.id ?? null,
          finished: Boolean(r3?.finishedAt),
          score: r3?.score ?? 0,
          maxScore: r3?.maxScore ?? 30,
          questions: interviewQuestions,
          detail: r3?.detail ?? null,
        },
      },
    };
  });

  if (!data) {
    return NextResponse.json({ error: "Mock drive not found" }, { status: 404 });
  }

  return NextResponse.json(data);
}
