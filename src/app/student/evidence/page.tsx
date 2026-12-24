import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { evidence, students, users } from "@/lib/db/schema";
import { EvidenceClient } from "./EvidenceClient";

export const dynamic = "force-dynamic";

export default async function StudentEvidencePage({
  searchParams,
}: {
  searchParams: Promise<{ skill?: string }>;
}) {
  const { skill } = await searchParams;
  const { session } = await requireWorkspaceSession();
  if (!session.studentId) {
    redirect("/login");
  }

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const [student] = await tx
      .select()
      .from(students)
      .where(eq(students.id, session.studentId!))
      .limit(1);

    const mentors = await tx
      .select({ id: users.id, name: users.name, department: users.department })
      .from(users)
      .where(eq(users.role, "mentor"));

    const pending = await tx
      .select()
      .from(evidence)
      .where(and(eq(evidence.type, "mentor"), eq(evidence.mentorStatus, "pending")));

    return { student, mentors, pending };
  });

  return (
    <EvidenceClient
      initialGithub={data.student?.githubUsername ?? ""}
      initialLeetcode={data.student?.leetcodeUsername ?? ""}
      initialSkillId={typeof skill === "string" ? skill : ""}
      mentors={data.mentors}
      pendingAttestations={data.pending.map((p) => ({
        id: p.id,
        skillId: p.skillId,
        summary: p.summary,
      }))}
    />
  );
}
