import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { getSystemDb, withTenant } from "@/lib/db/client";
import {
  applications,
  auditLog,
  companies,
  driveEvents,
  drives,
  fairnessReports,
  interventions,
  mockDrives,
  offers,
  roadmaps,
  roles,
  students,
  tenants,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

describe("Cross-Tenant RLS Isolation (Phase 4)", () => {
  it("prevents Tenant B from reading Tenant A driveEvents, fairnessReports, interventions, offers, mockDrives, roadmaps, or auditLog", async () => {
    const db = await getSystemDb();
    const tenantA = crypto.randomUUID();
    const tenantB = crypto.randomUUID();
    const uniId = crypto.randomUUID();

    await db.insert(tenants).values([
      { id: tenantA, name: "P4 Leak College A", shortCode: "P4LA", city: "Mumbai", universityId: uniId, config: {} },
      { id: tenantB, name: "P4 Leak College B", shortCode: "P4LB", city: "Pune", universityId: uniId, config: {} },
    ]);

    const companyId = crypto.randomUUID();
    const roleId = crypto.randomUUID();
    const driveId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const applicationId = crypto.randomUUID();

    await withTenant(tenantA, "officer", async (tx) => {
      await tx.insert(companies).values({
        id: companyId,
        tenantId: tenantA,
        name: "Confidential Tech",
        contactName: "HR",
        contactEmail: "hr@conf.example",
        notes: "",
      });
      await tx.insert(roles).values({
        id: roleId,
        tenantId: tenantA,
        companyId,
        title: "Staff Backend Engineer",
        jdText: "Confidential JD",
        packageRange: "18 LPA",
        minCgpa: 7.5,
        maxBacklogs: 0,
      });
      await tx.insert(drives).values({
        id: driveId,
        tenantId: tenantA,
        companyId,
        roleId,
        stage: "Accepted",
        windowStart: new Date(),
        windowEnd: new Date(),
      });
      await tx.insert(driveEvents).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        driveId,
        kind: "visit",
        title: "Secret Slot",
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 3600000),
        room: "Placement Hall A",
        status: "confirmed",
      });
      await tx.insert(fairnessReports).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        driveId,
        stage: "eligible",
        groupKind: "gender",
        rows: [],
        flagged: false,
      });
      await tx.insert(interventions).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        skillId: "sql",
        title: "Secret SQL Workshop",
        cohort: { branch: "CSE" },
        heldOn: new Date(),
        before: { verifiedPct: 10 },
        after: { verifiedPct: 45 },
      });
      await tx.insert(students).values({
        id: studentId,
        tenantId: tenantA,
        userId: crypto.randomUUID(),
        rollNo: "P4SEC01",
        branch: "CSE",
        batch: 2027,
        cgpa: 8.8,
        activeBacklogs: 0,
        gender: "Female",
        category: "General",
        collegeTier: "Tier-2",
        shareWithRecruiters: true,
      });
      await tx.insert(applications).values({
        id: applicationId,
        tenantId: tenantA,
        driveId,
        studentId,
        stage: "offered",
      });
      await tx.insert(offers).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        applicationId,
        ctcLpa: 18,
        status: "offered",
        offeredAt: new Date(),
      });
      await tx.insert(mockDrives).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        studentId,
        role: "Backend Engineer",
      });
      await tx.insert(roadmaps).values({
        id: crypto.randomUUID(),
        tenantId: tenantA,
        studentId,
        roleId,
      });
      await appendAuditLog({
        tx,
        tenantId: tenantA,
        actorType: "officer",
        actorId: crypto.randomUUID(),
        action: "p4_leak_probe",
        subjectType: "drive",
        subjectId: driveId,
        purpose: "governance_audit",
        payload: { secret: true },
      });
    });

    await withTenant(tenantB, "officer", async (tx) => {
      expect(await tx.select().from(driveEvents)).toHaveLength(0);
      expect(await tx.select().from(fairnessReports)).toHaveLength(0);
      expect(await tx.select().from(interventions)).toHaveLength(0);
      expect(await tx.select().from(offers)).toHaveLength(0);
      expect(await tx.select().from(mockDrives)).toHaveLength(0);
      expect(await tx.select().from(roadmaps)).toHaveLength(0);
      expect(await tx.select().from(auditLog)).toHaveLength(0);
    });
  });
});
