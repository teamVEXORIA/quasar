import { eq, inArray } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { companies, drives, recruiterAccess, roleSkills, roles } from "@/lib/db/schema";
import { SKILL_BY_ID, SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import { RequirementsClient, type RequirementDriveItem } from "./RequirementsClient";

export const dynamic = "force-dynamic";

export default async function RecruiterRequirementPage() {
  const { session } = await requireWorkspaceSession();

  const items: RequirementDriveItem[] = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.allowedDriveIds.length === 0) return [];

      const driveRows = await tx
        .select({
          driveId: drives.id,
          stage: drives.stage,
          mode: drives.mode,
          companyName: companies.name,
          contactName: companies.contactName,
          contactEmail: companies.contactEmail,
          companyNotes: companies.notes,
          roleId: roles.id,
          title: roles.title,
          jdText: roles.jdText,
          packageRange: roles.packageRange,
          minCgpa: roles.minCgpa,
          maxBacklogs: roles.maxBacklogs,
        })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .where(inArray(drives.id, access.allowedDriveIds));

      const allSkills = await tx.select().from(roleSkills);

      return driveRows.map((d) => ({
        ...d,
        mode:
          d.mode === "Online" || d.mode === "Hybrid" ? d.mode : "On-campus",
        skills: allSkills
          .filter((s) => s.roleId === d.roleId)
          .map((s) => ({
            id: s.skillId,
            name: SKILL_BY_ID.get(s.skillId)?.name ?? s.skillId,
            importance:
              s.importance === "must" || s.importance === "nice"
                ? s.importance
                : "should",
            level:
              s.level === "basic" || s.level === "strong"
                ? s.level
                : "working",
          })),
      }));
    }
  );

  const skillOptions = SKILL_TAXONOMY.map((s) => ({ id: s.id, name: s.name })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  return <RequirementsClient initialItems={items} skillOptions={skillOptions} />;
}
