"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BRAND } from "@/lib/config/brand";
import { ProvenaLogoMark } from "@/components/ProvenaLogo";

const PURPOSES = [
  {
    key: "profile_building" as const,
    title: "Skill profile building",
    desc: "Compute your verified skill states and plain-language explanations.",
  },
  {
    key: "github_reading" as const,
    title: "GitHub public repository reading",
    desc: "Read public repo names, languages, commit dates, and dependency files.",
  },
  {
    key: "leetcode_reading" as const,
    title: "LeetCode statistics reading",
    desc: "Read solved counts by difficulty and problem tags.",
  },
  {
    key: "mock_analytics" as const,
    title: "Mock drive practice report",
    desc: "Store your aptitude, coding, and interview scores to guide your roadmap.",
  },
  {
    key: "recruiter_sharing" as const,
    title: "Share verified skills with approved recruiters",
    desc: "Off by default. Turn on only when you want visiting companies to find you.",
  },
];

export default function ConsentPage() {
  const router = useRouter();
  const [selected, setSelected] = useState<Record<string, boolean>>({
    profile_building: false,
    github_reading: false,
    leetcode_reading: false,
    mock_analytics: false,
    recruiter_sharing: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function saveConsents(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const purposes = PURPOSES.map((p) => ({
        purpose: p.key,
        granted: Boolean(selected[p.key]),
      }));
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purposes }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save consent");
        return;
      }
      router.push("/student/today");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <header className="flex items-center justify-between pb-4 border-b border-[#E5E0D5]">
        <div className="flex items-center gap-2.5">
          <ProvenaLogoMark className="w-8 h-8 shadow-xs rounded-[7px]" />
          <span className="text-[22px] font-extrabold">{BRAND.name}</span>
        </div>
        <span className="font-mono-proof text-[14px] px-3 py-1 rounded-full bg-[#F0EDE4] border border-[#E5E0D5] text-[#5C6860]">
          {BRAND.noticeVersion}
        </span>
      </header>

      <section className="space-y-2">
        <h1 className="page-title">Before we read anything</h1>
        <p className="text-[17px] text-[#5C6860]">
          Nothing is read until you choose what to allow. No box is pre-ticked.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="studio-card p-5">
          <h2 className="section-heading">What we read</h2>
          <p className="mt-2 text-[15px] text-[#15201A]">
            Public repository names, languages, commit dates, dependency file names, and LeetCode solved counts.
          </p>
        </div>
        <div className="studio-card p-5">
          <h2 className="section-heading">What we never do</h2>
          <p className="mt-2 text-[15px] text-[#15201A]">
            Never write to your code, never read private repositories, never track keystrokes, camera, or tabs.
          </p>
        </div>
        <div className="studio-card p-5">
          <h2 className="section-heading">How to leave</h2>
          <p className="mt-2 text-[15px] text-[#15201A]">
            Withdraw consent anytime in one tap from Privacy, export your data, or delete your account.
          </p>
        </div>
      </div>

      <form onSubmit={saveConsents} className="studio-desk p-6 sm:p-8 space-y-4">
        <h2 className="section-heading">Choose each purpose separately</h2>
        <div className="space-y-3">
          {PURPOSES.map((p) => (
            <label
              key={p.key}
              className="studio-card p-4 flex items-start gap-4 cursor-pointer hover:border-[#1E4D3B]/50 transition-colors"
            >
              <input
                type="checkbox"
                checked={Boolean(selected[p.key])}
                onChange={(e) =>
                  setSelected((prev) => ({ ...prev, [p.key]: e.target.checked }))
                }
                className="mt-1 w-5 h-5 accent-[#1E4D3B]"
              />
              <div>
                <span className="block text-[17px] font-semibold text-[#15201A]">{p.title}</span>
                <span className="block text-[15px] text-[#5C6860]">{p.desc}</span>
              </div>
            </label>
          ))}
        </div>

        {error && <p className="text-[16px] text-rose-700 font-semibold">{error}</p>}

        <div className="pt-2 flex flex-wrap items-center gap-4">
          <button type="submit" disabled={saving} className="btn-emerald">
            {saving ? "Saving choices..." : "Save choices and continue"}
          </button>
          <a href="/student/today" className="btn-text">
            Skip for now (read nothing)
          </a>
        </div>
      </form>
    </main>
  );
}
