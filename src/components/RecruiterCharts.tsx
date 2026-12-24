"use client";

import { CheckCircle2, Loader2, Scale, ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { AnimatedNumber } from "./MotionPrimitives";

export interface RecruiterFunnelData {
  consentedTotal: number;
  eligibleTotal: number;
  matchedStrong: number;
  pendingApproval: number;
  released: number;
  offered: number;
}

/**
 * Architectural horizontal Hiring Funnel Chart matching the 12-step PPT lifecycle.
 */
export function HiringFunnelChart({ funnel }: { funnel: RecruiterFunnelData }) {
  const maxVal = Math.max(1, funnel.consentedTotal);
  const stages = [
    { key: "consented", label: "Consented pool", value: funnel.consentedTotal, color: "#9CB3A6" },
    { key: "eligible", label: "Rule-eligible", value: funnel.eligibleTotal, color: "#4E8970" },
    { key: "matched", label: "Role-matched", value: funnel.matchedStrong, color: "#1E4D3B" },
    { key: "pending", label: "Officer review", value: funnel.pendingApproval, color: "#C27824" },
    { key: "released", label: "Released shortlist", value: funnel.released, color: "#153A2C" },
    { key: "offered", label: "Offers", value: funnel.offered, color: "#10B981" },
  ];

  return (
    <div className="studio-card p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E0D5] pb-2">
        <h2 className="section-heading">Automated hiring funnel</h2>
        <span className="text-[12.5px] font-semibold text-[#5C6860]">
          Live pipeline
        </span>
      </div>

      <div className="space-y-2.5">
        {stages.map((st, idx) => {
          const widthPct = st.value > 0 ? Math.max(6, Math.round((st.value / maxVal) * 100)) : 0;
          return (
            <div key={st.key} className="grid grid-cols-12 items-center gap-2.5">
              <span className="col-span-5 text-[13px] font-semibold text-[#15201A] truncate">
                {st.label}
              </span>
              <div className="col-span-5 h-3.5 rounded-full bg-[#F2EFE7] overflow-hidden">
                {widthPct > 0 && (
                  <div
                    className="h-full rounded-full animate-progress-fill"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: st.color,
                      animationDelay: `${idx * 55}ms`,
                    }}
                  />
                )}
              </div>
              <span className="col-span-2 text-right font-mono-proof text-[13px] font-bold text-[#15201A]">
                <AnimatedNumber value={st.value} duration={420} />
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface SkillCoverageItem {
  skillId: string;
  skillName: string;
  importance: string;
  verifiedCount: number;
  totalConsented: number;
}

/**
 * Verified talent supply distribution across the selected role's required skills.
 */
export function SkillPoolCoverageChart({ skills }: { skills: SkillCoverageItem[] }) {
  return (
    <div className="studio-card p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E0D5] pb-2">
        <h2 className="section-heading">Verified skill supply</h2>
        <span className="text-[12.5px] font-semibold text-[#5C6860]">
          Consented candidates
        </span>
      </div>

      {skills.length === 0 ? (
        <p className="text-[14px] text-[#5C6860]">
          Add required skills in Hiring Requirements to see verified candidate supply.
        </p>
      ) : (
        <div className="space-y-2.5">
          {skills.slice(0, 6).map((sk, idx) => {
            const pct =
              sk.totalConsented > 0
                ? Math.round((sk.verifiedCount / sk.totalConsented) * 100)
                : 0;
            const color =
              sk.importance === "must"
                ? "#1E4D3B"
                : sk.importance === "should"
                  ? "#4E8970"
                  : "#C27824";
            return (
              <div key={sk.skillId} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="font-semibold text-[#15201A] truncate">
                    {sk.skillName}{" "}
                    <span className="text-[11.5px] uppercase text-[#5C6860] font-normal">
                      {sk.importance}
                    </span>
                  </span>
                  <span className="font-mono-proof text-[12.5px] font-bold text-[#15201A] shrink-0">
                    {sk.verifiedCount}/{sk.totalConsented} ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-[#F2EFE7] overflow-hidden">
                  <div
                    className="h-full rounded-full animate-progress-fill"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: color,
                      animationDelay: `${idx * 45}ms`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Compact circular SVG match score gauge displayed on each candidate card.
 */
export function MatchScoreRing({
  score,
  eligible,
}: {
  score: number;
  eligible: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 20;
  const circ = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circ;
  const stroke = !eligible ? "#E11D48" : clamped >= 65 ? "#1E4D3B" : "#C27824";

  return (
    <div className="relative w-12 h-12 shrink-0" aria-label={`Match score ${clamped}%`}>
      <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90">
        <circle cx="24" cy="24" r={radius} fill="none" stroke="#EFEBE2" strokeWidth="4.5" />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={`${dash.toFixed(1)} ${circ.toFixed(1)}`}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono-proof text-[11.5px] font-extrabold text-[#15201A]">
        {clamped}%
      </span>
    </div>
  );
}

/**
 * Visual 4-stage automation pipeline stepper showing AI agent execution up to final human review.
 */
export function AgentPipelineStepper({
  activeStep,
  running,
  fairnessStatus,
}: {
  activeStep: number; // 0..4 (4 = ready / human gate)
  running: boolean;
  fairnessStatus?: "pass" | "flagged" | "insufficient";
}) {
  const steps = [
    { label: "Consent gate", Icon: ShieldCheck },
    { label: "Proof ranking", Icon: Sparkles },
    {
      label: fairnessStatus === "flagged" ? "Fairness flagged" : "Fairness check",
      Icon: Scale,
    },
    { label: "Officer approval", Icon: UserCheck },
  ];

  return (
    <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E0D5] px-4 py-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {steps.map((st, idx) => {
          const done = activeStep > idx;
          const current = running && activeStep === idx;
          const isWarn = idx === 2 && fairnessStatus === "flagged" && done;
          const Icon = st.Icon;

          return (
            <div
              key={st.label}
              className={`flex items-center gap-2 text-[13px] font-semibold transition-all duration-300 ${
                isWarn
                  ? "text-[#9A5E19]"
                  : done
                    ? "text-[#1E4D3B]"
                    : current
                      ? "text-[#C27824]"
                      : "text-[#5C6860]"
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                  isWarn
                    ? "bg-[#FBF3E7] border-[#EAD4B3]"
                    : done
                      ? "bg-[#EAF2EE] border-[#C5DDD2]"
                      : current
                        ? "bg-white border-[#C27824]"
                        : "bg-white border-[#E5E0D5]"
                }`}
              >
                {current ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : done ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Icon className="w-3.5 h-3.5" />
                )}
              </span>
              <span className="truncate">{st.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
