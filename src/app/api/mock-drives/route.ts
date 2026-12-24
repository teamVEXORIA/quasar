import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, mockDrives, questionBank } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import {
  getChallengeForRole,
  getDefaultInterviewQuestions,
  MOCK_DRIVE_MAX_SCORES,
} from "@/lib/mock-drive/content";
import { seededShuffle } from "@/lib/utils/shuffle";

const CreateMockDriveSchema = z.object({
  role: z.string().min(2).max(120).default("Systems Engineer"),
});

export async function GET() {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  const rows = await withTenant(session.tenantId, session.role, async (tx) =>
    tx
      .select()
      .from(mockDrives)
      .where(eq(mockDrives.studentId, session.studentId!))
      .orderBy(desc(mockDrives.createdAt))
  );

  return NextResponse.json({ mockDrives: rows });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = CreateMockDriveSchema.parse(await req.json());
    const role = body.role.trim();
    const now = new Date();

    const created = await withTenant(session.tenantId, session.role, async (tx) => {
      const aptBank = await tx
        .select()
        .from(questionBank)
        .where(
          and(
            inArray(questionBank.skillId, ["aptitude", "quant-reasoning", "logical-reasoning"]),
            eq(questionBank.retired, false)
          )
        );

      const mockDriveId = crypto.randomUUID();
      const round1AttemptId = crypto.randomUUID();
      const round2AttemptId = crypto.randomUUID();
      const round3AttemptId = crypto.randomUUID();

      const seed = `${session.studentId}:mock:${mockDriveId}`;
      const chosenApt = seededShuffle(aptBank, seed).slice(0, 10);
      const challenge = getChallengeForRole(role);
      const interviewQuestions = getDefaultInterviewQuestions(role);

      await tx.insert(attempts).values([
        {
          id: round1AttemptId,
          tenantId: session.tenantId,
          studentId: session.studentId!,
          kind: "aptitude",
          skillId: "aptitude",
          seed,
          startedAt: now,
          score: 0,
          maxScore: MOCK_DRIVE_MAX_SCORES.aptitude,
          detail: {
            mockDriveId,
            questionIds: chosenApt.map((q) => q.id),
          },
        },
        {
          id: round2AttemptId,
          tenantId: session.tenantId,
          studentId: session.studentId!,
          kind: "coding",
          skillId: challenge.skillId,
          seed,
          startedAt: now,
          score: 0,
          maxScore: MOCK_DRIVE_MAX_SCORES.machine,
          detail: {
            mockDriveId,
            challengeId: challenge.id,
            challengeTitle: challenge.title,
            topic: challenge.topic,
          },
        },
        {
          id: round3AttemptId,
          tenantId: session.tenantId,
          studentId: session.studentId!,
          kind: "interview",
          skillId: "communication",
          seed,
          startedAt: now,
          score: 0,
          maxScore: MOCK_DRIVE_MAX_SCORES.interview,
          detail: {
            mockDriveId,
            questionIds: interviewQuestions.map((q) => q.id),
          },
        },
      ]);

      await tx.insert(mockDrives).values({
        id: mockDriveId,
        tenantId: session.tenantId,
        studentId: session.studentId!,
        role,
        round1AttemptId,
        round2AttemptId,
        round3AttemptId,
        report: null,
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "mock_drive_started",
        subjectType: "mock_drive",
        subjectId: mockDriveId,
        purpose: "mock_analytics",
        payload: { role, aptitudeQuestions: chosenApt.length, challengeId: challenge.id },
      });

      return { id: mockDriveId, role };
    });

    return NextResponse.json({ ok: true, ...created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not start mock drive" },
      { status: 400 }
    );
  }
}
