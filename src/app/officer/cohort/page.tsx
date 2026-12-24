import { desc, isNull } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { interventions, studentSkills, students } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import {
  CohortClient,
  type CohortSkillBreakdown,
  type InterventionMetrics,
  type InterventionRow,
} from "./CohortClient";

export const dynamic = "force-dynamic";

export default async function OfficerCohortPage() {
  const { session } = await requireWorkspaceSession();

  const { tiles, totalStudents, interventionRows } = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const active = await tx
        .select({ id: students.id })
        .from(students)
        .where(isNull(students.softDeletedAt));

      const allSkills = await tx
        .select({ skillId: studentSkills.skillId, state: studentSkills.state })
        .from(studentSkills);

      const counts = new Map<
        string,
        { verified: number; partial: number; claimed: number }
      >();
      for (const s of allSkills) {
        const entry = counts.get(s.skillId) ?? { verified: 0, partial: 0, claimed: 0 };
        if (s.state === "verified") {
          entry.verified += 1;
        } else if (s.state === "observed" || s.state === "evidence_linked") {
          entry.partial += 1;
        } else if (s.state === "claimed") {
          entry.claimed += 1;
        }
        counts.set(s.skillId, entry);
      }

      const mapped: CohortSkillBreakdown[] = Array.from(counts.entries())
        .map(([skillId, agg]) => ({
          skillId,
          skillName: SKILL_BY_ID.get(skillId)?.name ?? skillId,
          verifiedCount: agg.verified,
          partialCount: agg.partial,
          claimedCount: agg.claimed,
          totalStudents: active.length,
        }))
        .sort(
          (a, b) =>
            b.verifiedCount - a.verifiedCount ||
            b.partialCount - a.partialCount ||
            a.skillName.localeCompare(b.skillName)
        )
        .slice(0, 16);

      const rawInterventions = await tx
        .select()
        .from(interventions)
        .orderBy(desc(interventions.heldOn));

      const mappedInterventions: InterventionRow[] = rawInterventions.map((r) => {
        const cohortObj = (r.cohort ?? {}) as Record<string, unknown>;
        return {
          id: r.id,
          skillId: r.skillId,
          skillName: SKILL_BY_ID.get(r.skillId)?.name ?? r.skillId,
          title: r.title,
          branch: typeof cohortObj.branch === "string" ? cohortObj.branch : "All",
          heldOnIso: new Date(r.heldOn).toISOString(),
          before: (r.before ?? {}) as InterventionMetrics,
          after: (r.after ?? null) as InterventionMetrics | null,
        };
      });

      return {
        tiles: mapped,
        totalStudents: active.length,
        interventionRows: mappedInterventions,
      };
    }
  );

  return (
    <CohortClient
      tiles={tiles}
      totalStudents={totalStudents}
      initialInterventions={interventionRows}
    />
  );
}
