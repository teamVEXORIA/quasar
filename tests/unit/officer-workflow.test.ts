import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getSystemDb, withTenant } from "@/lib/db/client";
import {
  agentActions,
  approvals,
  auditLog,
  companies,
  drives,
  eligibilityDecisions,
  roles,
  ruleSets,
  students,
  tenants,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { verifyAuditChain } from "@/lib/audit/chain";
import { ruleToSentence, type RuleDefinition } from "@/lib/eligibility/rules";
import { runEligibilityBatch } from "@/lib/eligibility/agent";

describe("Officer Workflow: Rule Versioning, Eligibility Agent & Approval Loop", () => {
  it("enforces immutable rule_sets, keeps agent output proposed, and maintains intact audit chain", async () => {
    const db = await getSystemDb();
    const tenantId = crypto.randomUUID();
    const uniId = crypto.randomUUID();
    const officerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const roleId = crypto.randomUUID();
    const driveId = crypto.randomUUID();
    const s1 = crypto.randomUUID();
    const s2 = crypto.randomUUID();

    await db.insert(tenants).values({
      id: tenantId,
      name: "Workflow Test Institute",
      shortCode: "WTI",
      city: "Mumbai",
      universityId: uniId,
      config: {},
    });

    const r1Id = crypto.randomUUID();
    const defV1: RuleDefinition = {
      version: 1,
      name: "Acme Backend v1",
      all: [
        { fact: "cgpa", op: ">=", value: 7.0 },
        { fact: "active_backlogs", op: "<=", value: 0 },
      ],
    };

    await withTenant(tenantId, "officer", async (tx) => {
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        name: "Acme Corp",
        contactName: "Recruiter",
        contactEmail: "hr@acme.example",
        notes: "",
      });
      await tx.insert(roles).values({
        id: roleId,
        tenantId,
        companyId,
        title: "Backend Engineer",
        jdText: "Python and SQL backend role.",
        packageRange: "10 LPA",
        minCgpa: 7.0,
        maxBacklogs: 0,
      });
      await tx.insert(drives).values({
        id: driveId,
        tenantId,
        companyId,
        roleId,
        stage: "JD received",
        windowStart: new Date(),
        windowEnd: new Date(),
      });
      await tx.insert(students).values([
        {
          id: s1,
          tenantId,
          userId: crypto.randomUUID(),
          rollNo: "R1",
          branch: "CSE",
          batch: 2027,
          cgpa: 8.2,
          activeBacklogs: 0,
          gender: "Female",
          category: "General",
          collegeTier: "Tier-2",
        },
        {
          id: s2,
          tenantId,
          userId: crypto.randomUUID(),
          rollNo: "R2",
          branch: "CSE",
          batch: 2027,
          cgpa: 6.4,
          activeBacklogs: 1,
          gender: "Male",
          category: "General",
          collegeTier: "Tier-2",
        },
      ]);

      // Version 1 rule insert
      await tx.insert(ruleSets).values({
        id: r1Id,
        tenantId,
        driveId,
        name: defV1.name,
        version: 1,
        definition: defV1 as unknown as Record<string, unknown>,
        sentence: ruleToSentence(defV1),
        createdBy: officerId,
      });
    });

    // Rule immutability trigger must reject UPDATE (separate transaction so rollback doesn't poison next block)
    await expect(
      withTenant(tenantId, "officer", async (tx) => {
        await tx.update(ruleSets).set({ sentence: "tampered" }).where(eq(ruleSets.id, r1Id));
      })
    ).rejects.toThrow(/immutable/);

    await withTenant(tenantId, "officer", async (tx) => {
      // Eligibility Agent writes proposed decisions + approval row
      const batch = runEligibilityBatch({
        students: [
          { studentId: s1, cgpa: 8.2, active_backlogs: 0, branch: "CSE", batch: 2027, verifiedSkillIds: [] },
          { studentId: s2, cgpa: 6.4, active_backlogs: 1, branch: "CSE", batch: 2027, verifiedSkillIds: [] },
        ],
        definition: defV1,
      });
      expect(batch.eligibleCount).toBe(1);
      expect(batch.ineligibleCount).toBe(1);

      const actionId = crypto.randomUUID();
      const approvalId = crypto.randomUUID();
      await tx.insert(agentActions).values({
        id: actionId,
        tenantId,
        agent: "eligibility-agent",
        trigger: officerId,
        startedAt: new Date(),
        finishedAt: new Date(),
        riskClass: "needs_approval",
        status: "proposed",
        ruleVersion: 1,
      });
      await tx.insert(approvals).values({
        id: approvalId,
        tenantId,
        agentActionId: actionId,
        kind: "eligibility",
        title: "Approve Acme list",
        proposal: { driveId, ruleSetId: r1Id, eligibleCount: 1 },
        evidence: { totalEvaluated: 2 },
        status: "proposed",
      });
      for (const dec of batch.decisions) {
        await tx.insert(eligibilityDecisions).values({
          id: crypto.randomUUID(),
          tenantId,
          driveId,
          studentId: dec.studentId,
          ruleSetId: r1Id,
          ruleVersion: 1,
          eligible: dec.eligible,
          passed: dec.passed,
          failed: dec.failed,
          inputs: dec.inputs,
          status: "proposed",
        });
      }

      await appendAuditLog({
        tx,
        tenantId,
        actorType: "agent",
        actorId: "eligibility-agent",
        action: "eligibility_batch_proposed",
        subjectType: "drive",
        subjectId: driveId,
        purpose: "eligibility_evaluation",
        payload: { approvalId },
      });

      // Officer approves
      await tx
        .update(approvals)
        .set({ status: "approved", decidedBy: officerId, decidedAt: new Date() })
        .where(eq(approvals.id, approvalId));
      await tx
        .update(eligibilityDecisions)
        .set({ status: "approved", decidedBy: officerId })
        .where(eq(eligibilityDecisions.driveId, driveId));
      await appendAuditLog({
        tx,
        tenantId,
        actorType: "officer",
        actorId: officerId,
        action: "approval_approved",
        subjectType: "approval",
        subjectId: approvalId,
        purpose: "eligibility_evaluation",
        payload: { decision: "approved" },
      });

      const logs = await tx.select().from(auditLog).where(eq(auditLog.tenantId, tenantId));
      const check = verifyAuditChain(
        logs.map((r) => ({
          seq: r.seq,
          tenantId: r.tenantId,
          actorId: r.actorId,
          action: r.action,
          subjectId: r.subjectId,
          payload: r.payload,
          createdAt: new Date(r.createdAt).toISOString(),
          prevHash: r.prevHash,
          rowHash: r.rowHash,
        }))
      );
      expect(check.intact).toBe(true);
      expect(check.checkedCount).toBe(2);
    });
  });
});
