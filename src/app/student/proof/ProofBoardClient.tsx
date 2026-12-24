"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import type { ContributionRecord, SkillState } from "@/lib/proof/engine";
import { SKILL_BY_ID, SKILL_GROUPS, SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import { Stamp } from "@/components/Stamp";
import { ProofTicks } from "@/components/ProofTicks";
import { EvidenceSlip } from "@/components/EvidenceSlip";
import { WhyDrawer, type WhyDrawerData } from "@/components/WhyDrawer";

export interface ProofRowItem {
  skillId: string;
  skillName: string;
  group: string;
  kind: string;
  state: SkillState;
  confidence: number;
  explanation: string;
  contributions: ContributionRecord[];
  expiresAt: string | null;
  hiddenFromRecruiters: boolean;
  whatWouldRaise: { label: string; href: string };
  sourceUrls: Record<string, string | null>;
}

export function ProofBoardClient({ initialItems }: { initialItems: ProofRowItem[] }) {
  const [items, setItems] = useState<ProofRowItem[]>(initialItems);
  const [filter, setFilter] = useState<"all" | "verified" | "needs_proof" | "expiring">("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(initialItems[0]?.skillId ?? null);
  const [drawerData, setDrawerData] = useState<WhyDrawerData | null>(null);
  const [addingSkillId, setAddingSkillId] = useState("");
  const [busy, setBusy] = useState(false);

  const verifiedCount = useMemo(
    () => items.filter((i) => i.state === "verified").length,
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return items.filter((item) => {
      if (q && !item.skillName.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === "verified") return item.state === "verified";
      if (filter === "needs_proof") return item.state !== "verified";
      if (filter === "expiring") {
        if (!item.expiresAt) return item.state === "expired";
        const days = (new Date(item.expiresAt).getTime() - now) / 86400000;
        return days <= 45;
      }
      return true;
    });
  }, [items, filter, search]);

  const unaddedSkills = useMemo(() => {
    const existing = new Set(items.map((i) => i.skillId));
    return SKILL_TAXONOMY.filter((s) => !existing.has(s.id));
  }, [items]);

  async function openWhy(skillId: string) {
    const res = await fetch(`/api/profile/skill/${encodeURIComponent(skillId)}/why`);
    if (res.ok) {
      setDrawerData(await res.json());
    }
  }

  async function addManualSkill() {
    if (!addingSkillId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_skill", skillId: addingSkillId }),
      });
      if (res.ok) {
        const sk = SKILL_BY_ID.get(addingSkillId)!;
        const newItem: ProofRowItem = {
          skillId: sk.id,
          skillName: sk.name,
          group: sk.group,
          kind: sk.kind,
          state: "claimed",
          confidence: 0,
          explanation: `${sk.name} is Claimed. No verified evidence is attached yet.`,
          contributions: [],
          expiresAt: null,
          hiddenFromRecruiters: false,
          whatWouldRaise: {
            label:
              sk.kind === "theoretical" || sk.kind === "both"
                ? `Take the 10-question ${sk.name} test`
                : `Link a repository that uses ${sk.name}`,
            href:
              sk.kind === "theoretical" || sk.kind === "both"
                ? `/student/tests/${sk.id}`
                : `/student/evidence?skill=${sk.id}#github`,
          },
          sourceUrls: {},
        };
        setItems((prev) => [newItem, ...prev]);
        setExpandedId(sk.id);
        setAddingSkillId("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden(skillId: string, nextHidden: boolean) {
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_hidden", skillId, hidden: nextHidden }),
    });
    if (res.ok) {
      setItems((prev) =>
        prev.map((i) => (i.skillId === skillId ? { ...i, hiddenFromRecruiters: nextHidden } : i))
      );
    }
  }

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
            Living skill ledger
          </p>
          <h1 className="page-title mt-1">My proof</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Choose a skill to add as claimed"
            value={addingSkillId}
            onChange={(e) => setAddingSkillId(e.target.value)}
            className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
          >
            <option value="">Add a skill claim...</option>
            {unaddedSkills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.group})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!addingSkillId || busy}
            onClick={addManualSkill}
            className="btn-moondust"
          >
            Add claim
          </button>
        </div>
      </div>

      {/* Unified Studio Desk */}
      <div className="studio-desk">
        <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-5 sm:px-7 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex flex-wrap bg-[#E7ECF5] p-1 rounded-2xl border border-[#D4DAE6] gap-1" role="tablist" aria-label="Filter skills">
            {(
              [
                { key: "all", label: "All" },
                { key: "verified", label: "Verified" },
                { key: "needs_proof", label: "Needs proof" },
                { key: "expiring", label: "Expiring soon" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                onClick={() => setFilter(tab.key)}
                className={`px-4 py-1.5 rounded-xl text-[14px] font-semibold transition-all cursor-pointer ${
                  filter === tab.key
                    ? "bg-[#111111] text-white shadow-xs"
                    : "text-[#525866] hover:text-[#15201A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5C6860] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search skills"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search skill or group..."
                className="min-h-[40px] w-full sm:w-[230px] pl-9 pr-3 bg-white border border-[#DDE1EC] rounded-full text-[14px]"
              />
            </div>

            <div className="bg-[#111114] border border-[#3F3F46] px-4 py-1.5 rounded-2xl text-white font-mono-proof text-[14px]">
              <span className="text-[#A1A1AA] mr-2">Verified</span>
              <span className="font-bold text-emerald-400">
                {verifiedCount}/{items.length}
              </span>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-7 bg-[#F8FAFC] space-y-8">
          {SKILL_GROUPS.map((group) => {
            const groupItems = filtered.filter((i) => i.group === group);
            if (groupItems.length === 0) return null;

            return (
              <section key={group} className="space-y-3">
                <h2 className="section-heading">{group}</h2>
                <div className="space-y-3">
                  {groupItems.map((item) => {
                    const isOpen = expandedId === item.skillId;
                    const expiryStr = item.expiresAt
                      ? new Date(item.expiresAt).toLocaleDateString("en-IN", {
                          month: "short",
                          year: "numeric",
                        })
                      : "No proof date";

                    return (
                      <div key={item.skillId} className="studio-card p-4 sm:p-5 transition-all">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : item.skillId)}
                            className="text-left flex flex-wrap items-center gap-3.5 cursor-pointer group"
                          >
                            <span className="text-[20px] font-bold text-[#15201A] group-hover:text-[#1E4D3B] transition-colors">
                              {item.skillName}
                            </span>
                            <Stamp state={item.state} />
                            <ProofTicks confidence={item.confidence} state={item.state} showExpiredStrike />
                          </button>

                          <div className="flex items-center gap-4">
                            <span
                              className={`font-mono-proof text-[14px] text-[#5C6860] ${
                                item.state === "expired" ? "line-through text-rose-700" : ""
                              }`}
                            >
                              {item.state === "verified" ? `Re-verify ${expiryStr}` : expiryStr}
                            </span>
                            <button
                              type="button"
                              onClick={() => openWhy(item.skillId)}
                              className="btn-text"
                            >
                              Why this state?
                            </button>
                          </div>
                        </div>

                        <p className="mt-1.5 text-[15px] text-[#5C6860]">{item.explanation}</p>

                        {isOpen && (
                          <div className="mt-4 pt-4 border-t border-[#E5E0D5] grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-archetype-fade">
                            <div className="lg:col-span-8 space-y-3">
                              {item.contributions.length === 0 ? (
                                <div className="rounded-xl bg-[#F6F4EE] border border-dashed border-[#C8C2B3] p-4 text-[15px] text-[#5C6860]">
                                  No evidence slips attached yet.
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {item.contributions.map((c) => (
                                    <EvidenceSlip
                                      key={c.evidenceId}
                                      item={c}
                                      sourceUrl={item.sourceUrls[c.evidenceId]}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>

                            <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-3">
                              <p className="section-heading">What would raise this</p>
                              <p className="text-[15px] font-medium text-[#15201A]">
                                {item.whatWouldRaise.label}
                              </p>
                              <Link
                                href={item.whatWouldRaise.href}
                                className={item.state === "verified" ? "btn-moondust w-full" : "btn-emerald w-full"}
                              >
                                <span>{item.whatWouldRaise.label}</span>
                                <ArrowRight className="w-4 h-4" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => toggleHidden(item.skillId, !item.hiddenFromRecruiters)}
                                className="btn-outline w-full text-[14px]"
                              >
                                {item.hiddenFromRecruiters
                                  ? "Hidden from recruiters (Show)"
                                  : "Hide from recruiters"}
                              </button>
                            </aside>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <WhyDrawer data={drawerData} onClose={() => setDrawerData(null)} />
    </div>
  );
}
