import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { consents, evidence, studentSkills, students } from "@/lib/db/schema";
import { evaluateGitHubClaim, syncGitHubProfile } from "@/lib/adapters/github";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { BRAND } from "@/lib/config/brand";
import { appendAuditLog } from "@/lib/audit/logger";

const SyncSchema = z.object({
  username: z.string().min(1),
  previewOnly: z.boolean().optional(),
  targetSkillId: z.string().optional(),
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
          mode: gh.mode,
          error: gh.note ?? "Could not access this GitHub profile or repository.",
          username: gh.username,
          repoFullName: gh.repoFullName,
          rateLimitRemaining: gh.rateLimitRemaining,
        },
        { status: httpStatus }
      );
    }

    const targetSkillId = body.targetSkillId?.trim() || "";
    const claimCheck = targetSkillId ? evaluateGitHubClaim(gh, targetSkillId) : null;

    if (body.previewOnly) {
      return NextResponse.json({
        preview: true,
        status: gh.status,
        mode: gh.mode,
        username: gh.username,
        repoFullName: gh.repoFullName,
        profileUrl: gh.profileUrl,
        usedFixture: gh.usedFixture,
        note: gh.note,
        publicRepos: gh.publicRepos,
        reposFound: gh.reposFound,
        commits12m: gh.commits12m,
        languagesDetected: gh.languagesDetected,
        languageBreakdown: gh.languageBreakdown,
        frameworksDetected: gh.frameworksDetected,
        rateLimitRemaining: gh.rateLimitRemaining,
        claimCheck,
        willRead:
          gh.mode === "repo"
            ? [
                `Exact language byte breakdown for ${gh.repoFullName}`,
                "Recent commits in the last 12 months",
                "Manifest & project structure files (pom.xml, package.json, requirements.txt, Dockerfile)",
              ]
            : [
                "Public repository names and non-fork languages",
                "Commit activity dates over the last 12 months",
                "Manifest and config file names (package.json, requirements.txt, Dockerfile)",
              ],
      });
    }

    const changes = await withTenant(session.tenantId, session.role, async (tx) => {
      const studentId = session.studentId!;
      const now = new Date();

      if (claimCheck?.verdict !== "rejected") {
        await tx
          .update(students)
          .set({ githubUsername: gh.username, updatedAt: now })
          .where(eq(students.id, studentId));
      }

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

      const prevGhRows = await tx
        .select({
          id: evidence.id,
          skillId: evidence.skillId,
          sourceUrl: evidence.sourceUrl,
          summary: evidence.summary,
        })
        .from(evidence)
        .where(and(eq(evidence.studentId, studentId), eq(evidence.type, "github")));

      const prevGhSkillIds = new Set<string>();

      if (gh.mode === "repo" && gh.repoFullName) {
        // When syncing a SPECIFIC repository URL, replace only previous evidence from this exact repo
        // (keeping evidence from other repositories intact).
        const targetRepoLower = gh.repoFullName.toLowerCase();
        const targetUrlLower = gh.profileUrl.toLowerCase();
        const toDeleteIds = prevGhRows
          .filter((row) => {
            const sumRepo =
              typeof row.summary?.repoFullName === "string"
                ? row.summary.repoFullName.toLowerCase()
                : "";
            const url = (row.sourceUrl ?? "").toLowerCase();
            return sumRepo === targetRepoLower || url === targetUrlLower;
          })
          .map((row) => {
            prevGhSkillIds.add(row.skillId);
            return row.id;
          });

        if (toDeleteIds.length > 0) {
          await tx.delete(evidence).where(inArray(evidence.id, toDeleteIds));
        }
      } else {
        // When syncing a full GitHub profile, replace previous profile-level GitHub evidence
        // while keeping explicitly linked individual repository evidence from the same owner?
        // Actually replace all previous github evidence from profile syncs (rows without repoFullName)
        // AND rows belonging to the previous profile so stale repos don't linger.
        const toDeleteIds = prevGhRows.map((row) => {
          prevGhSkillIds.add(row.skillId);
          return row.id;
        });
        if (toDeleteIds.length > 0) {
          await tx.delete(evidence).where(inArray(evidence.id, toDeleteIds));
        }
      }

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

      // Recompute any skills whose replaced GitHub evidence was removed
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
        action:
          claimCheck?.verdict === "rejected"
            ? "github_claim_rejected"
            : "github_evidence_synced",
        subjectType: "student",
        subjectId: studentId,
        purpose: "github_reading",
        payload: {
          mode: gh.mode,
          username: gh.username,
          repoFullName: gh.repoFullName ?? null,
          reposFound: gh.reposFound,
          languagesDetected: gh.languagesDetected,
          targetSkillId: targetSkillId || null,
          claimVerdict: claimCheck?.verdict ?? null,
          usedFixture: gh.usedFixture,
        },
      });

      return skillChanges;
    });

    return NextResponse.json({
      ok: true,
      mode: gh.mode,
      username: gh.username,
      repoFullName: gh.repoFullName,
      profileUrl: gh.profileUrl,
      usedFixture: gh.usedFixture,
      note: gh.note,
      reposFound: gh.reposFound,
      commits12m: gh.commits12m,
      languagesDetected: gh.languagesDetected,
      languageBreakdown: gh.languageBreakdown,
      frameworksDetected: gh.frameworksDetected,
      rateLimitRemaining: gh.rateLimitRemaining,
      claimCheck,
      changes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "GitHub sync failed" },
      { status: 400 }
    );
  }
}
