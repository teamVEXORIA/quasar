import crypto from "node:crypto";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { ProvenaDb } from "@/lib/db/client";
import { evidence, roadmaps, roadmapSteps, studentSkills } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { computeSkillState, type EvidenceInput, type EvidenceStrength, type EvidenceType } from "./engine";
import { buildSkillExplanation } from "./explain";
import { SKILL_BY_ID } from "./taxonomy";

/**
 * Single authorized entry point for changing a student's skill state in the database.
 */
export async function recomputeSkillState(params: {
  tx: ProvenaDb;
  tenantId: string;
  studentId: string;
  skillId: string;
  actorType: "student" | "officer" | "recruiter" | "agent" | "system";
  actorId: string;
  source?: string;
}) {
  const { tx, tenantId, studentId, skillId } = params;
  const skill = SKILL_BY_ID.get(skillId);
  if (!skill) {
    throw new Error(`Unknown skill id: ${skillId}`);
  }

  const [existing] = await tx
    .select()
    .from(studentSkills)
    .where(and(eq(studentSkills.studentId, studentId), eq(studentSkills.skillId, skillId)))
    .limit(1);

  const evidenceRows = await tx
    .select()
    .from(evidence)
    .where(and(eq(evidence.studentId, studentId), eq(evidence.skillId, skillId)));

  const evidenceInputs: EvidenceInput[] = evidenceRows
    .filter((row) => row.type !== "mentor" || row.mentorStatus !== "pending")
    .filter((row) => row.type !== "mentor" || row.mentorStatus !== "declined")
    .map((row) => ({
      id: row.id,
      type: row.type as EvidenceType,
      strength: row.strength as EvidenceStrength,
      baseConfidence: row.baseConfidence,
      capturedAt: new Date(row.capturedAt),
      sourceUrl: row.sourceUrl,
      summary: row.summary,
    }));

  const computed = computeSkillState({ skill, evidence: evidenceInputs });
  const explanation = buildSkillExplanation(skill, computed);

  if (existing) {
    await tx
      .update(studentSkills)
      .set({
        state: computed.state,
        confidence: computed.confidence,
        contributions: computed.contributions,
        explanation,
        verifiedAt: computed.verifiedAt,
        expiresAt: computed.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(studentSkills.id, existing.id));
  } else {
    await tx.insert(studentSkills).values({
      id: crypto.randomUUID(),
      tenantId,
      studentId,
      skillId,
      state: computed.state,
      confidence: computed.confidence,
      contributions: computed.contributions,
      explanation,
      verifiedAt: computed.verifiedAt,
      expiresAt: computed.expiresAt,
      hiddenFromRecruiters: false,
      source: params.source ?? "engine",
    });
  }

  // Auto-complete active roadmap steps for this skill when it becomes Verified
  if (computed.state === "verified") {
    const activeMaps = await tx
      .select({ id: roadmaps.id })
      .from(roadmaps)
      .where(and(eq(roadmaps.studentId, studentId), isNull(roadmaps.supersededBy)));
    if (activeMaps.length > 0) {
      await tx
        .update(roadmapSteps)
        .set({ status: "completed", updatedAt: new Date() })
        .where(
          and(
            inArray(roadmapSteps.roadmapId, activeMaps.map((m) => m.id)),
            eq(roadmapSteps.skillId, skillId),
            ne(roadmapSteps.status, "completed")
          )
        );
    }
  }

  await appendAuditLog({
    tx,
    tenantId,
    actorType: params.actorType,
    actorId: params.actorId,
    action: "skill_state_recomputed",
    subjectType: "student_skill",
    subjectId: `${studentId}:${skillId}`,
    purpose: "profile_building",
    payload: {
      beforeState: existing?.state ?? null,
      afterState: computed.state,
      confidence: computed.confidence,
      contributions: computed.contributions.map((c) => ({
        evidenceId: c.evidenceId,
        type: c.type,
        effectiveConfidence: c.effectiveConfidence,
      })),
    },
  });

  return { ...computed, explanation, beforeState: existing?.state ?? null };
}
