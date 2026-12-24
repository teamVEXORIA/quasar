import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { getSystemDb, withTenant } from "@/lib/db/client";
import {
  agentActions,
  appeals,
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  roles,
  ruleSets,
  students,
  tenants,
} from "@/lib/db/schema";

describe("Cross-Tenant RLS Isolation (Phase 3)", () => {
  it("prevents Tenant B from reading Tenant A rules, decisions, appeals, approvals, or students", async () => {
    const db = await getSystemDb();
    const tenantA = crypto.randomUUID();
    const tenantB = crypto.randomUUID();
    const uniId = crypto.randomUUID();

    await db.insert(tenants).values([
      { id: tenantA, name: "Leak Test College A", shortCode: "LTCA", city: "Mumbai", universityId: uniId, config: {} },
      { id: tenantB, name: "Leak Test College B", shortCode: "LTCB", city: "Pune", universityId: uniId, config: {} },
    ]);

    const companyId = crypto.randomUUID();
    const roleId = crypto.randomUUID();
    const driveId = crypto.randomUUID();
    const ruleId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const decisionId = crypto.randomUUID();
    const actionId = crypto.randomUUID();

    await withTenant(tenantA, "officer", async (tx) => {
      await tx.insert(companies).values({
        id: companyId,
        tenantId: tenantA,
        name: "Secret Corp",
        contactName: "HR",
        contactEmail: "hr@secret.example",
        notes: "",
      });
      await tx.insert(roles).values({
        id: roleId,
        tenantId: tenantA,
        companyId,
        title: "Secret Role",
        jdText: "Internal JD",
        packageRange: "12 LPA",
        minCgpa: 7.0,
        maxBacklogs: 0,
      });
      await tx.insert(drives).values({
        id: driveId,
        tenantId: tenantA,
        companyId,
        roleId,
        stage: "JD received",
        windowStart: new Date(),
        windowEnd: new Date(),
      });
      await tx.insert(ruleSets).values({
        id: ruleId,
        tenantId: tenantA,
        driveId,
        name: "Secret Rule",
        version: 1,
        definition: { name: "Secret Rule", all: [{ fact: "cgpa", op: ">=", value: 7 }] },
        sentence: "Students with CGPA at least 7.",
        createdBy: crypto.randomUUID(),
      });
      await tx.insert(students).values({
        id: studentId,
        tenantId: tenantA,
        userId: crypto.randomUUID(),
        rollNo: "SEC001",
        branch: "CSE",
        batch: 2027,
        cgpa: 8.5,
        activeBacklogs: 0,
        gender: "Female",
        category: "General",
        collegeTier: "Tier-2",
        shareWithRecruiters: true,
      });
      await tx.insert(eligibilityDecisions).values({
        id: decisionId,
        tenantId: tenantA,
        driveId,
        studentId,
        ruleSetId: ruleId,
        ruleVersion: 1,
        eligible: false,
        passed: [],
        failed: ["Test"],
        inputs: {},
        status: "approved",
      });
      await tx.insert(appeals).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        decisionId,
        studentId,
        message: "Secret appeal message",
        status: "pending",
      });
      await tx.insert(agentActions).values({
        id: actionId,
        tenantId: tenantA,
        agent: "eligibility-agent",
        trigger: "test",
        startedAt: new Date(),
        finishedAt: new Date(),
        riskClass: "needs_approval",
        status: "proposed",
      });
      await tx.insert(approvals).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        agentActionId: actionId,
        kind: "eligibility",
        title: "Secret approval",
        proposal: {},
        evidence: {},
        status: "proposed",
      });
    });

    // Tenant B must see zero rows from Tenant A across every Phase 3 table
    await withTenant(tenantB, "officer", async (tx) => {
      expect(await tx.select().from(ruleSets)).toHaveLength(0);
      expect(await tx.select().from(eligibilityDecisions)).toHaveLength(0);
      expect(await tx.select().from(appeals)).toHaveLength(0);
      expect(await tx.select().from(approvals)).toHaveLength(0);
      expect(await tx.select().from(students)).toHaveLength(0);
    });
  });
});
