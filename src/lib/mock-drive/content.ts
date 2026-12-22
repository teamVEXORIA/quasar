import type { ScorecardData } from "@/components/Scorecard";

export interface CodingTestCase {
  label: string;
  input: unknown[];
  expected: unknown;
  hidden?: boolean;
}

export interface CodingChallenge {
  id: string;
  title: string;
  topic: string;
  skillId: string;
  difficulty: "Easy" | "Medium";
  prompt: string;
  functionName: string;
  starterCode: string;
  testCases: CodingTestCase[];
}

export interface RubricItem {
  label: string;
  keywords: string[];
}

export interface InterviewQuestion {
  id: string;
  topic: string;
  prompt: string;
  rubric: RubricItem[];
}

export const MOCK_DRIVE_MAX_SCORES = {
  aptitude: 30,
  machine: 40,
  interview: 30,
} as const;

export const CODING_CHALLENGES: CodingChallenge[] = [
  {
    id: "two-sum",
    title: "Two Sum",
    topic: "Hash Maps",
    skillId: "data-structures",
    difficulty: "Easy",
    prompt:
      "Given an array of integers nums and an integer target, return the indices [i, j] (i < j) of the two numbers such that they add up to target. Assume exactly one valid pair exists.",
    functionName: "twoSum",
    starterCode: `function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) {\n      return [seen.get(need), i];\n    }\n    seen.set(nums[i], i);\n  }\n  return [];\n}`,
    testCases: [
      { label: "Basic pair", input: [[2, 7, 11, 15], 9], expected: [0, 1] },
      { label: "Unsorted values", input: [[3, 2, 4], 6], expected: [1, 2] },
      { label: "Duplicate numbers", input: [[3, 3], 6], expected: [0, 1], hidden: true },
      { label: "Negative values", input: [[-3, 4, 3, 90], 0], expected: [0, 2], hidden: true },
    ],
  },
  {
    id: "valid-parentheses",
    title: "Valid Parentheses",
    topic: "Stacks",
    skillId: "data-structures",
    difficulty: "Easy",
    prompt:
      "Given a string s containing only '(', ')', '{', '}', '[' and ']', determine whether the input string is valid. Brackets must close in the correct order.",
    functionName: "isValid",
    starterCode: `function isValid(s) {\n  const stack = [];\n  const pairs = { ")": "(", "}": "{", "]": "[" };\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}`,
    testCases: [
      { label: "Simple pair", input: ["()"], expected: true },
      { label: "Nested brackets", input: ["({[]})"], expected: true },
      { label: "Mismatched close", input: ["(]"], expected: false, hidden: true },
      { label: "Unclosed opening", input: ["((("], expected: false, hidden: true },
    ],
  },
  {
    id: "merge-intervals",
    title: "Merge Intervals",
    topic: "Sorting & Intervals",
    skillId: "algorithms",
    difficulty: "Medium",
    prompt:
      "Given an array of intervals where intervals[i] = [start, end], merge all overlapping intervals and return an array of non-overlapping intervals sorted by start time.",
    functionName: "mergeIntervals",
    starterCode: `function mergeIntervals(intervals) {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const out = [sorted[0].slice()];\n  for (let i = 1; i < sorted.length; i++) {\n    const last = out[out.length - 1];\n    if (sorted[i][0] <= last[1]) {\n      last[1] = Math.max(last[1], sorted[i][1]);\n    } else {\n      out.push(sorted[i].slice());\n    }\n  }\n  return out;\n}`,
    testCases: [
      {
        label: "Overlapping pairs",
        input: [[[1, 3], [2, 6], [8, 10], [15, 18]]],
        expected: [[1, 6], [8, 10], [15, 18]],
      },
      {
        label: "Touching boundaries",
        input: [[[1, 4], [4, 5]]],
        expected: [[1, 5]],
      },
      {
        label: "Unsorted input",
        input: [[[6, 8], [1, 3], [2, 4]]],
        expected: [[1, 4], [6, 8]],
        hidden: true,
      },
      {
        label: "Single interval",
        input: [[[5, 9]]],
        expected: [[5, 9]],
        hidden: true,
      },
    ],
  },
];

export function getChallengeForRole(role: string): CodingChallenge {
  const lower = role.toLowerCase();
  if (lower.includes("backend") || lower.includes("razorpay")) {
    return CODING_CHALLENGES[2];
  }
  if (lower.includes("digital") || lower.includes("software")) {
    return CODING_CHALLENGES[1];
  }
  return CODING_CHALLENGES[0];
}

export function getDefaultInterviewQuestions(role: string): InterviewQuestion[] {
  const lower = role.toLowerCase();
  const isBackend = lower.includes("backend") || lower.includes("systems");

  return [
    {
      id: "q-sql-index",
      topic: "SQL & Databases",
      prompt:
        "A production query filtering orders by customer_id and created_at is suddenly slow. How would you diagnose and fix it?",
      rubric: [
        { label: "Uses query plan inspection", keywords: ["explain", "analyze", "query plan", "scan"] },
        { label: "Proposes a composite index", keywords: ["index", "composite", "b-tree", "btree"] },
        { label: "Considers write/storage tradeoffs", keywords: ["write", "overhead", "tradeoff", "trade-off", "storage"] },
        { label: "Checks pagination or limits", keywords: ["limit", "pagination", "select", "filter"] },
      ],
    },
    {
      id: "q-reliability",
      topic: isBackend ? "Backend Reliability" : "API Engineering",
      prompt:
        "Walk through how you design an idempotent REST API endpoint for payment or form submission so retries never create duplicates.",
      rubric: [
        { label: "Mentions idempotency key", keywords: ["idempotency", "idempotent", "key", "unique", "token"] },
        { label: "Uses DB constraint or transaction", keywords: ["transaction", "constraint", "atomic", "lock"] },
        { label: "Returns consistent HTTP status", keywords: ["status", "200", "409", "retry", "http"] },
        { label: "Handles timeout/failure recovery", keywords: ["timeout", "error", "fallback", "queue", "log"] },
      ],
    },
    {
      id: "q-project",
      topic: "Communication & Ownership",
      prompt:
        "Describe a bug or bottleneck you personally diagnosed in a college or personal project and how you verified the fix.",
      rubric: [
        { label: "States the concrete problem", keywords: ["bug", "error", "slow", "issue", "crash", "fail"] },
        { label: "Explains root cause analysis", keywords: ["root cause", "debug", "log", "trace", "profile", "reproduce"] },
        { label: "Describes the implemented fix", keywords: ["fix", "refactor", "cache", "update", "patch", "change"] },
        { label: "Verifies with tests or metrics", keywords: ["test", "metric", "verify", "measured", "benchmark", "pass"] },
      ],
    },
  ];
}

export function scoreInterviewAnswer(
  answerText: string,
  rubric: RubricItem[]
): { coveredIndices: number[]; evidenceQuotes: string[] } {
  const cleaned = answerText.trim();
  if (!cleaned) {
    return { coveredIndices: [], evidenceQuotes: [] };
  }

  const sentences = cleaned
    .split(/[.!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const lower = cleaned.toLowerCase();

  const coveredIndices: number[] = [];
  const evidenceQuotes: string[] = [];

  rubric.forEach((item, index) => {
    const matchedKeyword = item.keywords.find((kw) => lower.includes(kw.toLowerCase()));
    if (!matchedKeyword) return;
    coveredIndices.push(index);

    const matchingSentence = sentences.find((s) =>
      s.toLowerCase().includes(matchedKeyword.toLowerCase())
    );
    if (matchingSentence) {
      evidenceQuotes.push(
        matchingSentence.length > 140
          ? matchingSentence.slice(0, 137) + "..."
          : matchingSentence
      );
    }
  });

  return { coveredIndices, evidenceQuotes };
}

export function buildMockDriveReport(params: {
  role: string;
  aptitudeScore: number;
  aptitudeMax: number;
  aptitudeTopics: Array<{ topic: string; correct: number; total: number }>;
  machineScore: number;
  machineMax: number;
  machineTopic: string;
  interviewScore: number;
  interviewMax: number;
  interviewTopics: Array<{ topic: string; covered: number; total: number }>;
  previousTotal?: number;
}): ScorecardData {
  const lostByTopic: Array<{ topic: string; lost: number; outOf: number }> = [];

  for (const t of params.aptitudeTopics) {
    const lost = Math.max(0, t.total - t.correct);
    if (lost > 0) {
      lostByTopic.push({ topic: t.topic, lost, outOf: t.total });
    }
  }

  const machineLost = Math.max(0, params.machineMax - params.machineScore);
  if (machineLost > 0) {
    lostByTopic.push({
      topic: `${params.machineTopic} (coding)`,
      lost: machineLost,
      outOf: params.machineMax,
    });
  }

  for (const it of params.interviewTopics) {
    const lost = Math.max(0, it.total - it.covered);
    if (lost > 0) {
      lostByTopic.push({
        topic: `${it.topic} (rubric)`,
        lost,
        outOf: it.total,
      });
    }
  }

  const total = params.aptitudeScore + params.machineScore + params.interviewScore;
  const maxTotal = params.aptitudeMax + params.machineMax + params.interviewMax;
  const pct = maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;

  let remark: string;
  if (pct >= 80) {
    remark =
      "Strong overall drive readiness. Your structured reasoning and test execution meet campus hiring bars — keep refreshing weak topics before visit day.";
  } else if (pct >= 60) {
    remark =
      "Solid foundation with clear spots to tighten. Focus on the highest-loss topics listed above and re-run a mock drive once you add fresh proof.";
  } else {
    remark =
      "Good baseline attempt. Work through your dated roadmap first — verify core SQL/DSA skills, then revisit this mock drive to track progress.";
  }

  return {
    role: params.role,
    aptitude: { score: params.aptitudeScore, max: params.aptitudeMax },
    machine: { score: params.machineScore, max: params.machineMax },
    interview: { score: params.interviewScore, max: params.interviewMax },
    lostByTopic:
      lostByTopic.length > 0
        ? lostByTopic.slice(0, 6)
        : [{ topic: "No major topic losses", lost: 0, outOf: maxTotal }],
    remark,
    previousTotal: params.previousTotal,
  };
}
