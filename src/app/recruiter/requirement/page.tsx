import { eq, inArray } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { companies, drives, recruiterAccess, roleSkills, roles } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { LedgerLine } from "@/components/LedgerLine";

export const dynamic = "force-dynamic";

export default async function RecruiterRequirementPage() {
  const { session } = await requireWorkspaceSession();

  const items = await withTenant(session.tenantId, session.role, async (tx) => {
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
      skills: allSkills
        .filter((s) => s.roleId === d.roleId)
        .map((s) => ({
          id: s.skillId,
          name: SKILL_BY_ID.get(s.skillId)?.name ?? s.skillId,
          importance: s.importance,
        })),
    }));
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
          Assigned Campus Drives
        </p>
        <h1 className="page-title mt-1">Role Requirements</h1>
      </div>

      {items.length === 0 ? (
        <div className="studio-desk p-8 text-[15px] text-[#5C6860]">
          No drives are currently assigned to your recruiter account.
        </div>
      ) : (
        items.map((d) => (
          <article key={d.driveId} className="studio-desk p-6 sm:p-7 space-y-5">
            <div>
              <p className="font-mono-proof text-[14px] text-[#1E4D3B] font-semibold">
                {d.companyName} · {d.packageRange} · {d.stage}
              </p>
              <h2 className="text-[24px] font-extrabold text-[#15201A] mt-1">{d.title}</h2>
            </div>

            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-5 text-[15px] text-[#15201A] leading-relaxed">
              {d.jdText}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <LedgerLine label="Min CGPA" value={d.minCgpa.toFixed(1)} />
                <LedgerLine label="Max backlogs" value={String(d.maxBacklogs)} />
                <LedgerLine label="Drive mode" value={d.mode} />
              </div>

              <div className="flex flex-wrap gap-2 content-start">
                {d.skills.map((s) => (
                  <span
                    key={s.id}
                    className="px-3 py-1 rounded-full bg-white border border-[#DDE1EC] text-[14px] font-semibold text-[#15201A]"
                  >
                    {s.name} · {s.importance}
                  </span>
                ))}
              </div>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
