import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  approvals,
  eligibilityDecisions,
  studentSkills,
  students,
  users,
} from "@/lib/db/schema";
import { identifyAtRiskStudents } from "@/lib/intelligence/forecast";
import { appendAuditLog } from "@/lib/audit/logger";

export async function POST() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;
  const now = new Date();

  const res = await withTenant(session.tenantId, session.role, async (tx) => {
    const active = await tx
      .select({
        studentId: students.id,
        name: users.name,
        branch: students.branch,
        cgpa: students.cgpa,
        activeBacklogs: students.activeBacklogs,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(isNull(students.softDeletedAt));

    const verifiedRows = await tx
      .select({ studentId: studentSkills.studentId })
      .from(studentSkills)
      .where(eq(studentSkills.state, "verified"));
    const verifiedCounts = new Map<string, number>();
    for (const v of verifiedRows) {
      verifiedCounts.set(v.studentId, (verifiedCounts.get(v.studentId) ?? 0) + 1);
    }

    const eligibleRows = await tx
      .select({ studentId: eligibilityDecisions.studentId })
      .from(eligibilityDecisions)
      .where(
        and(eq(eligibilityDecisions.status, "approved"), eq(eligibilityDecisions.eligible, true))
      );
    const eligibleCounts = new Map<string, number>();
    for (const e of eligibleRows) {
      eligibleCounts.set(e.studentId, (eligibleCounts.get(e.studentId) ?? 0) + 1);
    }

    const flagged = identifyAtRiskStudents(
      active.map((s) => ({
        ...s,
        verifiedCount: verifiedCounts.get(s.studentId) ?? 0,
        eligibleDriveCount: eligibleCounts.get(s.studentId) ?? 0,
      }))
    );

    if (flagged.length === 0) {
      return { approvalId: null, flaggedCount: 0, sample: [] };
    }

    const actionId = crypto.randomUUID();
    const approvalId = crypto.randomUUID();
    const studentIds = flagged.map((f) => f.studentId);

    await tx.insert(agentActions).values({
      id: actionId,
      tenantId: session.tenantId,
      agent: "at-risk-monitor",
      trigger: `officer:${session.userId}`,
      startedAt: now,
      finishedAt: now,
      inputSummary: { cohortSize: active.length },
      output: { flaggedCount: flagged.length, highSeverity: flagged.filter((f) => f.severity === "high").length },
      riskClass: "needs_approval",
      status: "proposed",
    });

    await tx.insert(approvals).values({
      id: approvalId,
      tenantId: session.tenantId,
      agentActionId: actionId,
      kind: "at_risk",
      title: `Flag ${flagged.length} student(s) for mentor support`,
      proposal: {
        studentIds,
        flaggedCount: flagged.length,
        highSeverityCount: flagged.filter((f) => f.severity === "high").length,
      },
      evidence: {
        topCases: flagged
          .slice(0, 3)
          .map((f) => `${f.name}: ${f.reasons.join(", ")}`)
          .join(" | "),
      },
      status: "proposed",
    });

    await appendAuditLog({
      tx,
      tenantId: session.tenantId,
      actorType: "agent",
      actorId: "at-risk-monitor",
      action: "at_risk_support_proposed",
      subjectType: "tenant",
      subjectId: session.tenantId,
      purpose: "governance_audit",
      payload: { approvalId, flaggedCount: flagged.length },
    });

    return {
      approvalId,
      flaggedCount: flagged.length,
      sample: flagged.slice(0, 5),
    };
  });

  return NextResponse.json({ ok: true, ...res });
}
