import { notFound } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { attempts, mockDrives, questionBank } from "@/lib/db/schema";
import {
  CODING_CHALLENGES,
  getChallengeForRole,
  getDefaultInterviewQuestions,
} from "@/lib/mock-drive/content";
import {
  MockDriveRunnerClient,
  type MockDriveSessionView,
} from "./MockDriveRunnerClient";

export const dynamic = "force-dynamic";

export default async function StudentMockDriveSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { session } = await requireWorkspaceSession();

  const view: MockDriveSessionView | null = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const [drive] = await tx
        .select()
        .from(mockDrives)
        .where(eq(mockDrives.id, id))
        .limit(1);

      if (!drive || (session.studentId && drive.studentId !== session.studentId)) {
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

      const challengeId =
        typeof r2?.detail?.challengeId === "string" ? r2.detail.challengeId : null;
      const challenge =
        CODING_CHALLENGES.find((c) => c.id === challengeId) ?? getChallengeForRole(drive.role);

      const interviewQuestions = getDefaultInterviewQuestions(drive.role).map((q) => ({
        id: q.id,
        topic: q.topic,
        prompt: q.prompt,
        rubricLabels: q.rubric.map((r) => r.label),
      }));

      return {
        id: drive.id,
        role: drive.role,
        hasReport: Boolean(drive.report),
        round1: {
          finished: Boolean(r1?.finishedAt),
          score: r1?.score ?? 0,
          maxScore: r1?.maxScore ?? 30,
          questions: aptitudeQuestions,
        },
        round2: {
          finished: Boolean(r2?.finishedAt),
          score: r2?.score ?? 0,
          maxScore: r2?.maxScore ?? 40,
          challenge,
        },
        round3: {
          finished: Boolean(r3?.finishedAt),
          score: r3?.score ?? 0,
          maxScore: r3?.maxScore ?? 30,
          questions: interviewQuestions,
        },
      };
    }
  );

  if (!view) {
    notFound();
  }

  return <MockDriveRunnerClient initial={view} />;
}
