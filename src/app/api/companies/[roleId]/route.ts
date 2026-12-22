import { NextResponse } from "next/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import {
  companies,
  drives,
  eligibilityDecisions,
  roadmaps,
  roadmapSteps,
  roleSkills,
  roles,
  studentSkills,
} from "@/lib/db/schema";
import { computeRoleGap, type SkillImportance, type SkillLevel } from "@/lib/match/gap";
import type { SkillState } from "@/lib/proof/engine";

export async function GET(
  _req: Request,
  context: { params: Promise<{ roleId: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { roleId } = await context.params;

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const [roleRow] = await tx
      .select({
        roleId: roles.id,
        title: roles.title,
        jdText: roles.jdText,
        packageRange: roles.packageRange,
        minCgpa: roles.minCgpa,
        maxBacklogs: roles.maxBacklogs,
        companyId: companies.id,
        companyName: companies.name,
        contactName: companies.contactName,
        contactEmail: companies.contactEmail,
        notes: companies.notes,
      })
      .from(roles)
      .innerJoin(companies, eq(roles.companyId, companies.id))
      .where(eq(roles.id, roleId))
      .limit(1);

    if (!roleRow) return null;

    const [driveRow] = await tx
      .select()
      .from(drives)
      .where(eq(drives.roleId, roleId))
      .orderBy(asc(drives.windowStart))
      .limit(1);

    const reqRows = await tx.select().from(roleSkills).where(eq(roleSkills.roleId, roleId));
    const requirements = reqRows.map((rs) => ({
      skillId: rs.skillId,
      importance: rs.importance as SkillImportance,
      level: rs.level as SkillLevel,
    }));

    const mySkills = session.studentId
      ? await tx
          .select({
            skillId: studentSkills.skillId,
            state: studentSkills.state,
            confidence: studentSkills.confidence,
            expiresAt: studentSkills.expiresAt,
          })
          .from(studentSkills)
          .where(eq(studentSkills.studentId, session.studentId))
      : [];

    const gap = computeRoleGap({
      requirements,
      studentSkills: mySkills.map((s) => ({
        skillId: s.skillId,
        state: s.state as SkillState,
        confidence: s.confidence,
        expiresAt: s.expiresAt,
      })),
    });

    let eligibility = null;
    let activeRoadmap: {
      id: string;
      createdAt: Date;
      steps: Array<typeof roadmapSteps.$inferSelect>;
    } | null = null;

    if (session.studentId) {
      if (driveRow) {
        const [dec] = await tx
          .select()
          .from(eligibilityDecisions)
          .where(
            and(
              eq(eligibilityDecisions.driveId, driveRow.id),
              eq(eligibilityDecisions.studentId, session.studentId)
            )
          )
          .limit(1);
        eligibility = dec ?? null;
      }

      const [roadmapRow] = await tx
        .select()
        .from(roadmaps)
        .where(
          and(
            eq(roadmaps.studentId, session.studentId),
            eq(roadmaps.roleId, roleId),
            isNull(roadmaps.supersededBy)
          )
        )
        .limit(1);

      if (roadmapRow) {
        const steps = await tx
          .select()
          .from(roadmapSteps)
          .where(eq(roadmapSteps.roadmapId, roadmapRow.id))
          .orderBy(asc(roadmapSteps.stepOrder));
        activeRoadmap = {
          id: roadmapRow.id,
          createdAt: roadmapRow.createdAt,
          steps,
        };
      }
    }

    return {
      role: roleRow,
      drive: driveRow ?? null,
      gap,
      eligibility,
      activeRoadmap,
    };
  });

  if (!data) {
    return NextResponse.json({ error: "Role not found" }, { status: 404 });
  }

  return NextResponse.json(data);
}
