import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  applications,
  approvals,
  companies,
  drives,
  recruiterAccess,
  roleSkills,
  roles,
  studentSkills,
  students,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";
import { computeFairnessCheck } from "@/lib/intelligence/fairness";

const AutoShortlistSchema = z.object({
  driveId: z.string().uuid(),
  topN: z.number().int().min(1).max(25).default(5),
});

const IMPORTANCE_WEIGHT = { must: 3, should: 2, nice: 1 } as const;

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = AutoShortlistSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.status !== "Approved" || !access.allowedDriveIds.includes(body.driveId)) {
        return { errorStatus: 403 as const, errorMessage: "Access denied for this drive." };
      }

      const [driveInfo] = await tx
        .select({
          driveId: drives.id,
          roleId: drives.roleId,
          companyName: companies.name,
          roleTitle: roles.title,
          minCgpa: roles.minCgpa,
          maxBacklogs: roles.maxBacklogs,
        })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .where(eq(drives.id, body.driveId))
        .limit(1);

      if (!driveInfo) {
        return { errorStatus: 404 as const, errorMessage: "Drive not found." };
      }

      const reqSkills = await tx
        .select()
        .from(roleSkills)
        .where(eq(roleSkills.roleId, driveInfo.roleId));

      const totalWeight = reqSkills.reduce(
        (sum, rs) =>
          sum + (IMPORTANCE_WEIGHT[rs.importance as keyof typeof IMPORTANCE_WEIGHT] ?? 2),
        0
      );

      const consented = await tx
        .select({
          id: students.id,
          branch: students.branch,
          cgpa: students.cgpa,
          activeBacklogs: students.activeBacklogs,
        })
        .from(students)
        .where(and(eq(students.shareWithRecruiters, true), isNull(students.softDeletedAt)));

      const verifiedRows = await tx
        .select({
          studentId: studentSkills.studentId,
          skillId: studentSkills.skillId,
        })
        .from(studentSkills)
        .where(
          and(
            eq(studentSkills.state, "verified"),
            eq(studentSkills.hiddenFromRecruiters, false)
          )
        );

      const byStudent = new Map<string, Set<string>>();
      for (const v of verifiedRows) {
        const set = byStudent.get(v.studentId) ?? new Set<string>();
        set.add(v.skillId);
        byStudent.set(v.studentId, set);
      }

      const existingApps = await tx
        .select({ studentId: applications.studentId, stage: applications.stage })
        .from(applications)
        .where(eq(applications.driveId, driveInfo.driveId));
      const alreadyQueued = new Set(
        existingApps
          .filter((a) =>
            ["shortlisted_proposed", "shortlisted", "interviewed", "offered"].includes(a.stage)
          )
          .map((a) => a.studentId)
      );

      const ranked = consented
        .map((s) => {
          const verifiedIds = byStudent.get(s.id) ?? new Set<string>();
          let earned = 0;
          for (const rs of reqSkills) {
            if (verifiedIds.has(rs.skillId)) {
              earned += IMPORTANCE_WEIGHT[rs.importance as keyof typeof IMPORTANCE_WEIGHT] ?? 2;
            }
          }
          const score =
            reqSkills.length > 0 && totalWeight > 0
              ? Math.round((earned / totalWeight) * 100)
              : Math.min(100, verifiedIds.size * 16 + Math.round((s.cgpa / 10) * 20));
          const eligible =
            s.cgpa >= driveInfo.minCgpa && s.activeBacklogs <= driveInfo.maxBacklogs;
          return { ...s, score, eligible };
        })
        .filter((s) => s.eligible && !alreadyQueued.has(s.id))
        .sort((a, b) => b.score - a.score || b.cgpa - a.cgpa);

      const picks = ranked.slice(0, body.topN);
      if (picks.length === 0) {
        return {
          approvalId: null,
          proposedCount: 0,
          fairnessFlagged: false,
          message: "All eligible top candidates are already shortlisted or pending officer review.",
        };
      }

      const pickIds = picks.map((p) => p.id);
      for (const studentId of pickIds) {
        const [existing] = await tx
          .select({ id: applications.id })
          .from(applications)
          .where(and(eq(applications.driveId, driveInfo.driveId), eq(applications.studentId, studentId)))
          .limit(1);

        if (existing) {
          await tx
            .update(applications)
            .set({ stage: "shortlisted_proposed", updatedAt: now })
            .where(eq(applications.id, existing.id));
        } else {
          await tx.insert(applications).values({
            id: crypto.randomUUID(),
            tenantId: session.tenantId,
            driveId: driveInfo.driveId,
            studentId,
            stage: "shortlisted_proposed",
          });
        }
      }

      const fairness = computeFairnessCheck({
        groupKind: "branch",
        records: ranked.map((r) => ({
          group: r.branch,
          passed: pickIds.includes(r.id),
        })),
      });

      const actionId = crypto.randomUUID();
      const approvalId = crypto.randomUUID();

      await tx.insert(agentActions).values({
        id: actionId,
        tenantId: session.tenantId,
        agent: "shortlist-agent",
        trigger: `recruiter:${session.userId}`,
        startedAt: now,
        finishedAt: now,
        inputSummary: {
          driveId: driveInfo.driveId,
          roleTitle: driveInfo.roleTitle,
          eligiblePool: ranked.length,
          requestedTopN: body.topN,
        },
        output: {
          proposedCount: pickIds.length,
          avgMatchScore: Math.round(
            picks.reduce((s, p) => s + p.score, 0) / Math.max(1, picks.length)
          ),
          fairnessFlagged: fairness.flagged,
        },
        riskClass: "needs_approval",
        status: "proposed",
      });

      await tx.insert(approvals).values({
        id: approvalId,
        tenantId: session.tenantId,
        agentActionId: actionId,
        kind: "shortlist",
        title: `Auto-shortlist for ${driveInfo.companyName} — ${pickIds.length} top candidate(s)`,
        proposal: {
          driveId: driveInfo.driveId,
          studentIds: pickIds,
          candidateCount: pickIds.length,
          mode: "automated_agent",
        },
        evidence: {
          avgMatchScore: `${Math.round(
            picks.reduce((s, p) => s + p.score, 0) / Math.max(1, picks.length)
          )}%`,
          fairnessCheck: fairness.flagged ? "Flagged for officer review" : "Pass (4/5ths)",
          consentChecked: true,
        },
        status: "proposed",
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "agent",
        actorId: "shortlist-agent",
        action: "auto_shortlist_proposed",
        subjectType: "drive",
        subjectId: driveInfo.driveId,
        purpose: "recruiter_sharing",
        payload: {
          approvalId,
          proposedCount: pickIds.length,
          fairnessFlagged: fairness.flagged,
        },
      });

      return {
        approvalId,
        proposedCount: pickIds.length,
        fairnessFlagged: fairness.flagged,
        avgMatchScore: Math.round(
          picks.reduce((s, p) => s + p.score, 0) / Math.max(1, picks.length)
        ),
        message: `Agent matched and queued ${pickIds.length} top candidate(s) for T&P Officer verification.`,
      };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Automated shortlist failed." },
      { status: 400 }
    );
  }
}
