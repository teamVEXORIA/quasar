"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Play, Plus, Scale, Trash2 } from "lucide-react";
import {
  ruleToSentence,
  type RuleCondition,
  type RuleDefinition,
  type RuleDiffItem,
  type RuleFact,
  type RuleOperator,
} from "@/lib/eligibility/rules";

export interface DriveRuleBundle {
  driveId: string;
  companyName: string;
  roleTitle: string;
  stage: string;
  activeRuleSetId: string | null;
  versions: Array<{
    id: string;
    name: string;
    version: number;
    sentence: string;
    definition: RuleDefinition;
    createdAtIso: string;
    diffFromPrevious: RuleDiffItem[];
  }>;
}

const BRANCH_OPTIONS = ["CSE", "IT", "ECE", "Mechanical"];

export function RulesBuilderClient({
  drives,
  skillOptions,
}: {
  drives: DriveRuleBundle[];
  skillOptions: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [selectedDriveId, setSelectedDriveId] = useState(drives[0]?.driveId ?? "");
  const activeDrive = drives.find((d) => d.driveId === selectedDriveId) ?? drives[0];

  const [conditions, setConditions] = useState<RuleCondition[]>(
    activeDrive?.versions[0]?.definition?.all ?? [
      { fact: "cgpa", op: ">=", value: 6.5 },
      { fact: "active_backlogs", op: "<=", value: 0 },
      { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
    ]
  );

  const [saving, setSaving] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastBatch, setLastBatch] = useState<{
    eligibleCount: number;
    ineligibleCount: number;
    totalEvaluated: number;
    failureReasons: Array<{ reason: string; count: number }>;
  } | null>(null);

  function selectDrive(driveId: string) {
    setSelectedDriveId(driveId);
    setMessage(null);
    setError(null);
    setLastBatch(null);
    const found = drives.find((d) => d.driveId === driveId);
    if (found?.versions[0]?.definition?.all) {
      setConditions(found.versions[0].definition.all);
    }
  }

  function updateCondition(idx: number, patch: Partial<RuleCondition>) {
    setConditions((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  }

  function changeFact(idx: number, fact: RuleFact) {
    const defaults: Record<RuleFact, RuleCondition> = {
      cgpa: { fact: "cgpa", op: ">=", value: 7.0 },
      active_backlogs: { fact: "active_backlogs", op: "<=", value: 0 },
      branch: { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
      batch: { fact: "batch", op: "==", value: 2027 },
      verified_skill_count: { fact: "verified_skill_count", op: ">=", value: 2 },
      has_verified_skill: { fact: "has_verified_skill", op: "includes", value: "sql" },
    };
    setConditions((prev) => prev.map((c, i) => (i === idx ? defaults[fact] : c)));
  }

  function addCondition() {
    setConditions((prev) => [
      ...prev,
      { fact: "has_verified_skill", op: "includes", value: skillOptions[0]?.id ?? "sql" },
    ]);
  }

  function removeCondition(idx: number) {
    if (conditions.length <= 1) return;
    setConditions((prev) => prev.filter((_, i) => i !== idx));
  }

  function toggleBranch(idx: number, branch: string) {
    const cur = conditions[idx];
    const list = Array.isArray(cur.value) ? cur.value.map(String) : [];
    const next = list.includes(branch) ? list.filter((b) => b !== branch) : [...list, branch];
    updateCondition(idx, { value: next.length > 0 ? next : [branch] });
  }

  const ruleName = activeDrive
    ? `${activeDrive.companyName} - ${activeDrive.roleTitle}`
    : "Eligibility Rule";
  const previewSentence = ruleToSentence({ name: ruleName, all: conditions });

  async function saveNewVersion() {
    if (!activeDrive) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const res = await fetch("/api/officer/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driveId: activeDrive.driveId,
          definition: { name: ruleName, all: conditions },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not save rule version.");
      } else {
        setMessage(`Saved immutable Rule v${json.ruleSet.version}.`);
        router.refresh();
      }
    } catch {
      setError("Network error while saving rule version.");
    } finally {
      setSaving(false);
    }
  }

  async function runEligibilityAgent() {
    if (!activeDrive) return;
    setError(null);
    setMessage(null);
    setEvaluating(true);
    try {
      const res = await fetch(`/api/officer/drives/${activeDrive.driveId}/evaluate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Eligibility Agent failed.");
      } else {
        setLastBatch({
          eligibleCount: json.eligibleCount,
          ineligibleCount: json.ineligibleCount,
          totalEvaluated: json.totalEvaluated,
          failureReasons: json.failureReasons ?? [],
        });
        setMessage(
          `Eligibility Agent proposed ${json.eligibleCount} eligible / ${json.ineligibleCount} ineligible. Review in Approval Tray.`
        );
      }
    } catch {
      setError("Network error while running Eligibility Agent.");
    } finally {
      setEvaluating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Immutable Versioned Policies
          </p>
          <h1 className="page-title mt-1">Sentence Rule Builder</h1>
          <p className="mt-1 text-[16px] text-[#5C6860]">
            Every edit saves a new immutable version—old eligibility decisions remain permanently auditable.
          </p>
        </div>

        <button
          type="button"
          onClick={runEligibilityAgent}
          disabled={evaluating || !activeDrive}
          className="btn-emerald disabled:opacity-60"
        >
          <Play className="w-4 h-4" />
          <span>{evaluating ? "Evaluating cohort..." : "Run Eligibility Agent"}</span>
        </button>
      </div>

      {/* Drive Selector */}
      <div className="flex flex-wrap gap-2.5">
        {drives.map((d) => {
          const active = d.driveId === activeDrive?.driveId;
          return (
            <button
              key={d.driveId}
              type="button"
              onClick={() => selectDrive(d.driveId)}
              className={`px-4 py-2 rounded-2xl border text-[15px] font-semibold transition-all cursor-pointer ${
                active
                  ? "bg-[#1E4D3B] border-[#1E4D3B] text-white"
                  : "bg-white border-[#DDE1EC] text-[#15201A] hover:border-[#1E4D3B]"
              }`}
            >
              {d.companyName} — {d.roleTitle}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[14px] font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            {message}
          </span>
          {lastBatch && (
            <button
              type="button"
              onClick={() => router.push("/officer/tray")}
              className="btn-text inline-flex items-center gap-1"
            >
              <span>Open Approval Tray</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {lastBatch && (
        <section className="studio-card p-5 space-y-3">
          <h2 className="section-heading">Latest Eligibility Agent Proposal</h2>
          <div className="flex flex-wrap gap-4 font-mono-proof text-[15px]">
            <span>Total evaluated: <strong>{lastBatch.totalEvaluated}</strong></span>
            <span className="text-emerald-700">Eligible: <strong>{lastBatch.eligibleCount}</strong></span>
            <span className="text-rose-700">Ineligible: <strong>{lastBatch.ineligibleCount}</strong></span>
          </div>
          {lastBatch.failureReasons.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {lastBatch.failureReasons.slice(0, 5).map((r) => (
                <span
                  key={r.reason}
                  className="px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-[14px] text-rose-800"
                >
                  {r.reason}: <strong>{r.count}</strong>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Main Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 studio-desk p-6 sm:p-7 space-y-5">
          <div className="rounded-xl bg-[#EAF2EE] border border-[#C5DDD2] p-5 space-y-1.5">
            <p className="font-mono-proof text-[12.5px] text-[#1E4D3B] font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5" />
              Live Rule Preview
            </p>
            <p className="text-[17px] font-semibold text-[#15201A] leading-snug">{previewSentence}</p>
          </div>

          <div className="space-y-3">
            {conditions.map((cond, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-[#DDE1EC] bg-white p-4 flex flex-wrap items-center gap-3"
              >
                <select
                  value={cond.fact}
                  onChange={(e) => changeFact(idx, e.target.value as RuleFact)}
                  className="rounded-xl border border-[#DDD6C7] bg-[#F6F4EE] px-3 py-2 text-[14px] font-semibold text-[#15201A]"
                >
                  <option value="cgpa">CGPA</option>
                  <option value="active_backlogs">Active backlogs</option>
                  <option value="branch">Branch</option>
                  <option value="batch">Batch</option>
                  <option value="verified_skill_count">Verified skill count</option>
                  <option value="has_verified_skill">Has verified skill</option>
                </select>

                {(cond.fact === "cgpa" ||
                  cond.fact === "active_backlogs" ||
                  cond.fact === "verified_skill_count" ||
                  cond.fact === "batch") && (
                  <>
                    <select
                      value={cond.op}
                      onChange={(e) => updateCondition(idx, { op: e.target.value as RuleOperator })}
                      className="rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px] font-mono-proof"
                    >
                      {cond.fact === "active_backlogs" ? (
                        <>
                          <option value="<=">&lt;=</option>
                          <option value="==">==</option>
                        </>
                      ) : cond.fact === "batch" ? (
                        <>
                          <option value="==">==</option>
                          <option value=">=">&gt;=</option>
                        </>
                      ) : (
                        <>
                          <option value=">=">&gt;=</option>
                          <option value=">">&gt;</option>
                          <option value="<=">&lt;=</option>
                        </>
                      )}
                    </select>
                    <input
                      type="number"
                      step={cond.fact === "cgpa" ? "0.1" : "1"}
                      value={Number(cond.value)}
                      onChange={(e) => updateCondition(idx, { value: Number(e.target.value) })}
                      className="w-24 rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px] font-mono-proof"
                    />
                  </>
                )}

                {cond.fact === "branch" && (
                  <div className="flex flex-wrap gap-2">
                    {BRANCH_OPTIONS.map((b) => {
                      const active = Array.isArray(cond.value) && cond.value.map(String).includes(b);
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => toggleBranch(idx, b)}
                          className={`px-3 py-1.5 rounded-lg border text-[14px] font-semibold cursor-pointer ${
                            active
                              ? "bg-[#1E4D3B] border-[#1E4D3B] text-white"
                              : "bg-[#F6F4EE] border-[#E5E0D5] text-[#5C6860]"
                          }`}
                        >
                          {b}
                        </button>
                      );
                    })}
                  </div>
                )}

                {cond.fact === "has_verified_skill" && (
                  <select
                    value={String(cond.value)}
                    onChange={(e) => updateCondition(idx, { value: e.target.value })}
                    className="rounded-xl border border-[#DDD6C7] bg-white px-3 py-2 text-[14px] font-medium"
                  >
                    {skillOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                {conditions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeCondition(idx)}
                    className="ml-auto p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                    aria-label="Remove condition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5E0D5]">
            <button type="button" onClick={addCondition} className="btn-moondust">
              <Plus className="w-4 h-4" />
              <span>Add condition</span>
            </button>

            <button
              type="button"
              onClick={saveNewVersion}
              disabled={saving}
              className="btn-emerald disabled:opacity-60"
            >
              <span>{saving ? "Saving version..." : "Save as new version"}</span>
            </button>
          </div>
        </section>

        {/* Version History */}
        <aside className="lg:col-span-4 studio-card p-5 space-y-3">
          <h2 className="section-heading">Version History</h2>
          {activeDrive?.versions.length === 0 ? (
            <p className="text-[14px] text-[#5C6860]">No saved versions yet.</p>
          ) : (
            <div className="space-y-3">
              {activeDrive?.versions.map((v) => (
                <div
                  key={v.id}
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    v.id === activeDrive.activeRuleSetId
                      ? "bg-emerald-50/60 border-emerald-200"
                      : "bg-[#F6F4EE] border-[#E5E0D5]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-proof text-[14px] font-bold text-[#15201A]">
                      Version v{v.version}
                    </span>
                    {v.id === activeDrive.activeRuleSetId && (
                      <span className="text-[13px] font-semibold text-emerald-800">Active</span>
                    )}
                  </div>
                  <p className="text-[14px] text-[#5C6860]">{v.sentence}</p>
                  {v.diffFromPrevious.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {v.diffFromPrevious.map((d, i) => (
                        <span
                          key={i}
                          className="font-mono-proof text-[12px] px-2 py-0.5 rounded bg-white border border-[#DDE1EC] text-[#15201A]"
                        >
                          {d.kind}: {d.after ?? d.before}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
