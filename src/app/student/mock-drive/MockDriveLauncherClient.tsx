"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, Code2, FileText, Mic, Play } from "lucide-react";

export interface PastMockDriveRow {
  id: string;
  role: string;
  createdAtIso: string;
  completed: boolean;
  totalScore: number | null;
  maxScore: number;
}

export function MockDriveLauncherClient({
  roleOptions,
  pastDrives,
}: {
  roleOptions: string[];
  pastDrives: PastMockDriveRow[];
}) {
  const router = useRouter();
  const [selectedRole, setSelectedRole] = useState(roleOptions[0] ?? "Systems Engineer");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setError(null);
    setStarting(true);
    try {
      const res = await fetch("/api/mock-drives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: selectedRole }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not start mock drive.");
      } else {
        router.push(`/student/mock-drive/${json.id}`);
      }
    } catch {
      setError("Network error while creating mock drive.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
          Simulated Campus Placement
        </p>
        <h1 className="page-title mt-1">3-Round Mock Drive</h1>
        <p className="mt-1.5 text-[16px] text-[#5C6860] max-w-2xl">
          Practice end-to-end like a real visit day: Aptitude MCQs, a sandboxed JavaScript coding problem, and a rubric-scored technical interview.
        </p>
      </div>

      {/* Round overview strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="studio-card p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-[#1E4D3B] font-semibold">
            <FileText className="w-4 h-4" />
            <span>Round 1 · Aptitude</span>
          </div>
          <p className="font-mono-proof text-[14px] text-[#5C6860]">30 marks · 10 MCQs</p>
          <p className="text-[15px] text-[#5C6860]">
            Quantitative, logical, and core aptitude questions scored server-side.
          </p>
        </div>

        <div className="studio-card p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-[#1E4D3B] font-semibold">
            <Code2 className="w-4 h-4" />
            <span>Round 2 · Machine Test</span>
          </div>
          <p className="font-mono-proof text-[14px] text-[#5C6860]">40 marks · Web Worker sandbox</p>
          <p className="text-[15px] text-[#5C6860]">
            Runs your JavaScript in an isolated browser Web Worker with a 2s timeout.
          </p>
        </div>

        <div className="studio-card p-5 space-y-2">
          <div className="inline-flex items-center gap-2 text-[#1E4D3B] font-semibold">
            <Mic className="w-4 h-4" />
            <span>Round 3 · Rubric Interview</span>
          </div>
          <p className="font-mono-proof text-[14px] text-[#5C6860]">30 marks · Evidence quotes</p>
          <p className="text-[15px] text-[#5C6860]">
            Answer structured engineering prompts and inspect exact rubric feedback.
          </p>
        </div>
      </div>

      {/* Launcher Card */}
      <section className="studio-desk p-6 sm:p-8 flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-2 flex-1 min-w-[240px]">
          <label htmlFor="mock-role-select" className="section-heading block">
            Target Role
          </label>
          <select
            id="mock-role-select"
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="w-full max-w-md rounded-xl border border-[#DDD6C7] bg-white px-4 py-2.5 text-[15px] font-medium text-[#15201A] focus:outline-none focus:ring-2 focus:ring-[#1E4D3B]/30 focus:border-[#1E4D3B]"
          >
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          {error && <p className="text-[14px] font-semibold text-rose-700">{error}</p>}
        </div>

        <button
          type="button"
          onClick={handleStart}
          disabled={starting}
          className="btn-emerald disabled:opacity-60"
        >
          <Play className="w-4 h-4" />
          <span>{starting ? "Starting..." : "Start new mock drive"}</span>
        </button>
      </section>

      {/* Past Attempts */}
      <section className="studio-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="section-heading">Your mock drive history</h2>
          <span className="font-mono-proof text-[14px] text-[#5C6860]">
            {pastDrives.length} {pastDrives.length === 1 ? "attempt" : "attempts"}
          </span>
        </div>

        {pastDrives.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">
            No mock drives yet. Start one above to generate your first marksheet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pastDrives.map((row) => {
              const dateStr = new Date(row.createdAtIso).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              });
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[#E5E0D5] bg-[#F6F4EE] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-[16px] font-bold text-[#15201A]">{row.role}</p>
                    <p className="inline-flex items-center gap-1.5 font-mono-proof text-[14px] text-[#5C6860]">
                      {row.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Clock className="w-4 h-4 text-[#C27824]" />
                      )}
                      <span>
                        {dateStr} ·{" "}
                        {row.completed && row.totalScore !== null
                          ? `Completed (${row.totalScore}/${row.maxScore})`
                          : "In progress"}
                      </span>
                    </p>
                  </div>

                  <Link
                    href={
                      row.completed
                        ? `/student/mock-drive/${row.id}/scorecard`
                        : `/student/mock-drive/${row.id}`
                    }
                    className={row.completed ? "btn-moondust" : "btn-emerald"}
                  >
                    <span>{row.completed ? "View scorecard" : "Resume"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
