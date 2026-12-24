"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import type { SkillState } from "@/lib/proof/engine";
import type { GitHubClaimCheck } from "@/lib/adapters/github";
import { Stamp } from "@/components/Stamp";
import { LedgerLine } from "@/components/LedgerLine";
import { ScrollReveal } from "@/components/ScrollReveal";

interface MentorOption {
  id: string;
  name: string;
  department: string | null;
}

interface PendingMentorItem {
  id: string;
  skillId: string;
  summary: Record<string, unknown>;
}

const SAMPLE_RESUME = `RAHUL MEHTA — B.Tech CSE (2027) | CGPA 7.4
Skills: Python, JavaScript, SQL, Docker, DBMS, React, Node.js, Operating Systems, Computer Networks, OOP, Git, REST APIs, Data Structures, Algorithms.
Projects: Campus Ledger API (FastAPI, Python), Hostel Mess Tracker (React, Express).`;

export function EvidenceClient({
  initialGithub,
  initialLeetcode,
  initialSkillId = "",
  mentors,
  pendingAttestations: initPending,
}: {
  initialGithub: string;
  initialLeetcode: string;
  initialSkillId?: string;
  mentors: MentorOption[];
  pendingAttestations: PendingMentorItem[];
}) {
  const [ghUser, setGhUser] = useState(initialGithub || "");
  const [ghTargetSkill, setGhTargetSkill] = useState(initialSkillId);
  const [ghPreview, setGhPreview] = useState<{
    mode: "repo" | "profile";
    username: string;
    repoFullName?: string;
    profileUrl?: string;
    reposFound: number;
    commits12m?: number;
    languagesDetected: string[];
    languageBreakdown?: Array<{ language: string; bytes: number; percent: number }>;
    frameworksDetected: string[];
    rateLimitRemaining?: number | null;
    claimCheck?: GitHubClaimCheck | null;
    willRead: string[];
    note?: string;
  } | null>(null);
  const [ghResult, setGhResult] = useState<{
    mode: "repo" | "profile";
    username: string;
    repoFullName?: string;
    profileUrl?: string;
    reposFound: number;
    commits12m?: number;
    languageBreakdown?: Array<{ language: string; bytes: number; percent: number }>;
    rateLimitRemaining?: number | null;
    claimCheck?: GitHubClaimCheck | null;
    note?: string;
    changes: Array<{ skillId: string; skillName: string; beforeState: string; afterState: string; confidence: number }>;
  } | null>(null);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghBusy, setGhBusy] = useState(false);

  const [lcUser, setLcUser] = useState(initialLeetcode || "");
  const [lcResult, setLcResult] = useState<{
    username?: string;
    easySolved: number;
    mediumSolved: number;
    hardSolved: number;
    totalSolved: number;
    topTags: Array<{ tag: string; count: number }>;
    note?: string;
  } | null>(null);
  const [lcError, setLcError] = useState<string | null>(null);
  const [lcBusy, setLcBusy] = useState(false);

  const [certSkill, setCertSkill] = useState("docker");
  const [certKind, setCertKind] = useState<"certificate" | "lab" | "competition" | "internship">("certificate");
  const [certTitle, setCertTitle] = useState("");
  const [certIssuer, setCertIssuer] = useState("");
  const [certUrl, setCertUrl] = useState("");
  const [certMsg, setCertMsg] = useState<string | null>(null);
  const [certLinkCheck, setCertLinkCheck] = useState<{
    status: string;
    reachable: boolean;
    httpStatus?: number | null;
    reason?: string | null;
  } | null>(null);
  const [certError, setCertError] = useState<string | null>(null);

  const [mentorSkill, setMentorSkill] = useState("communication");
  const [mentorId, setMentorId] = useState(mentors[0]?.id ?? "");
  const [mentorNote, setMentorNote] = useState("");
  const [pendingAttestations, setPendingAttestations] = useState<PendingMentorItem[]>(initPending);
  const [mentorMsg, setMentorMsg] = useState<string | null>(null);

  const [resumeText, setResumeText] = useState("");
  const [resumeResult, setResumeResult] = useState<{
    total: number;
    verified: number;
    partial: number;
    claimed: number;
    items: Array<{ skillId: string; skillName: string; state: string }>;
  } | null>(null);
  const [resumeBusy, setResumeBusy] = useState(false);

  async function previewGithub() {
    setGhError(null);
    setGhPreview(null);
    if (!ghUser.trim()) {
      setGhError("Enter a GitHub username or repository URL (for example: https://github.com/owner/repo).");
      return;
    }
    setGhBusy(true);
    try {
      const res = await fetch("/api/evidence/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: ghUser.trim(),
          previewOnly: true,
          targetSkillId: ghTargetSkill || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGhError(
          `${data.error ?? "Could not preview this GitHub link."}${
            data.status ? ` [${data.status} · HTTP ${res.status}]` : ` [HTTP ${res.status}]`
          }${
            typeof data.rateLimitRemaining === "number"
              ? ` · Rate limit remaining: ${data.rateLimitRemaining}`
              : ""
          }`
        );
      } else {
        setGhPreview(data);
      }
    } catch {
      setGhError("Network error while reaching GitHub preview API.");
    } finally {
      setGhBusy(false);
    }
  }

  async function syncGithub() {
    setGhError(null);
    setGhResult(null);
    if (!ghUser.trim()) {
      setGhError("Enter a GitHub username or repository URL (for example: https://github.com/owner/repo).");
      return;
    }
    setGhBusy(true);
    try {
      const res = await fetch("/api/evidence/github/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: ghUser.trim(),
          targetSkillId: ghTargetSkill || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGhError(
          `${data.error ?? "GitHub sync failed."}${
            data.status ? ` [${data.status} · HTTP ${res.status}]` : ` [HTTP ${res.status}]`
          }${
            typeof data.rateLimitRemaining === "number"
              ? ` · Rate limit remaining: ${data.rateLimitRemaining}`
              : ""
          }`
        );
      } else {
        setGhResult(data);
      }
    } catch {
      setGhError("Network error while syncing GitHub.");
    } finally {
      setGhBusy(false);
    }
  }

  async function syncLeetCode() {
    setLcError(null);
    setLcResult(null);
    if (!lcUser.trim()) {
      setLcError("Enter a LeetCode username or profile URL (for example: https://leetcode.com/u/neal_wu/).");
      return;
    }
    setLcBusy(true);
    try {
      const res = await fetch("/api/evidence/leetcode/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: lcUser.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLcError(
          `${data.error ?? "LeetCode sync failed."}${
            data.status ? ` [${data.status} · HTTP ${res.status}]` : ` [HTTP ${res.status}]`
          }`
        );
      } else {
        setLcResult(data);
      }
    } catch {
      setLcError("Network error while syncing LeetCode profile.");
    } finally {
      setLcBusy(false);
    }
  }

  async function addCertificate(e: React.FormEvent) {
    e.preventDefault();
    setCertMsg(null);
    setCertError(null);
    setCertLinkCheck(null);
    try {
      const res = await fetch("/api/evidence/certificate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillId: certSkill,
          kind: certKind,
          title: certTitle,
          issuer: certIssuer,
          sourceUrl: certUrl || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setCertMsg(`Saved. Skill state is now ${data.result.state} (${data.result.confidence.toFixed(2)}).`);
        if (data.linkCheck) {
          setCertLinkCheck(data.linkCheck);
        }
        setCertTitle("");
        setCertIssuer("");
        setCertUrl("");
      } else {
        setCertError(data.error ?? "Failed to save.");
      }
    } catch {
      setCertError("Network error while saving certificate evidence.");
    }
  }

  async function requestMentor(e: React.FormEvent) {
    e.preventDefault();
    setMentorMsg(null);
    const res = await fetch("/api/evidence/attest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "request",
        skillId: mentorSkill,
        mentorUserId: mentorId,
        note: mentorNote,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setPendingAttestations((prev) => [
        ...prev,
        { id: data.id, skillId: mentorSkill, summary: { studentNote: mentorNote } },
      ]);
      setMentorMsg("Request sent to faculty mentor.");
      setMentorNote("");
    }
  }

  async function approveAsMentor(evidenceId: string) {
    const res = await fetch("/api/evidence/attest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "approve", evidenceId }),
    });
    if (res.ok) {
      setPendingAttestations((prev) => prev.filter((p) => p.id !== evidenceId));
      setMentorMsg("Mentor sign-off attested and skill recomputed.");
    }
  }

  async function importResume() {
    setResumeBusy(true);
    try {
      const res = await fetch("/api/resume/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: resumeText }),
      });
      if (res.ok) setResumeResult(await res.json());
    } finally {
      setResumeBusy(false);
    }
  }

  return (
    <div className="space-y-8 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
            Proof sources
          </p>
          <h1 className="page-title mt-1">Link evidence</h1>
        </div>
        <Link href="/student/proof" className="btn-moondust">
          <span>Back to My proof</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* 1. GitHub */}
      <ScrollReveal direction="up">
        <section id="github" className="studio-desk p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="section-heading">1. GitHub repository or profile (read-only)</h2>
            <div className="flex flex-wrap gap-3 items-center">
              <label htmlFor="gh-target-skill" className="text-[14px] font-semibold text-[#5C6860]">
                Claim to verify:
              </label>
              <select
                id="gh-target-skill"
                aria-label="Skill claim to verify"
                value={ghTargetSkill}
                onChange={(e) => setGhTargetSkill(e.target.value)}
                className="min-h-[42px] px-3 bg-white border border-[#DDE1EC] rounded-xl text-[14px] font-medium text-[#15201A]"
              >
                <option value="">General sync (all detected skills)</option>
                {SKILL_TAXONOMY.filter((s) => s.kind === "practical" || s.kind === "both").map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                aria-label="GitHub username or repository URL"
                value={ghUser}
                onChange={(e) => setGhUser(e.target.value)}
                placeholder="https://github.com/owner/repo or username"
                className="min-h-[44px] flex-1 min-w-[200px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
              <button type="button" onClick={previewGithub} disabled={ghBusy} className="btn-outline">
                Preview scope
              </button>
              <button type="button" onClick={syncGithub} disabled={ghBusy} className="btn-emerald">
                {ghBusy ? "Syncing..." : "Sync GitHub"}
              </button>
            </div>

            {ghError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700 animate-archetype-fade">
                {ghError}
              </div>
            )}

            {ghPreview && (
              <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-2.5 animate-archetype-fade">
                <p className="text-[15px] font-bold">
                  {ghPreview.mode === "repo" && ghPreview.repoFullName
                    ? `Repository preview: ${ghPreview.repoFullName}`
                    : `Profile preview: @${ghPreview.username} (${ghPreview.reposFound} non-fork repositories)`}
                </p>
                {ghPreview.languageBreakdown && ghPreview.languageBreakdown.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {ghPreview.languageBreakdown.map((l) => (
                      <span
                        key={l.language}
                        className="font-mono-proof text-[13px] px-2.5 py-1 rounded-full bg-white border border-[#DDE1EC] text-[#15201A]"
                      >
                        {l.language} {l.percent}% ({(l.bytes / 1024).toFixed(1)} KB)
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-[14px] text-[#5C6860]">
                  {typeof ghPreview.commits12m === "number"
                    ? `Commits (12m): ${ghPreview.commits12m} · `
                    : ""}
                  Frameworks: {ghPreview.frameworksDetected.join(", ") || "None"}
                  {typeof ghPreview.rateLimitRemaining === "number"
                    ? ` · API quota left: ${ghPreview.rateLimitRemaining}`
                    : ""}
                </p>
                {ghPreview.claimCheck && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-[14px] font-semibold ${
                      ghPreview.claimCheck.verdict === "verified"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : ghPreview.claimCheck.verdict === "weak_evidence"
                          ? "bg-amber-50 border-amber-200 text-[#92400E]"
                          : "bg-rose-50 border-rose-200 text-rose-700"
                    }`}
                  >
                    {ghPreview.claimCheck.verdict === "verified" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    ) : ghPreview.claimCheck.verdict === "weak_evidence" ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C27824]" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                    )}
                    <span>
                      {ghPreview.claimCheck.verdict === "rejected"
                        ? `Claim rejected: ${ghPreview.claimCheck.message}`
                        : ghPreview.claimCheck.verdict === "verified"
                          ? `Claim supported: ${ghPreview.claimCheck.message}`
                          : `Claim partial: ${ghPreview.claimCheck.message}`}
                    </span>
                  </div>
                )}
              </div>
            )}

            {ghResult && (
              <div className="rounded-2xl bg-[#F5F6FA] border border-[#DDE1EC] p-4 space-y-3 animate-archetype-fade">
                {ghResult.note && <p className="text-[14px] text-[#C27824] font-semibold">{ghResult.note}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[15px] font-bold">
                    {ghResult.mode === "repo" && ghResult.repoFullName
                      ? `Synced repository ${ghResult.repoFullName}`
                      : `Synced ${ghResult.reposFound} repositories for @${ghResult.username}`}
                    {typeof ghResult.commits12m === "number" ? ` (${ghResult.commits12m} commits in 12m)` : ""}
                  </p>
                  <div className="flex items-center gap-3">
                    {typeof ghResult.rateLimitRemaining === "number" && (
                      <span className="font-mono-proof text-[12px] text-[#5C6860]">
                        API quota left: {ghResult.rateLimitRemaining}
                      </span>
                    )}
                    {ghResult.profileUrl && (
                      <a
                        href={ghResult.profileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-text text-[14px]"
                      >
                        Open on GitHub
                      </a>
                    )}
                  </div>
                </div>

                {ghResult.languageBreakdown && ghResult.languageBreakdown.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {ghResult.languageBreakdown.map((l) => (
                      <span
                        key={l.language}
                        className="font-mono-proof text-[13px] px-2.5 py-1 rounded-full bg-white border border-[#DDE1EC] text-[#15201A]"
                      >
                        {l.language} {l.percent}% ({(l.bytes / 1024).toFixed(1)} KB)
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  {ghResult.changes.length === 0 ? (
                    <p className="text-[14px] text-[#5C6860]">
                      No mapped programming languages or dependencies were found in this link.
                    </p>
                  ) : (
                    ghResult.changes.map((c) => (
                      <div key={c.skillId} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-[#E5E0D5] last:border-b-0">
                        <span className="text-[15px] font-semibold">
                          {c.skillName}{" "}
                          <span className="font-mono-proof text-[13px] font-normal text-[#5C6860]">
                            ({c.confidence.toFixed(2)})
                          </span>
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="font-mono-proof text-[14px] text-[#5C6860]">{c.beforeState} -&gt;</span>
                          <Stamp state={c.afterState as SkillState} animateSlam={c.afterState === "verified"} />
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {ghResult.claimCheck && (
                  <div
                    className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-[14px] font-semibold ${
                      ghResult.claimCheck.verdict === "verified"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                        : ghResult.claimCheck.verdict === "weak_evidence"
                          ? "bg-amber-50 border-amber-200 text-[#92400E]"
                          : "bg-rose-50 border-rose-200 text-rose-700"
                    }`}
                  >
                    {ghResult.claimCheck.verdict === "verified" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    ) : ghResult.claimCheck.verdict === "weak_evidence" ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C27824]" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                    )}
                    <div>
                      <p className="uppercase tracking-wider font-mono-proof text-[13px]">
                        {ghResult.claimCheck.verdict === "rejected"
                          ? `${ghResult.claimCheck.skillName} Claim Rejected`
                          : ghResult.claimCheck.verdict === "verified"
                            ? `${ghResult.claimCheck.skillName} Claim Verified`
                            : `${ghResult.claimCheck.skillName} Claim Partially Supported`}
                      </p>
                      <p className="mt-0.5 font-normal">{ghResult.claimCheck.message}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-2">
            <p className="section-heading">How GitHub sync works</p>
            <p className="text-[14px] text-[#5C6860]">
              Paste a <strong>specific repository URL</strong> (like{" "}
              <span className="font-mono-proof">https://github.com/owner/java-dsa</span>) to inspect only that repo&apos;s exact languages and commits without wiping other repos.
            </p>
            <p className="text-[14px] text-[#5C6860]">
              Or paste a profile username (like <span className="font-mono-proof">octocat</span>) to scan your top public repositories. Missing or rate-limited links report honest errors without overwriting existing proof.
            </p>
          </aside>
        </section>
      </ScrollReveal>

      {/* 2. LeetCode */}
      <ScrollReveal direction="up">
        <section id="leetcode" className="studio-desk p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="section-heading">2. LeetCode statistics</h2>
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                aria-label="LeetCode username or profile URL"
                value={lcUser}
                onChange={(e) => setLcUser(e.target.value)}
                placeholder="https://leetcode.com/u/your_handle/"
                className="min-h-[44px] flex-1 min-w-[200px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
              <button type="button" onClick={syncLeetCode} disabled={lcBusy} className="btn-emerald">
                {lcBusy ? "Syncing..." : "Sync LeetCode"}
              </button>
            </div>
            {lcError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700 animate-archetype-fade">
                {lcError}
              </div>
            )}
            {lcResult && (
              <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-1.5 animate-archetype-fade">
                {lcResult.note && <p className="text-[14px] text-[#C27824] font-semibold">{lcResult.note}</p>}
                <p className="font-mono-proof text-[15px] font-bold">
                  Solved {lcResult.totalSolved}: Easy {lcResult.easySolved} · Medium {lcResult.mediumSolved} · Hard {lcResult.hardSolved}
                </p>
                <p className="text-[14px] text-[#5C6860]">
                  Top tags: {lcResult.topTags.map((t) => `${t.tag} (${t.count})`).join(", ") || "None"}
                </p>
              </div>
            )}
          </div>
          <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
            <p className="text-[14px] text-[#5C6860]">
              100+ solved with 25+ mediums verifies Data Structures and Algorithms.
            </p>
          </aside>
        </section>
      </ScrollReveal>

      {/* 3. Certificates & Labs */}
      <ScrollReveal direction="up">
        <section className="studio-desk p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={addCertificate} className="lg:col-span-8 space-y-4">
            <h2 className="section-heading">3. Certificates, labs &amp; competitions</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={certSkill}
                onChange={(e) => setCertSkill(e.target.value)}
                className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              >
                {SKILL_TAXONOMY.map((sk) => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
              <select
                value={certKind}
                onChange={(e) => setCertKind(e.target.value as typeof certKind)}
                className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              >
                <option value="certificate">Certificate</option>
                <option value="lab">Academic lab work</option>
                <option value="competition">Hackathon / competition</option>
                <option value="internship">Internship letter</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={certTitle}
                onChange={(e) => setCertTitle(e.target.value)}
                placeholder="Title (e.g. Docker Essentials)"
                className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
              <input
                type="text"
                required
                value={certIssuer}
                onChange={(e) => setCertIssuer(e.target.value)}
                placeholder="Issuer or lab name"
                className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
            </div>
            <input
              type="url"
              value={certUrl}
              onChange={(e) => setCertUrl(e.target.value)}
              placeholder="Checkable credential URL (optional)"
              className="w-full min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
            />
            <button type="submit" className="btn-moondust">Attach evidence</button>
            {certError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
                {certError}
              </div>
            )}
            {certMsg && <p className="text-[15px] text-emerald-700 font-semibold">{certMsg}</p>}
            {certLinkCheck && (
              <div
                className={`rounded-2xl border px-4 py-3 text-[14px] space-y-1 ${
                  certLinkCheck.reachable
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-amber-50 border-amber-200 text-[#92400E]"
                }`}
              >
                <p className="font-mono-proof font-bold uppercase text-[13px]">
                  Link check: {certLinkCheck.status}
                  {typeof certLinkCheck.httpStatus === "number"
                    ? ` (HTTP ${certLinkCheck.httpStatus})`
                    : ""}
                </p>
                {certLinkCheck.reason && <p>{certLinkCheck.reason}</p>}
              </div>
            )}
          </form>
          <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
            <p className="text-[14px] text-[#5C6860]">
              Certificates with a checkable URL add 0.50 (strong). Without a URL they stay Observed (0.20).
            </p>
          </aside>
        </section>
      </ScrollReveal>

      {/* 4. Mentor Sign-off */}
      <ScrollReveal direction="up">
        <section id="mentor" className="studio-desk p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <h2 className="section-heading">4. Faculty mentor sign-off</h2>
            <form onSubmit={requestMentor} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={mentorSkill}
                  onChange={(e) => setMentorSkill(e.target.value)}
                  className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                >
                  {SKILL_TAXONOMY.map((sk) => (
                    <option key={sk.id} value={sk.id}>{sk.name}</option>
                  ))}
                </select>
                <select
                  value={mentorId}
                  onChange={(e) => setMentorId(e.target.value)}
                  className="min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
                >
                  {mentors.map((m) => (
                    <option key={m.id} value={m.id}>{m.name} ({m.department ?? "Faculty"})</option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={mentorNote}
                onChange={(e) => setMentorNote(e.target.value)}
                placeholder="Short note (e.g. Demonstrated viva in SE Lab)"
                className="w-full min-h-[44px] px-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
              />
              <button type="submit" className="btn-moondust">Request mentor attestation</button>
            </form>
            {mentorMsg && <p className="text-[15px] text-emerald-700 font-semibold">{mentorMsg}</p>}
            {pendingAttestations.length > 0 && (
              <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-2">
                <p className="font-mono-proof text-[14px] text-[#5C6860]">Faculty quick-attest tray</p>
                {pendingAttestations.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-1.5 border-b border-[#E5E0D5] last:border-b-0">
                    <span className="text-[15px]">{p.skillId} — {String(p.summary.studentNote ?? "Pending review")}</span>
                    <button type="button" onClick={() => approveAsMentor(p.id)} className="btn-emerald py-1.5 px-3 text-[14px] min-h-[38px]">
                      Attest (+0.70)
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
            <p className="text-[14px] text-[#5C6860]">
              Mentor sign-off lets faculty verify offline projects and communication skills fairly.
            </p>
          </aside>
        </section>
      </ScrollReveal>

      {/* 5. One-time Resume Claim Import */}
      <ScrollReveal direction="up">
        <section id="resume" className="studio-desk p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="section-heading">5. One-time resume claim import</h2>
              <button type="button" onClick={() => setResumeText(SAMPLE_RESUME)} className="btn-text">
                Load sample resume
              </button>
            </div>
            <textarea
              rows={4}
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Paste text from your existing resume to compare claims against verified proof..."
              className="w-full p-3.5 bg-white border border-[#DDE1EC] rounded-xl text-[15px]"
            />
            <button
              type="button"
              disabled={resumeBusy || resumeText.trim().length < 10}
              onClick={importResume}
              className="btn-emerald"
            >
              {resumeBusy ? "Checking claims..." : "Check my resume claims"}
            </button>

            {resumeResult && (
              <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-5 space-y-3 animate-archetype-fade">
                <p className="text-[20px] font-extrabold text-[#15201A]">
                  {resumeResult.total} skills on your resume.{" "}
                  <span className="text-emerald-700">{resumeResult.verified} verified.</span>{" "}
                  <span className="text-[#1E3A8A]">{resumeResult.partial} partial.</span>{" "}
                  <span className="text-[#5C6860]">{resumeResult.claimed} still claims.</span>
                </p>
                {resumeResult.items.map((item) => (
                  <LedgerLine key={item.skillId} label={item.skillName} value={item.state} />
                ))}
              </div>
            )}
          </div>
          <aside className="lg:col-span-4 rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
            <p className="text-[14px] text-[#5C6860]">
              Nothing is discarded. Unproved resume skills stay Claimed until you verify them.
            </p>
          </aside>
        </section>
      </ScrollReveal>
    </div>
  );
}
