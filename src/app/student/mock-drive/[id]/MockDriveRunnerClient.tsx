"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  FileText,
  Mic,
  Play,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { CodingChallenge } from "@/lib/mock-drive/content";

export interface AptitudeQuestionView {
  id: string;
  topic: string;
  difficulty: string;
  prompt: string;
  options: string[];
  demoAnswerIndex?: number;
}

export interface InterviewQuestionView {
  id: string;
  topic: string;
  prompt: string;
  rubricLabels: string[];
}

export interface MockDriveSessionView {
  id: string;
  role: string;
  hasReport: boolean;
  round1: {
    finished: boolean;
    score: number;
    maxScore: number;
    questions: AptitudeQuestionView[];
  };
  round2: {
    finished: boolean;
    score: number;
    maxScore: number;
    challenge: CodingChallenge;
  };
  round3: {
    finished: boolean;
    score: number;
    maxScore: number;
    questions: InterviewQuestionView[];
  };
}

interface WorkerCaseResult {
  label: string;
  passed: boolean;
  hidden?: boolean;
  error?: string;
}

function runCodeInWebWorker(
  code: string,
  functionName: string,
  testCases: CodingChallenge["testCases"],
  timeoutMs = 2000
): Promise<{ results: WorkerCaseResult[]; runtimeMs: number; fatalError?: string }> {
  return new Promise((resolve) => {
    const workerSource = `
      self.onmessage = function(e) {
        const { code, functionName, testCases } = e.data;
        const start = performance.now();
        let fn;
        try {
          const factory = new Function(code + "\\nreturn typeof " + functionName + " === 'function' ? " + functionName + " : null;");
          fn = factory();
          if (typeof fn !== "function") {
            self.postMessage({ fatalError: "Function '" + functionName + "' was not found.", runtimeMs: performance.now() - start, results: [] });
            return;
          }
        } catch (err) {
          self.postMessage({ fatalError: "Syntax error: " + (err && err.message ? err.message : String(err)), runtimeMs: performance.now() - start, results: [] });
          return;
        }

        const results = testCases.map((tc) => {
          try {
            const clonedInput = JSON.parse(JSON.stringify(tc.input));
            const actual = fn.apply(null, clonedInput);
            const passed = JSON.stringify(actual) === JSON.stringify(tc.expected);
            return {
              label: tc.label,
              passed,
              hidden: Boolean(tc.hidden),
              error: passed ? undefined : "Expected " + JSON.stringify(tc.expected) + ", got " + JSON.stringify(actual),
            };
          } catch (err) {
            return {
              label: tc.label,
              passed: false,
              hidden: Boolean(tc.hidden),
              error: err && err.message ? err.message : String(err),
            };
          }
        });

        self.postMessage({ results, runtimeMs: Math.round(performance.now() - start) });
      };
    `;

    const blob = new Blob([workerSource], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);

    const timer = window.setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        results: [],
        runtimeMs: timeoutMs,
        fatalError: `Execution timed out after ${timeoutMs}ms (check for infinite loops).`,
      });
    }, timeoutMs);

    worker.onmessage = (event) => {
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(event.data);
    };

    worker.onerror = (err) => {
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve({
        results: [],
        runtimeMs: 0,
        fatalError: err.message || "Worker execution error.",
      });
    };

    worker.postMessage({ code, functionName, testCases });
  });
}

const DEMO_INTERVIEW_ANSWERS: Record<string, string> = {
  "q-sql-index":
    "First I run EXPLAIN ANALYZE to inspect the query plan and spot sequential scans. Then I create a composite B-tree index on (customer_id, created_at). Because extra indexes add write overhead and storage cost, I benchmark the write tradeoff and ensure queries use LIMIT pagination.",
  "q-reliability":
    "I require an Idempotency-Key header stored in PostgreSQL with a unique constraint inside an atomic transaction. On retry, the API returns the stored 200 response or a 409 conflict without duplicating the write, and logs timeouts for safe recovery.",
  "q-project":
    "In our placement app, a duplicate test-submit bug inflated scores. I reproduced it in logs to find the root cause (missing finishedAt check), implemented a 409 guard with a transaction fix, and verified the fix with automated tests and metrics.",
};

export function MockDriveRunnerClient({ initial }: { initial: MockDriveSessionView }) {
  const router = useRouter();
  const [r1Done, setR1Done] = useState(initial.round1.finished);
  const [r1Score, setR1Score] = useState(initial.round1.score);
  const [r2Done, setR2Done] = useState(initial.round2.finished);
  const [r2Score, setR2Score] = useState(initial.round2.score);
  const [r3Done, setR3Done] = useState(initial.round3.finished);
  const [r3Score, setR3Score] = useState(initial.round3.score);

  const initialTab: 1 | 2 | 3 = !initial.round1.finished ? 1 : !initial.round2.finished ? 2 : 3;
  const [activeRound, setActiveRound] = useState<1 | 2 | 3>(initialTab);

  // Round 1 state
  const [aptAnswers, setAptAnswers] = useState<Record<string, number>>({});
  const [aptSubmitting, setAptSubmitting] = useState(false);

  // Round 2 state
  const [code, setCode] = useState(initial.round2.challenge.starterCode);
  const [workerRunning, setWorkerRunning] = useState(false);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [caseResults, setCaseResults] = useState<WorkerCaseResult[]>([]);
  const [runtimeMs, setRuntimeMs] = useState(0);
  const [r2Submitting, setR2Submitting] = useState(false);

  // Round 3 state
  const [interviewAnswers, setInterviewAnswers] = useState<Record<string, string>>({});
  const [r3Submitting, setR3Submitting] = useState(false);
  const [r3Feedback, setR3Feedback] = useState<
    Array<{
      questionId: string;
      topic: string;
      coveredLabels: string[];
      missedLabels: string[];
      evidenceQuotes: string[];
    }>
  >([]);

  const [error, setError] = useState<string | null>(null);

  const hasDemoAnswers = initial.round1.questions.some((q) => typeof q.demoAnswerIndex === "number");

  function fillDemoAptitude() {
    const filled: Record<string, number> = {};
    initial.round1.questions.forEach((q, idx) => {
      if (typeof q.demoAnswerIndex !== "number") return;
      // Intentionally miss 2 questions for a realistic 80% demo score
      filled[q.id] = idx >= 8 ? (q.demoAnswerIndex + 1) % q.options.length : q.demoAnswerIndex;
    });
    setAptAnswers(filled);
  }

  async function submitRound1() {
    setError(null);
    setAptSubmitting(true);
    try {
      const res = await fetch(`/api/mock-drives/${initial.id}/round/1`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: aptAnswers }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to submit Round 1.");
      } else {
        setR1Done(true);
        setR1Score(json.score);
        setActiveRound(2);
      }
    } catch {
      setError("Network error submitting Round 1.");
    } finally {
      setAptSubmitting(false);
    }
  }

  async function runMachineTests() {
    setError(null);
    setWorkerError(null);
    setWorkerRunning(true);
    const out = await runCodeInWebWorker(
      code,
      initial.round2.challenge.functionName,
      initial.round2.challenge.testCases,
      2000
    );
    setWorkerRunning(false);
    setRuntimeMs(out.runtimeMs);
    if (out.fatalError) {
      setWorkerError(out.fatalError);
      setCaseResults([]);
    } else {
      setCaseResults(out.results);
    }
    return out;
  }

  async function submitRound2() {
    setError(null);
    setR2Submitting(true);
    try {
      let currentResults = caseResults;
      let currentRuntime = runtimeMs;
      if (currentResults.length === 0) {
        const out = await runMachineTests();
        if (out.fatalError) {
          setError("Fix the error before submitting Round 2.");
          setR2Submitting(false);
          return;
        }
        currentResults = out.results;
        currentRuntime = out.runtimeMs;
      }

      const passedCases = currentResults.filter((c) => c.passed).length;
      const res = await fetch(`/api/mock-drives/${initial.id}/round/2`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          passedCases,
          totalCases: initial.round2.challenge.testCases.length,
          runtimeMs: currentRuntime,
          caseResults: currentResults,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to submit Round 2.");
      } else {
        setR2Done(true);
        setR2Score(json.score);
        setActiveRound(3);
      }
    } catch {
      setError("Network error submitting Round 2.");
    } finally {
      setR2Submitting(false);
    }
  }

  async function submitRound3() {
    setError(null);
    setR3Submitting(true);
    try {
      const res = await fetch(`/api/mock-drives/${initial.id}/round/3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: interviewAnswers }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to submit Round 3.");
      } else {
        setR3Done(true);
        setR3Score(json.score);
        setR3Feedback(json.feedback ?? []);
      }
    } catch {
      setError("Network error submitting Round 3.");
    } finally {
      setR3Submitting(false);
    }
  }

  const allDone = r1Done && r2Done && r3Done;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/student/mock-drive" className="btn-text inline-flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Mock Drives</span>
          </Link>
          <h1 className="page-title mt-1">Mock Drive — {initial.role}</h1>
        </div>
        {allDone && (
          <Link href={`/student/mock-drive/${initial.id}/scorecard`} className="btn-emerald">
            <span>View printed scorecard</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>

      {/* Round Switcher Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { num: 1 as const, label: "Round 1 · Aptitude", done: r1Done, score: r1Score, max: initial.round1.maxScore, Icon: FileText },
          { num: 2 as const, label: "Round 2 · Machine Test", done: r2Done, score: r2Score, max: initial.round2.maxScore, Icon: Code2 },
          { num: 3 as const, label: "Round 3 · Interview", done: r3Done, score: r3Score, max: initial.round3.maxScore, Icon: Mic },
        ].map((tab) => {
          const active = activeRound === tab.num;
          return (
            <button
              key={tab.num}
              type="button"
              onClick={() => setActiveRound(tab.num)}
              className={`rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                active
                  ? "bg-white border-[#1E4D3B] ring-2 ring-[#1E4D3B]/15"
                  : "bg-[#F6F4EE] border-[#E5E0D5] hover:border-[#1E4D3B]/50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-semibold text-[#15201A]">
                  <tab.Icon className="w-4 h-4 text-[#1E4D3B]" />
                  {tab.label}
                </span>
                {tab.done && <CheckCircle2 className="w-4 h-4 text-emerald-700" />}
              </div>
              <p className="mt-1 font-mono-proof text-[14px] text-[#5C6860]">
                {tab.done ? `Submitted: ${tab.score} / ${tab.max}` : `Max ${tab.max} marks`}
              </p>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-[14px] font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Round 1: Aptitude */}
      {activeRound === 1 && (
        <section className="studio-desk p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-extrabold text-[#15201A]">Round 1: Aptitude MCQs</h2>
              <p className="text-[15px] text-[#5C6860]">
                {Object.keys(aptAnswers).length} of {initial.round1.questions.length} answered.
              </p>
            </div>
            {!r1Done && hasDemoAnswers && (
              <button type="button" onClick={fillDemoAptitude} className="btn-moondust">
                Demo: fill 80% answers
              </button>
            )}
          </div>

          {r1Done ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold text-emerald-900">
                Round 1 submitted — {r1Score} / {initial.round1.maxScore} marks.
              </p>
              <button type="button" onClick={() => setActiveRound(2)} className="btn-emerald">
                <span>Proceed to Round 2</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {initial.round1.questions.map((q, idx) => (
                <div key={q.id} className="rounded-2xl border border-[#DDE1EC] bg-white p-5 space-y-3">
                  <p className="font-mono-proof text-[14px] text-[#5C6860]">
                    Question {idx + 1} of {initial.round1.questions.length} · {q.topic}
                  </p>
                  <p className="text-[16px] font-semibold text-[#15201A]">{q.prompt}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, optIdx) => {
                      const selected = aptAnswers[q.id] === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => setAptAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                          className={`rounded-xl border px-4 py-2.5 text-left text-[15px] transition-colors cursor-pointer ${
                            selected
                              ? "bg-[#1E4D3B] border-[#1E4D3B] text-white font-semibold"
                              : "bg-[#F6F4EE] border-[#E5E0D5] text-[#15201A] hover:border-[#1E4D3B]"
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={submitRound1}
                  disabled={aptSubmitting}
                  className="btn-emerald disabled:opacity-60"
                >
                  <span>{aptSubmitting ? "Scoring..." : "Submit Round 1"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Round 2: Sandboxed JS Web Worker Machine Test */}
      {activeRound === 2 && (
        <section className="studio-desk p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-mono-proof text-[14px] text-[#1E4D3B] font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Sandboxed JS Web Worker · 2s timeout</span>
              </div>
              <h2 className="text-[22px] font-extrabold text-[#15201A]">
                Round 2: {initial.round2.challenge.title} ({initial.round2.challenge.difficulty})
              </h2>
              <p className="text-[15px] text-[#5C6860] max-w-3xl">{initial.round2.challenge.prompt}</p>
            </div>
          </div>

          {r2Done ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold text-emerald-900">
                Round 2 submitted — {r2Score} / {initial.round2.maxScore} marks.
              </p>
              <button type="button" onClick={() => setActiveRound(3)} className="btn-emerald">
                <span>Proceed to Round 3</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full rounded-xl border border-[#DDD6C7] bg-[#F5F2EB] text-[#15201A] font-mono-proof text-[14px] leading-relaxed p-5 focus:outline-none focus:border-[#1E4D3B] focus:ring-2 focus:ring-[#1E4D3B]/15"
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={runMachineTests}
                  disabled={workerRunning}
                  className="btn-moondust disabled:opacity-60"
                >
                  <Play className="w-4 h-4" />
                  <span>{workerRunning ? "Running in Worker..." : "Run test cases"}</span>
                </button>
                <button
                  type="button"
                  onClick={submitRound2}
                  disabled={r2Submitting || workerRunning}
                  className="btn-emerald disabled:opacity-60"
                >
                  <span>{r2Submitting ? "Submitting..." : "Submit Round 2"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {caseResults.length > 0 && (
                  <span className="font-mono-proof text-[14px] text-[#5C6860]">
                    {caseResults.filter((c) => c.passed).length} / {caseResults.length} passed · {runtimeMs}ms
                  </span>
                )}
              </div>

              {workerError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 font-mono-proof text-[14px] text-rose-700">
                  {workerError}
                </div>
              )}

              {caseResults.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {caseResults.map((tc, i) => (
                    <div
                      key={i}
                      className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 ${
                        tc.passed
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                      }`}
                    >
                      {tc.passed ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                      )}
                      <div className="text-[14px] min-w-0">
                        <p className="font-semibold">
                          {tc.label} {tc.hidden ? "(hidden)" : ""}
                        </p>
                        {tc.error && <p className="font-mono-proof text-[13px] mt-0.5">{tc.error}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Round 3: Rubric Interview */}
      {activeRound === 3 && (
        <section className="studio-desk p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[22px] font-extrabold text-[#15201A]">Round 3: Rubric Interview</h2>
              <p className="text-[15px] text-[#5C6860]">
                Answers are checked against role rubric items and extract exact evidence quotes.
              </p>
            </div>
            {!r3Done && hasDemoAnswers && (
              <button
                type="button"
                onClick={() => setInterviewAnswers(DEMO_INTERVIEW_ANSWERS)}
                className="btn-moondust"
              >
                Demo: fill sample answers
              </button>
            )}
          </div>

          {r3Done ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-wrap items-center justify-between gap-3">
                <p className="font-semibold text-emerald-900">
                  Mock Drive completed! Round 3 score: {r3Score} / {initial.round3.maxScore}.
                </p>
                <button
                  type="button"
                  onClick={() => router.push(`/student/mock-drive/${initial.id}/scorecard`)}
                  className="btn-emerald"
                >
                  <span>Open printed scorecard</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {r3Feedback.map((fb) => (
                <div key={fb.questionId} className="rounded-2xl border border-[#DDE1EC] bg-white p-5 space-y-2.5">
                  <p className="section-heading">{fb.topic}</p>
                  <p className="font-mono-proof text-[14px] text-emerald-700">
                    Covered: {fb.coveredLabels.length > 0 ? fb.coveredLabels.join(" · ") : "None"}
                  </p>
                  {fb.missedLabels.length > 0 && (
                    <p className="font-mono-proof text-[14px] text-rose-700">
                      Missed: {fb.missedLabels.join(" · ")}
                    </p>
                  )}
                  {fb.evidenceQuotes.length > 0 && (
                    <div className="rounded-xl bg-[#F6F4EE] border border-[#E5E0D5] p-3 text-[14px] text-[#15201A]">
                      <strong>Evidence quote:</strong> &ldquo;{fb.evidenceQuotes[0]}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              {initial.round3.questions.map((q, idx) => (
                <div key={q.id} className="rounded-2xl border border-[#DDE1EC] bg-white p-5 space-y-3">
                  <p className="font-mono-proof text-[14px] text-[#5C6860]">
                    Prompt {idx + 1} of {initial.round3.questions.length} · {q.topic}
                  </p>
                  <p className="text-[16px] font-semibold text-[#15201A]">{q.prompt}</p>
                  <div className="flex flex-wrap gap-2">
                    {q.rubricLabels.map((lbl) => (
                      <span
                        key={lbl}
                        className="px-2.5 py-0.5 rounded-full bg-[#F6F4EE] border border-[#E5E0D5] text-[13px] text-[#5C6860]"
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                  <textarea
                    value={interviewAnswers[q.id] ?? ""}
                    onChange={(e) =>
                      setInterviewAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    rows={4}
                    placeholder="Explain your approach clearly with tradeoffs and verification steps..."
                    className="w-full rounded-xl border border-[#DDD6C7] bg-white px-4 py-3 text-[15px] text-[#15201A] focus:outline-none focus:ring-2 focus:ring-[#1E4D3B]/30 focus:border-[#1E4D3B]"
                  />
                </div>
              ))}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={submitRound3}
                  disabled={r3Submitting}
                  className="btn-emerald disabled:opacity-60"
                >
                  <span>{r3Submitting ? "Evaluating rubric..." : "Submit Round 3 & build scorecard"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
