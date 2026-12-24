import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getSystemDb, withTenant } from "@/lib/db/client";
import {
  agentActions,
  approvals,
  auditLog,
  companies,
  driveEvents,
  drives,
  fairnessReports,
  interventions,
  notifications,
  roles,
  studentSkills,
  students,
  tenants,
  users,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { verifyAuditChain } from "@/lib/audit/chain";
import { computeFairnessCheck } from "@/lib/intelligence/fairness";
import { proposeClashFreeSlot } from "@/lib/intelligence/scheduler";

describe("Phase 4 Officer Workflow: Slot, Fairness, At-Risk, Interventions & Audit Chain", () => {
  it("completes slot, fairness, and at-risk tray flows, records intervention lift, and keeps audit chain intact", async () => {
    const db = await getSystemDb();
    const tenantId = crypto.randomUUID();
    const uniId = crypto.randomUUID();
    const officerId = crypto.randomUUID();
    const mentorId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const roleId = crypto.randomUUID();
    const driveId = crypto.randomUUID();
    const s1 = crypto.randomUUID();
    const s2 = crypto.randomUUID();

    await db.insert(tenants).values({
      id: tenantId,
      name: "Phase 4 Test College",
      shortCode: "P4TC",
      city: "Mumbai",
      universityId: uniId,
      config: {},
    });

    const preferredStart = new Date("2027-01-15T04:30:00.000Z");

    await withTenant(tenantId, "officer", async (tx) => {
      await tx.insert(users).values([
        {
          id: officerId,
          tenantId,
          role: "officer",
          name: "Test Officer",
          email: `officer-${tenantId.slice(0, 8)}@p4.example`,
          passwordHash: "hash",
        },
        {
          id: mentorId,
          tenantId,
          role: "mentor",
          name: "Test Mentor",
          email: `mentor-${tenantId.slice(0, 8)}@p4.example`,
          passwordHash: "hash",
        },
      ]);
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        name: "Orbital Corp",
        contactName: "Recruiter",
        contactEmail: "hr@orbital.example",
        notes: "",
      });
      await tx.insert(roles).values({
        id: roleId,
        tenantId,
        companyId,
        title: "Platform Engineer",
        jdText: "SQL and Docker.",
        packageRange: "11 LPA",
        minCgpa: 7.0,
        maxBacklogs: 0,
      });
      await tx.insert(drives).values({
        id: driveId,
        tenantId,
        companyId,
        roleId,
        stage: "Accepted",
        windowStart: preferredStart,
        windowEnd: new Date(preferredStart.getTime() + 3 * 3600000),
      });
      await tx.insert(students).values([
        {
          id: s1,
          tenantId,
          userId: crypto.randomUUID(),
          rollNo: "P4-001",
          branch: "CSE",
          batch: 2027,
          cgpa: 6.1,
          activeBacklogs: 2,
          gender: "Female",
          category: "General",
          collegeTier: "Tier-2",
        },
        {
          id: s2,
          tenantId,
          userId: crypto.randomUUID(),
          rollNo: "P4-002",
          branch: "IT",
          batch: 2027,
          cgpa: 8.4,
          activeBacklogs: 0,
          gender: "Male",
          category: "General",
          collegeTier: "Tier-2",
        },
      ]);

      // 1. Slot approval flow
      const slot = proposeClashFreeSlot({
        existingEvents: [],
        preferredStart,
        durationHours: 3,
      });
      const slotActionId = crypto.randomUUID();
      const slotApprovalId = crypto.randomUUID();
      await tx.insert(agentActions).values({
        id: slotActionId,
        tenantId,
        agent: "scheduler-agent",
        trigger: officerId,
        startedAt: new Date(),
        finishedAt: new Date(),
        riskClass: "needs_approval",
        status: "approved",
      });
      await tx.insert(approvals).values({
        id: slotApprovalId,
        tenantId,
        agentActionId: slotActionId,
        kind: "slot",
        title: "Confirm slot for Orbital Corp",
        proposal: {
          driveId,
          companyName: "Orbital Corp",
          startsAt: slot.startsAt.toISOString(),
          endsAt: slot.endsAt.toISOString(),
          room: slot.room,
        },
        evidence: {},
        status: "approved",
        decidedBy: officerId,
        decidedAt: new Date(),
      });
      await tx.insert(driveEvents).values({
        id: crypto.randomUUID(),
        tenantId,
        driveId,
        kind: "visit",
        title: "Orbital Corp — Confirmed Campus Slot",
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        room: slot.room,
        status: "confirmed",
      });
      await tx
        .update(drives)
        .set({ windowStart: slot.startsAt, windowEnd: slot.endsAt })
        .where(eq(drives.id, driveId));

      await appendAuditLog({
        tx,
        tenantId,
        actorType: "officer",
        actorId: officerId,
        action: "approval_approved",
        subjectType: "approval",
        subjectId: slotApprovalId,
        purpose: "governance_audit",
        payload: { kind: "slot", driveId, room: slot.room },
      });

      const events = await tx.select().from(driveEvents).where(eq(driveEvents.driveId, driveId));
      expect(events).toHaveLength(1);
      expect(events[0].status).toBe("confirmed");

      // 2. Fairness acknowledgement flow
      const fairness = computeFairnessCheck({
        groupKind: "gender",
        records: [
          { group: "Male", passed: true },
          { group: "Male", passed: true },
          { group: "Male", passed: true },
          { group: "Female", passed: false },
          { group: "Female", passed: false },
          { group: "Female", passed: false },
        ],
      });
      expect(fairness.flagged).toBe(true);
      const reportId = crypto.randomUUID();
      await tx.insert(fairnessReports).values({
        id: reportId,
        tenantId,
        driveId,
        stage: "shortlisted",
        groupKind: "gender",
        rows: fairness.rows,
        flagged: fairness.flagged,
      });
      await tx.insert(notifications).values({
        id: crypto.randomUUID(),
        tenantId,
        userId: officerId,
        text: `Fairness review approved (report ${reportId.slice(0, 8)}).`,
        link: "/officer/drives",
      });
      await appendAuditLog({
        tx,
        tenantId,
        actorType: "officer",
        actorId: officerId,
        action: "approval_approved",
        subjectType: "approval",
        subjectId: crypto.randomUUID(),
        purpose: "governance_audit",
        payload: { kind: "fairness", reportId, driveId },
      });

      // 3. At-risk flag & mentor notification flow
      await tx
        .update(students)
        .set({ needsSupportFlag: true })
        .where(inArray(students.id, [s1]));
      await tx.insert(notifications).values({
        id: crypto.randomUUID(),
        tenantId,
        userId: mentorId,
        text: "1 student(s) flagged for mentor support.",
        link: "/officer/cohort",
      });
      await appendAuditLog({
        tx,
        tenantId,
        actorType: "officer",
        actorId: officerId,
        action: "approval_approved",
        subjectType: "approval",
        subjectId: crypto.randomUUID(),
        purpose: "governance_audit",
        payload: { kind: "at_risk", flaggedStudentCount: 1 },
      });

      const [flaggedStudent] = await tx
        .select()
        .from(students)
        .where(eq(students.id, s1));
      expect(flaggedStudent.needsSupportFlag).toBe(true);

      const mentorNotifs = await tx
        .select()
        .from(notifications)
        .where(eq(notifications.userId, mentorId));
      expect(mentorNotifs).toHaveLength(1);

      // 4. Intervention before -> after delta
      const interventionId = crypto.randomUUID();
      await tx.insert(interventions).values({
        id: interventionId,
        tenantId,
        skillId: "sql",
        title: "SQL Proof Sprint",
        cohort: { branch: "All", skillName: "SQL" },
        heldOn: new Date(),
        before: { totalStudents: 2, verifiedCount: 0, verifiedPct: 0 },
        after: null,
      });

      await tx.insert(studentSkills).values({
        id: crypto.randomUUID(),
        tenantId,
        studentId: s2,
        skillId: "sql",
        state: "claimed",
        confidence: 0,
      });

      await tx
        .update(interventions)
        .set({ after: { totalStudents: 2, verifiedCount: 1, verifiedPct: 50 } })
        .where(and(eq(interventions.id, interventionId), eq(interventions.tenantId, tenantId)));

      const [iv] = await tx
        .select()
        .from(interventions)
        .where(eq(interventions.id, interventionId));
      expect(Number(iv.after?.verifiedPct ?? 0) - Number(iv.before?.verifiedPct ?? 0)).toBe(50);

      // 5. Audit hash chain verification
      const logs = await tx.select().from(auditLog).orderBy(asc(auditLog.seq));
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
      expect(check.checkedCount).toBe(3);
    });
  });
});
