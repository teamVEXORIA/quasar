import { notFound } from "next/navigation";
import { and, asc, eq, isNull } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  appeals,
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
import { RoleDetailClient, type RoleDetailPayload, type RoadmapStepView } from "./RoleDetailClient";

export const dynamic = "force-dynamic";

export default async function StudentRoleDetailPage({
  params,
}: {
  params: Promise<{ roleId: string }>;
}) {
  const { roleId } = await params;
  const { session } = await requireWorkspaceSession();

  const payload: RoleDetailPayload | null = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const [roleRow] = await tx
        .select({
          roleId: roles.id,
          title: roles.title,
          jdText: roles.jdText,
          packageRange: roles.packageRange,
          minCgpa: roles.minCgpa,
          maxBacklogs: roles.maxBacklogs,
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
        requirements: reqRows.map((rs) => ({
          skillId: rs.skillId,
          importance: rs.importance as SkillImportance,
          level: rs.level as SkillLevel,
        })),
        studentSkills: mySkills.map((s) => ({
          skillId: s.skillId,
          state: s.state as SkillState,
          confidence: s.confidence,
          expiresAt: s.expiresAt,
        })),
      });

      let eligibility: RoleDetailPayload["eligibility"] = null;
      let initialRoadmap: RoleDetailPayload["initialRoadmap"] = null;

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
          if (dec && dec.status === "approved") {
            const [existingAppeal] = await tx
              .select()
              .from(appeals)
              .where(
                and(
                  eq(appeals.decisionId, dec.id),
                  eq(appeals.studentId, session.studentId)
                )
              )
              .limit(1);

            eligibility = {
              id: dec.id,
              eligible: dec.eligible,
              ruleVersion: dec.ruleVersion,
              passed: dec.passed,
              failed: dec.failed,
              appeal: existingAppeal
                ? {
                    id: existingAppeal.id,
                    status: existingAppeal.status,
                    message: existingAppeal.message,
                    officerNote: existingAppeal.officerNote,
                  }
                : null,
            };
          }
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
          initialRoadmap = {
            id: roadmapRow.id,
            createdAtIso: new Date(roadmapRow.createdAt).toISOString(),
            steps: steps.map((s) => ({
              id: s.id,
              stepOrder: s.stepOrder,
              kind: s.kind,
              skillId: s.skillId,
              title: s.title,
              producesProof: s.producesProof,
              hours: s.hours,
              dueOnIso: new Date(s.dueOn).toISOString(),
              status: s.status,
              resource: (s.resource ?? {}) as RoadmapStepView["resource"],
            })),
          };
        }
      }

      return {
        role: roleRow,
        drive: driveRow
          ? {
              id: driveRow.id,
              stage: driveRow.stage,
              mode: driveRow.mode,
              windowStartIso: new Date(driveRow.windowStart).toISOString(),
              windowEndIso: new Date(driveRow.windowEnd).toISOString(),
            }
          : null,
        eligibility,
        gap,
        initialRoadmap,
      };
    }
  );

  if (!payload) {
    notFound();
  }

  return <RoleDetailClient data={payload} />;
}
