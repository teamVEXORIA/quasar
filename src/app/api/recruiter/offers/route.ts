import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  drives,
  offers,
  recruiterAccess,
  roles,
  students,
  users,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const CreateOfferSchema = z.object({
  applicationId: z.string().uuid(),
  ctcLpa: z.number().min(1).max(200),
  status: z.enum(["offered", "accepted", "declined", "joined"]).default("offered"),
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
      return { shortlisted: [], offers: [] };
    }

    const apps = await tx
      .select({
        applicationId: applications.id,
        stage: applications.stage,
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
          inArray(applications.stage, ["shortlisted", "interviewed", "offered"])
        )
      );

    const existingOffers = apps.length
      ? await tx
          .select()
          .from(offers)
          .where(inArray(offers.applicationId, apps.map((a) => a.applicationId)))
      : [];

    return { shortlisted: apps, offers: existingOffers };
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
    const body = CreateOfferSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.status !== "Approved") {
        return { errorStatus: 403 as const, errorMessage: "Recruiter access is not approved." };
      }

      const [app] = await tx
        .select()
        .from(applications)
        .where(eq(applications.id, body.applicationId))
        .limit(1);

      if (!app) {
        return { errorStatus: 404 as const, errorMessage: "Application not found." };
      }

      if (!access.allowedDriveIds.includes(app.driveId)) {
        return { errorStatus: 403 as const, errorMessage: "Access denied for this drive." };
      }

      if (!["shortlisted", "interviewed", "offered"].includes(app.stage)) {
        return {
          errorStatus: 400 as const,
          errorMessage: "Only officer-released shortlisted candidates can receive offers.",
        };
      }

      const [existing] = await tx
        .select()
        .from(offers)
        .where(eq(offers.applicationId, app.id))
        .limit(1);

      let offerId: string;
      if (existing) {
        offerId = existing.id;
        await tx
          .update(offers)
          .set({ ctcLpa: body.ctcLpa, status: body.status, updatedAt: now })
          .where(eq(offers.id, existing.id));
      } else {
        offerId = crypto.randomUUID();
        await tx.insert(offers).values({
          id: offerId,
          tenantId: session.tenantId,
          applicationId: app.id,
          ctcLpa: body.ctcLpa,
          status: body.status,
          offeredAt: now,
        });
      }

      await tx
        .update(applications)
        .set({ stage: "offered", updatedAt: now })
        .where(eq(applications.id, app.id));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "recruiter",
        actorId: session.userId,
        action: "offer_recorded",
        subjectType: "offer",
        subjectId: offerId,
        purpose: "recruiter_sharing",
        payload: { applicationId: app.id, ctcLpa: body.ctcLpa, status: body.status },
      });

      return { offerId, ctcLpa: body.ctcLpa, status: body.status };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not record offer" },
      { status: 400 }
    );
  }
}
