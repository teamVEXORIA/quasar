import { NextResponse } from "next/server";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  drives,
  recruiterAccess,
  roles,
  studentSkills,
  students,
  users,
} from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";

export async function GET(req: Request) {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const url = new URL(req.url);
  const driveIdParam = url.searchParams.get("driveId");
  const minCgpa = Number(url.searchParams.get("minCgpa") ?? "0") || 0;
  const maxBacklogsParam = url.searchParams.get("maxBacklogs");
  const maxBacklogs =
    maxBacklogsParam !== null && maxBacklogsParam !== "" ? Number(maxBacklogsParam) : null;
  const branchParam = url.searchParams.get("branch");
  const skillsParam = url.searchParams.get("skills");
  const requiredSkills = skillsParam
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
            companyName: companies.name,
            roleTitle: roles.title,
            stage: drives.stage,
          })
          .from(drives)
          .innerJoin(companies, eq(drives.companyId, companies.id))
          .innerJoin(roles, eq(drives.roleId, roles.id))
          .where(inArray(drives.id, access.allowedDriveIds))
      : [];

    // Hard privacy filters: ONLY consented AND non-deleted students. Never select dob/gender/category.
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
    if (driveIdParam) {
      const apps = await tx
        .select({ studentId: applications.studentId, stage: applications.stage })
        .from(applications)
        .where(eq(applications.driveId, driveIdParam));
      for (const a of apps) {
        appStageByStudent.set(a.studentId, a.stage);
      }
    }

    const candidates = consentedStudents
      .filter((s) => s.cgpa >= minCgpa)
      .filter((s) => (maxBacklogs === null ? true : s.activeBacklogs <= maxBacklogs))
      .filter((s) => (!branchParam || branchParam === "All" ? true : s.branch === branchParam))
      .map((s) => {
        const verified = (skillsByStudent.get(s.id) ?? []).sort(
          (a, b) => b.confidence - a.confidence
        );
        const verifiedIds = new Set(verified.map((v) => v.skillId));
        const matchedSkills = requiredSkills.filter((id) => verifiedIds.has(id));
        return {
          ...s,
          verifiedSkills: verified,
          matchedSkillCount: matchedSkills.length,
          applicationStage: appStageByStudent.get(s.id) ?? null,
        };
      })
      .filter((c) =>
        requiredSkills.length === 0 ? true : c.matchedSkillCount === requiredSkills.length
      )
      .sort(
        (a, b) =>
          b.verifiedSkills.length - a.verifiedSkills.length || b.cgpa - a.cgpa
      );

    return { allowedDrives, candidates };
  });

  if ("errorStatus" in res) {
    return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
  }

  return NextResponse.json(res);
}
