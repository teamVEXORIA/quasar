"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, ClipboardCheck } from "lucide-react";
import { DeskTray, type DeskTrayItem } from "@/components/DeskTray";

export interface TrayRecord {
  id: string;
  kind: string;
  title: string;
  agentName: string;
  ruleVersion?: string;
  proposalLines: Array<{ label: string; value: string }>;
  evidenceLines: Array<{ label: string; value: string }>;
  status: string;
  decisionNote: string | null;
  decidedAtIso: string | null;
}

export function ApprovalTrayClient({
  initialPending,
  initialDecided,
}: {
  initialPending: TrayRecord[];
  initialDecided: TrayRecord[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState<TrayRecord[]>(initialPending);
  const [decided, setDecided] = useState<TrayRecord[]>(initialDecided);
  const [busy, setBusy] = useState(false);
  const [noteOpen, setNoteOpen] = useState<"rejected" | "edited" | null>(null);
  const [noteText, setNoteText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const current = pending[0] ?? null;

  async function submitDecision(
    decision: "approved" | "rejected" | "edited",
    note?: string
  ) {
    if (!current || busy) return;
    setError(null);
    setToast(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/officer/approvals/${current.id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not record decision.");
      } else {
        setPending((prev) => prev.slice(1));
        setDecided((prev) => [
          {
            ...current,
            status: decision,
            decisionNote: note ?? null,
            decidedAtIso: new Date().toISOString(),
          },
          ...prev,
        ]);
        setNoteOpen(null);
        setNoteText("");
        setToast(`Recorded ${decision} for "${current.title}".`);
        router.refresh();
      }
    } catch {
      setError("Network error while recording decision.");
    } finally {
      setBusy(false);
    }
  }

  const trayItem: DeskTrayItem | null = current
    ? {
        id: current.id,
        agentName: current.agentName,
        kind: current.kind,
        title: current.title,
        proposalLines: current.proposalLines,
        evidenceLines: current.evidenceLines,
        ruleVersion: current.ruleVersion,
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Human-in-the-Loop Governance
          </p>
          <h1 className="page-title mt-1">Approval Tray</h1>
          <p className="mt-1 text-[16px] text-[#5C6860]">
            Use keyboard shortcuts <span className="font-mono-proof font-bold">A</span> approve,{" "}
            <span className="font-mono-proof font-bold">R</span> reject,{" "}
            <span className="font-mono-proof font-bold">E</span> edit &amp; approve.
          </p>
        </div>

        <div className="bg-[#111114] text-white px-4 py-2 rounded-2xl font-mono-proof text-[14px] font-bold">
          {pending.length} pending
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {toast && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 inline-flex items-center gap-2 text-[14px] font-semibold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          <span>{toast}</span>
        </div>
      )}

      {trayItem ? (
        <div className="space-y-4">
          <DeskTray
            item={trayItem}
            busy={busy}
            onApprove={() => submitDecision("approved")}
            onReject={() => setNoteOpen("rejected")}
            onEdit={() => setNoteOpen("edited")}
          />

          {noteOpen && (
            <div className="studio-card p-5 space-y-3 border-amber-200">
              <h2 className="section-heading">
                {noteOpen === "rejected"
                  ? "Reject proposal (note required)"
                  : "Edit note & approve proposal"}
              </h2>
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                rows={3}
                placeholder="Write a concise officer note recorded in the audit log..."
                className="w-full rounded-xl border border-[#DDD6C7] bg-white px-4 py-2.5 text-[15px]"
              />
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitDecision(noteOpen, noteText)}
                  className="btn-emerald disabled:opacity-60"
                >
                  {noteOpen === "rejected" ? "Confirm reject" : "Confirm edit & approve"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNoteOpen(null);
                    setNoteText("");
                  }}
                  className="btn-outline"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="studio-desk p-8 text-center space-y-3">
          <ClipboardCheck className="w-8 h-8 text-[#1E4D3B] mx-auto" />
          <h2 className="text-[22px] font-extrabold text-[#15201A]">Tray is clear</h2>
          <p className="text-[15px] text-[#5C6860] max-w-md mx-auto">
            No pending eligibility batches, shortlist releases, appeals, scheduling slots, fairness reviews, or at-risk support flags right now.
          </p>
          <div className="pt-2">
            <Link href="/officer/rules" className="btn-emerald">
              Go to Rule Builder
            </Link>
          </div>
        </div>
      )}

      {/* Recently Decided */}
      <section className="studio-card p-6 space-y-3">
        <h2 className="section-heading">Recently Decided</h2>
        {decided.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">No decisions recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {decided.map((row) => (
              <div
                key={row.id}
                className="rounded-xl border border-[#E5E0D5] bg-[#F6F4EE] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-[#15201A]">{row.title}</p>
                  <p className="font-mono-proof text-[13px] text-[#5C6860]">
                    {row.kind} · {row.decisionNote ?? "Approved"}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[13px] font-semibold uppercase ${
                    row.status === "rejected"
                      ? "bg-rose-50 border border-rose-200 text-rose-700"
                      : "bg-emerald-50 border border-emerald-200 text-emerald-800"
                  }`}
                >
                  {row.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
