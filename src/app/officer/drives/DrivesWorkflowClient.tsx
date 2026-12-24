"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Play,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { SeasonStrip, type SeasonEvent } from "@/components/SeasonStrip";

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

interface FairnessRow {
  group: string;
  total: number;
  passed: number;
  rate: number;
  ratioToMax: number;
  smallSample: boolean;
  flagged: boolean;
}

interface FairnessReportResult {
  groupKind: string;
  stage: string;
  flagged: boolean;
  summary: string;
  maxRate: number;
  thresholdRate: number;
  approvalId: string | null;
  rows: FairnessRow[];
}

export function DrivesWorkflowClient({
  drives,
  initialRecruiters,
  seasonEvents,
  clashSentence,
}: {
  drives: DriveWorkflowRow[];
  initialRecruiters: RecruiterAccessRow[];
  seasonEvents: SeasonEvent[];
  clashSentence?: string;
}) {
  const router = useRouter();
  const [recruiters, setRecruiters] = useState(initialRecruiters);
  const [busyDriveId, setBusyDriveId] = useState<string | null>(null);
  const [busyScheduleId, setBusyScheduleId] = useState<string | null>(null);
  const [busyFairnessId, setBusyFairnessId] = useState<string | null>(null);
  const [busyRecId, setBusyRecId] = useState<string | null>(null);
  const [fairnessGroupByDrive, setFairnessGroupByDrive] = useState<
    Record<string, "gender" | "category" | "branch">
  >({});
  const [fairnessStageByDrive, setFairnessStageByDrive] = useState<
    Record<string, "eligible" | "shortlisted" | "offered">
  >({});
  const [fairnessReports, setFairnessReports] = useState<Record<string, FairnessReportResult>>({});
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

  async function runSchedulerAgent(driveId: string) {
    setError(null);
    setNotice(null);
    setBusyScheduleId(driveId);
    try {
      const res = await fetch(`/api/officer/drives/${driveId}/schedule`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Scheduler agent failed.");
      } else {
        const slotDate = new Date(json.slot.startsAt).toLocaleString("en-IN", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
        setNotice(
          `Scheduler proposed ${slotDate} in ${json.slot.room}. ${json.slot.reason} Review in Approval Tray.`
        );
        router.refresh();
      }
    } catch {
      setError("Network error while running scheduler agent.");
    } finally {
      setBusyScheduleId(null);
    }
  }

  async function runFairnessCheck(driveId: string) {
    setError(null);
    setNotice(null);
    setBusyFairnessId(driveId);
    const groupKind = fairnessGroupByDrive[driveId] ?? "gender";
    const stage = fairnessStageByDrive[driveId] ?? "eligible";
    try {
      const res = await fetch("/api/officer/fairness/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveId, groupKind, stage }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Fairness check failed.");
      } else {
        setFairnessReports((prev) => ({
          ...prev,
          [driveId]: {
            groupKind,
            stage,
            flagged: Boolean(json.flagged),
            summary: json.summary ?? "",
            maxRate: json.maxRate ?? 0,
            thresholdRate: json.thresholdRate ?? 0,
            approvalId: json.approvalId ?? null,
            rows: Array.isArray(json.rows) ? json.rows : [],
          },
        }));
        if (json.flagged) {
          setNotice(
            `Adverse-impact flag detected (${groupKind} / ${stage}). Escalated to Approval Tray for review.`
          );
        } else {
          setNotice(`Fairness check passed (${groupKind} / ${stage}).`);
        }
        router.refresh();
      }
    } catch {
      setError("Network error while running fairness check.");
    } finally {
      setBusyFairnessId(null);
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

      {/* Season Timeline & Clash Detection */}
      <section className="studio-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-heading">Season Schedule Timeline</h2>
          <span className="font-mono-proof text-[13px] text-[#5C6860]">
            {seasonEvents.length} scheduled event(s)
          </span>
        </div>
        {seasonEvents.length === 0 ? (
          <p className="text-[14px] text-[#5C6860]">
            No scheduled drive events yet. Run the Scheduler Agent on a drive below to propose a clash-free slot.
          </p>
        ) : (
          <SeasonStrip events={seasonEvents} clashSentence={clashSentence} />
        )}
      </section>

      <div className="grid grid-cols-1 gap-4">
        {drives.map((d) => {
          const dateStr = new Date(d.windowStartIso).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          const groupKind = fairnessGroupByDrive[d.driveId] ?? "gender";
          const stage = fairnessStageByDrive[d.driveId] ?? "eligible";
          const report = fairnessReports[d.driveId] ?? null;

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
                  <button
                    type="button"
                    disabled={busyScheduleId === d.driveId}
                    onClick={() => runSchedulerAgent(d.driveId)}
                    className="btn-outline disabled:opacity-60"
                  >
                    <CalendarClock className="w-4 h-4" />
                    <span>{busyScheduleId === d.driveId ? "Scheduling..." : "Run Scheduler Agent"}</span>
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

              {/* Per-drive Fairness Check (4/5ths rule) */}
              <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#15201A]">
                    <Scale className="w-4 h-4 text-[#1E4D3B]" />
                    <span>4/5ths Fairness Check</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Fairness group for ${d.companyName}`}
                      value={groupKind}
                      onChange={(e) =>
                        setFairnessGroupByDrive((prev) => ({
                          ...prev,
                          [d.driveId]: e.target.value as "gender" | "category" | "branch",
                        }))
                      }
                      className="min-h-[38px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[14px]"
                    >
                      <option value="gender">Gender</option>
                      <option value="category">Category</option>
                      <option value="branch">Branch</option>
                    </select>
                    <select
                      aria-label={`Fairness stage for ${d.companyName}`}
                      value={stage}
                      onChange={(e) =>
                        setFairnessStageByDrive((prev) => ({
                          ...prev,
                          [d.driveId]: e.target.value as "eligible" | "shortlisted" | "offered",
                        }))
                      }
                      className="min-h-[38px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[14px]"
                    >
                      <option value="eligible">Eligible</option>
                      <option value="shortlisted">Shortlisted</option>
                      <option value="offered">Offered</option>
                    </select>
                    <button
                      type="button"
                      disabled={busyFairnessId === d.driveId}
                      onClick={() => runFairnessCheck(d.driveId)}
                      className="btn-moondust min-h-[38px] px-3.5 py-1.5 text-[14px] disabled:opacity-60"
                    >
                      {busyFairnessId === d.driveId ? "Checking..." : "Run Fairness Check"}
                    </button>
                  </div>
                </div>

                {report && (
                  <div className="space-y-2.5 pt-2 border-t border-[#E5E0D5]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[12px] font-semibold uppercase ${
                          report.flagged
                            ? "bg-rose-50 border-rose-200 text-rose-700"
                            : "bg-emerald-50 border-emerald-200 text-emerald-800"
                        }`}
                      >
                        {report.flagged ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{report.flagged ? "Adverse-Impact Flag" : "Fairness Pass"}</span>
                      </span>
                      <span className="font-mono-proof text-[12px] text-[#5C6860]">
                        {report.groupKind} · {report.stage} · 80% threshold{" "}
                        {Math.round(report.thresholdRate * 100)}%
                      </span>
                    </div>
                    <p className="text-[14px] text-[#15201A]">{report.summary}</p>
                    {report.rows.length > 0 && (
                      <div className="space-y-2">
                        {report.rows.map((r) => (
                          <div key={r.group} className="space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono-proof text-[13px]">
                              <span className="font-semibold text-[#15201A]">
                                {r.group}{" "}
                                {r.smallSample && (
                                  <span className="font-normal text-[#5C6860]">(small sample n&lt;3)</span>
                                )}
                              </span>
                              <span className={r.flagged ? "text-rose-700 font-bold" : "text-[#5C6860]"}>
                                {r.passed}/{r.total} ({Math.round(r.rate * 100)}%) ·{" "}
                                {Math.round(r.ratioToMax * 100)}% of top
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#EFEBE2] overflow-hidden">
                              <div
                                className={`h-full rounded-full animate-progress-fill ${
                                  r.flagged ? "bg-rose-600" : r.smallSample ? "bg-[#9CA3AF]" : "bg-[#1E4D3B]"
                                }`}
                                style={{ width: `${Math.min(100, Math.round(r.ratioToMax * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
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
