"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BarChart3, CheckCircle2, Plus } from "lucide-react";
import { TerrainMosaic, type TerrainTile } from "@/components/TerrainMosaic";
import { SKILL_TAXONOMY } from "@/lib/proof/taxonomy";

export interface CohortSkillBreakdown extends TerrainTile {
  partialCount: number;
  claimedCount: number;
}

export interface InterventionMetrics {
  totalStudents?: number;
  verifiedCount?: number;
  verifiedPct?: number;
  avgConfidence?: number;
  measuredAt?: string;
}

export interface InterventionRow {
  id: string;
  skillId: string;
  skillName: string;
  title: string;
  branch: string;
  heldOnIso: string;
  before: InterventionMetrics;
  after: InterventionMetrics | null;
}

export function CohortClient({
  tiles,
  totalStudents,
  initialInterventions,
}: {
  tiles: CohortSkillBreakdown[];
  totalStudents: number;
  initialInterventions: InterventionRow[];
}) {
  const router = useRouter();
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(
    tiles[0]?.skillId ?? null
  );
  const [interventions, setInterventions] = useState<InterventionRow[]>(initialInterventions);
  const [formSkillId, setFormSkillId] = useState<string>(tiles[0]?.skillId ?? "sql");
  const [formTitle, setFormTitle] = useState<string>("");
  const [formBranch, setFormBranch] = useState<string>("All");
  const [busy, setBusy] = useState(false);
  const [measuringId, setMeasuringId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = tiles.find((t) => t.skillId === selectedSkillId) ?? null;

  function prefillWorkshop(tile: CohortSkillBreakdown) {
    setFormSkillId(tile.skillId);
    setFormTitle(`${tile.skillName} Proof Sprint & Lab Clinic`);
    setNotice(`Pre-filled workshop form for ${tile.skillName}.`);
    setError(null);
  }

  async function createIntervention(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch("/api/officer/interventions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillId: formSkillId,
          title: formTitle.trim(),
          branch: formBranch,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not create intervention.");
      } else {
        const created = json.intervention;
        const skillName =
          SKILL_TAXONOMY.find((s) => s.id === created.skillId)?.name ?? created.skillId;
        setInterventions((prev) => [
          {
            id: created.id,
            skillId: created.skillId,
            skillName,
            title: created.title,
            branch: formBranch,
            heldOnIso: new Date(created.heldOn).toISOString(),
            before: created.before ?? {},
            after: created.after ?? null,
          },
          ...prev,
        ]);
        setFormTitle("");
        setNotice(`Intervention created with baseline snapshot (${created.before?.verifiedPct ?? 0}% verified).`);
        router.refresh();
      }
    } catch {
      setError("Network error while creating intervention.");
    } finally {
      setBusy(false);
    }
  }

  async function measureAfter(id: string) {
    setError(null);
    setNotice(null);
    setMeasuringId(id);
    try {
      const res = await fetch("/api/officer/interventions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not measure post-intervention snapshot.");
      } else {
        const updatedAfter = json.intervention?.after ?? null;
        setInterventions((prev) =>
          prev.map((item) => (item.id === id ? { ...item, after: updatedAfter } : item))
        );
        setNotice(`Measured updated verified coverage (${updatedAfter?.verifiedPct ?? 0}%).`);
        router.refresh();
      }
    } catch {
      setError("Network error while measuring intervention.");
    } finally {
      setMeasuringId(null);
    }
  }

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div>
        <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
          Live Cohort Skill Coverage · {totalStudents} Active Students
        </p>
        <h1 className="page-title mt-1">Cohort Overview</h1>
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

      {/* Mosaic + Selected Skill Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 studio-desk p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-heading">Verified Skill Coverage Mosaic</h2>
            <span className="text-[13px] text-[#5C6860]">Click any tile to inspect breakdown</span>
          </div>
          {tiles.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">No skill records found yet for this cohort.</p>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[480px]">
                <TerrainMosaic
                  tiles={tiles}
                  selectedSkillId={selectedSkillId}
                  onSelectSkill={(tile) => setSelectedSkillId(tile.skillId)}
                />
              </div>
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 studio-card p-6 space-y-4">
          <h2 className="section-heading">Selected Skill Breakdown</h2>
          {!selected ? (
            <p className="text-[14px] text-[#5C6860]">Select a skill tile from the mosaic.</p>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-[22px] font-extrabold text-[#15201A]">{selected.skillName}</p>
                <p className="font-mono-proof text-[13px] text-[#5C6860]">
                  {totalStudents > 0
                    ? `${Math.round((selected.verifiedCount / totalStudents) * 100)}% verified coverage`
                    : "No active students"}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                  <p className="font-mono-proof text-[20px] font-extrabold text-[#1E4D3B]">
                    {selected.verifiedCount}
                  </p>
                  <p className="text-[12px] font-semibold text-emerald-800">Verified</p>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-center">
                  <p className="font-mono-proof text-[20px] font-extrabold text-[#C27824]">
                    {selected.partialCount}
                  </p>
                  <p className="text-[12px] font-semibold text-[#C27824]">Partial</p>
                </div>
                <div className="rounded-xl bg-[#F0EDE4] border border-[#E5E0D5] p-3 text-center">
                  <p className="font-mono-proof text-[20px] font-extrabold text-[#15201A]">
                    {selected.claimedCount}
                  </p>
                  <p className="text-[12px] font-semibold text-[#5C6860]">Claimed</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => prefillWorkshop(selected)}
                className="btn-emerald w-full"
              >
                <Plus className="w-4 h-4" />
                <span>Pre-fill workshop</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Interventions Tracker */}
      <section className="studio-desk p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono-proof text-[13px] uppercase text-[#5C6860] inline-flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#1E4D3B]" />
              <span>Interventions Tracker</span>
            </p>
            <h2 className="section-heading mt-0.5">Workshops &amp; Verified Proof Lift</h2>
          </div>
        </div>

        <form onSubmit={createIntervention} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 space-y-1">
            <label htmlFor="intervention-skill" className="text-[13px] font-semibold text-[#5C6860]">
              Target Skill
            </label>
            <select
              id="intervention-skill"
              value={formSkillId}
              onChange={(e) => setFormSkillId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
            >
              {SKILL_TAXONOMY.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5 space-y-1">
            <label htmlFor="intervention-title" className="text-[13px] font-semibold text-[#5C6860]">
              Workshop / Intervention Title
            </label>
            <input
              id="intervention-title"
              type="text"
              required
              minLength={3}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="SQL Query Lab & Verification Sprint"
              className="w-full min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
            />
          </div>

          <div className="md:col-span-2 space-y-1">
            <label htmlFor="intervention-branch" className="text-[13px] font-semibold text-[#5C6860]">
              Branch
            </label>
            <select
              id="intervention-branch"
              value={formBranch}
              onChange={(e) => setFormBranch(e.target.value)}
              className="w-full min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
            >
              <option value="All">All</option>
              <option value="CSE">CSE</option>
              <option value="IT">IT</option>
              <option value="ECE">ECE</option>
              <option value="Mechanical">Mechanical</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button type="submit" disabled={busy} className="btn-emerald w-full disabled:opacity-60">
              {busy ? "Saving..." : "Launch"}
            </button>
          </div>
        </form>

        {interventions.length === 0 ? (
          <p className="text-[15px] text-[#5C6860]">
            No interventions logged yet. Pre-fill a workshop from a skill tile above to capture its baseline verified percentage.
          </p>
        ) : (
          <div className="space-y-3">
            {interventions.map((row) => {
              const beforePct = Number(row.before?.verifiedPct ?? 0);
              const afterPct = row.after ? Number(row.after.verifiedPct ?? 0) : null;
              const delta = afterPct !== null ? afterPct - beforePct : null;
              const dateStr = new Date(row.heldOnIso).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              });
              return (
                <div
                  key={row.id}
                  className="rounded-xl border border-[#E5E0D5] bg-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#15201A]">{row.title}</p>
                    <p className="font-mono-proof text-[13px] text-[#5C6860]">
                      {row.skillName} · {row.branch} · {dateStr}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-1.5 font-mono-proof text-[14px] text-[#15201A]">
                      <span>Before {beforePct}%</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#5C6860]" />
                      <span>{afterPct !== null ? `After ${afterPct}%` : "Pending measurement"}</span>
                    </div>

                    {delta !== null && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[12px] font-semibold font-mono-proof ${
                          delta > 0
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : delta < 0
                              ? "bg-rose-50 border-rose-200 text-rose-700"
                              : "bg-[#F0EDE4] border-[#E5E0D5] text-[#5C6860]"
                        }`}
                      >
                        {delta > 0 ? `+${delta}%` : `${delta}%`} lift
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={measuringId === row.id}
                      onClick={() => measureAfter(row.id)}
                      className="btn-outline min-h-[38px] px-3 py-1.5 text-[13px] disabled:opacity-60"
                    >
                      {measuringId === row.id ? "Measuring..." : "Measure after"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
