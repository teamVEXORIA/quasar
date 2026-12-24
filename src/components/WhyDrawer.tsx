"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { ContributionRecord, SkillState } from "@/lib/proof/engine";
import { Stamp } from "./Stamp";
import { LedgerLine } from "./LedgerLine";
import { EvidenceSlip } from "./EvidenceSlip";

export interface WhyDrawerData {
  title: string;
  state?: SkillState;
  confidence?: number;
  explanation: string;
  factors: Array<{ label: string; value: string }>;
  contributions?: ContributionRecord[];
  sourceUrls?: Record<string, string | null>;
}

export function WhyDrawer({
  data,
  onClose,
}: {
  data: WhyDrawerData | null;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data, onClose]);

  if (!data || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#15201A]/30 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Why explanation for ${data.title}`}
      onClick={onClose}
    >
      <aside
        className="animate-drawer-in w-full max-w-[480px] h-full overflow-y-auto bg-[#F6F4EE] border-l border-[#DDE1EC] shadow-2xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E5E0D5]">
          <div>
            <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
              Why this result
            </p>
            <h2 className="mt-1 text-[28px] font-extrabold tracking-tight text-[#15201A]">
              {data.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation"
            className="btn-outline min-h-[44px] px-3"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>

        {/* Clean Tonal Summary Card */}
        {data.state && (
          <div className="mt-5 rounded-xl bg-[#F4F1EA] border border-[#DDD6C7] p-4 flex flex-wrap items-center justify-between gap-3">
            <Stamp state={data.state} />
            {typeof data.confidence === "number" && (
              <span className="font-mono-proof text-[14px] font-bold text-[#1E4D3B]">
                Confidence {data.confidence.toFixed(2)}
              </span>
            )}
          </div>
        )}

        <p className="mt-5 text-[16px] leading-relaxed text-[#15201A] font-medium">
          {data.explanation}
        </p>

        {data.factors.length > 0 && (
          <div className="mt-6 studio-card p-4">
            <h3 className="section-heading mb-1">Numbers behind it</h3>
            {data.factors.map((f, idx) => (
              <LedgerLine key={idx} label={f.label} value={f.value} />
            ))}
          </div>
        )}

        {data.contributions && data.contributions.length > 0 && (
          <div className="mt-6 space-y-3">
            <h3 className="section-heading">Evidence trail</h3>
            {data.contributions.map((item) => (
              <EvidenceSlip
                key={item.evidenceId}
                item={item}
                sourceUrl={data.sourceUrls?.[item.evidenceId]}
              />
            ))}
          </div>
        )}
      </aside>
    </div>,
    document.body
  );
}
