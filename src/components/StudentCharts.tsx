"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AnimatedNumber } from "./MotionPrimitives";

export interface RadarSkillDatum {
  skillId: string;
  label: string;
  studentScore: number; // 0..1
  targetScore: number; // 0..1
  state: string;
  importance: "must" | "should" | "nice";
}

function shortLabel(text: string): string {
  if (text.length <= 13) return text;
  if (text === "Data Structures") return "DSA";
  if (text === "Operating Systems") return "OS";
  if (text === "Computer Networks") return "Networks";
  if (text === "Object-Oriented Prog.") return "OOP";
  if (text === "Problem Solving") return "Problem Solv.";
  if (text === "Communication") return "Comm.";
  return text.slice(0, 12) + "…";
}

/**
 * Institutional Radar Polygon Chart comparing verified student confidence
 * against a target company's required proficiency levels.
 */
export function CompanySkillRadar({
  companyName,
  data,
}: {
  companyName: string;
  data: RadarSkillDatum[];
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  if (data.length < 3) {
    return (
      <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E0D5] p-6 text-[14px] text-[#5C6860]">
        Add more required skills for {companyName} to render the radar comparison.
      </div>
    );
  }

  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 104;
  const labelRadius = 132;
  const n = data.length;

  const angleFor = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pointAt = (i: number, value: number, r = radius) => {
    const a = angleFor(i);
    return {
      x: cx + Math.cos(a) * r * value,
      y: cy + Math.sin(a) * r * value,
    };
  };

  const toPolygon = (values: number[]) =>
    values
      .map((v, i) => {
        const pt = pointAt(i, Math.max(0.04, Math.min(1, v)));
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(" ");

  const targetPoly = toPolygon(data.map((d) => d.targetScore));
  const studentPoly = toPolygon(data.map((d) => d.studentScore));
  const levels = [0.25, 0.5, 0.75, 1];
  const active = activeIdx !== null ? data[activeIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-heading">{companyName} skill radar</h2>
        </div>
        <div className="flex items-center gap-4 text-[12.5px] font-semibold text-[#5C6860]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-[2px] bg-[#1E4D3B]" />
            You
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0 border-t-2 border-dashed border-[#C27824]" />
            Target
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-7 flex justify-center">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="w-full max-w-[330px] h-auto overflow-visible"
            role="img"
            aria-label={`${companyName} skill match radar chart`}
          >
            {/* Concentric polygon grid */}
            {levels.map((lvl) => (
              <polygon
                key={lvl}
                points={toPolygon(data.map(() => lvl))}
                fill={lvl === 1 ? "#FAF9F6" : "none"}
                stroke="#E4DFD3"
                strokeWidth={lvl === 0.75 ? "1.1" : "0.85"}
              />
            ))}

            {/* Radial axes */}
            {data.map((d, i) => {
              const end = pointAt(i, 1);
              const isAct = activeIdx === i;
              return (
                <line
                  key={d.skillId}
                  x1={cx}
                  y1={cy}
                  x2={end.x}
                  y2={end.y}
                  stroke={isAct ? "#1E4D3B" : "#E4DFD3"}
                  strokeWidth={isAct ? "1.6" : "0.85"}
                />
              );
            })}

            {/* Company target polygon */}
            <polygon
              points={targetPoly}
              fill="rgba(194, 120, 36, 0.08)"
              stroke="#C27824"
              strokeWidth="2"
              strokeDasharray="5 4"
            />

            {/* Student verified polygon */}
            <polygon
              points={studentPoly}
              fill="rgba(30, 77, 59, 0.22)"
              stroke="#1E4D3B"
              strokeWidth="2.4"
              className="transition-all duration-500 ease-out"
            />

            {/* Interactive axis labels & invisible hit zones */}
            {data.map((d, i) => {
              const lbl = pointAt(i, 1, labelRadius);
              const isAct = activeIdx === i;
              const anchor =
                lbl.x < cx - 14 ? "end" : lbl.x > cx + 14 ? "start" : "middle";
              const stPt = pointAt(i, Math.max(0.04, d.studentScore));
              return (
                <g
                  key={`lbl-${d.skillId}`}
                  onMouseEnter={() => setActiveIdx(i)}
                  onMouseLeave={() => setActiveIdx(null)}
                  className="cursor-pointer"
                >
                  <circle cx={stPt.x} cy={stPt.y} r="14" fill="transparent" />
                  <rect
                    x={
                      anchor === "end"
                        ? lbl.x - 76
                        : anchor === "start"
                          ? lbl.x - 4
                          : lbl.x - 40
                    }
                    y={lbl.y - 12}
                    width="80"
                    height="24"
                    fill="transparent"
                  />
                  <text
                    x={lbl.x}
                    y={lbl.y + 4}
                    textAnchor={anchor}
                    fontSize="12"
                    fontWeight={isAct ? "800" : "600"}
                    fill={isAct ? "#1E4D3B" : "#15201A"}
                  >
                    {shortLabel(d.label)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Crisp Side Readout (replaces dense text) */}
        <div className="md:col-span-5 space-y-2">
          <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E0D5] p-3.5 min-h-[76px] flex flex-col justify-center">
            {active ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[14px] font-bold text-[#15201A]">{active.label}</span>
                  <span className="font-mono-proof text-[12px] uppercase text-[#C27824] font-semibold">
                    {active.importance}
                  </span>
                </div>
                <p className="mt-1 font-mono-proof text-[13px] text-[#5C6860]">
                  You <strong className="text-[#1E4D3B]">{Math.round(active.studentScore * 100)}%</strong> · Target{" "}
                  <strong className="text-[#C27824]">{Math.round(active.targetScore * 100)}%</strong> ·{" "}
                  {active.state.replace(/_/g, " ")}
                </p>
              </>
            ) : (
              <>
                <p className="text-[13px] font-bold text-[#15201A]">Hover any axis</p>
                <p className="text-[12.5px] text-[#5C6860]">
                  Compare your proof against {companyName} targets.
                </p>
              </>
            )}
          </div>

          <div className="space-y-1">
            {data.slice(0, 6).map((d, i) => {
              const gap = d.targetScore - d.studentScore;
              const met = gap <= 0.01;
              return (
                <button
                  key={d.skillId}
                  type="button"
                  onMouseEnter={() => setActiveIdx(i)}
                  onMouseLeave={() => setActiveIdx(null)}
                  className={`w-full px-3 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 text-[13px] transition-colors cursor-pointer ${
                    activeIdx === i
                      ? "bg-[#EAF2EE] border-[#1E4D3B]"
                      : "bg-white border-[#EFECE4] hover:border-[#C5DDD2]"
                  }`}
                >
                  <span className="font-semibold text-[#15201A] truncate">{d.label}</span>
                  <span
                    className={`font-mono-proof text-[12px] font-bold shrink-0 ${
                      met ? "text-[#1E4D3B]" : "text-[#C27824]"
                    }`}
                  >
                    {met
                      ? `${Math.round(d.studentScore * 100)}%`
                      : `-${Math.round(gap * 100)}%`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface ProofBreakdownCounts {
  verified: number;
  evidenceLinked: number;
  observed: number;
  claimed: number;
}

/**
 * Thick Architectural Donut Ring summarizing skill verification state mix.
 */
export function ProofBreakdownDonut({ counts }: { counts: ProofBreakdownCounts }) {
  const total = Math.max(
    1,
    counts.verified + counts.evidenceLinked + counts.observed + counts.claimed
  );
  const rawTotal =
    counts.verified + counts.evidenceLinked + counts.observed + counts.claimed;
  const verifiedPct = Math.round((counts.verified / total) * 100);

  const radius = 56;
  const stroke = 16;
  const circ = 2 * Math.PI * radius;
  const gapPx = rawTotal > 0 ? 3 : 0;

  const segments = [
    { key: "verified", label: "Verified", value: counts.verified, color: "#1E4D3B" },
    { key: "linked", label: "Evidence-linked", value: counts.evidenceLinked, color: "#4E8970" },
    { key: "observed", label: "Observed", value: counts.observed, color: "#C27824" },
    { key: "claimed", label: "Claimed", value: counts.claimed, color: "#DDD6C7" },
  ].filter((s) => s.value > 0);

  let offsetAcc = 0;
  const arcs = segments.map((seg) => {
    const segLen = (seg.value / total) * circ;
    const drawLen = Math.max(0, segLen - (segments.length > 1 ? gapPx : 0));
    const dashOffset = -offsetAcc;
    offsetAcc += segLen;
    return { ...seg, drawLen, dashOffset };
  });

  return (
    <div className="space-y-4">
      <h2 className="section-heading">Proof mix</h2>
      <div className="flex items-center gap-5">
        <div className="relative w-[136px] h-[136px] shrink-0">
          <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90" role="img" aria-label="Skill verification mix chart">
            <circle
              cx="72"
              cy="72"
              r={radius}
              fill="none"
              stroke="#F0EDE4"
              strokeWidth={stroke}
            />
            {arcs.map((arc) => (
              <circle
                key={arc.key}
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={stroke}
                strokeDasharray={`${arc.drawLen.toFixed(1)} ${circ.toFixed(1)}`}
                strokeDashoffset={arc.dashOffset.toFixed(1)}
                className="transition-all duration-700 ease-out"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono-proof text-[24px] font-extrabold text-[#15201A] leading-none">
              <AnimatedNumber value={verifiedPct} suffix="%" />
            </span>
            <span className="text-[12px] font-semibold text-[#5C6860] mt-1">
              verified
            </span>
          </div>
        </div>

        <div className="flex-1 space-y-2 min-w-0">
          {[
            { label: "Verified", value: counts.verified, color: "#1E4D3B" },
            { label: "Linked", value: counts.evidenceLinked, color: "#4E8970" },
            { label: "Observed", value: counts.observed, color: "#C27824" },
            { label: "Claimed", value: counts.claimed, color: "#DDD6C7" },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between gap-2 text-[13.5px]">
              <span className="inline-flex items-center gap-2 text-[#15201A] font-medium truncate">
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
              </span>
              <span className="font-mono-proof font-bold text-[#15201A]">{item.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface DriveFitBarItem {
  driveId: string;
  roleId: string;
  companyName: string;
  dateLabel: string;
  matched: number;
  partial: number;
  missing: number;
  total: number;
  eligible: boolean | null;
}

/**
 * Horizontal stacked fit chart comparing student readiness across upcoming campus drives.
 */
export function DriveFitComparisonChart({ drives }: { drives: DriveFitBarItem[] }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-heading">Drive fit comparison</h2>
        <div className="flex items-center gap-3 text-[12px] font-semibold text-[#5C6860]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1E4D3B]" />
            Verified
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#C27824]" />
            Partial
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E5E0D5]" />
            Gap
          </span>
        </div>
      </div>

      <div className="space-y-2.5">
        {drives.map((d) => {
          const denom = Math.max(1, d.total);
          const mPct = (d.matched / denom) * 100;
          const pPct = (d.partial / denom) * 100;
          const gPct = Math.max(0, 100 - mPct - pPct);

          return (
            <Link
              key={d.driveId}
              href={`/student/companies/${d.roleId}`}
              className="group block rounded-xl bg-[#FAF9F6] border border-[#E5E0D5] hover:border-[#1E4D3B] px-4 py-3 transition-all"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[14px] font-bold text-[#15201A] truncate group-hover:text-[#1E4D3B]">
                    {d.companyName}
                  </span>
                  <span className="font-mono-proof text-[12px] text-[#5C6860] shrink-0">
                    {d.dateLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {d.eligible !== null && (
                    <span
                      className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${
                        d.eligible
                          ? "bg-[#EAF2EE] text-[#1E4D3B]"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {d.eligible ? "Eligible" : "Hold"}
                    </span>
                  )}
                  <span className="font-mono-proof text-[13px] font-extrabold text-[#15201A]">
                    {d.matched + d.partial}/{d.total}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#5C6860] group-hover:text-[#1E4D3B] group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>

              <div className="h-3 w-full rounded-full overflow-hidden flex gap-[2px] bg-white border border-[#E5E0D5] p-[1px]">
                {mPct > 0 && (
                  <div
                    className="h-full rounded-l-full bg-[#1E4D3B] animate-progress-fill"
                    style={{ width: `${mPct}%` }}
                  />
                )}
                {pPct > 0 && (
                  <div
                    className="h-full bg-[#C27824] animate-progress-fill"
                    style={{ width: `${pPct}%` }}
                  />
                )}
                {gPct > 0 && (
                  <div
                    className="h-full rounded-r-full bg-[#EAE5D9]"
                    style={{ width: `${gPct}%` }}
                  />
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export interface BulletSkillDatum {
  skillId: string;
  skillName: string;
  importance: "must" | "should" | "nice";
  studentConfidence: number; // 0..1
  targetConfidence: number; // 0..1
  state: string;
}

/**
 * Stephen-Few-style Bullet Chart for role skill gap analysis.
 * Replaces verbose text comparisons with clear quantitative bars and target ticks.
 */
export function RoleSkillBulletChart({
  roleTitle,
  skills,
}: {
  roleTitle: string;
  skills: BulletSkillDatum[];
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <div className="studio-desk p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E0D5] pb-3">
        <div>
          <h2 className="section-heading">Skill readiness vs. {roleTitle}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[12px] font-semibold text-[#5C6860]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-[2px] bg-[#1E4D3B]" />
            Verified
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2 rounded-[2px] bg-[#C27824]" />
            Partial
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-0.5 h-3.5 bg-[#15201A]" />
            Target
          </span>
        </div>
      </div>

      <div className="space-y-3">
        {skills.map((sk) => {
          const pct = Math.round(Math.max(0, Math.min(1, sk.studentConfidence)) * 100);
          const targetPct = Math.round(Math.max(0, Math.min(1, sk.targetConfidence)) * 100);
          const met = pct >= targetPct;
          const isHov = hovered === sk.skillId;
          const barColor =
            sk.state === "verified"
              ? "bg-[#1E4D3B]"
              : sk.state === "evidence_linked" || sk.state === "observed"
                ? "bg-[#C27824]"
                : "bg-[#B8B1A2]";

          return (
            <div
              key={sk.skillId}
              onMouseEnter={() => setHovered(sk.skillId)}
              onMouseLeave={() => setHovered(null)}
              className={`rounded-xl px-3.5 py-2.5 border transition-colors ${
                isHov
                  ? "bg-[#FAF9F6] border-[#1E4D3B]/40"
                  : "bg-white border-transparent"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[14px] font-bold text-[#15201A] truncate">
                    {sk.skillName}
                  </span>
                  <span className="font-mono-proof text-[11px] uppercase px-2 py-0.5 rounded-full bg-[#F2EFE7] text-[#5C6860]">
                    {sk.importance}
                  </span>
                </div>
                <span
                  className={`font-mono-proof text-[12.5px] font-bold ${
                    met ? "text-[#1E4D3B]" : "text-[#C27824]"
                  }`}
                >
                  {pct}% / {targetPct}% {met ? "met" : `(-${targetPct - pct}%)`}
                </span>
              </div>

              <div className="relative h-4 rounded-md overflow-hidden bg-[#F2EFE7]">
                {/* Qualitative band backgrounds */}
                <div className="absolute inset-y-0 left-0 w-[45%] bg-[#EDE8DC]" />
                <div className="absolute inset-y-0 left-[45%] w-[25%] bg-[#F4F0E6]" />
                <div className="absolute inset-y-0 left-[70%] right-0 bg-[#EAF2EE]/80" />

                {/* Actual student bar */}
                <div
                  className={`relative h-full rounded-r-sm animate-progress-fill ${barColor}`}
                  style={{ width: `${Math.max(pct, sk.state === "claimed" ? 4 : 0)}%` }}
                />

                {/* Required target vertical datum tick */}
                <div
                  className="absolute inset-y-0 w-[2.5px] bg-[#15201A] rounded-full"
                  style={{ left: `calc(${targetPct}% - 1px)` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
