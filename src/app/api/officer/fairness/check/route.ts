import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  applications,
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  fairnessReports,
  students,
} from "@/lib/db/schema";
import { computeFairnessCheck } from "@/lib/intelligence/fairness";
import { appendAuditLog } from "@/lib/audit/logger";

const FairnessSchema = z.object({
  driveId: z.string().uuid(),
  stage: z.enum(["eligible", "shortlisted", "offered"]).default("eligible"),
  groupKind: z.enum(["gender", "category", "branch"]).default("gender"),
});

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = FairnessSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [drive] = await tx
        .select({ id: drives.id, companyName: companies.name })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .where(eq(drives.id, body.driveId))
        .limit(1);

      if (!drive) {
        return { errorStatus: 404 as const, errorMessage: "Drive not found." };
      }

      const records =
        body.stage === "eligible"
          ? (
              await tx
                .select({
                  eligible: eligibilityDecisions.eligible,
                  gender: students.gender,
                  category: students.category,
                  branch: students.branch,
                })
                .from(eligibilityDecisions)
                .innerJoin(students, eq(eligibilityDecisions.studentId, students.id))
                .where(
                  and(
                    eq(eligibilityDecisions.driveId, body.driveId),
                    eq(eligibilityDecisions.status, "approved")
                  )
                )
            ).map((r) => ({
              group:
                body.groupKind === "gender"
                  ? r.gender
                  : body.groupKind === "category"
                    ? r.category
                    : r.branch,
              passed: r.eligible,
            }))
          : (
              await tx
                .select({
                  stage: applications.stage,
                  gender: students.gender,
                  category: students.category,
                  branch: students.branch,
                })
                .from(applications)
                .innerJoin(students, eq(applications.studentId, students.id))
                .where(eq(applications.driveId, body.driveId))
            ).map((r) => ({
              group:
                body.groupKind === "gender"
                  ? r.gender
                  : body.groupKind === "category"
                    ? r.category
                    : r.branch,
              passed:
                body.stage === "offered"
                  ? r.stage === "offered"
                  : r.stage === "shortlisted" ||
                    r.stage === "interviewed" ||
                    r.stage === "offered",
            }));

      const report = computeFairnessCheck({
        groupKind: body.groupKind,
        records,
      });

      const reportId = crypto.randomUUID();
      await tx.insert(fairnessReports).values({
        id: reportId,
        tenantId: session.tenantId,
        driveId: body.driveId,
        stage: body.stage,
        groupKind: body.groupKind,
        rows: report.rows,
        flagged: report.flagged,
      });

      let approvalId: string | null = null;
      if (report.flagged) {
        const actionId = crypto.randomUUID();
        approvalId = crypto.randomUUID();

        await tx.insert(agentActions).values({
          id: actionId,
          tenantId: session.tenantId,
          agent: "fairness-guard",
          trigger: `officer:${session.userId}`,
          startedAt: now,
          finishedAt: now,
          inputSummary: { driveId: body.driveId, groupKind: body.groupKind, sampleSize: records.length },
          output: { flagged: true, summary: report.summary },
          riskClass: "needs_approval",
          status: "proposed",
        });

        await tx.insert(approvals).values({
          id: approvalId,
          tenantId: session.tenantId,
          agentActionId: actionId,
          kind: "fairness",
          title: `Review fairness flag for ${drive.companyName} (${body.groupKind})`,
          proposal: {
            reportId,
            driveId: body.driveId,
            groupKind: body.groupKind,
            summary: report.summary,
          },
          evidence: {
            maxRate: `${Math.round(report.maxRate * 100)}%`,
            threshold: `${Math.round(report.thresholdRate * 100)}%`,
            sampleSize: records.length,
          },
          status: "proposed",
        });
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: "fairness_check_run",
        subjectType: "fairness_report",
        subjectId: reportId,
        purpose: "governance_audit",
        payload: {
          driveId: body.driveId,
          groupKind: body.groupKind,
          flagged: report.flagged,
          sampleSize: records.length,
        },
      });

      return { reportId, approvalId, report };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not run fairness check" },
      { status: 400 }
    );
  }
}
