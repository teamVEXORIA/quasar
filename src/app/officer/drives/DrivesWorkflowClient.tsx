"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Calendar, Play, ShieldCheck } from "lucide-react";

export interface DriveWorkflowRow {
  driveId: string;
  companyName: string;
  roleTitle: string;
  stage: string;
  mode: string;
  packageRange: string;
  windowStartIso: string;
  approvedEligibleCount: number;
  shortlistedCount: number;
  proposedCount: number;
}

export interface RecruiterAccessRow {
  id: string;
  recruiterName: string;
  recruiterEmail: string;
  companyName: string;
  status: string;
  allowedDriveCount: number;
}

export function DrivesWorkflowClient({
  drives,
  initialRecruiters,
}: {
  drives: DriveWorkflowRow[];
  initialRecruiters: RecruiterAccessRow[];
}) {
  const router = useRouter();
  const [recruiters, setRecruiters] = useState(initialRecruiters);
  const [busyDriveId, setBusyDriveId] = useState<string | null>(null);
  const [busyRecId, setBusyRecId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function evaluateDrive(driveId: string) {
    setError(null);
    setNotice(null);
    setBusyDriveId(driveId);
    try {
      const res = await fetch(`/api/officer/drives/${driveId}/evaluate`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Evaluation failed.");
      } else {
        setNotice(
          `Proposed ${json.eligibleCount} eligible / ${json.ineligibleCount} ineligible. Review in Approval Tray.`
        );
        router.refresh();
      }
    } catch {
      setError("Network error while evaluating drive.");
    } finally {
      setBusyDriveId(null);
    }
  }

  async function updateRecruiterStatus(id: string, status: "Approved" | "Suspended") {
    setError(null);
    setNotice(null);
    setBusyRecId(id);
    try {
      const res = await fetch("/api/officer/recruiters", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not update recruiter access.");
      } else {
        setRecruiters((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
        setNotice(`Recruiter status updated to ${status}.`);
      }
    } catch {
      setError("Network error updating recruiter access.");
    } finally {
      setBusyRecId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Campus Drive Pipeline
          </p>
          <h1 className="page-title mt-1">Drives &amp; Recruiter Access</h1>
        </div>
        <Link href="/officer/rules" className="btn-moondust">
          Edit eligibility rules
        </Link>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[14px] font-semibold text-emerald-900">
          <span>{notice}</span>
          <Link href="/officer/tray" className="btn-text inline-flex items-center gap-1">
            <span>Open Tray</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4">
        {drives.map((d) => {
          const dateStr = new Date(d.windowStartIso).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          return (
            <article key={d.driveId} className="studio-desk p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] font-semibold">
                      {d.stage}
                    </span>
                    <span className="font-mono-proof text-[14px] text-[#5C6860]">{d.packageRange}</span>
                  </div>
                  <h2 className="text-[22px] font-extrabold text-[#15201A]">
                    {d.companyName} — {d.roleTitle}
                  </h2>
                  <p className="inline-flex items-center gap-1.5 text-[14px] text-[#5C6860]">
                    <Calendar className="w-4 h-4 text-[#C27824]" />
                    {dateStr} · {d.mode}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={busyDriveId === d.driveId}
                    onClick={() => evaluateDrive(d.driveId)}
                    className="btn-emerald disabled:opacity-60"
                  >
                    <Play className="w-4 h-4" />
                    <span>{busyDriveId === d.driveId ? "Evaluating..." : "Run Eligibility Agent"}</span>
                  </button>
                  <Link href="/officer/tray" className="btn-moondust">
                    Approval Tray
                  </Link>
                </div>
              </div>

              <div className="flex flex-wrap gap-5 pt-3 border-t border-[#E5E0D5] font-mono-proof text-[14px] text-[#5C6860]">
                <span>
                  Approved eligible: <strong className="text-emerald-700">{d.approvedEligibleCount}</strong>
                </span>
                <span>
                  Proposed pending: <strong className="text-[#C27824]">{d.proposedCount}</strong>
                </span>
                <span>
                  Shortlisted: <strong className="text-[#15201A]">{d.shortlistedCount}</strong>
                </span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Recruiter Access Control */}
      <section className="studio-card p-6 space-y-4">
        <h2 className="section-heading inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1E4D3B]" />
          <span>Recruiter Access Control</span>
        </h2>
        {recruiters.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">No recruiter accounts configured for this tenant.</p>
        ) : (
          <div className="space-y-3">
            {recruiters.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-[#E5E0D5] bg-[#F6F4EE] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-[#15201A]">
                    {r.recruiterName} · <span className="font-normal text-[#5C6860]">{r.companyName}</span>
                  </p>
                  <p className="font-mono-proof text-[13px] text-[#5C6860]">
                    {r.recruiterEmail} · {r.allowedDriveCount} allowed drive(s) · Status: {r.status}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {r.status !== "Approved" ? (
                    <button
                      type="button"
                      disabled={busyRecId === r.id}
                      onClick={() => updateRecruiterStatus(r.id, "Approved")}
                      className="btn-emerald"
                    >
                      Approve
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyRecId === r.id}
                      onClick={() => updateRecruiterStatus(r.id, "Suspended")}
                      className="btn-outline"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
