import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { consents, evidence, studentSkills, students } from "@/lib/db/schema";
import { syncLeetCodeProfile } from "@/lib/adapters/leetcode";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { BRAND } from "@/lib/config/brand";
import { appendAuditLog } from "@/lib/audit/logger";

const LeetCodeSchema = z.object({
  username: z.string().min(1),
});

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = LeetCodeSchema.parse(await req.json());
    const lc = await syncLeetCodeProfile(body.username);

    if (lc.status !== "accessible") {
      const httpStatus =
        lc.status === "invalid_input"
          ? 400
          : lc.status === "not_found"
            ? 404
            : lc.status === "rate_limited"
              ? 429
              : 502;
      return NextResponse.json(
        {
          ok: false,
          status: lc.status,
          error: lc.note ?? "Could not access this LeetCode profile.",
          username: lc.username,
        },
        { status: httpStatus }
      );
    }

    const changes = await withTenant(session.tenantId, session.role, async (tx) => {
      const studentId = session.studentId!;
      const now = new Date();

      await tx
        .update(students)
        .set({ leetcodeUsername: lc.username, updatedAt: now })
        .where(eq(students.id, studentId));

      // Ensure leetcode_reading consent is recorded when student explicitly runs Sync
      const [existingConsent] = await tx
        .select()
        .from(consents)
        .where(and(eq(consents.studentId, studentId), eq(consents.purpose, "leetcode_reading")))
        .limit(1);

      if (!existingConsent) {
        await tx.insert(consents).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId,
          purpose: "leetcode_reading",
          grantedAt: now,
          noticeVersion: BRAND.noticeVersion,
        });
      } else if (existingConsent.revokedAt) {
        await tx
          .update(consents)
          .set({ grantedAt: now, revokedAt: null, updatedAt: now })
          .where(eq(consents.id, existingConsent.id));
      }

      // Snapshot previous auto-synced leetcode skills so removed ones also get recomputed
      const prevLcEvidence = await tx
        .select({ skillId: evidence.skillId })
        .from(evidence)
        .where(and(eq(evidence.studentId, studentId), eq(evidence.type, "leetcode")));
      const prevLcSkillIds = new Set(prevLcEvidence.map((row) => row.skillId));

      await tx
        .delete(evidence)
        .where(and(eq(evidence.studentId, studentId), eq(evidence.type, "leetcode")));

      const newLcSkillIds = new Set<string>();
      const skillChanges: Array<{
        skillId: string;
        skillName: string;
        beforeState: string;
        afterState: string;
        confidence: number;
      }> = [];

      for (const sig of lc.signals) {
        const skill = SKILL_BY_ID.get(sig.skillId);
        if (!skill) continue;
        newLcSkillIds.add(sig.skillId);

        const [prev] = await tx
          .select()
          .from(studentSkills)
          .where(and(eq(studentSkills.studentId, studentId), eq(studentSkills.skillId, sig.skillId)))
          .limit(1);

        await tx.insert(evidence).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId,
          skillId: sig.skillId,
          type: "leetcode",
          sourceUrl: `https://leetcode.com/u/${lc.username}/`,
          capturedAt: now,
          strength: sig.strength,
          baseConfidence: sig.baseConfidence,
          summary: sig.summary,
        });

        const updated = await recomputeSkillState({
          tx,
          tenantId: session.tenantId,
          studentId,
          skillId: sig.skillId,
          actorType: "agent",
          actorId: "ingestion-agent",
          source: "leetcode",
        });

        skillChanges.push({
          skillId: sig.skillId,
          skillName: skill.name,
          beforeState: prev?.state ?? "missing",
          afterState: updated.state,
          confidence: updated.confidence,
        });
      }

      // Recompute any skills that previously had LeetCode evidence but are no longer present
      for (const removedSkillId of prevLcSkillIds) {
        if (newLcSkillIds.has(removedSkillId)) continue;
        const skill = SKILL_BY_ID.get(removedSkillId);
        if (!skill) continue;

        const [prev] = await tx
          .select()
          .from(studentSkills)
          .where(and(eq(studentSkills.studentId, studentId), eq(studentSkills.skillId, removedSkillId)))
          .limit(1);

        const updated = await recomputeSkillState({
          tx,
          tenantId: session.tenantId,
          studentId,
          skillId: removedSkillId,
          actorType: "agent",
          actorId: "ingestion-agent",
          source: "leetcode",
        });

        skillChanges.push({
          skillId: removedSkillId,
          skillName: skill.name,
          beforeState: prev?.state ?? "missing",
          afterState: updated.state,
          confidence: updated.confidence,
        });
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "leetcode_evidence_synced",
        subjectType: "student",
        subjectId: studentId,
        purpose: "leetcode_reading",
        payload: { username: lc.username, totalSolved: lc.totalSolved, usedFixture: lc.usedFixture },
      });

      return skillChanges;
    });

    return NextResponse.json({
      ok: true,
      ...lc,
      changes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "LeetCode sync failed" },
      { status: 400 }
    );
  }
}
