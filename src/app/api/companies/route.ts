import { NextResponse } from "next/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import {
  companies,
  drives,
  eligibilityDecisions,
  roadmaps,
  roleSkills,
  roles,
  studentSkills,
} from "@/lib/db/schema";
import { rankRolesByFit, type SkillImportance, type SkillLevel } from "@/lib/match/gap";
import type { SkillState } from "@/lib/proof/engine";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const driveRows = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        mode: drives.mode,
        windowStart: drives.windowStart,
        windowEnd: drives.windowEnd,
        companyId: companies.id,
        companyName: companies.name,
        roleId: roles.id,
        title: roles.title,
        packageRange: roles.packageRange,
        minCgpa: roles.minCgpa,
        maxBacklogs: roles.maxBacklogs,
        jdText: roles.jdText,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .orderBy(asc(drives.windowStart));

    const allRoleSkills = await tx.select().from(roleSkills);
    const reqsByRole = new Map<string, Array<{ skillId: string; importance: SkillImportance; level: SkillLevel }>>();
    for (const rs of allRoleSkills) {
      const list = reqsByRole.get(rs.roleId) ?? [];
      list.push({
        skillId: rs.skillId,
        importance: rs.importance as SkillImportance,
        level: rs.level as SkillLevel,
      });
      reqsByRole.set(rs.roleId, list);
    }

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

    const decisionByDrive = new Map<
      string,
      { eligible: boolean; ruleVersion: number; failed: string[]; passed: string[]; status: string }
    >();
    const activeRoadmapByRole = new Set<string>();

    if (session.studentId) {
      const decisions = await tx
        .select()
        .from(eligibilityDecisions)
        .where(eq(eligibilityDecisions.studentId, session.studentId));
      for (const d of decisions) {
        decisionByDrive.set(d.driveId, {
          eligible: d.eligible,
          ruleVersion: d.ruleVersion,
          failed: d.failed,
          passed: d.passed,
          status: d.status,
        });
      }

      const activeMaps = await tx
        .select({ roleId: roadmaps.roleId })
        .from(roadmaps)
        .where(and(eq(roadmaps.studentId, session.studentId), isNull(roadmaps.supersededBy)));
      for (const m of activeMaps) {
        activeRoadmapByRole.add(m.roleId);
      }
    }

    const studentSnapshots = mySkills.map((s) => ({
      skillId: s.skillId,
      state: s.state as SkillState,
      confidence: s.confidence,
      expiresAt: s.expiresAt,
    }));

    const fitInputs = driveRows.map((row) => ({
      ...row,
      requirements: reqsByRole.get(row.roleId) ?? [],
    }));

    const ranked = rankRolesByFit(fitInputs, studentSnapshots);

    return ranked.map(({ role, gap }) => ({
      driveId: role.driveId,
      roleId: role.roleId,
      companyId: role.companyId,
      companyName: role.companyName,
      title: role.title,
      stage: role.stage,
      mode: role.mode,
      packageRange: role.packageRange,
      minCgpa: role.minCgpa,
      maxBacklogs: role.maxBacklogs,
      windowStart: role.windowStart,
      windowEnd: role.windowEnd,
      matchScore: gap.matchScore,
      verifiedCount: gap.verifiedCount,
      partialCount: gap.partialCount,
      missingCount: gap.missingCount,
      totalRequired: gap.totalRequired,
      mustMet: gap.mustMet,
      mustTotal: gap.mustTotal,
      ribbonSegments: gap.ribbonSegments,
      eligibility: decisionByDrive.get(role.driveId) ?? null,
      hasActiveRoadmap: activeRoadmapByRole.has(role.roleId),
    }));
  });

  return NextResponse.json({ companies: data });
}
