import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  drives,
  offers,
  recruiterAccess,
  roleSkills,
  roles,
  studentSkills,
  students,
  users,
} from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { computeFairnessCheck } from "@/lib/intelligence/fairness";

const IMPORTANCE_WEIGHT = { must: 3, should: 2, nice: 1 } as const;

export async function GET(req: Request) {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const url = new URL(req.url);
  const driveIdParam = url.searchParams.get("driveId");
  const minCgpaOverride = url.searchParams.get("minCgpa");
  const minCgpa =
    minCgpaOverride !== null && minCgpaOverride !== "" ? Number(minCgpaOverride) || 0 : null;
  const maxBacklogsParam = url.searchParams.get("maxBacklogs");
  const maxBacklogs =
    maxBacklogsParam !== null && maxBacklogsParam !== "" ? Number(maxBacklogsParam) : null;
  const branchParam = url.searchParams.get("branch");
  const skillsParam = url.searchParams.get("skills");
  const filterSkills = skillsParam
    ? skillsParam.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  const res = await withTenant(session.tenantId, session.role, async (tx) => {
    const [access] = await tx
      .select()
      .from(recruiterAccess)
      .where(eq(recruiterAccess.userId, session.userId))
      .limit(1);

    if (!access || access.status !== "Approved") {
      return {
        errorStatus: 403 as const,
        errorMessage: "Your recruiter access is not currently approved.",
      };
    }

    if (driveIdParam && !access.allowedDriveIds.includes(driveIdParam)) {
      return {
        errorStatus: 403 as const,
        errorMessage: "You do not have access to this drive.",
      };
    }

    const allowedDrives = access.allowedDriveIds.length
      ? await tx
          .select({
            driveId: drives.id,
            roleId: drives.roleId,
            companyName: companies.name,
            roleTitle: roles.title,
            stage: drives.stage,
            minCgpa: roles.minCgpa,
            maxBacklogs: roles.maxBacklogs,
            packageRange: roles.packageRange,
          })
          .from(drives)
          .innerJoin(companies, eq(drives.companyId, companies.id))
          .innerJoin(roles, eq(drives.roleId, roles.id))
          .where(inArray(drives.id, access.allowedDriveIds))
      : [];

    const activeDrive = driveIdParam
      ? allowedDrives.find((d) => d.driveId === driveIdParam) ?? null
      : null;

    const reqSkills = activeDrive
      ? await tx
          .select()
          .from(roleSkills)
          .where(eq(roleSkills.roleId, activeDrive.roleId))
      : [];

    // Hard privacy filter: ONLY consented AND non-deleted students.
    // Note: branch is only used internally for aggregate 4/5ths check and academic display; dob/gender/category are NEVER returned.
    const consentedStudents = await tx
      .select({
        id: students.id,
        name: users.name,
        rollNo: students.rollNo,
        branch: students.branch,
        batch: students.batch,
        cgpa: students.cgpa,
        activeBacklogs: students.activeBacklogs,
        targetRole: students.targetRole,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(and(eq(students.shareWithRecruiters, true), isNull(students.softDeletedAt)));

    const verifiedRows = await tx
      .select({
        studentId: studentSkills.studentId,
        skillId: studentSkills.skillId,
        confidence: studentSkills.confidence,
      })
      .from(studentSkills)
      .where(
        and(
          eq(studentSkills.state, "verified"),
          eq(studentSkills.hiddenFromRecruiters, false)
        )
      );

    const skillsByStudent = new Map<
      string,
      Array<{ skillId: string; skillName: string; confidence: number }>
    >();
    for (const v of verifiedRows) {
      const list = skillsByStudent.get(v.studentId) ?? [];
      list.push({
        skillId: v.skillId,
        skillName: SKILL_BY_ID.get(v.skillId)?.name ?? v.skillId,
        confidence: Number(v.confidence.toFixed(2)),
      });
      skillsByStudent.set(v.studentId, list);
    }

    const appStageByStudent = new Map<string, string>();
    let pendingApprovalCount = 0;
    let releasedCount = 0;
    let offeredCount = 0;

    if (activeDrive) {
      const apps = await tx
        .select({
          id: applications.id,
          studentId: applications.studentId,
          stage: applications.stage,
        })
        .from(applications)
        .where(eq(applications.driveId, activeDrive.driveId));

      for (const a of apps) {
        appStageByStudent.set(a.studentId, a.stage);
        if (a.stage === "shortlisted_proposed") pendingApprovalCount += 1;
        if (["shortlisted", "interviewed", "offered"].includes(a.stage)) releasedCount += 1;
      }

      if (apps.length > 0) {
        const offerRows = await tx
          .select({ applicationId: offers.applicationId })
          .from(offers)
          .where(inArray(offers.applicationId, apps.map((a) => a.id)));
        offeredCount = offerRows.length;
      }
    }

    const effectiveMinCgpa = minCgpa ?? activeDrive?.minCgpa ?? 0;
    const effectiveMaxBacklogs = maxBacklogs ?? activeDrive?.maxBacklogs ?? 99;

    const totalWeight = reqSkills.reduce(
      (sum, rs) =>
        sum +
        (IMPORTANCE_WEIGHT[rs.importance as keyof typeof IMPORTANCE_WEIGHT] ?? 2),
      0
    );

    const skillCoverageMap = new Map<string, number>();

    const scoredAll = consentedStudents.map((s) => {
      const verified = (skillsByStudent.get(s.id) ?? []).sort(
        (a, b) => b.confidence - a.confidence
      );
      const verifiedIds = new Set(verified.map((v) => v.skillId));

      let weightedEarned = 0;
      let matchedReqCount = 0;
      const missingMustSkills: string[] = [];

      for (const rs of reqSkills) {
        const w =
          IMPORTANCE_WEIGHT[rs.importance as keyof typeof IMPORTANCE_WEIGHT] ?? 2;
        if (verifiedIds.has(rs.skillId)) {
          weightedEarned += w;
          matchedReqCount += 1;
          skillCoverageMap.set(
            rs.skillId,
            (skillCoverageMap.get(rs.skillId) ?? 0) + 1
          );
        } else if (rs.importance === "must") {
          missingMustSkills.push(SKILL_BY_ID.get(rs.skillId)?.name ?? rs.skillId);
        }
      }

      const matchScore =
        reqSkills.length > 0 && totalWeight > 0
          ? Math.round((weightedEarned / totalWeight) * 100)
          : Math.min(100, verified.length * 16 + Math.round((s.cgpa / 10) * 20));

      const meetsEligibility =
        s.cgpa >= effectiveMinCgpa && s.activeBacklogs <= effectiveMaxBacklogs;

      const stage = appStageByStudent.get(s.id) ?? null;
      const recommended = meetsEligibility && matchScore >= 40 && !stage;

      return {
        id: s.id,
        name: s.name,
        rollNo: s.rollNo,
        branch: s.branch,
        batch: s.batch,
        cgpa: s.cgpa,
        activeBacklogs: s.activeBacklogs,
        verifiedSkills: verified,
        matchedSkillCount:
          filterSkills.length > 0
            ? filterSkills.filter((id) => verifiedIds.has(id)).length
            : matchedReqCount,
        requiredSkillCount: reqSkills.length,
        matchScore,
        meetsEligibility,
        missingMustSkills: missingMustSkills.slice(0, 3),
        recommended,
        applicationStage: stage,
      };
    });

    const filteredCandidates = scoredAll
      .filter((s) => (branchParam && branchParam !== "All" ? s.branch === branchParam : true))
      .filter((s) =>
        filterSkills.length > 0 ? s.matchedSkillCount === filterSkills.length : true
      )
      .sort(
        (a, b) =>
          Number(b.meetsEligibility) - Number(a.meetsEligibility) ||
          b.matchScore - a.matchScore ||
          b.verifiedSkills.length - a.verifiedSkills.length ||
          b.cgpa - a.cgpa
      );

    // Aggregate-only branch fairness pre-check (never reveals individual demographics)
    const fairness =
      consentedStudents.length >= 3
        ? computeFairnessCheck({
            groupKind: "branch",
            records: scoredAll.map((s) => ({
              group: s.branch,
              passed: s.meetsEligibility && s.matchScore >= 40,
            })),
          })
        : null;

    const skillCoverage = reqSkills
      .map((rs) => ({
        skillId: rs.skillId,
        skillName: SKILL_BY_ID.get(rs.skillId)?.name ?? rs.skillId,
        importance: rs.importance,
        verifiedCount: skillCoverageMap.get(rs.skillId) ?? 0,
        totalConsented: consentedStudents.length,
      }))
      .sort((a, b) => b.verifiedCount - a.verifiedCount);

    return {
      allowedDrives,
      roleSummary: activeDrive
        ? {
            driveId: activeDrive.driveId,
            companyName: activeDrive.companyName,
            roleTitle: activeDrive.roleTitle,
            packageRange: activeDrive.packageRange,
            minCgpa: activeDrive.minCgpa,
            maxBacklogs: activeDrive.maxBacklogs,
            requiredSkills: skillCoverage,
          }
        : null,
      candidates: filteredCandidates,
      funnel: {
        consentedTotal: consentedStudents.length,
        eligibleTotal: scoredAll.filter((s) => s.meetsEligibility).length,
        matchedStrong: scoredAll.filter((s) => s.meetsEligibility && s.matchScore >= 40).length,
        pendingApproval: pendingApprovalCount,
        released: releasedCount,
        offered: offeredCount,
      },
      fairnessPreCheck: fairness
        ? {
            status: fairness.flagged ? "flagged" : "pass",
            summary: fairness.flagged
              ? "Branch balance flagged — T&P officer will verify fairness before release."
              : "Aggregate branch balance passes 4/5ths threshold.",
          }
        : {
            status: "insufficient",
            summary: "Small sample — officer review applies automatically.",
          },
    };
  });

  if ("errorStatus" in res) {
    return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
  }

  return NextResponse.json(res);
}
