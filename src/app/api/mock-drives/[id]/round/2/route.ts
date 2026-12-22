import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, mockDrives } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { CODING_CHALLENGES, MOCK_DRIVE_MAX_SCORES } from "@/lib/mock-drive/content";

const Round2Schema = z.object({
  code: z.string().min(1).max(20000),
  passedCases: z.number().int().min(0),
  totalCases: z.number().int().min(1),
  runtimeMs: z.number().min(0).max(60000),
  caseResults: z
    .array(
      z.object({
        label: z.string(),
        passed: z.boolean(),
        hidden: z.boolean().optional(),
        error: z.string().optional(),
      })
    )
    .optional(),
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
    const body = Round2Schema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [drive] = await tx.select().from(mockDrives).where(eq(mockDrives.id, id)).limit(1);
      if (!drive || drive.studentId !== session.studentId || !drive.round2AttemptId) {
        return { errorStatus: 404 as const, errorMessage: "Mock drive not found." };
      }

      const [attempt] = await tx
        .select()
        .from(attempts)
        .where(eq(attempts.id, drive.round2AttemptId))
        .limit(1);
      if (!attempt) {
        return { errorStatus: 404 as const, errorMessage: "Round 2 attempt not found." };
      }
      if (attempt.finishedAt !== null) {
        return { errorStatus: 409 as const, errorMessage: "Round 2 has already been submitted." };
      }

      const challengeId = typeof attempt.detail?.challengeId === "string" ? attempt.detail.challengeId : "";
      const challenge = CODING_CHALLENGES.find((c) => c.id === challengeId);
      const expectedTotal = challenge ? challenge.testCases.length : body.totalCases;
      const safePassed = Math.min(body.passedCases, expectedTotal);

      const maxScore = MOCK_DRIVE_MAX_SCORES.machine;
      const score = Math.round((safePassed / Math.max(1, expectedTotal)) * maxScore);
      const now = new Date();

      await tx
        .update(attempts)
        .set({
          finishedAt: now,
          score,
          maxScore,
          detail: {
            ...attempt.detail,
            code: body.code,
            passedCases: safePassed,
            totalCases: expectedTotal,
            runtimeMs: Math.round(body.runtimeMs),
            caseResults: body.caseResults ?? [],
          },
          updatedAt: now,
        })
        .where(eq(attempts.id, attempt.id));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "mock_drive_round2_submitted",
        subjectType: "mock_drive",
        subjectId: id,
        purpose: "mock_analytics",
        payload: {
          score,
          maxScore,
          passedCases: safePassed,
          totalCases: expectedTotal,
          runtimeMs: Math.round(body.runtimeMs),
        },
      });

      return { score, maxScore, passedCases: safePassed, totalCases: expectedTotal };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not submit Round 2" },
      { status: 400 }
    );
  }
}
