import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { consents, evidence, studentSkills, students } from "@/lib/db/schema";
import { syncGitHubProfile } from "@/lib/adapters/github";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { BRAND } from "@/lib/config/brand";
import { appendAuditLog } from "@/lib/audit/logger";

const SyncSchema = z.object({
  username: z.string().min(1),
  previewOnly: z.boolean().optional(),
});

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = SyncSchema.parse(await req.json());
    const gh = await syncGitHubProfile(body.username);

    if (gh.status !== "accessible") {
      const httpStatus =
        gh.status === "invalid_input"
          ? 400
          : gh.status === "not_found"
            ? 404
            : gh.status === "rate_limited"
              ? 429
              : 502;
      return NextResponse.json(
        {
          ok: false,
          status: gh.status,
          error: gh.note ?? "Could not access this GitHub profile.",
          username: gh.username,
          rateLimitRemaining: gh.rateLimitRemaining,
        },
        { status: httpStatus }
      );
    }

    if (body.previewOnly) {
      return NextResponse.json({
        preview: true,
        status: gh.status,
        username: gh.username,
        profileUrl: gh.profileUrl,
        usedFixture: gh.usedFixture,
        note: gh.note,
        publicRepos: gh.publicRepos,
        reposFound: gh.reposFound,
        languagesDetected: gh.languagesDetected,
        frameworksDetected: gh.frameworksDetected,
        rateLimitRemaining: gh.rateLimitRemaining,
        willRead: [
          "Public repository names and non-fork languages",
          "Commit activity dates over the last 12 months",
          "Manifest and config file names (package.json, requirements.txt, Dockerfile)",
        ],
      });
    }

    const changes = await withTenant(session.tenantId, session.role, async (tx) => {
      const studentId = session.studentId!;
      const now = new Date();

      await tx
        .update(students)
        .set({ githubUsername: gh.username, updatedAt: now })
        .where(eq(students.id, studentId));

      // Ensure github_reading consent is recorded when student explicitly runs Sync
      const [existingConsent] = await tx
        .select()
        .from(consents)
        .where(and(eq(consents.studentId, studentId), eq(consents.purpose, "github_reading")))
        .limit(1);

      if (!existingConsent) {
        await tx.insert(consents).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId,
          purpose: "github_reading",
          grantedAt: now,
          noticeVersion: BRAND.noticeVersion,
        });
      } else if (existingConsent.revokedAt) {
        await tx
          .update(consents)
          .set({ grantedAt: now, revokedAt: null, updatedAt: now })
          .where(eq(consents.id, existingConsent.id));
      }

      // Snapshot previous auto-synced github skills so removed ones also get recomputed
      const prevGhEvidence = await tx
        .select({ skillId: evidence.skillId })
        .from(evidence)
        .where(and(eq(evidence.studentId, studentId), eq(evidence.type, "github")));
      const prevGhSkillIds = new Set(prevGhEvidence.map((row) => row.skillId));

      // Replace previous auto-synced github evidence for clean re-sync
      await tx
        .delete(evidence)
        .where(and(eq(evidence.studentId, studentId), eq(evidence.type, "github")));

      const newGhSkillIds = new Set<string>();
      const skillChanges: Array<{
        skillId: string;
        skillName: string;
        beforeState: string;
        afterState: string;
        confidence: number;
      }> = [];

      for (const sig of gh.signals) {
        const skill = SKILL_BY_ID.get(sig.skillId);
        if (!skill) continue;
        newGhSkillIds.add(sig.skillId);

        const [prev] = await tx
          .select()
          .from(studentSkills)
          .where(and(eq(studentSkills.studentId, studentId), eq(studentSkills.skillId, sig.skillId)))
          .limit(1);

        const capturedAt = new Date(now.getTime() - sig.latestCommitDays * 86400000);
        await tx.insert(evidence).values({
          id: crypto.randomUUID(),
          tenantId: session.tenantId,
          studentId,
          skillId: sig.skillId,
          type: "github",
          sourceUrl: sig.sourceUrl,
          capturedAt,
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
          source: "github",
        });

        skillChanges.push({
          skillId: sig.skillId,
          skillName: skill.name,
          beforeState: prev?.state ?? "missing",
          afterState: updated.state,
          confidence: updated.confidence,
        });
      }

      // Recompute any skills that previously had GitHub evidence but are no longer present
      for (const removedSkillId of prevGhSkillIds) {
        if (newGhSkillIds.has(removedSkillId)) continue;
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
          source: "github",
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
        action: "github_evidence_synced",
        subjectType: "student",
        subjectId: studentId,
        purpose: "github_reading",
        payload: { username: gh.username, reposFound: gh.reposFound, usedFixture: gh.usedFixture },
      });

      return skillChanges;
    });

    return NextResponse.json({
      ok: true,
      username: gh.username,
      usedFixture: gh.usedFixture,
      note: gh.note,
      reposFound: gh.reposFound,
      languagesDetected: gh.languagesDetected,
      frameworksDetected: gh.frameworksDetected,
      rateLimitRemaining: gh.rateLimitRemaining,
      changes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "GitHub sync failed" },
      { status: 400 }
    );
  }
}
