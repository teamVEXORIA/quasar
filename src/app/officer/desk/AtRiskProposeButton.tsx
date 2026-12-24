"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";

interface FlaggedSample {
  studentId: string;
  name: string;
  branch: string;
  severity: "high" | "medium";
  reasons: string[];
}

export function AtRiskProposeButton({ previewCount }: { previewCount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    approvalId: string | null;
    flaggedCount: number;
    sample: FlaggedSample[];
  } | null>(null);

  async function runProposal() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/officer/at-risk/propose", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not run at-risk monitor.");
      } else {
        setResult({
          approvalId: json.approvalId ?? null,
          flaggedCount: json.flaggedCount ?? 0,
          sample: Array.isArray(json.sample) ? json.sample : [],
        });
        router.refresh();
      }
    } catch {
      setError("Network error while proposing mentor support.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#15201A]">
            <AlertTriangle className="w-4 h-4 text-[#C27824]" />
            <span>At-Risk Support Monitor</span>
          </p>
          <p className="text-[14px] text-[#5C6860]">
            {previewCount} active student(s) currently meet mentor support criteria (backlogs, low verified proof, CGPA, or 0 eligible drives).
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={runProposal}
          className="btn-outline disabled:opacity-60"
        >
          {busy ? "Scanning cohort..." : "Propose At-Risk Support"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-2.5">
          {result.flaggedCount === 0 ? (
            <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4" />
              <span>No students currently require mentor support escalation.</span>
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px] font-semibold text-[#15201A]">
                  Queued proposal for {result.flaggedCount} student(s) in the Approval Tray.
                </p>
                <Link href="/officer/tray" className="btn-text inline-flex items-center gap-1">
                  <span>Review in Tray</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="space-y-1.5">
                {result.sample.slice(0, 3).map((s) => (
                  <div
                    key={s.studentId}
                    className="rounded-xl bg-white border border-[#E5E0D5] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-[14px] font-semibold text-[#15201A]">
                      {s.name} ({s.branch})
                    </span>
                    <span className="text-[13px] text-[#5C6860]">{s.reasons.join(" · ")}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
