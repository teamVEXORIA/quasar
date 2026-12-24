"use client";

import { useEffect } from "react";
import { Check, Pencil, X } from "lucide-react";
import { LedgerLine } from "./LedgerLine";

export interface DeskTrayItem {
  id: string;
  agentName: string;
  kind: string;
  title: string;
  proposalLines: Array<{ label: string; value: string }>;
  evidenceLines: Array<{ label: string; value: string }>;
  ruleVersion?: string;
}

export function DeskTray({
  item,
  onApprove,
  onReject,
  onEdit,
  busy = false,
}: {
  item: DeskTrayItem;
  onApprove: () => void;
  onReject: () => void;
  onEdit: () => void;
  busy?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "a" || e.key === "A") onApprove();
      if (e.key === "r" || e.key === "R") onReject();
      if (e.key === "e" || e.key === "E") onEdit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onApprove, onReject, onEdit]);

  return (
    <section className="studio-desk animate-archetype-fade">
      <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-[15px] font-bold text-[#1E4D3B]">
          <span className="w-2 h-2 rounded-full bg-[#10B981] animate-telemetry-pulse" />
          Prepared by {item.agentName}
        </span>
        {item.ruleVersion && (
          <span className="pill-stone font-mono-proof">
            {item.ruleVersion}
          </span>
        )}
      </div>

      <div className="p-6 sm:p-8">
        <h2 className="text-[26px] font-extrabold tracking-tight text-[#15201A] leading-snug">
          {item.title}
        </h2>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="studio-card p-5">
            <h3 className="section-heading mb-2">What the agent proposes</h3>
            {item.proposalLines.map((line, i) => (
              <LedgerLine key={i} label={line.label} value={line.value} />
            ))}
          </div>
          <div className="studio-card p-5">
            <h3 className="section-heading mb-2">Evidence behind it</h3>
            {item.evidenceLines.map((line, i) => (
              <LedgerLine key={i} label={line.label} value={line.value} />
            ))}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#E5E0D5] flex flex-wrap items-center gap-3">
          <button type="button" onClick={onApprove} disabled={busy} className="btn-emerald">
            <Check className="w-4 h-4" />
            <span>Approve [A]</span>
          </button>
          <button type="button" onClick={onReject} disabled={busy} className="btn-outline">
            <X className="w-4 h-4" />
            <span>Reject with note [R]</span>
          </button>
          <button type="button" onClick={onEdit} disabled={busy} className="btn-moondust">
            <Pencil className="w-4 h-4" />
            <span>Edit then approve [E]</span>
          </button>
        </div>
      </div>
    </section>
  );
}
