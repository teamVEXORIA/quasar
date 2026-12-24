import { eq, isNull } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { studentSkills, students } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { TerrainMosaic, type TerrainTile } from "@/components/TerrainMosaic";

export const dynamic = "force-dynamic";

export default async function OfficerCohortPage() {
  const { session } = await requireWorkspaceSession();

  const { tiles, totalStudents } = await withTenant(session.tenantId, session.role, async (tx) => {
    const active = await tx.select({ id: students.id }).from(students).where(isNull(students.softDeletedAt));
    const verified = await tx
      .select({ skillId: studentSkills.skillId })
      .from(studentSkills)
      .where(eq(studentSkills.state, "verified"));

    const counts = new Map<string, number>();
    for (const v of verified) {
      counts.set(v.skillId, (counts.get(v.skillId) ?? 0) + 1);
    }

    const mapped: TerrainTile[] = Array.from(counts.entries())
      .map(([skillId, verifiedCount]) => ({
        skillId,
        skillName: SKILL_BY_ID.get(skillId)?.name ?? skillId,
        verifiedCount,
        totalStudents: active.length,
      }))
      .sort((a, b) => b.verifiedCount - a.verifiedCount)
      .slice(0, 12);

    return { tiles: mapped, totalStudents: active.length };
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
          Live Cohort Skill Coverage · {totalStudents} Active Students
        </p>
        <h1 className="page-title mt-1">Cohort Overview</h1>
      </div>

      <section className="studio-desk p-6 sm:p-8 space-y-4">
        <h2 className="section-heading">Verified Skill Coverage Mosaic</h2>
        {tiles.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">No verified skills recorded yet for this cohort.</p>
        ) : (
          <TerrainMosaic tiles={tiles} />
        )}
      </section>
    </div>
  );
}
