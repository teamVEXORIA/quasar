import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  appeals,
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  roles,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const CreateAppealSchema = z.object({
  decisionId: z.string().uuid(),
  message: z.string().min(10, "Please explain your reason in at least 10 characters.").max(1000),
});

export async function GET() {
  const guard = requireRole(await getSession(), ["student"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;
  if (!session.studentId) {
    return NextResponse.json({ error: "Student profile not found." }, { status: 404 });
  }

  const rows = await withTenant(session.tenantId, session.role, async (tx) =>
    tx
      .select()
      .from(appeals)
      .where(eq(appeals.studentId, session.studentId!))
      .orderBy(desc(appeals.createdAt))
  );

  return NextResponse.json({ appeals: rows });
}

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), ["student"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;
  if (!session.studentId) {
    return NextResponse.json({ error: "Student profile not found." }, { status: 404 });
  }

  try {
    const body = CreateAppealSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [decision] = await tx
        .select()
        .from(eligibilityDecisions)
        .where(eq(eligibilityDecisions.id, body.decisionId))
        .limit(1);

      if (!decision || decision.studentId !== session.studentId) {
        return { errorStatus: 404 as const, errorMessage: "Eligibility decision not found." };
      }
      if (decision.status !== "approved" || decision.eligible) {
        return {
          errorStatus: 400 as const,
          errorMessage: "Only approved ineligible decisions can be appealed.",
        };
      }

      const [existing] = await tx
        .select()
        .from(appeals)
        .where(
          and(
            eq(appeals.decisionId, body.decisionId),
            eq(appeals.studentId, session.studentId!),
            eq(appeals.status, "pending")
          )
        )
        .limit(1);
      if (existing) {
        return {
          errorStatus: 409 as const,
          errorMessage: "You already have a pending appeal for this drive.",
        };
      }

      const [driveInfo] = await tx
        .select({ companyName: companies.name, roleTitle: roles.title })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .where(eq(drives.id, decision.driveId))
        .limit(1);

      const appealId = crypto.randomUUID();
      const actionId = crypto.randomUUID();
      const approvalId = crypto.randomUUID();

      await tx.insert(appeals).values({
        id: appealId,
        tenantId: session.tenantId,
        decisionId: body.decisionId,
        studentId: session.studentId!,
        message: body.message.trim(),
        status: "pending",
      });

      await tx.insert(agentActions).values({
        id: actionId,
        tenantId: session.tenantId,
        agent: "appeals-router",
        trigger: `student:${session.userId}`,
        startedAt: now,
        finishedAt: now,
        inputSummary: { appealId, decisionId: body.decisionId },
        output: { status: "routed_to_officer" },
        riskClass: "needs_approval",
        status: "proposed",
        ruleVersion: decision.ruleVersion,
      });

      await tx.insert(approvals).values({
        id: approvalId,
        tenantId: session.tenantId,
        agentActionId: actionId,
        kind: "appeal",
        title: `Eligibility appeal from ${session.name} — ${driveInfo?.companyName ?? "Campus Drive"}`,
        proposal: {
          appealId,
          decisionId: body.decisionId,
          studentId: session.studentId!,
          studentName: session.name,
          reason: body.message.trim(),
        },
        evidence: {
          failedCriteria: decision.failed.join("; "),
          ruleVersion: decision.ruleVersion,
        },
        status: "proposed",
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "eligibility_appeal_filed",
        subjectType: "appeal",
        subjectId: appealId,
        purpose: "eligibility_evaluation",
        payload: { decisionId: body.decisionId, driveId: decision.driveId, approvalId },
      });

      return { appealId, approvalId, status: "pending" };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not file appeal" },
      { status: 400 }
    );
  }
}
