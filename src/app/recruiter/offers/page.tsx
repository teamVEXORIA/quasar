import { and, eq, inArray } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  drives,
  offers,
  recruiterAccess,
  roles,
  students,
  users,
} from "@/lib/db/schema";
import { RecruiterOffersClient, type OfferCandidateRow } from "./RecruiterOffersClient";

export const dynamic = "force-dynamic";

export default async function RecruiterOffersPage() {
  const { session } = await requireWorkspaceSession();

  const rows: OfferCandidateRow[] = await withTenant(session.tenantId, session.role, async (tx) => {
    const [access] = await tx
      .select()
      .from(recruiterAccess)
      .where(eq(recruiterAccess.userId, session.userId))
      .limit(1);

    if (!access || access.status !== "Approved" || access.allowedDriveIds.length === 0) {
      return [];
    }

    const apps = await tx
      .select({
        applicationId: applications.id,
        stage: applications.stage,
        studentName: users.name,
        branch: students.branch,
        cgpa: students.cgpa,
        roleTitle: roles.title,
      })
      .from(applications)
      .innerJoin(students, eq(applications.studentId, students.id))
      .innerJoin(users, eq(students.userId, users.id))
      .innerJoin(drives, eq(applications.driveId, drives.id))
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
    const byApp = new Map(existingOffers.map((o) => [o.applicationId, o]));

    return apps.map((a) => {
      const off = byApp.get(a.applicationId);
      return {
        ...a,
        offerCtc: off?.ctcLpa ?? null,
        offerStatus: off?.status ?? null,
      };
    });
  });

  return <RecruiterOffersClient initialRows={rows} />;
}
