"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";

export interface AuditRowItem {
  id: string;
  seq: number;
  action: string;
  actorType: string;
  subjectType: string;
  purpose: string;
  rowHash: string;
  createdAtIso: string;
}

export interface ChainStatus {
  intact: boolean;
  checkedCount: number;
  brokenSeq?: number | null;
  verifiedAtIso?: string | null;
}

export function AuditClient({
  initialChain,
  rows,
}: {
  initialChain: ChainStatus;
  rows: AuditRowItem[];
}) {
  const [chain, setChain] = useState<ChainStatus>(initialChain);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [purposeFilter, setPurposeFilter] = useState<string>("all");

  const actorOptions = useMemo(
    () => ["all", ...Array.from(new Set(rows.map((r) => r.actorType))).sort()],
    [rows]
  );
  const purposeOptions = useMemo(
    () => ["all", ...Array.from(new Set(rows.map((r) => r.purpose))).sort()],
    [rows]
  );

  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (actorFilter === "all" || r.actorType === actorFilter) &&
          (purposeFilter === "all" || r.purpose === purposeFilter)
      ),
    [rows, actorFilter, purposeFilter]
  );

  async function verifyNow() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/officer/audit/verify", { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Verification failed.");
      } else {
        setChain({
          intact: Boolean(json.intact),
          checkedCount: Number(json.checkedCount ?? 0),
          brokenSeq: json.brokenSeq ?? null,
          verifiedAtIso: json.verifiedAt ?? new Date().toISOString(),
        });
      }
    } catch {
      setError("Network error while verifying hash chain.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Tamper-Evident SHA-256 Ledger
          </p>
          <h1 className="page-title mt-1">Audit Log</h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl border font-semibold text-[15px] ${
              chain.intact
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            {chain.intact ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <ShieldAlert className="w-4 h-4" />
            )}
            <span>
              {chain.intact
                ? `Chain intact (${chain.checkedCount} rows verified)`
                : `Integrity alert at seq ${chain.brokenSeq}`}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={verifyNow}
            className="btn-emerald disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{busy ? "Verifying..." : "Verify Hash Chain Now"}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}

      {chain.verifiedAtIso && (
        <p className="font-mono-proof text-[13px] text-[#5C6860]">
          Last verified:{" "}
          {new Date(chain.verifiedAtIso).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </p>
      )}

      {/* Actor & Purpose Filter Pills */}
      <section className="studio-card p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-proof text-[12px] uppercase text-[#5C6860] mr-1">
            Actor:
          </span>
          {actorOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setActorFilter(opt)}
              className={`px-3 py-1 rounded-full text-[13px] font-semibold border transition-colors ${
                actorFilter === opt
                  ? "bg-[#1E4D3B] border-[#1E4D3B] text-white"
                  : "bg-white border-[#DDE1EC] text-[#15201A] hover:border-[#1E4D3B]"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-proof text-[12px] uppercase text-[#5C6860] mr-1">
            Purpose:
          </span>
          {purposeOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setPurposeFilter(opt)}
              className={`px-3 py-1 rounded-full text-[13px] font-semibold border transition-colors ${
                purposeFilter === opt
                  ? "bg-[#C27824] border-[#C27824] text-white"
                  : "bg-white border-[#DDE1EC] text-[#15201A] hover:border-[#C27824]"
              }`}
            >
              {opt.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      </section>

      <section className="studio-desk p-6 space-y-3">
        {filtered.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">No audit entries match these filters.</p>
        ) : (
          filtered.map((row) => (
            <div
              key={row.id}
              className="rounded-xl border border-[#E5E0D5] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="font-mono-proof text-[14px] font-bold text-[#15201A]">
                  #{row.seq} · {row.action}
                </p>
                <p className="text-[14px] text-[#5C6860]">
                  {row.actorType} · {row.subjectType} · {row.purpose}
                </p>
              </div>
              <span className="font-mono-proof text-[13px] text-[#5C6860]">
                {row.rowHash.slice(0, 12)}...
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
