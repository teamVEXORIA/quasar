import { eq, inArray } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { companies, drives, recruiterAccess, roles } from "@/lib/db/schema";
import { SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import {
  RecruiterSearchClient,
  type AllowedDriveOption,
} from "./RecruiterSearchClient";

export const dynamic = "force-dynamic";

export default async function RecruiterSearchPage() {
  const { session } = await requireWorkspaceSession();

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const [access] = await tx
      .select()
      .from(recruiterAccess)
      .where(eq(recruiterAccess.userId, session.userId))
      .limit(1);

    if (!access || access.status !== "Approved") {
      return {
        accessStatus: access?.status ?? "Pending",
        allowedDrives: [] as AllowedDriveOption[],
      };
    }

    const allowedDrives = access.allowedDriveIds.length
      ? await tx
          .select({
            driveId: drives.id,
            companyName: companies.name,
            roleTitle: roles.title,
            packageRange: roles.packageRange,
            minCgpa: roles.minCgpa,
            maxBacklogs: roles.maxBacklogs,
            stage: drives.stage,
          })
          .from(drives)
          .innerJoin(companies, eq(drives.companyId, companies.id))
          .innerJoin(roles, eq(drives.roleId, roles.id))
          .where(inArray(drives.id, access.allowedDriveIds))
      : [];

    return { accessStatus: access.status, allowedDrives };
  });

  const skillOptions = SKILL_TAXONOMY.map((s) => ({ id: s.id, name: s.name })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  return (
    <RecruiterSearchClient
      accessStatus={data.accessStatus}
      allowedDrives={data.allowedDrives}
      skillOptions={skillOptions}
    />
  );
}
