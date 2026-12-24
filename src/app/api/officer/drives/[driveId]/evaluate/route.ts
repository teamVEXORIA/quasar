import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  roles,
  ruleSets,
  studentSkills,
  students,
} from "@/lib/db/schema";
import { RuleDefinitionSchema } from "@/lib/eligibility/rules";
import { runEligibilityBatch } from "@/lib/eligibility/agent";
import { appendAuditLog } from "@/lib/audit/logger";

export async function POST(
  _req: Request,
  context: { params: Promise<{ driveId: string }> }
) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const { driveId } = await context.params;
  const startedAt = new Date();

  const res = await withTenant(session.tenantId, session.role, async (tx) => {
    const [driveRow] = await tx
      .select({
        driveId: drives.id,
        ruleSetId: drives.ruleSetId,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .where(eq(drives.id, driveId))
      .limit(1);

    if (!driveRow) {
      return { errorStatus: 404 as const, errorMessage: "Drive not found." };
    }

    const ruleRow = driveRow.ruleSetId
      ? (
          await tx
            .select()
            .from(ruleSets)
            .where(eq(ruleSets.id, driveRow.ruleSetId))
            .limit(1)
        )[0]
      : (
          await tx
            .select()
            .from(ruleSets)
            .where(eq(ruleSets.driveId, driveId))
            .orderBy(desc(ruleSets.version))
            .limit(1)
        )[0];

    if (!ruleRow) {
      return {
        errorStatus: 400 as const,
        errorMessage: "Create an eligibility rule set for this drive first.",
      };
    }

    const parsedDef = RuleDefinitionSchema.safeParse(ruleRow.definition);
    if (!parsedDef.success) {
      return {
        errorStatus: 400 as const,
        errorMessage: "Active rule set definition is invalid.",
      };
    }

    const activeStudents = await tx
      .select()
      .from(students)
      .where(isNull(students.softDeletedAt));

    const verifiedSkillRows = await tx
      .select({
        studentId: studentSkills.studentId,
        skillId: studentSkills.skillId,
      })
      .from(studentSkills)
      .where(eq(studentSkills.state, "verified"));

    const verifiedByStudent = new Map<string, string[]>();
    for (const row of verifiedSkillRows) {
      const list = verifiedByStudent.get(row.studentId) ?? [];
      list.push(row.skillId);
      verifiedByStudent.set(row.studentId, list);
    }

    const priorDecisions = await tx
      .select({
        studentId: eligibilityDecisions.studentId,
        eligible: eligibilityDecisions.eligible,
      })
      .from(eligibilityDecisions)
      .where(
        and(
          eq(eligibilityDecisions.driveId, driveId),
          eq(eligibilityDecisions.status, "approved")
        )
      );
    const previousByStudentId = new Map(priorDecisions.map((d) => [d.studentId, d.eligible]));

    const batch = runEligibilityBatch({
      students: activeStudents.map((s) => ({
        studentId: s.id,
        cgpa: s.cgpa,
        active_backlogs: s.activeBacklogs,
        branch: s.branch,
        batch: s.batch,
        verifiedSkillIds: verifiedByStudent.get(s.id) ?? [],
      })),
      definition: parsedDef.data,
      previousByStudentId,
    });

    const finishedAt = new Date();
    const agentActionId = crypto.randomUUID();
    const approvalId = crypto.randomUUID();

    // Remove older unapproved proposed decisions for this drive before writing fresh proposals
    await tx
      .delete(eligibilityDecisions)
      .where(
        and(
          eq(eligibilityDecisions.driveId, driveId),
          eq(eligibilityDecisions.status, "proposed")
        )
      );

    for (const dec of batch.decisions) {
      await tx.insert(eligibilityDecisions).values({
        id: crypto.randomUUID(),
        tenantId: session.tenantId,
        driveId,
        studentId: dec.studentId,
        ruleSetId: ruleRow.id,
        ruleVersion: ruleRow.version,
        eligible: dec.eligible,
        passed: dec.passed,
        failed: dec.failed,
        inputs: dec.inputs,
        status: "proposed",
        decidedBy: null,
      });
    }

    await tx.insert(agentActions).values({
      id: agentActionId,
      tenantId: session.tenantId,
      agent: "eligibility-agent",
      trigger: `officer:${session.userId}`,
      startedAt,
      finishedAt,
      inputSummary: {
        driveId,
        ruleSetId: ruleRow.id,
        ruleVersion: ruleRow.version,
        cohortSize: batch.totalEvaluated,
      },
      output: {
        eligibleCount: batch.eligibleCount,
        ineligibleCount: batch.ineligibleCount,
        delta: batch.delta,
        failureReasons: batch.failureReasons,
      },
      riskClass: "needs_approval",
      status: "proposed",
      ruleVersion: ruleRow.version,
    });

    await tx.insert(approvals).values({
      id: approvalId,
      tenantId: session.tenantId,
      agentActionId,
      kind: "eligibility",
      title: `Approve eligible list for ${driveRow.companyName} — ${driveRow.roleTitle}`,
      proposal: {
        driveId,
        ruleSetId: ruleRow.id,
        ruleVersion: ruleRow.version,
        sentence: ruleRow.sentence,
        eligibleCount: batch.eligibleCount,
        ineligibleCount: batch.ineligibleCount,
        newlyEligible: batch.delta.newlyEligible,
        newlyIneligible: batch.delta.newlyIneligible,
      },
      evidence: {
        totalEvaluated: batch.totalEvaluated,
        failureReasons: batch.failureReasons.slice(0, 5),
      },
      status: "proposed",
    });

    await appendAuditLog({
      tx,
      tenantId: session.tenantId,
      actorType: "agent",
      actorId: "eligibility-agent",
      action: "eligibility_batch_proposed",
      subjectType: "drive",
      subjectId: driveId,
      purpose: "eligibility_evaluation",
      payload: {
        ruleSetId: ruleRow.id,
        ruleVersion: ruleRow.version,
        approvalId,
        eligibleCount: batch.eligibleCount,
        ineligibleCount: batch.ineligibleCount,
      },
    });

    return {
      approvalId,
      agentActionId,
      ruleVersion: ruleRow.version,
      sentence: ruleRow.sentence,
      eligibleCount: batch.eligibleCount,
      ineligibleCount: batch.ineligibleCount,
      totalEvaluated: batch.totalEvaluated,
      delta: batch.delta,
      failureReasons: batch.failureReasons,
    };
  });

  if ("errorStatus" in res) {
    return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
  }

  return NextResponse.json({ ok: true, ...res });
}
