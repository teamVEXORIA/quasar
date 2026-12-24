import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { ArrowRight, CheckCircle2, ClipboardCheck, Scale, ShieldCheck, Users } from "lucide-react";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  roles,
  studentSkills,
  students,
} from "@/lib/db/schema";
import { LedgerLine } from "@/components/LedgerLine";

export const dynamic = "force-dynamic";

export default async function OfficerDeskPage() {
  const { session, collegeName } = await requireWorkspaceSession();

  const stats = await withTenant(session.tenantId, session.role, async (tx) => {
    const activeStudents = await tx
      .select({ id: students.id, shareWithRecruiters: students.shareWithRecruiters })
      .from(students)
      .where(isNull(students.softDeletedAt));

    const consentedCount = activeStudents.filter((s) => s.shareWithRecruiters).length;

    const verifiedRows = await tx
      .select({ studentId: studentSkills.studentId })
      .from(studentSkills)
      .where(eq(studentSkills.state, "verified"));
    const verifiedStudents = new Set(verifiedRows.map((v) => v.studentId)).size;

    const pendingApprovals = await tx
      .select({ id: approvals.id, kind: approvals.kind, title: approvals.title })
      .from(approvals)
      .where(eq(approvals.status, "proposed"));

    const driveRows = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        mode: drives.mode,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .orderBy(asc(drives.windowStart));

    const approvedDecisions = await tx
      .select({ eligible: eligibilityDecisions.eligible })
      .from(eligibilityDecisions)
      .where(and(eq(eligibilityDecisions.status, "approved"), eq(eligibilityDecisions.eligible, true)));

    return {
      totalStudents: activeStudents.length,
      consentedCount,
      verifiedStudents,
      pendingApprovals,
      driveRows,
      approvedEligibleDecisions: approvedDecisions.length,
    };
  });

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            T&amp;P Officer Workspace · {collegeName}
          </p>
          <h1 className="page-title mt-1">Officer desk</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/officer/rules" className="btn-moondust">
            <Scale className="w-4 h-4" />
            <span>Rule builder</span>
          </Link>
          <Link href="/officer/tray" className="btn-emerald">
            <ClipboardCheck className="w-4 h-4" />
            <span>Approval tray ({stats.pendingApprovals.length})</span>
          </Link>
        </div>
      </div>

      {/* Live DB KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="studio-card p-5 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#5C6860]">
            <Users className="w-4 h-4 text-[#1E4D3B]" />
            Active Cohort
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#15201A]">
            {stats.totalStudents}
          </p>
          <p className="text-[14px] text-[#5C6860]">{stats.consentedCount} consented to share</p>
        </div>

        <div className="studio-card p-5 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#5C6860]">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Students with Verified Proof
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#1E4D3B]">
            {stats.verifiedStudents}
          </p>
          <p className="text-[14px] text-[#5C6860]">
            {stats.totalStudents > 0
              ? `${Math.round((stats.verifiedStudents / stats.totalStudents) * 100)}% of active cohort`
              : "No students yet"}
          </p>
        </div>

        <div className="studio-card p-5 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#5C6860]">
            <ClipboardCheck className="w-4 h-4 text-[#C27824]" />
            Pending Approvals
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#C27824]">
            {stats.pendingApprovals.length}
          </p>
          <p className="text-[14px] text-[#5C6860]">Awaiting human review</p>
        </div>

        <div className="studio-card p-5 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#5C6860]">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            Active Drives
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#15201A]">
            {stats.driveRows.length}
          </p>
          <p className="text-[14px] text-[#5C6860]">
            {stats.approvedEligibleDecisions} approved eligible entries
          </p>
        </div>
      </div>

      {/* Main Split: Drives + Pending Tray */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 studio-desk p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="section-heading">Upcoming Campus Drives</h2>
            <Link href="/officer/drives" className="btn-text inline-flex items-center gap-1">
              <span>Manage drives</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {stats.driveRows.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">No campus drives found for this tenant.</p>
          ) : (
            <div>
              {stats.driveRows.map((d) => {
                const dateStr = new Date(d.windowStart).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                });
                return (
                  <LedgerLine
                    key={d.driveId}
                    label={`${dateStr} — ${d.companyName} (${d.roleTitle})`}
                    value={`${d.stage} · ${d.mode}`}
                    highlight={d.stage.includes("approved") || d.stage.includes("released") ? "leaf" : "default"}
                  />
                );
              })}
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 studio-card p-6 space-y-4">
          <h2 className="section-heading">Approval Tray Queue</h2>
          {stats.pendingApprovals.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">
              All AI proposals have been reviewed. Run the Eligibility Agent from Rule Builder to generate a fresh batch.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.pendingApprovals.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-amber-50/70 border border-amber-200 px-3.5 py-2.5"
                >
                  <p className="font-mono-proof text-[13px] uppercase text-[#C27824] font-semibold">
                    {item.kind}
                  </p>
                  <p className="text-[15px] font-semibold text-[#15201A]">{item.title}</p>
                </div>
              ))}
            </div>
          )}
          <Link href="/officer/tray" className="btn-emerald w-full">
            <span>Open Approval Tray</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
