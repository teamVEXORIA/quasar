import Link from "next/link";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { CheckCircle2, Clock } from "lucide-react";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  drives,
  recruiterAccess,
  roles,
  students,
  users,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function RecruiterShortlistPage() {
  const { session } = await requireWorkspaceSession();

  const { proposed, released, status } = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.status !== "Approved" || access.allowedDriveIds.length === 0) {
        return { proposed: [], released: [], status: access?.status ?? "Pending" };
      }

      const rows = await tx
        .select({
          applicationId: applications.id,
          stage: applications.stage,
          studentName: users.name,
          branch: students.branch,
          cgpa: students.cgpa,
          companyName: companies.name,
          roleTitle: roles.title,
        })
        .from(applications)
        .innerJoin(students, eq(applications.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .innerJoin(drives, eq(applications.driveId, drives.id))
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .where(
          and(
            inArray(applications.driveId, access.allowedDriveIds),
            eq(students.shareWithRecruiters, true),
            isNull(students.softDeletedAt)
          )
        );

      return {
        status: access.status,
        proposed: rows.filter((r) => r.stage === "shortlisted_proposed"),
        released: rows.filter((r) =>
          ["shortlisted", "interviewed", "offered"].includes(r.stage)
        ),
      };
    }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Officer-Approved Release Flow · Access: {status}
          </p>
          <h1 className="page-title mt-1">Shortlist</h1>
        </div>
        <Link href="/recruiter/search" className="btn-moondust">
          Add candidates from Search
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="studio-card p-6 space-y-4">
          <h2 className="section-heading inline-flex items-center gap-2 text-[#C27824]">
            <Clock className="w-4 h-4" />
            <span>Awaiting Officer Release ({proposed.length})</span>
          </h2>
          {proposed.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">No pending shortlist requests.</p>
          ) : (
            <div className="space-y-2.5">
              {proposed.map((r) => (
                <div
                  key={r.applicationId}
                  className="rounded-xl bg-amber-50/60 border border-amber-200 px-4 py-3"
                >
                  <p className="font-bold text-[#15201A]">{r.studentName}</p>
                  <p className="font-mono-proof text-[13px] text-[#5C6860]">
                    {r.branch} · CGPA {r.cgpa.toFixed(1)} · {r.roleTitle}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="studio-card p-6 space-y-4">
          <h2 className="section-heading inline-flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="w-4 h-4" />
            <span>Released Shortlist ({released.length})</span>
          </h2>
          {released.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">
              Candidates appear here once the T&amp;P Officer approves your shortlist proposal.
            </p>
          ) : (
            <div className="space-y-2.5">
              {released.map((r) => (
                <div
                  key={r.applicationId}
                  className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-[#15201A]">{r.studentName}</p>
                    <p className="font-mono-proof text-[13px] text-[#5C6860]">
                      {r.branch} · CGPA {r.cgpa.toFixed(1)} · {r.stage}
                    </p>
                  </div>
                  <Link href="/recruiter/offers" className="btn-text text-[14px]">
                    Manage offer →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
