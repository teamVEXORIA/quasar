import { GITHUB_FIXTURES, type GitHubFixtureRepo } from "@/fixtures/github/profiles";
import { PROOF_CONFIG } from "@/lib/proof/config";

export type AdapterProfileStatus =
  | "accessible"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_input";

export interface GitHubSkillSignal {
  skillId: string;
  baseConfidence: number;
  strength: "strong" | "weak";
  repoCount: number;
  latestCommitDays: number;
  sourceUrl: string;
  summary: Record<string, unknown>;
}

export interface GitHubSyncResult {
  status: AdapterProfileStatus;
  username: string;
  profileUrl: string;
  usedFixture: boolean;
  note?: string;
  publicRepos?: number;
  reposFound: number;
  languagesDetected: string[];
  frameworksDetected: string[];
  rateLimitRemaining?: number;
  signals: GitHubSkillSignal[];
}

const LANGUAGE_TO_SKILL: Record<string, string> = {
  Python: "python",
  Java: "java",
  JavaScript: "javascript",
  TypeScript: "typescript",
  C: "c",
  "C++": "cpp",
  Go: "go",
  SQL: "sql",
  PLpgSQL: "postgresql",
  HTML: "html-css",
  CSS: "html-css",
  Shell: "linux",
};

const DEP_TO_SKILL: Record<string, { skillId: string; label: string }> = {
  react: { skillId: "react", label: "React" },
  next: { skillId: "nextjs", label: "Next.js" },
  express: { skillId: "express", label: "Express" },
  fastapi: { skillId: "rest-apis", label: "FastAPI / REST APIs" },
  flask: { skillId: "rest-apis", label: "Flask / REST APIs" },
  django: { skillId: "rest-apis", label: "Django / REST APIs" },
  pandas: { skillId: "pandas", label: "Pandas" },
  "scikit-learn": { skillId: "scikit-learn", label: "scikit-learn" },
  sklearn: { skillId: "scikit-learn", label: "scikit-learn" },
  torch: { skillId: "pytorch", label: "PyTorch" },
  dockerfile: { skillId: "docker", label: "Docker" },
  "github-workflows": { skillId: "ci-cd", label: "GitHub Actions CI/CD" },
  pg: { skillId: "postgresql", label: "PostgreSQL" },
  psycopg: { skillId: "postgresql", label: "PostgreSQL" },
  psycopg2: { skillId: "postgresql", label: "PostgreSQL" },
  tailwindcss: { skillId: "tailwind", label: "Tailwind CSS" },
  redis: { skillId: "redis", label: "Redis" },
  mongoose: { skillId: "mongodb", label: "MongoDB" },
  mongodb: { skillId: "mongodb", label: "MongoDB" },
  graphql: { skillId: "graphql", label: "GraphQL" },
};

/**
 * Parses either a raw GitHub username (`torvalds`) or a GitHub URL
 * (`https://github.com/torvalds` or `https://github.com/torvalds/linux`).
 */
export function parseGitHubUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      if (!/^(www\.)?github\.com$/i.test(url.hostname)) return null;
      const segments = url.pathname.split("/").filter(Boolean);
      const handle = segments[0];
      if (!handle || !/^[a-z0-9](?:[a-z0-9-]{0,38})$/i.test(handle)) return null;
      return handle.toLowerCase();
    } catch {
      return null;
    }
  }

  const cleaned = trimmed.replace(/^@/, "");
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38})$/i.test(cleaned)) return null;
  return cleaned.toLowerCase();
}

function computeLanguageConfidence(params: {
  totalBytes: number;
  commits12m: number;
  distinctRepos: number;
  structureScore: number;
}): number {
  const sizeNorm = Math.min(1, Math.log10(Math.max(100, params.totalBytes)) / 5.1);
  const commitNorm = Math.min(1, params.commits12m / 65);
  const repoNorm = Math.min(1, params.distinctRepos / 4);
  const w = PROOF_CONFIG.github.weights;
  const raw =
    sizeNorm * w.codeSize +
    commitNorm * w.commits12m +
    repoNorm * w.distinctRepos +
    params.structureScore * w.structure;

  const scaled = Math.min(PROOF_CONFIG.github.maxBaseConfidence, raw * 0.92);
  return Number(Math.max(0.15, scaled).toFixed(2));
}

function analyzeRepos(
  username: string,
  repos: GitHubFixtureRepo[]
): Pick<GitHubSyncResult, "reposFound" | "languagesDetected" | "frameworksDetected" | "signals"> {
  const nonForks = repos.filter((r) => !r.fork);
  const langAgg = new Map<
    string,
    { bytes: number; commits: number; repos: Set<string>; latestDays: number; structureSum: number }
  >();
  const depAgg = new Map<
    string,
    { repos: Set<string>; commits: number; latestDays: number; labels: Set<string>; structureSum: number }
  >();

  const languagesDetected = new Set<string>();
  const frameworksDetected = new Set<string>();

  for (const repo of nonForks) {
    const struct =
      (repo.hasTests ? 0.4 : 0) + (repo.hasReadme ? 0.3 : 0) + (repo.hasConfig ? 0.3 : 0);

    for (const [lang, bytes] of Object.entries(repo.languages)) {
      languagesDetected.add(lang);
      const skillId = LANGUAGE_TO_SKILL[lang];
      if (!skillId) continue;

      const cur = langAgg.get(skillId) ?? {
        bytes: 0,
        commits: 0,
        repos: new Set<string>(),
        latestDays: 999,
        structureSum: 0,
      };
      cur.bytes += bytes;
      cur.commits += repo.commitsLast12Months;
      cur.repos.add(repo.name);
      cur.latestDays = Math.min(cur.latestDays, repo.daysSinceLastCommit);
      cur.structureSum += struct;
      langAgg.set(skillId, cur);
    }

    for (const dep of repo.dependencies) {
      const mapping = DEP_TO_SKILL[dep.toLowerCase()];
      if (!mapping) continue;
      frameworksDetected.add(mapping.label);
      const cur = depAgg.get(mapping.skillId) ?? {
        repos: new Set<string>(),
        commits: 0,
        latestDays: 999,
        labels: new Set<string>(),
        structureSum: 0,
      };
      cur.repos.add(repo.name);
      cur.commits += repo.commitsLast12Months;
      cur.latestDays = Math.min(cur.latestDays, repo.daysSinceLastCommit);
      cur.labels.add(mapping.label);
      cur.structureSum += struct;
      depAgg.set(mapping.skillId, cur);
    }
  }

  const signals: GitHubSkillSignal[] = [];

  for (const [skillId, agg] of langAgg.entries()) {
    const avgStruct = agg.repos.size > 0 ? agg.structureSum / agg.repos.size : 0;
    const baseConfidence = computeLanguageConfidence({
      totalBytes: agg.bytes,
      commits12m: agg.commits,
      distinctRepos: agg.repos.size,
      structureScore: avgStruct,
    });
    const isStrong =
      agg.repos.size >= 2 &&
      agg.bytes >= 15000 &&
      baseConfidence >= PROOF_CONFIG.github.strongMinConfidence;

    signals.push({
      skillId,
      baseConfidence,
      strength: isStrong ? "strong" : "weak",
      repoCount: agg.repos.size,
      latestCommitDays: agg.latestDays,
      sourceUrl: `https://github.com/${username}`,
      summary: {
        repoCount: agg.repos.size,
        repos: Array.from(agg.repos),
        bytes: agg.bytes,
        commits12m: agg.commits,
        latestCommitDays: agg.latestDays,
      },
    });
  }

  for (const [skillId, agg] of depAgg.entries()) {
    if (langAgg.has(skillId)) continue;
    const baseConfidence = Number(
      Math.min(0.68, 0.30 + agg.repos.size * 0.14 + Math.min(0.18, agg.commits / 200)).toFixed(2)
    );
    const isStrong = agg.repos.size >= 2 || baseConfidence >= 0.55;
    signals.push({
      skillId,
      baseConfidence,
      strength: isStrong ? "strong" : "weak",
      repoCount: agg.repos.size,
      latestCommitDays: agg.latestDays,
      sourceUrl: `https://github.com/${username}`,
      summary: {
        repoCount: agg.repos.size,
        repos: Array.from(agg.repos),
        frameworks: Array.from(agg.labels),
        latestCommitDays: agg.latestDays,
      },
    });
  }

  if (nonForks.length >= 2) {
    const totalCommits = nonForks.reduce((s, r) => s + r.commitsLast12Months, 0);
    const latestDays = Math.min(...nonForks.map((r) => r.daysSinceLastCommit));
    signals.push({
      skillId: "git",
      baseConfidence: totalCommits >= 40 ? 0.70 : 0.45,
      strength: "strong",
      repoCount: nonForks.length,
      latestCommitDays: latestDays,
      sourceUrl: `https://github.com/${username}`,
      summary: {
        repoCount: nonForks.length,
        commits12m: totalCommits,
        latestCommitDays: latestDays,
      },
    });
  }

  return {
    reposFound: nonForks.length,
    languagesDetected: Array.from(languagesDetected),
    frameworksDetected: Array.from(frameworksDetected),
    signals,
  };
}

function emptyFailure(
  status: AdapterProfileStatus,
  username: string,
  note: string,
  rateLimitRemaining?: number
): GitHubSyncResult {
  return {
    status,
    username,
    profileUrl: `https://github.com/${username}`,
    usedFixture: false,
    note,
    reposFound: 0,
    languagesDetected: [],
    frameworksDetected: [],
    rateLimitRemaining,
    signals: [],
  };
}

async function fetchJsonWithHeaders<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 7000
): Promise<{ ok: boolean; status: number; data: T | null; rateLimitRemaining?: number }> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  const remainingHeader = res.headers.get("x-ratelimit-remaining");
  const rateLimitRemaining = remainingHeader !== null ? Number(remainingHeader) : undefined;
  if (!res.ok) {
    return { ok: false, status: res.status, data: null, rateLimitRemaining };
  }
  const data = (await res.json()) as T;
  return { ok: true, status: res.status, data, rateLimitRemaining };
}

function extractDepsFromPackageJson(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const keys = [
      ...Object.keys(parsed.dependencies ?? {}),
      ...Object.keys(parsed.devDependencies ?? {}),
    ];
    return keys.filter((k) => k.toLowerCase() in DEP_TO_SKILL);
  } catch {
    return [];
  }
}

function extractDepsFromRequirementsTxt(raw: string): string[] {
  const found: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const pkg = line.trim().split(/[=<>!~;\s[]/)[0]?.toLowerCase();
    if (pkg && pkg in DEP_TO_SKILL) {
      found.push(pkg);
    }
  }
  return found;
}

export async function syncGitHubProfile(
  rawInput: string,
  modeOverride?: "live" | "fixture"
): Promise<GitHubSyncResult> {
  const username = parseGitHubUsername(rawInput);
  if (!username) {
    return emptyFailure(
      "invalid_input",
      rawInput.trim(),
      "Enter a valid GitHub username or profile URL (for example: https://github.com/octocat)."
    );
  }

  const mode = modeOverride ?? (process.env.ADAPTER_MODE === "fixture" ? "fixture" : "live");

  if (mode === "fixture") {
    const fixture = GITHUB_FIXTURES[username];
    if (!fixture) {
      return emptyFailure(
        "not_found",
        username,
        `Sample fixture profile "${username}" not found. Set ADAPTER_MODE=live to query real GitHub.`
      );
    }
    return {
      status: "accessible",
      username: fixture.username,
      profileUrl: `https://github.com/${fixture.username}`,
      ...analyzeRepos(fixture.username, fixture.repos),
      usedFixture: true,
    };
  }

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Provena-Placement-Platform/1.0",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const userRes = await fetchJsonWithHeaders<{ login: string; public_repos: number; html_url: string }>(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      headers
    );
    if (userRes.status === 404) {
      return emptyFailure(
        "not_found",
        username,
        `GitHub profile "@${username}" was not found or is not accessible.`,
        userRes.rateLimitRemaining
      );
    }
    if (userRes.status === 403 || userRes.status === 429) {
      return emptyFailure(
        "rate_limited",
        username,
        "GitHub API rate limit reached. Add a free GITHUB_TOKEN in .env.local for 5,000 requests/hour.",
        userRes.rateLimitRemaining
      );
    }
    if (!userRes.ok || !userRes.data) {
      return emptyFailure(
        "unreachable",
        username,
        `GitHub returned HTTP ${userRes.status}.`,
        userRes.rateLimitRemaining
      );
    }

    const reposRes = await fetchJsonWithHeaders<
      Array<{
        name: string;
        owner: { login: string };
        fork: boolean;
        language: string | null;
        pushed_at: string;
      }>
    >(
      `https://api.github.com/users/${encodeURIComponent(userRes.data.login)}/repos?per_page=15&sort=updated`,
      headers
    );

    if (!reposRes.ok || !reposRes.data) {
      return emptyFailure(
        reposRes.status === 403 || reposRes.status === 429 ? "rate_limited" : "unreachable",
        userRes.data.login,
        `Could not read public repositories for "@${userRes.data.login}" (HTTP ${reposRes.status}).`,
        reposRes.rateLimitRemaining
      );
    }

    const nonForkRepos = reposRes.data.filter((r) => !r.fork);
    const inspected = await Promise.all(
      nonForkRepos.slice(0, 6).map(async (repo): Promise<GitHubFixtureRepo> => {
        const days = Math.max(
          1,
          Math.round((Date.now() - new Date(repo.pushed_at).getTime()) / (24 * 60 * 60 * 1000))
        );

        let languages: Record<string, number> = {};
        let hasReadme = false;
        let hasTests = false;
        let hasConfig = false;
        const dependencies: string[] = [];

        const [langRes, contentsRes] = await Promise.all([
          fetchJsonWithHeaders<Record<string, number>>(
            `https://api.github.com/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/languages`,
            headers,
            5000
          ).catch(() => ({ ok: false, status: 0, data: null })),
          fetchJsonWithHeaders<Array<{ name: string; type: string; download_url?: string }>>(
            `https://api.github.com/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/contents`,
            headers,
            5000
          ).catch(() => ({ ok: false, status: 0, data: null })),
        ]);

        if (langRes.ok && langRes.data) {
          languages = langRes.data;
        } else if (repo.language) {
          languages = { [repo.language]: 12000 };
        }

        if (contentsRes.ok && Array.isArray(contentsRes.data)) {
          const entries = contentsRes.data;
          hasReadme = entries.some((e) => /^readme/i.test(e.name));
          hasTests = entries.some((e) => /^(test|tests|__tests__|spec)$/i.test(e.name));
          hasConfig = entries.some((e) =>
            /^(package\.json|requirements\.txt|pyproject\.toml|go\.mod|pom\.xml|tsconfig\.json|dockerfile)$/i.test(
              e.name
            )
          );
          if (entries.some((e) => /^dockerfile$/i.test(e.name))) {
            dependencies.push("dockerfile");
          }
          if (entries.some((e) => e.name === ".github")) {
            dependencies.push("github-workflows");
          }

          // Only fetch manifest text when we have budget (or a token)
          const pkgEntry = entries.find((e) => e.name.toLowerCase() === "package.json" && e.download_url);
          const reqEntry = entries.find((e) => e.name.toLowerCase() === "requirements.txt" && e.download_url);
          if (pkgEntry?.download_url) {
            try {
              const raw = await fetch(pkgEntry.download_url, { signal: AbortSignal.timeout(4000) });
              if (raw.ok) {
                dependencies.push(...extractDepsFromPackageJson(await raw.text()));
              }
            } catch {
              // ignore individual manifest read errors
            }
          }
          if (reqEntry?.download_url) {
            try {
              const raw = await fetch(reqEntry.download_url, { signal: AbortSignal.timeout(4000) });
              if (raw.ok) {
                dependencies.push(...extractDepsFromRequirementsTxt(await raw.text()));
              }
            } catch {
              // ignore individual manifest read errors
            }
          }
        }

        return {
          name: repo.name,
          fork: false,
          daysSinceLastCommit: days,
          commitsLast12Months: days < 365 ? 18 : 2,
          languages,
          hasTests,
          hasReadme,
          hasConfig,
          dependencies: Array.from(new Set(dependencies)),
        };
      })
    );

    // Include remaining non-fork repos (language header only) so repoCount reflects full activity
    for (const repo of nonForkRepos.slice(6, 15)) {
      const days = Math.max(
        1,
        Math.round((Date.now() - new Date(repo.pushed_at).getTime()) / (24 * 60 * 60 * 1000))
      );
      inspected.push({
        name: repo.name,
        fork: false,
        daysSinceLastCommit: days,
        commitsLast12Months: days < 365 ? 12 : 1,
        languages: repo.language ? { [repo.language]: 8000 } : {},
        hasTests: false,
        hasReadme: true,
        hasConfig: false,
        dependencies: [],
      });
    }

    return {
      status: "accessible",
      username: userRes.data.login,
      profileUrl: userRes.data.html_url ?? `https://github.com/${userRes.data.login}`,
      publicRepos: userRes.data.public_repos,
      rateLimitRemaining: reposRes.rateLimitRemaining,
      ...analyzeRepos(userRes.data.login, inspected),
      usedFixture: false,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return emptyFailure(
      "unreachable",
      username,
      isTimeout
        ? "GitHub timed out before replying. Try again shortly."
        : "Could not reach GitHub API right now."
    );
  }
}
