import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  companies,
  drives,
  recruiterAccess,
  roles,
  studentSkills,
  students,
  users,
} from "@/lib/db/schema";
import { SKILL_BY_ID, SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import {
  RecruiterSearchClient,
  type AllowedDriveOption,
  type RecruiterCandidateView,
} from "./RecruiterSearchClient";

export const dynamic = "force-dynamic";

export default async function RecruiterSearchPage() {
  const { session } = await requireWorkspaceSession();

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const [access] = await tx
      .select()
      .from(recruiterAccess)
      .where(eq(recruiterAccess.userId, session.userId))
      .limit(1);

    if (!access || access.status !== "Approved") {
      return {
        accessStatus: access?.status ?? "Pending",
        allowedDrives: [] as AllowedDriveOption[],
        candidates: [] as RecruiterCandidateView[],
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

    const consentedStudents = await tx
      .select({
        id: students.id,
        name: users.name,
        rollNo: students.rollNo,
        branch: students.branch,
        batch: students.batch,
        cgpa: students.cgpa,
        activeBacklogs: students.activeBacklogs,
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
        and(eq(studentSkills.state, "verified"), eq(studentSkills.hiddenFromRecruiters, false))
      );

    const byStudent = new Map<
      string,
      Array<{ skillId: string; skillName: string; confidence: number }>
    >();
    for (const v of verifiedRows) {
      const list = byStudent.get(v.studentId) ?? [];
      list.push({
        skillId: v.skillId,
        skillName: SKILL_BY_ID.get(v.skillId)?.name ?? v.skillId,
        confidence: Number(v.confidence.toFixed(2)),
      });
      byStudent.set(v.studentId, list);
    }

    const candidates: RecruiterCandidateView[] = consentedStudents
      .map((s) => ({
        ...s,
        verifiedSkills: (byStudent.get(s.id) ?? []).sort((a, b) => b.confidence - a.confidence),
        applicationStage: null,
      }))
      .sort((a, b) => b.verifiedSkills.length - a.verifiedSkills.length || b.cgpa - a.cgpa);

    return { accessStatus: access.status, allowedDrives, candidates };
  });

  const skillOptions = SKILL_TAXONOMY.map((s) => ({ id: s.id, name: s.name })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  return (
    <RecruiterSearchClient
      accessStatus={data.accessStatus}
      allowedDrives={data.allowedDrives}
      initialCandidates={data.candidates}
      skillOptions={skillOptions}
    />
  );
}
