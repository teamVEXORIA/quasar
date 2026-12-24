import { asc, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  drives,
  eligibilityDecisions,
  recruiterAccess,
  roles,
  users,
} from "@/lib/db/schema";
import { DrivesWorkflowClient, type DriveWorkflowRow, type RecruiterAccessRow } from "./DrivesWorkflowClient";

export const dynamic = "force-dynamic";

export default async function OfficerDrivesPage() {
  const { session } = await requireWorkspaceSession();

  const { driveRows, recruiterRows } = await withTenant(session.tenantId, session.role, async (tx) => {
    const rawDrives = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        mode: drives.mode,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleTitle: roles.title,
        packageRange: roles.packageRange,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .orderBy(asc(drives.windowStart));

    const allDecs = await tx.select().from(eligibilityDecisions);
    const allApps = await tx.select().from(applications);

    const mappedDrives: DriveWorkflowRow[] = rawDrives.map((d) => {
      const dDecs = allDecs.filter((x) => x.driveId === d.driveId);
      const dApps = allApps.filter((x) => x.driveId === d.driveId);
      return {
        driveId: d.driveId,
        companyName: d.companyName,
        roleTitle: d.roleTitle,
        stage: d.stage,
        mode: d.mode,
        packageRange: d.packageRange,
        windowStartIso: new Date(d.windowStart).toISOString(),
        approvedEligibleCount: dDecs.filter((x) => x.status === "approved" && x.eligible).length,
        proposedCount: dDecs.filter((x) => x.status === "proposed").length,
        shortlistedCount: dApps.filter((x) => x.stage === "shortlisted").length,
      };
    });

    const rawRec = await tx
      .select({
        id: recruiterAccess.id,
        status: recruiterAccess.status,
        allowedDriveIds: recruiterAccess.allowedDriveIds,
        recruiterName: users.name,
        recruiterEmail: users.email,
        companyName: companies.name,
      })
      .from(recruiterAccess)
      .innerJoin(users, eq(recruiterAccess.userId, users.id))
      .innerJoin(companies, eq(recruiterAccess.companyId, companies.id));

    const mappedRecs: RecruiterAccessRow[] = rawRec.map((r) => ({
      id: r.id,
      recruiterName: r.recruiterName,
      recruiterEmail: r.recruiterEmail,
      companyName: r.companyName,
      status: r.status,
      allowedDriveCount: r.allowedDriveIds.length,
    }));

    return { driveRows: mappedDrives, recruiterRows: mappedRecs };
  });

  return <DrivesWorkflowClient drives={driveRows} initialRecruiters={recruiterRows} />;
}
