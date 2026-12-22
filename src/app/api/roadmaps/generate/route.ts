import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { drives, roadmaps, roadmapSteps, roleSkills, roles, studentSkills } from "@/lib/db/schema";
import { computeRoleGap, type SkillImportance, type SkillLevel } from "@/lib/match/gap";
import { generateDatedRoadmap } from "@/lib/match/roadmap";
import type { SkillState } from "@/lib/proof/engine";
import { appendAuditLog } from "@/lib/audit/logger";

const GenerateSchema = z.object({
  roleId: z.string().uuid(),
});

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = GenerateSchema.parse(await req.json());
    const studentId = session.studentId;
    const now = new Date();

    const result = await withTenant(session.tenantId, session.role, async (tx) => {
      const [roleRow] = await tx.select().from(roles).where(eq(roles.id, body.roleId)).limit(1);
      if (!roleRow) {
        return { errorStatus: 404 as const, errorMessage: "Role not found." };
      }

      const [driveRow] = await tx
        .select()
        .from(drives)
        .where(eq(drives.roleId, body.roleId))
        .orderBy(asc(drives.windowStart))
        .limit(1);

      const reqRows = await tx.select().from(roleSkills).where(eq(roleSkills.roleId, body.roleId));
      const mySkills = await tx
        .select({
          skillId: studentSkills.skillId,
          state: studentSkills.state,
          confidence: studentSkills.confidence,
          expiresAt: studentSkills.expiresAt,
        })
        .from(studentSkills)
        .where(eq(studentSkills.studentId, studentId));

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

      const targetDate = driveRow
        ? new Date(driveRow.windowStart)
        : new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

      const generatedSteps = generateDatedRoadmap({
        gap,
        targetDate,
        asOf: now,
      });

      const newRoadmapId = crypto.randomUUID();

      // Supersede any existing active roadmap for this student + role
      const existingActive = await tx
        .select({ id: roadmaps.id })
        .from(roadmaps)
        .where(
          and(
            eq(roadmaps.studentId, studentId),
            eq(roadmaps.roleId, body.roleId),
            isNull(roadmaps.supersededBy)
          )
        );

      await tx.insert(roadmaps).values({
        id: newRoadmapId,
        tenantId: session.tenantId,
        studentId,
        roleId: body.roleId,
        supersededBy: null,
      });

      for (const oldMap of existingActive) {
        await tx
          .update(roadmaps)
          .set({ supersededBy: newRoadmapId, updatedAt: now })
          .where(eq(roadmaps.id, oldMap.id));
      }

      const persistedSteps = [];
      for (const step of generatedSteps) {
        const stepId = crypto.randomUUID();
        const row = {
          id: stepId,
          tenantId: session.tenantId,
          roadmapId: newRoadmapId,
          stepOrder: step.stepOrder,
          kind: step.kind,
          skillId: step.skillId,
          title: step.title,
          producesProof: step.producesProof,
          hours: step.hours,
          dueOn: step.dueOn,
          status: "pending",
          resource: step.resource,
        };
        await tx.insert(roadmapSteps).values(row);
        persistedSteps.push(row);
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "roadmap_generated",
        subjectType: "roadmap",
        subjectId: newRoadmapId,
        purpose: "profile_building",
        payload: {
          roleId: body.roleId,
          stepCount: persistedSteps.length,
          supersededCount: existingActive.length,
          matchScore: gap.matchScore,
        },
      });

      return {
        roadmap: {
          id: newRoadmapId,
          roleId: body.roleId,
          createdAt: now,
          steps: persistedSteps,
        },
        gap,
      };
    });

    if ("errorStatus" in result) {
      return NextResponse.json({ error: result.errorMessage }, { status: result.errorStatus });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not generate roadmap" },
      { status: 400 }
    );
  }
}
