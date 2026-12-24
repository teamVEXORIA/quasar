"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Stamp } from "@/components/Stamp";
import { LedgerLine } from "@/components/LedgerLine";
import { WhyDrawer, type WhyDrawerData } from "@/components/WhyDrawer";
import type { ContributionRecord, SkillState } from "@/lib/proof/engine";

interface QuestionItem {
  id: string;
  topic: string;
  difficulty: string;
  prompt: string;
  options: string[];
  demoAnswerIndex?: number;
}

interface TestSubmitResult {
  skillId: string;
  skillName: string;
  correct: number;
  total: number;
  scorePercent: number;
  topicBreakdown: Array<{ topic: string; correct: number; total: number }>;
  missed: Array<{
    prompt: string;
    topic: string;
    yourAnswer: string;
    rightAnswer: string;
    explanation: string;
  }>;
  skillResult: {
    state: SkillState;
    confidence: number;
    explanation: string;
    contributions: ContributionRecord[];
  };
}

export function SkillTestClient({
  skillId,
  skillName,
}: {
  skillId: string;
  skillName: string;
}) {
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [secondsGuide, setSecondsGuide] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<TestSubmitResult | null>(null);
  const [drawerData, setDrawerData] = useState<WhyDrawerData | null>(null);

  useEffect(() => {
    if (!attemptId || result) return;
    setSecondsGuide(60);
    const id = setInterval(() => {
      setSecondsGuide((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [attemptId, currentIdx, result]);

  async function startTest() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/tests/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start test.");
        return;
      }
      setAttemptId(data.attemptId);
      setQuestions(data.questions);
      setCurrentIdx(0);
      setAnswers({});
    } finally {
      setStarting(false);
    }
  }

  function fillDemo80Percent() {
    const next: Record<string, number> = {};
    questions.forEach((q, idx) => {
      if (typeof q.demoAnswerIndex === "number") {
        next[q.id] = idx < 8 ? q.demoAnswerIndex : (q.demoAnswerIndex + 1) % 4;
      }
    });
    setAnswers(next);
    setCurrentIdx(questions.length - 1);
  }

  async function submitTest() {
    if (!attemptId) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tests/${attemptId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Submit failed.");
        return;
      }
      setResult(data);
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-6 animate-archetype-fade">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
              Assessment complete
            </p>
            <h1 className="page-title mt-1">
              {result.skillName}: {result.scorePercent}%
            </h1>
          </div>
          <Stamp state={result.skillResult.state} animateSlam />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 studio-desk p-6 sm:p-8 space-y-6">
            <p className="text-[18px] font-medium text-[#15201A]">{result.skillResult.explanation}</p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() =>
                  setDrawerData({
                    title: result.skillName,
                    state: result.skillResult.state,
                    confidence: result.skillResult.confidence,
                    explanation: result.skillResult.explanation,
                    factors: [
                      { label: "Questions answered right", value: `${result.correct} of ${result.total}` },
                      { label: "Score", value: `${result.scorePercent}%` },
                      { label: "Updated confidence", value: result.skillResult.confidence.toFixed(2) },
                    ],
                    contributions: result.skillResult.contributions,
                  })
                }
                className="btn-emerald"
              >
                <span>Open Why drawer</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <Link href="/student/proof" className="btn-moondust">
                Return to My proof
              </Link>
            </div>

            <div className="pt-4 border-t border-[#E5E0D5]">
              <h2 className="section-heading mb-2">Topic breakdown</h2>
              {result.topicBreakdown.map((t) => (
                <LedgerLine key={t.topic} label={t.topic} value={`${t.correct} / ${t.total}`} />
              ))}
            </div>

            {result.missed.length > 0 && (
              <div className="pt-4 border-t border-[#E5E0D5] space-y-3">
                <h2 className="section-heading">Questions to review</h2>
                {result.missed.map((m, idx) => (
                  <div key={idx} className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4 space-y-1.5">
                    <p className="font-mono-proof text-[14px] text-[#5C6860]">{m.topic}</p>
                    <p className="text-[16px] font-bold text-[#15201A]">{m.prompt}</p>
                    <p className="text-[15px] text-rose-700">Your answer: {m.yourAnswer}</p>
                    <p className="text-[15px] text-emerald-700 font-semibold">Right answer: {m.rightAnswer}</p>
                    <p className="text-[15px] text-[#5C6860]">{m.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 studio-card p-5 space-y-2">
            <p className="section-heading">Scoring rule</p>
            <p className="text-[15px] text-[#5C6860]">
              70% or higher gives strong proof (0.75+). Below 50% keeps the skill unchanged without any failed label.
            </p>
          </aside>
        </div>

        <WhyDrawer data={drawerData} onClose={() => setDrawerData(null)} />
      </div>
    );
  }

  if (!attemptId) {
    return (
      <div className="max-w-2xl space-y-6 animate-archetype-fade">
        <div>
          <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
            Written verification
          </p>
          <h1 className="page-title mt-1">{skillName} test</h1>
        </div>

        <div className="studio-desk p-6 sm:p-8 space-y-4">
          <LedgerLine label="Questions" value="10 seeded multiple-choice" />
          <LedgerLine label="Guide timer" value="60s per question (soft guide)" />
          <LedgerLine label="Pass threshold" value="70% for Verified stamp" />
          <LedgerLine label="Retake window" value="7 days cooldown" />

          {error && <p className="text-[16px] text-rose-700 font-semibold">{error}</p>}

          <div className="pt-3 flex flex-wrap gap-3">
            <button type="button" onClick={startTest} disabled={starting} className="btn-emerald">
              {starting ? "Preparing 10 questions..." : `Start ${skillName} test`}
            </button>
            <Link href="/student/proof" className="btn-outline">
              Cancel
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const q = questions[currentIdx];
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="max-w-3xl space-y-6 animate-archetype-fade">
      <div className="studio-desk">
        <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono-proof text-[15px] font-bold text-[#15201A]">
            {skillName} · Question {currentIdx + 1} of {questions.length}
          </span>
          <div className="pill-stone font-mono-proof">
            <Clock className="w-4 h-4 text-[#1E4D3B]" />
            <span>{secondsGuide}s guide · {answeredCount}/{questions.length}</span>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-5">
          <p className="font-mono-proof text-[14px] uppercase tracking-wider text-[#5C6860]">
            {q.topic} · {q.difficulty}
          </p>
          <h2 className="text-[22px] font-bold leading-snug text-[#15201A]">{q.prompt}</h2>

          <div className="space-y-3" role="radiogroup" aria-label="Answer options">
            {q.options.map((opt, optIdx) => {
              const picked = answers[q.id] === optIdx;
              return (
                <button
                  key={optIdx}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                  className={`w-full text-left p-4 min-h-[44px] border rounded-2xl text-[16px] transition-all cursor-pointer ${
                    picked
                      ? "bg-emerald-50 border-[#1E4D3B] ring-2 ring-[#1E4D3B]/15 font-semibold text-[#15201A]"
                      : "bg-white border-[#DDE1EC] hover:border-[#1E4D3B]/40 text-[#15201A]"
                  }`}
                >
                  <span className="font-mono-proof mr-3 text-[#5C6860]">{String.fromCharCode(65 + optIdx)}.</span>
                  {opt}
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#E5E0D5] flex flex-wrap items-center justify-between gap-4">
            <div className="flex gap-3">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="btn-outline"
              >
                Previous
              </button>
              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="btn-outline"
                >
                  Next question
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitTest}
                  className="btn-emerald"
                >
                  {submitting ? "Grading..." : "Submit test"}
                </button>
              )}
            </div>

            {questions.some((item) => typeof item.demoAnswerIndex === "number") && (
              <button type="button" onClick={fillDemo80Percent} className="btn-text">
                Demo: fill 80% answers
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
