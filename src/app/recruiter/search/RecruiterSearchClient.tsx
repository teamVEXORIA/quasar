"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Search, ShieldCheck } from "lucide-react";
import { DossierStrip } from "@/components/DossierStrip";

export interface RecruiterCandidateView {
  id: string;
  name: string;
  rollNo: string;
  branch: string;
  batch: number;
  cgpa: number;
  activeBacklogs: number;
  verifiedSkills: Array<{ skillId: string; skillName: string; confidence: number }>;
  applicationStage: string | null;
}

export interface AllowedDriveOption {
  driveId: string;
  companyName: string;
  roleTitle: string;
  stage: string;
}

export function RecruiterSearchClient({
  allowedDrives,
  initialCandidates,
  skillOptions,
  accessStatus,
}: {
  allowedDrives: AllowedDriveOption[];
  initialCandidates: RecruiterCandidateView[];
  skillOptions: Array<{ id: string; name: string }>;
  accessStatus: string;
}) {
  const [candidates, setCandidates] = useState(initialCandidates);
  const [driveId, setDriveId] = useState(allowedDrives[0]?.driveId ?? "");
  const [minCgpa, setMinCgpa] = useState("6.5");
  const [branch, setBranch] = useState("All");
  const [selectedSkill, setSelectedSkill] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (accessStatus !== "Approved") {
    return (
      <div className="studio-desk p-8 max-w-2xl space-y-3">
        <h1 className="page-title">Access {accessStatus}</h1>
        <p className="text-[16px] text-[#5C6860]">
          Ask the college T&amp;P office to approve your recruiter access before searching consented candidates.
        </p>
      </div>
    );
  }

  async function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setSearching(true);
    try {
      const qs = new URLSearchParams();
      if (driveId) qs.set("driveId", driveId);
      if (minCgpa) qs.set("minCgpa", minCgpa);
      if (branch !== "All") qs.set("branch", branch);
      if (selectedSkill) qs.set("skills", selectedSkill);

      const res = await fetch(`/api/recruiter/search?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Search failed.");
      } else {
        setCandidates(json.candidates ?? []);
        setSelectedIds([]);
      }
    } catch {
      setError("Network error while searching candidates.");
    } finally {
      setSearching(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function proposeShortlist() {
    if (!driveId || selectedIds.length === 0) return;
    setError(null);
    setNotice(null);
    setProposing(true);
    try {
      const res = await fetch("/api/recruiter/shortlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveId, studentIds: selectedIds }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not propose shortlist.");
      } else {
        setNotice(
          `Shortlist proposal (${json.proposedCount} candidate(s)) sent to the T&P Officer Approval Tray.`
        );
        setSelectedIds([]);
      }
    } catch {
      setError("Network error proposing shortlist.");
    } finally {
      setProposing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1E4D3B]" />
            <span>Consented Students · Verified Proof Only</span>
          </p>
          <h1 className="page-title mt-1">Candidate search</h1>
        </div>

        <button
          type="button"
          disabled={selectedIds.length === 0 || proposing || !driveId}
          onClick={proposeShortlist}
          className="btn-emerald disabled:opacity-50"
        >
          <span>
            {proposing
              ? "Sending proposal..."
              : `Propose shortlist (${selectedIds.length})`}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Filters */}
      <form
        onSubmit={runSearch}
        className="studio-desk p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <div className="space-y-1">
          <label className="text-[13px] font-semibold text-[#5C6860]">Allowed drive</label>
          <select
            value={driveId}
            onChange={(e) => setDriveId(e.target.value)}
            className="w-full rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px]"
          >
            {allowedDrives.map((d) => (
              <option key={d.driveId} value={d.driveId}>
                {d.companyName} — {d.roleTitle}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[13px] font-semibold text-[#5C6860]">Min CGPA</label>
          <input
            type="number"
            step="0.1"
            value={minCgpa}
            onChange={(e) => setMinCgpa(e.target.value)}
            className="w-full rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px] font-mono-proof"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[13px] font-semibold text-[#5C6860]">Branch</label>
          <select
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="w-full rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px]"
          >
            <option value="All">All branches</option>
            <option value="CSE">CSE</option>
            <option value="IT">IT</option>
            <option value="ECE">ECE</option>
            <option value="Mechanical">Mechanical</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[13px] font-semibold text-[#5C6860]">Verified skill</label>
          <select
            value={selectedSkill}
            onChange={(e) => setSelectedSkill(e.target.value)}
            className="w-full rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px]"
          >
            <option value="">Any verified skill</option>
            {skillOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <button type="submit" disabled={searching} className="btn-emerald w-full disabled:opacity-60">
          <Search className="w-4 h-4" />
          <span>{searching ? "Searching..." : "Filter"}</span>
        </button>
      </form>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[14px] font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            {notice}
          </span>
          <Link href="/recruiter/shortlist" className="btn-text">
            View shortlist status →
          </Link>
        </div>
      )}

      <p className="font-mono-proof text-[14px] text-[#5C6860]">
        Showing {candidates.length} consented candidate(s). Demographic fields are excluded by design.
      </p>

      <div className="space-y-4">
        {candidates.map((c) => {
          const isSelected = selectedIds.includes(c.id);
          return (
            <DossierStrip
              key={c.id}
              name={c.name}
              summary={`${c.branch} ${c.batch} · CGPA ${c.cgpa.toFixed(1)} · ${c.activeBacklogs} active backlog(s)`}
              selected={isSelected}
              onSelect={() => toggleSelect(c.id)}
              reasonCodes={[
                ...c.verifiedSkills.slice(0, 5).map((s) => ({
                  label: `${s.skillName} · Verified ${s.confidence.toFixed(2)}`,
                  skillId: s.skillId,
                })),
                ...(c.applicationStage
                  ? [{ label: `Stage: ${c.applicationStage}` }]
                  : []),
              ]}
              actionSlot={
                <button
                  type="button"
                  onClick={() => toggleSelect(c.id)}
                  className={isSelected ? "btn-emerald" : "btn-moondust"}
                >
                  {isSelected ? "Selected" : "Select"}
                </button>
              }
            />
          );
        })}

        {candidates.length === 0 && (
          <div className="studio-card p-8 text-center text-[15px] text-[#5C6860]">
            No consented candidates match these filters.
          </div>
        )}
      </div>
    </div>
  );
}
