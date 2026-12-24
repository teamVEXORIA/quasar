import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  applications,
  approvals,
  companies,
  drives,
  recruiterAccess,
  roles,
  students,
  users,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const ProposeShortlistSchema = z.object({
  driveId: z.string().uuid(),
  studentIds: z.array(z.string().uuid()).min(1).max(50),
  note: z.string().max(500).optional(),
});

export async function GET() {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const res = await withTenant(session.tenantId, session.role, async (tx) => {
    const [access] = await tx
      .select()
      .from(recruiterAccess)
      .where(eq(recruiterAccess.userId, session.userId))
      .limit(1);

    if (!access || access.status !== "Approved") {
      return { errorStatus: 403 as const, errorMessage: "Recruiter access is not approved." };
    }
    if (access.allowedDriveIds.length === 0) {
      return { proposed: [], released: [] };
    }

    const rows = await tx
      .select({
        applicationId: applications.id,
        driveId: applications.driveId,
        studentId: applications.studentId,
        stage: applications.stage,
        shortlistedAt: applications.shortlistedAt,
        studentName: users.name,
        branch: students.branch,
        cgpa: students.cgpa,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(applications)
      .innerJoin(students, eq(applications.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(drives, eq(applications.driveId, drives.id))
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .where(
        and(
          inArray(applications.driveId, access.allowedDriveIds),
          eq(students.shareWithRecruiters, true),
          isNull(students.softDeletedAt)
        )
      );

    return {
      proposed: rows.filter((r) => r.stage === "shortlisted_proposed"),
      released: rows.filter(
        (r) => r.stage === "shortlisted" || r.stage === "interviewed" || r.stage === "offered"
      ),
    };
  });

  if ("errorStatus" in res) {
    return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
  }

  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = ProposeShortlistSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.status !== "Approved" || !access.allowedDriveIds.includes(body.driveId)) {
        return { errorStatus: 403 as const, errorMessage: "Access denied for this drive." };
      }

      // Verify every selected student is consented & not deleted
      const validStudents = await tx
        .select({ id: students.id })
        .from(students)
        .where(
          and(
            inArray(students.id, body.studentIds),
            eq(students.shareWithRecruiters, true),
            isNull(students.softDeletedAt)
          )
        );
      const validIds = validStudents.map((s) => s.id);
      if (validIds.length === 0) {
        return { errorStatus: 400 as const, errorMessage: "No consented students selected." };
      }

      for (const studentId of validIds) {
        const [existingApp] = await tx
          .select()
          .from(applications)
          .where(and(eq(applications.driveId, body.driveId), eq(applications.studentId, studentId)))
          .limit(1);

        if (existingApp) {
          await tx
            .update(applications)
            .set({ stage: "shortlisted_proposed", updatedAt: now })
            .where(eq(applications.id, existingApp.id));
        } else {
          await tx.insert(applications).values({
            id: crypto.randomUUID(),
            tenantId: session.tenantId,
            driveId: body.driveId,
            studentId,
            stage: "shortlisted_proposed",
          });
        }
      }

      const [driveInfo] = await tx
        .select({ companyName: companies.name, roleTitle: roles.title })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .where(eq(drives.id, body.driveId))
        .limit(1);

      const actionId = crypto.randomUUID();
      const approvalId = crypto.randomUUID();

      await tx.insert(agentActions).values({
        id: actionId,
        tenantId: session.tenantId,
        agent: "recruiter-shortlist-request",
        trigger: `recruiter:${session.userId}`,
        startedAt: now,
        finishedAt: now,
        inputSummary: { driveId: body.driveId, candidateCount: validIds.length },
        output: { stage: "shortlisted_proposed" },
        riskClass: "needs_approval",
        status: "proposed",
      });

      await tx.insert(approvals).values({
        id: approvalId,
        tenantId: session.tenantId,
        agentActionId: actionId,
        kind: "shortlist",
        title: `Release shortlist for ${driveInfo?.companyName ?? "Drive"} — ${validIds.length} candidate(s)`,
        proposal: {
          driveId: body.driveId,
          studentIds: validIds,
          candidateCount: validIds.length,
          note: body.note ?? "Requested by recruiter.",
        },
        evidence: {
          requestedBy: session.name,
          consentChecked: true,
        },
        status: "proposed",
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "recruiter",
        actorId: session.userId,
        action: "shortlist_proposed",
        subjectType: "drive",
        subjectId: body.driveId,
        purpose: "recruiter_sharing",
        payload: { approvalId, candidateCount: validIds.length },
      });

      return { approvalId, proposedCount: validIds.length };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not propose shortlist" },
      { status: 400 }
    );
  }
}
