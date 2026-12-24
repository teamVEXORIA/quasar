"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

export interface OfferCandidateRow {
  applicationId: string;
  studentName: string;
  branch: string;
  cgpa: number;
  roleTitle: string;
  stage: string;
  offerCtc: number | null;
  offerStatus: string | null;
}

export function RecruiterOffersClient({ initialRows }: { initialRows: OfferCandidateRow[] }) {
  const [rows, setRows] = useState(initialRows);
  const [ctcInputs, setCtcInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function recordOffer(applicationId: string) {
    const ctcLpa = Number(ctcInputs[applicationId] ?? "8.5");
    setError(null);
    setNotice(null);
    setBusyId(applicationId);
    try {
      const res = await fetch("/api/recruiter/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId, ctcLpa, status: "offered" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not record offer.");
      } else {
        setRows((prev) =>
          prev.map((r) =>
            r.applicationId === applicationId
              ? { ...r, stage: "offered", offerCtc: ctcLpa, offerStatus: "offered" }
              : r
          )
        );
        setNotice(`Offer of ${ctcLpa} LPA recorded.`);
      }
    } catch {
      setError("Network error recording offer.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
          Final Stage Management
        </p>
        <h1 className="page-title mt-1">Offers</h1>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 inline-flex items-center gap-2 text-[14px] font-semibold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="studio-desk p-8 text-center text-[15px] text-[#5C6860]">
          No officer-released shortlisted candidates yet.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div
              key={r.applicationId}
              className="studio-card p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <p className="text-[18px] font-bold text-[#15201A]">{r.studentName}</p>
                <p className="font-mono-proof text-[14px] text-[#5C6860]">
                  {r.branch} · CGPA {r.cgpa.toFixed(1)} · {r.roleTitle} · Stage: {r.stage}
                </p>
                {r.offerCtc !== null && (
                  <p className="mt-1 text-[14px] font-semibold text-emerald-800">
                    Offer recorded: {r.offerCtc} LPA ({r.offerStatus})
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={ctcInputs[r.applicationId] ?? String(r.offerCtc ?? 8.5)}
                  onChange={(e) =>
                    setCtcInputs((prev) => ({ ...prev, [r.applicationId]: e.target.value }))
                  }
                  aria-label="CTC in LPA"
                  className="w-24 rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px] font-mono-proof"
                />
                <button
                  type="button"
                  disabled={busyId === r.applicationId}
                  onClick={() => recordOffer(r.applicationId)}
                  className="btn-emerald disabled:opacity-60"
                >
                  {r.offerCtc !== null ? "Update offer" : "Record offer"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
