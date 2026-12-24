"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Plus, Save, Sparkles, X } from "lucide-react";

export interface RequirementSkillItem {
  id: string;
  name: string;
  importance: "must" | "should" | "nice";
  level: "basic" | "working" | "strong";
}

export interface RequirementDriveItem {
  driveId: string;
  stage: string;
  mode: "On-campus" | "Online" | "Hybrid";
  companyName: string;
  contactName: string;
  contactEmail: string;
  companyNotes: string;
  roleId: string;
  title: string;
  jdText: string;
  packageRange: string;
  minCgpa: number;
  maxBacklogs: number;
  skills: RequirementSkillItem[];
}

export function RequirementsClient({
  initialItems,
  skillOptions,
}: {
  initialItems: RequirementDriveItem[];
  skillOptions: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [items, setItems] = useState<RequirementDriveItem[]>(initialItems);
  const [editingId, setEditingId] = useState<string | null>(initialItems[0]?.driveId ?? null);

  const activeItem = items.find((i) => i.driveId === editingId) ?? items[0] ?? null;

  const [companyName, setCompanyName] = useState(activeItem?.companyName ?? "");
  const [contactName, setContactName] = useState(activeItem?.contactName ?? "");
  const [contactEmail, setContactEmail] = useState(activeItem?.contactEmail ?? "");
  const [companyNotes, setCompanyNotes] = useState(activeItem?.companyNotes ?? "");
  const [title, setTitle] = useState(activeItem?.title ?? "");
  const [jdText, setJdText] = useState(activeItem?.jdText ?? "");
  const [packageRange, setPackageRange] = useState(activeItem?.packageRange ?? "");
  const [mode, setMode] = useState<"On-campus" | "Online" | "Hybrid">(
    activeItem?.mode ?? "On-campus"
  );
  const [minCgpa, setMinCgpa] = useState(String(activeItem?.minCgpa ?? 6.5));
  const [maxBacklogs, setMaxBacklogs] = useState(String(activeItem?.maxBacklogs ?? 0));
  const [skills, setSkills] = useState<RequirementSkillItem[]>(activeItem?.skills ?? []);
  const [addSkillId, setAddSkillId] = useState(skillOptions[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function loadItem(item: RequirementDriveItem) {
    setEditingId(item.driveId);
    setCompanyName(item.companyName);
    setContactName(item.contactName);
    setContactEmail(item.contactEmail);
    setCompanyNotes(item.companyNotes);
    setTitle(item.title);
    setJdText(item.jdText);
    setPackageRange(item.packageRange);
    setMode(item.mode);
    setMinCgpa(String(item.minCgpa));
    setMaxBacklogs(String(item.maxBacklogs));
    setSkills(item.skills);
    setNotice(null);
    setError(null);
  }

  function addSkill() {
    if (!addSkillId || skills.some((s) => s.id === addSkillId)) return;
    const found = skillOptions.find((o) => o.id === addSkillId);
    if (!found) return;
    setSkills((prev) => [
      ...prev,
      { id: found.id, name: found.name, importance: "should", level: "working" },
    ]);
  }

  function removeSkill(id: string) {
    setSkills((prev) => prev.filter((s) => s.id !== id));
  }

  function updateImportance(id: string, importance: "must" | "should" | "nice") {
    setSkills((prev) => prev.map((s) => (s.id === id ? { ...s, importance } : s)));
  }

  async function saveChanges(autoExtractSkills: boolean) {
    if (!activeItem) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/recruiter/requirements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driveId: activeItem.driveId,
          companyName,
          contactName,
          contactEmail,
          companyNotes,
          title,
          jdText,
          packageRange,
          mode,
          minCgpa: Number(minCgpa) || 0,
          maxBacklogs: Number(maxBacklogs) || 0,
          autoExtractSkills,
          skills: skills.map((s) => ({
            skillId: s.id,
            importance: s.importance,
            level: s.level,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not save hiring requirements.");
        return;
      }

      const updatedSkills: RequirementSkillItem[] = (json.skills ?? []).map(
        (s: { id: string; name: string; importance: string; level: string }) => ({
          id: s.id,
          name: s.name,
          importance:
            s.importance === "must" || s.importance === "nice" ? s.importance : "should",
          level:
            s.level === "basic" || s.level === "strong" ? s.level : "working",
        })
      );

      setSkills(updatedSkills);
      setItems((prev) =>
        prev.map((item) =>
          item.driveId === activeItem.driveId
            ? {
                ...item,
                companyName,
                contactName,
                contactEmail,
                companyNotes,
                title,
                jdText,
                packageRange,
                mode,
                minCgpa: Number(minCgpa) || 0,
                maxBacklogs: Number(maxBacklogs) || 0,
                skills: updatedSkills,
              }
            : item
        )
      );

      setNotice(
        autoExtractSkills && json.extractedCount > 0
          ? `Saved hiring info and auto-extracted ${json.extractedCount} new skill(s) from the JD.`
          : "Hiring info saved. Automated candidate matching now uses these updated requirements."
      );
      router.refresh();
    } catch {
      setError("Network error while saving hiring info.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wider text-[#5C6860]">
            Editable Company &amp; Drive Criteria
          </p>
          <h1 className="page-title mt-1">Role Requirements</h1>
        </div>
        <Link href="/recruiter/search" className="btn-moondust">
          <span>Match candidates</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="studio-desk p-8 text-[15px] text-[#5C6860]">
          No drives are currently assigned to your recruiter account.
        </div>
      ) : (
        <>
          {items.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {items.map((item) => (
                <button
                  key={item.driveId}
                  type="button"
                  onClick={() => loadItem(item)}
                  className={`px-4 py-2 rounded-full text-[13.5px] font-semibold border transition-colors cursor-pointer ${
                    item.driveId === activeItem?.driveId
                      ? "bg-[#1E4D3B] border-[#1E4D3B] text-white"
                      : "bg-white border-[#DDD6C7] text-[#15201A] hover:border-[#1E4D3B]"
                  }`}
                >
                  {item.companyName} — {item.title}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl bg-[#EAF2EE] border border-[#C5DDD2] px-4 py-3 inline-flex items-center gap-2 text-[14px] font-semibold text-[#1E4D3B]">
              <CheckCircle2 className="w-4 h-4" />
              <span>{notice}</span>
            </div>
          )}

          {activeItem && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 8 Cols: Editable Role & JD */}
              <section className="lg:col-span-8 studio-desk p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D5] pb-3">
                  <h2 className="section-heading">Role &amp; Job Description</h2>
                  <span className="pill-stone text-[12px]">{activeItem.stage}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#5C6860]">Role title</span>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] font-semibold text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#5C6860]">Package range</span>
                    <input
                      type="text"
                      value={packageRange}
                      onChange={(e) => setPackageRange(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#5C6860]">Min CGPA</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="10"
                      value={minCgpa}
                      onChange={(e) => setMinCgpa(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#5C6860]">Max backlogs</span>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={maxBacklogs}
                      onChange={(e) => setMaxBacklogs(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[13px] font-semibold text-[#5C6860]">Drive mode</span>
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as "On-campus" | "Online" | "Hybrid")}
                      className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                    >
                      <option value="On-campus">On-campus</option>
                      <option value="Online">Online</option>
                      <option value="Hybrid">Hybrid</option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#5C6860]">Job description</span>
                  <textarea
                    rows={5}
                    value={jdText}
                    onChange={(e) => setJdText(e.target.value)}
                    className="w-full p-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14.5px] leading-relaxed text-[#15201A] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                  />
                </label>

                {/* Required Skills Editor */}
                <div className="space-y-3 pt-2 border-t border-[#E5E0D5]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="section-heading">Required skills ({skills.length})</h3>
                    <div className="flex items-center gap-2">
                      <select
                        value={addSkillId}
                        onChange={(e) => setAddSkillId(e.target.value)}
                        className="min-h-[36px] px-2.5 bg-white border border-[#DDD6C7] rounded-lg text-[13.5px]"
                      >
                        {skillOptions.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={addSkill}
                        className="btn-outline min-h-[36px] px-3 py-1 text-[13px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {skills.map((s) => (
                      <div
                        key={s.id}
                        className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-[#FAF9F6] border border-[#DDD6C7] text-[13.5px]"
                      >
                        <span className="font-semibold text-[#15201A]">{s.name}</span>
                        <select
                          aria-label={`${s.name} importance`}
                          value={s.importance}
                          onChange={(e) =>
                            updateImportance(s.id, e.target.value as "must" | "should" | "nice")
                          }
                          className="bg-transparent text-[12px] font-semibold text-[#1E4D3B] focus:outline-none cursor-pointer"
                        >
                          <option value="must">must</option>
                          <option value="should">should</option>
                          <option value="nice">nice</option>
                        </select>
                        <button
                          type="button"
                          aria-label={`Remove ${s.name}`}
                          onClick={() => removeSkill(s.id)}
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[#5C6860] hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-3 border-t border-[#E5E0D5]">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveChanges(false)}
                    className="btn-emerald disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? "Saving..." : "Save changes"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveChanges(true)}
                    className="btn-moondust disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Save &amp; auto-extract skills</span>
                  </button>
                </div>
              </section>

              {/* Right 4 Cols: Editable Company Contact Info */}
              <aside className="lg:col-span-4 studio-card p-6 space-y-4">
                <h2 className="section-heading border-b border-[#E5E0D5] pb-2">Company details</h2>
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#5C6860]">Company name</span>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#5C6860]">HR contact name</span>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#5C6860]">Contact email</span>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[13px] font-semibold text-[#5C6860]">Hiring notes</span>
                  <textarea
                    rows={3}
                    value={companyNotes}
                    onChange={(e) => setCompanyNotes(e.target.value)}
                    placeholder="Bond terms, location, interview format..."
                    className="w-full p-3 bg-[#FAF9F6] border border-[#DDD6C7] rounded-xl text-[14px] focus:bg-white focus:border-[#1E4D3B] focus:outline-none"
                  />
                </label>
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
