import { LEETCODE_FIXTURES, type LeetCodeFixtureProfile } from "@/fixtures/leetcode/profiles";
import { PROOF_CONFIG } from "@/lib/proof/config";
import type { AdapterProfileStatus } from "./github";

export interface LeetCodeSkillSignal {
  skillId: string;
  baseConfidence: number;
  strength: "strong" | "weak";
  summary: Record<string, unknown>;
}

export interface LeetCodeSyncResult {
  status: AdapterProfileStatus;
  username: string;
  profileUrl: string;
  usedFixture: boolean;
  note?: string;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  totalSolved: number;
  topTags: Array<{ tag: string; count: number }>;
  signals: LeetCodeSkillSignal[];
}

const TAG_TO_SKILL: Record<string, string> = {
  "Dynamic Programming": "dynamic-programming",
  Graphs: "graphs",
  Graph: "graphs",
  Trees: "trees",
  Tree: "trees",
  "Binary Tree": "trees",
};

/**
 * Parses either a raw LeetCode username (`rahul_codes`) or a URL
 * (`https://leetcode.com/u/rahul_codes/` or `https://leetcode.com/rahul_codes/`).
 */
export function parseLeetCodeUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (!/^(www\.)?leetcode\.com$/i.test(url.hostname)) return null;
      const segments = url.pathname.split("/").filter(Boolean);
      const handle = segments[0]?.toLowerCase() === "u" ? segments[1] : segments[0];
      if (!handle || !/^[a-z0-9_-]{2,32}$/i.test(handle)) return null;
      return handle.toLowerCase();
    } catch {
      return null;
    }
  }

  const cleaned = trimmed.replace(/^@/, "");
  if (!/^[a-z0-9_-]{2,32}$/i.test(cleaned)) return null;
  return cleaned.toLowerCase();
}

function emptyFailure(
  status: AdapterProfileStatus,
  username: string,
  note: string
): LeetCodeSyncResult {
  return {
    status,
    username,
    profileUrl: `https://leetcode.com/u/${username}/`,
    usedFixture: false,
    note,
    easySolved: 0,
    mediumSolved: 0,
    hardSolved: 0,
    totalSolved: 0,
    topTags: [],
    signals: [],
  };
}

function computeLeetCodeSignals(
  profile: LeetCodeFixtureProfile,
  usedFixture: boolean
): LeetCodeSyncResult {
  const totalSolved = profile.easySolved + profile.mediumSolved + profile.hardSolved;
  const pts = PROOF_CONFIG.leetcode.points;
  const weightedPoints =
    profile.easySolved * pts.easy +
    profile.mediumSolved * pts.medium +
    profile.hardSolved * pts.hard;

  const signals: LeetCodeSkillSignal[] = [];

  if (totalSolved > 0) {
    const meetsDsaVerified =
      totalSolved >= PROOF_CONFIG.leetcode.dsaThresholds.minSolved &&
      profile.mediumSolved >= PROOF_CONFIG.leetcode.dsaThresholds.minMediums &&
      profile.activeLast12Months;

    const dsaConfidence = meetsDsaVerified
      ? PROOF_CONFIG.leetcode.maxBaseConfidence
      : Number(Math.min(0.65, Math.max(0.20, weightedPoints / 260)).toFixed(2));

    const dsaStrength: "strong" | "weak" = meetsDsaVerified || totalSolved >= 40 ? "strong" : "weak";

    for (const skillId of ["data-structures", "algorithms", "problem-solving"]) {
      signals.push({
        skillId,
        baseConfidence: dsaConfidence,
        strength: dsaStrength,
        summary: {
          totalSolved,
          easySolved: profile.easySolved,
          mediumSolved: profile.mediumSolved,
          hardSolved: profile.hardSolved,
          weightedPoints,
          daysSinceLastSolve: profile.daysSinceLastSolve,
        },
      });
    }
  }

  for (const [tag, count] of Object.entries(profile.tagCounts)) {
    const skillId = TAG_TO_SKILL[tag];
    if (!skillId || count <= 0) continue;
    const baseConfidence = Number(
      Math.min(0.70, (count / PROOF_CONFIG.leetcode.tagMinSolved) * 0.58).toFixed(2)
    );
    signals.push({
      skillId,
      baseConfidence,
      strength: count >= PROOF_CONFIG.leetcode.tagMinSolved ? "strong" : "weak",
      summary: {
        tag,
        solvedInTag: count,
        totalSolved,
      },
    });
  }

  const topTags = Object.entries(profile.tagCounts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    status: "accessible",
    username: profile.username,
    profileUrl: `https://leetcode.com/u/${profile.username}/`,
    usedFixture,
    easySolved: profile.easySolved,
    mediumSolved: profile.mediumSolved,
    hardSolved: profile.hardSolved,
    totalSolved,
    topTags,
    signals,
  };
}

function daysSinceLatestSubmission(submissionCalendarJson: string | undefined): {
  activeLast12Months: boolean;
  daysSinceLastSolve: number;
} {
  if (!submissionCalendarJson) {
    return { activeLast12Months: true, daysSinceLastSolve: 30 };
  }
  try {
    const cal = JSON.parse(submissionCalendarJson) as Record<string, number>;
    const timestamps = Object.keys(cal)
      .filter((k) => Number(cal[k]) > 0)
      .map((k) => Number(k) * 1000);
    if (timestamps.length === 0) {
      return { activeLast12Months: false, daysSinceLastSolve: 365 };
    }
    const latest = Math.max(...timestamps);
    const days = Math.max(0, Math.round((Date.now() - latest) / (24 * 60 * 60 * 1000)));
    return { activeLast12Months: days <= 365, daysSinceLastSolve: days };
  } catch {
    return { activeLast12Months: true, daysSinceLastSolve: 30 };
  }
}

export async function syncLeetCodeProfile(
  rawInput: string,
  modeOverride?: "live" | "fixture"
): Promise<LeetCodeSyncResult> {
  const username = parseLeetCodeUsername(rawInput);
  if (!username) {
    return emptyFailure(
      "invalid_input",
      rawInput.trim(),
      "Enter a valid LeetCode username or profile URL (for example: https://leetcode.com/u/your_handle/)."
    );
  }

  const mode = modeOverride ?? (process.env.ADAPTER_MODE === "fixture" ? "fixture" : "live");

  if (mode === "fixture") {
    const fixture = LEETCODE_FIXTURES[username];
    if (!fixture) {
      return emptyFailure(
        "not_found",
        username,
        `Sample fixture profile "${username}" not found. Set ADAPTER_MODE=live to query real LeetCode.`
      );
    }
    return computeLeetCodeSignals(fixture, true);
  }

  try {
    const query = `
      query userPublicProfile($username: String!) {
        matchedUser(username: $username) {
          username
          submitStatsGlobal {
            acSubmissionNum { difficulty count }
          }
          tagProblemCounts {
            advanced { tagName problemsSolved }
            intermediate { tagName problemsSolved }
            fundamental { tagName problemsSolved }
          }
          userCalendar {
            submissionCalendar
          }
        }
      }
    `;

    const res = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Provena-Placement-Platform/1.0",
        Referer: "https://leetcode.com/",
      },
      body: JSON.stringify({ query, variables: { username } }),
      signal: AbortSignal.timeout(7000),
    });

    if (res.status === 429) {
      return emptyFailure(
        "rate_limited",
        username,
        "LeetCode rate limit reached. Wait a moment and try again."
      );
    }
    if (!res.ok) {
      return emptyFailure(
        "unreachable",
        username,
        `LeetCode returned HTTP ${res.status}.`
      );
    }

    const json = (await res.json()) as {
      data?: {
        matchedUser?: {
          username: string;
          submitStatsGlobal?: {
            acSubmissionNum: Array<{ difficulty: string; count: number }>;
          };
          tagProblemCounts?: {
            advanced?: Array<{ tagName: string; problemsSolved: number }>;
            intermediate?: Array<{ tagName: string; problemsSolved: number }>;
            fundamental?: Array<{ tagName: string; problemsSolved: number }>;
          };
          userCalendar?: {
            submissionCalendar?: string;
          };
        } | null;
      };
    };

    const matched = json.data?.matchedUser;
    if (!matched) {
      return emptyFailure(
        "not_found",
        username,
        `LeetCode profile "${username}" was not found or is private.`
      );
    }

    const counts = matched.submitStatsGlobal?.acSubmissionNum ?? [];
    const findCount = (d: string) => counts.find((c) => c.difficulty === d)?.count ?? 0;

    const tagCounts: Record<string, number> = {};
    const allTags = [
      ...(matched.tagProblemCounts?.advanced ?? []),
      ...(matched.tagProblemCounts?.intermediate ?? []),
      ...(matched.tagProblemCounts?.fundamental ?? []),
    ];
    for (const t of allTags) {
      if (t.tagName && t.problemsSolved > 0) {
        tagCounts[t.tagName] = Math.max(tagCounts[t.tagName] ?? 0, t.problemsSolved);
      }
    }

    const calInfo = daysSinceLatestSubmission(matched.userCalendar?.submissionCalendar);

    const profile: LeetCodeFixtureProfile = {
      username: matched.username ?? username,
      easySolved: findCount("Easy"),
      mediumSolved: findCount("Medium"),
      hardSolved: findCount("Hard"),
      activeLast12Months: calInfo.activeLast12Months,
      daysSinceLastSolve: calInfo.daysSinceLastSolve,
      tagCounts,
    };

    return computeLeetCodeSignals(profile, false);
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return emptyFailure(
      "unreachable",
      username,
      isTimeout
        ? "LeetCode timed out before replying. Try again shortly."
        : "Could not reach LeetCode GraphQL API right now."
    );
  }
}
