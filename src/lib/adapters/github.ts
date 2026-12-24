import { GITHUB_FIXTURES, type GitHubFixtureRepo } from "@/fixtures/github/profiles";
import { PROOF_CONFIG } from "@/lib/proof/config";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";

export type AdapterProfileStatus =
  | "accessible"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_input";

export type GitHubTarget =
  | { kind: "repo"; owner: string; repo: string; fullName: string }
  | { kind: "profile"; username: string };

export interface GitHubLanguageBreakdownItem {
  language: string;
  bytes: number;
  percent: number;
}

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
  mode: "repo" | "profile";
  username: string;
  repoFullName?: string;
  profileUrl: string;
  usedFixture: boolean;
  note?: string;
  publicRepos?: number;
  reposFound: number;
  commits12m?: number;
  languagesDetected: string[];
  languageBreakdown: GitHubLanguageBreakdownItem[];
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
  Dockerfile: "docker",
};

const EXT_TO_LANGUAGE: Record<string, string> = {
  ".java": "Java",
  ".py": "Python",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".c": "C",
  ".h": "C",
  ".cpp": "C++",
  ".cc": "C++",
  ".cxx": "C++",
  ".hpp": "C++",
  ".go": "Go",
  ".sql": "SQL",
  ".html": "HTML",
  ".css": "CSS",
  ".sh": "Shell",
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
  "spring-boot": { skillId: "rest-apis", label: "Spring Boot / REST APIs" },
};

const VALID_OWNER_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;
const VALID_REPO_RE = /^[a-z0-9._-]{1,100}$/i;

/**
 * Parses a GitHub username, profile URL, `owner/repo` shorthand, or full repository URL
 * (including URLs with trailing `.git`, `/tree/main/...`, `/blob/...`, or query strings).
 */
export function parseGitHubTarget(raw: string): GitHubTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalizeRepo = (repoSeg: string) => repoSeg.replace(/\.git$/i, "");

  if (/^https?:\/\//i.test(trimmed) || /^(www\.)?github\.com\//i.test(trimmed)) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const url = new URL(normalized);
      if (!/^(www\.)?github\.com$/i.test(url.hostname)) return null;
      const segments = url.pathname.split("/").filter(Boolean);
      const owner = segments[0];
      if (!owner || !VALID_OWNER_RE.test(owner)) return null;
      const repoRaw = segments[1];
      if (repoRaw) {
        const repo = normalizeRepo(repoRaw);
        if (!VALID_REPO_RE.test(repo) || repo === "." || repo === "..") return null;
        return {
          kind: "repo",
          owner: owner.toLowerCase(),
          repo,
          fullName: `${owner}/${repo}`,
        };
      }
      return { kind: "profile", username: owner.toLowerCase() };
    } catch {
      return null;
    }
  }

  // `owner/repo` shorthand
  if (trimmed.includes("/")) {
    const parts = trimmed.replace(/^@/, "").split("/").filter(Boolean);
    if (parts.length >= 2) {
      const owner = parts[0];
      const repo = normalizeRepo(parts[1]);
      if (VALID_OWNER_RE.test(owner) && VALID_REPO_RE.test(repo)) {
        return {
          kind: "repo",
          owner: owner.toLowerCase(),
          repo,
          fullName: `${owner}/${repo}`,
        };
      }
    }
    return null;
  }

  const cleaned = trimmed.replace(/^@/, "");
  if (!VALID_OWNER_RE.test(cleaned)) return null;
  return { kind: "profile", username: cleaned.toLowerCase() };
}

/**
 * Backwards-compatible helper returning the owner/username from a GitHub handle or URL.
 */
export function parseGitHubUsername(raw: string): string | null {
  const target = parseGitHubTarget(raw);
  if (!target) return null;
  return target.kind === "repo" ? target.owner : target.username;
}

function buildLanguageBreakdown(totals: Map<string, number>): GitHubLanguageBreakdownItem[] {
  const totalBytes = Array.from(totals.values()).reduce((s, b) => s + b, 0);
  if (totalBytes <= 0) return [];
  return Array.from(totals.entries())
    .filter(([, bytes]) => bytes > 0)
    .map(([language, bytes]) => ({
      language,
      bytes,
      percent: Number(((bytes / totalBytes) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.bytes - a.bytes);
}

function computeLanguageConfidence(params: {
  totalBytes: number;
  commits12m: number;
  distinctRepos: number;
  structureScore: number;
  shareRatio?: number;
  isSingleRepoSync?: boolean;
}): number {
  const sizeNorm = Math.min(1, Math.log10(Math.max(100, params.totalBytes)) / 4.3); // ~20KB = 1.0
  const commitNorm = Math.min(1, params.commits12m / 25);
  const w = PROOF_CONFIG.github.weights;

  if (params.isSingleRepoSync) {
    // Direct single-repository proof: weight real code size, language share, commits, and structure
    const shareNorm = Math.min(1, (params.shareRatio ?? 0.5) / 0.45);
    const raw =
      sizeNorm * 0.36 +
      shareNorm * 0.24 +
      commitNorm * 0.25 +
      params.structureScore * 0.15;
    const scaled = Math.min(PROOF_CONFIG.github.maxBaseConfidence, raw * 1.02);
    // Floor well-substantiated primary languages in an active single repo to Verified threshold
    if (
      params.totalBytes >= 1500 &&
      (params.shareRatio ?? 0) >= 0.2 &&
      params.commits12m >= 1
    ) {
      return Number(Math.max(0.71, scaled).toFixed(2));
    }
    return Number(Math.max(0.18, scaled).toFixed(2));
  }

  const repoNorm = Math.min(1, params.distinctRepos / 3);
  const raw =
    sizeNorm * w.codeSize +
    commitNorm * w.commits12m +
    repoNorm * w.distinctRepos +
    params.structureScore * w.structure;

  const scaled = Math.min(PROOF_CONFIG.github.maxBaseConfidence, raw * 0.96);
  // A primary language backed by a real repository with substantial bytes & recent commits can reach Verified
  if (
    params.totalBytes >= 5000 &&
    params.commits12m >= 3 &&
    params.distinctRepos >= 1
  ) {
    return Number(Math.max(0.70, scaled).toFixed(2));
  }
  return Number(Math.max(0.15, scaled).toFixed(2));
}

function analyzeRepos(
  username: string,
  repos: GitHubFixtureRepo[],
  options?: { singleRepoFullName?: string; singleRepoUrl?: string }
): Pick<
  GitHubSyncResult,
  "reposFound" | "commits12m" | "languagesDetected" | "languageBreakdown" | "frameworksDetected" | "signals"
> {
  const isSingleRepoSync = Boolean(options?.singleRepoFullName);
  const nonForks = repos.filter((r) => !r.fork || isSingleRepoSync);

  const rawLangBytes = new Map<string, number>();
  const langAgg = new Map<
    string,
    { bytes: number; commits: number; repos: Set<string>; latestDays: number; structureSum: number; langs: Set<string> }
  >();
  const depAgg = new Map<
    string,
    { repos: Set<string>; commits: number; latestDays: number; labels: Set<string>; structureSum: number }
  >();

  const frameworksDetected = new Set<string>();
  let totalRepoCommits = 0;

  for (const repo of nonForks) {
    totalRepoCommits += repo.commitsLast12Months;
    const struct =
      (repo.hasTests ? 0.4 : 0) + (repo.hasReadme ? 0.3 : 0) + (repo.hasConfig ? 0.3 : 0);

    for (const [lang, bytes] of Object.entries(repo.languages)) {
      if (bytes <= 0) continue;
      rawLangBytes.set(lang, (rawLangBytes.get(lang) ?? 0) + bytes);
      const skillId = LANGUAGE_TO_SKILL[lang];
      if (!skillId) continue;

      const cur = langAgg.get(skillId) ?? {
        bytes: 0,
        commits: 0,
        repos: new Set<string>(),
        latestDays: 999,
        structureSum: 0,
        langs: new Set<string>(),
      };
      cur.bytes += bytes;
      cur.commits += repo.commitsLast12Months;
      cur.repos.add(repo.name);
      cur.latestDays = Math.min(cur.latestDays, repo.daysSinceLastCommit);
      cur.structureSum += struct;
      cur.langs.add(lang);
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

  const languageBreakdown = buildLanguageBreakdown(rawLangBytes);
  const totalBytesAll = Array.from(rawLangBytes.values()).reduce((s, b) => s + b, 0);
  const defaultSourceUrl = options?.singleRepoUrl ?? `https://github.com/${username}`;

  const signals: GitHubSkillSignal[] = [];

  for (const [skillId, agg] of langAgg.entries()) {
    const avgStruct = agg.repos.size > 0 ? agg.structureSum / agg.repos.size : 0;
    const shareRatio = totalBytesAll > 0 ? agg.bytes / totalBytesAll : 0;
    const baseConfidence = computeLanguageConfidence({
      totalBytes: agg.bytes,
      commits12m: agg.commits,
      distinctRepos: agg.repos.size,
      structureScore: avgStruct,
      shareRatio,
      isSingleRepoSync,
    });

    const isStrong = isSingleRepoSync
      ? agg.bytes >= 1500 && shareRatio >= 0.15 && baseConfidence >= PROOF_CONFIG.github.strongMinConfidence
      : (agg.repos.size >= 2 && agg.bytes >= 10000 && baseConfidence >= PROOF_CONFIG.github.strongMinConfidence) ||
        (agg.bytes >= 5000 && agg.commits >= 3 && baseConfidence >= PROOF_CONFIG.github.strongMinConfidence);

    signals.push({
      skillId,
      baseConfidence,
      strength: isStrong ? "strong" : "weak",
      repoCount: agg.repos.size,
      latestCommitDays: agg.latestDays,
      sourceUrl: defaultSourceUrl,
      summary: {
        repoCount: agg.repos.size,
        repoFullName: options?.singleRepoFullName,
        repos: Array.from(agg.repos),
        languages: Array.from(agg.langs),
        bytes: agg.bytes,
        sharePercent: Number((shareRatio * 100).toFixed(1)),
        commits12m: agg.commits,
        latestCommitDays: agg.latestDays,
      },
    });
  }

  for (const [skillId, agg] of depAgg.entries()) {
    if (langAgg.has(skillId)) continue;
    const baseConfidence = Number(
      Math.min(0.68, 0.30 + agg.repos.size * 0.14 + Math.min(0.18, agg.commits / 100)).toFixed(2)
    );
    const isStrong = agg.repos.size >= 2 || baseConfidence >= 0.55;
    signals.push({
      skillId,
      baseConfidence,
      strength: isStrong ? "strong" : "weak",
      repoCount: agg.repos.size,
      latestCommitDays: agg.latestDays,
      sourceUrl: defaultSourceUrl,
      summary: {
        repoCount: agg.repos.size,
        repoFullName: options?.singleRepoFullName,
        repos: Array.from(agg.repos),
        frameworks: Array.from(agg.labels),
        latestCommitDays: agg.latestDays,
      },
    });
  }

  // Record Git signal whenever inspecting a repository with commits or >= 2 active profile repos
  if ((isSingleRepoSync && nonForks.length >= 1) || nonForks.length >= 2) {
    const latestDays = Math.min(...nonForks.map((r) => r.daysSinceLastCommit));
    const gitConfidence =
      totalRepoCommits >= 20 ? 0.72 : totalRepoCommits >= 5 ? 0.70 : 0.45;
    signals.push({
      skillId: "git",
      baseConfidence: gitConfidence,
      strength: "strong",
      repoCount: nonForks.length,
      latestCommitDays: latestDays,
      sourceUrl: defaultSourceUrl,
      summary: {
        repoCount: nonForks.length,
        repoFullName: options?.singleRepoFullName,
        commits12m: totalRepoCommits,
        latestCommitDays: latestDays,
      },
    });
  }

  return {
    reposFound: nonForks.length,
    commits12m: totalRepoCommits,
    languagesDetected: languageBreakdown.map((l) => l.language),
    languageBreakdown,
    frameworksDetected: Array.from(frameworksDetected),
    signals,
  };
}

function emptyFailure(
  status: AdapterProfileStatus,
  mode: "repo" | "profile",
  username: string,
  note: string,
  options?: { repoFullName?: string; profileUrl?: string; rateLimitRemaining?: number }
): GitHubSyncResult {
  return {
    status,
    mode,
    username,
    repoFullName: options?.repoFullName,
    profileUrl: options?.profileUrl ?? `https://github.com/${username}`,
    usedFixture: false,
    note,
    reposFound: 0,
    languagesDetected: [],
    languageBreakdown: [],
    frameworksDetected: [],
    rateLimitRemaining: options?.rateLimitRemaining,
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

function extractDepsFromPomXml(raw: string): string[] {
  const found: string[] = [];
  if (/spring-boot/i.test(raw)) found.push("spring-boot");
  if (/postgresql/i.test(raw)) found.push("pg");
  if (/redis|jedis|lettuce/i.test(raw)) found.push("redis");
  if (/mongodb/i.test(raw)) found.push("mongodb");
  if (/graphql/i.test(raw)) found.push("graphql");
  return found;
}

async function fetchRecentCommitCount(
  owner: string,
  repo: string,
  headers: Record<string, string>,
  fallbackDays: number
): Promise<number> {
  // Single call to /commits?per_page=100 gives the real recent commit count (up to 100)
  // without breaking on older active repos or skewed system clocks.
  const res = await fetchJsonWithHeaders<Array<{ sha: string }>>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=100`,
    headers,
    6000
  ).catch(() => ({ ok: false, status: 0, data: null }));

  if (res.ok && Array.isArray(res.data)) {
    return res.data.length;
  }
  return fallbackDays < 365 ? 5 : 1;
}

async function inspectLiveRepoDetails(params: {
  owner: string;
  repo: string;
  defaultBranch?: string;
  fork: boolean;
  primaryLanguage: string | null;
  pushedAt: string;
  headers: Record<string, string>;
  includeCommits: boolean;
}): Promise<{ repoData: GitHubFixtureRepo; rateLimitRemaining?: number }> {
  const days = Math.max(
    1,
    Math.round((Date.now() - new Date(params.pushedAt).getTime()) / (24 * 60 * 60 * 1000))
  );

  let languages: Record<string, number> = {};
  let hasReadme = false;
  let hasTests = false;
  let hasConfig = false;
  let rateLimitRemaining: number | undefined;
  const dependencies: string[] = [];

  const [langRes, contentsRes, commitsCount] = await Promise.all([
    fetchJsonWithHeaders<Record<string, number>>(
      `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/languages`,
      params.headers,
      6000
    ).catch(() => ({ ok: false, status: 0, data: null, rateLimitRemaining: undefined })),
    fetchJsonWithHeaders<Array<{ name: string; type: string; download_url?: string }>>(
      `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents`,
      params.headers,
      6000
    ).catch(() => ({ ok: false, status: 0, data: null, rateLimitRemaining: undefined })),
    params.includeCommits
      ? fetchRecentCommitCount(params.owner, params.repo, params.headers, days)
      : Promise.resolve(days < 365 ? 10 : 1),
  ]);

  if (typeof langRes.rateLimitRemaining === "number") rateLimitRemaining = langRes.rateLimitRemaining;
  if (typeof contentsRes.rateLimitRemaining === "number") rateLimitRemaining = contentsRes.rateLimitRemaining;

  if (langRes.ok && langRes.data && Object.keys(langRes.data).length > 0) {
    languages = langRes.data;
  } else if (params.primaryLanguage) {
    languages = { [params.primaryLanguage]: 8000 };
  }

  // Fallback: inspect recursive tree if /languages returned empty (e.g., freshly created or nested folders)
  if (Object.keys(languages).length === 0 && params.defaultBranch) {
    const treeRes = await fetchJsonWithHeaders<{
      tree?: Array<{ path: string; type: string; size?: number }>;
    }>(
      `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/git/trees/${encodeURIComponent(params.defaultBranch)}?recursive=1`,
      params.headers,
      6000
    ).catch(() => ({ ok: false, status: 0, data: null }));

    if (treeRes.ok && Array.isArray(treeRes.data?.tree)) {
      const inferred: Record<string, number> = {};
      for (const node of treeRes.data.tree) {
        if (node.type !== "blob") continue;
        const lowerPath = node.path.toLowerCase();
        const dot = lowerPath.lastIndexOf(".");
        if (dot === -1) continue;
        const ext = lowerPath.slice(dot);
        const lang = EXT_TO_LANGUAGE[ext];
        if (!lang) continue;
        inferred[lang] = (inferred[lang] ?? 0) + (node.size && node.size > 0 ? node.size : 800);
      }
      if (Object.keys(inferred).length > 0) {
        languages = inferred;
      }
    }
  }

  if (contentsRes.ok && Array.isArray(contentsRes.data)) {
    const entries = contentsRes.data;
    hasReadme = entries.some((e) => /^readme/i.test(e.name));
    hasTests = entries.some((e) => /^(test|tests|__tests__|spec)$/i.test(e.name));
    hasConfig = entries.some((e) =>
      /^(package\.json|requirements\.txt|pyproject\.toml|go\.mod|pom\.xml|build\.gradle|tsconfig\.json|dockerfile)$/i.test(
        e.name
      )
    );
    if (entries.some((e) => /^dockerfile$/i.test(e.name))) {
      dependencies.push("dockerfile");
    }
    if (entries.some((e) => e.name === ".github")) {
      dependencies.push("github-workflows");
    }

    const pkgEntry = entries.find((e) => e.name.toLowerCase() === "package.json" && e.download_url);
    const reqEntry = entries.find((e) => e.name.toLowerCase() === "requirements.txt" && e.download_url);
    const pomEntry = entries.find((e) => e.name.toLowerCase() === "pom.xml" && e.download_url);

    await Promise.all([
      pkgEntry?.download_url
        ? fetch(pkgEntry.download_url, { signal: AbortSignal.timeout(4000) })
            .then((r) => (r.ok ? r.text() : ""))
            .then((txt) => {
              if (txt) dependencies.push(...extractDepsFromPackageJson(txt));
            })
            .catch(() => {})
        : Promise.resolve(),
      reqEntry?.download_url
        ? fetch(reqEntry.download_url, { signal: AbortSignal.timeout(4000) })
            .then((r) => (r.ok ? r.text() : ""))
            .then((txt) => {
              if (txt) dependencies.push(...extractDepsFromRequirementsTxt(txt));
            })
            .catch(() => {})
        : Promise.resolve(),
      pomEntry?.download_url
        ? fetch(pomEntry.download_url, { signal: AbortSignal.timeout(4000) })
            .then((r) => (r.ok ? r.text() : ""))
            .then((txt) => {
              if (txt) dependencies.push(...extractDepsFromPomXml(txt));
            })
            .catch(() => {})
        : Promise.resolve(),
    ]);
  }

  return {
    rateLimitRemaining,
    repoData: {
      name: params.repo,
      fork: params.fork,
      daysSinceLastCommit: days,
      commitsLast12Months: commitsCount,
      languages,
      hasTests,
      hasReadme,
      hasConfig,
      dependencies: Array.from(new Set(dependencies)),
    },
  };
}

export interface GitHubClaimCheck {
  skillId: string;
  skillName: string;
  found: boolean;
  strength: "strong" | "weak" | null;
  baseConfidence: number;
  sharePercent: number | null;
  bytes: number | null;
  verdict: "verified" | "weak_evidence" | "rejected";
  message: string;
}

/**
 * Checks whether a student's claimed skill is genuinely backed by a synced GitHub repository or profile.
 */
export function evaluateGitHubClaim(
  gh: Pick<GitHubSyncResult, "mode" | "repoFullName" | "username" | "languagesDetected" | "signals">,
  targetSkillId: string
): GitHubClaimCheck | null {
  const skill = SKILL_BY_ID.get(targetSkillId);
  if (!skill) return null;

  const targetLabel =
    gh.mode === "repo" && gh.repoFullName ? gh.repoFullName : `@${gh.username}`;
  const match = gh.signals.find((s) => s.skillId === targetSkillId);

  if (!match) {
    const foundList =
      gh.languagesDetected.length > 0
        ? gh.languagesDetected.join(", ")
        : "no recognized languages";
    return {
      skillId: targetSkillId,
      skillName: skill.name,
      found: false,
      strength: null,
      baseConfidence: 0,
      sharePercent: null,
      bytes: null,
      verdict: "rejected",
      message: `${skill.name} is NOT present in ${targetLabel} (found: ${foundList}). Your ${skill.name} claim cannot be verified with this repository.`,
    };
  }

  const sharePercent =
    typeof match.summary.sharePercent === "number" ? match.summary.sharePercent : null;
  const bytes = typeof match.summary.bytes === "number" ? match.summary.bytes : null;
  const sizeDetail =
    sharePercent !== null && bytes !== null
      ? ` (${sharePercent}%, ${(bytes / 1024).toFixed(1)} KB)`
      : sharePercent !== null
        ? ` (${sharePercent}%)`
        : "";

  if (match.strength === "strong" && match.baseConfidence >= PROOF_CONFIG.thresholds.verifiedMin) {
    return {
      skillId: targetSkillId,
      skillName: skill.name,
      found: true,
      strength: match.strength,
      baseConfidence: match.baseConfidence,
      sharePercent,
      bytes,
      verdict: "verified",
      message: `${skill.name} is present in ${targetLabel}${sizeDetail} and meets the threshold for Verified proof.`,
    };
  }

  return {
    skillId: targetSkillId,
    skillName: skill.name,
    found: true,
    strength: match.strength,
    baseConfidence: match.baseConfidence,
    sharePercent,
    bytes,
    verdict: "weak_evidence",
    message: `${skill.name} was detected in ${targetLabel}${sizeDetail}, but there is not enough code or commit activity yet to stamp it Verified.`,
  };
}

export async function syncGitHubProfile(
  rawInput: string,
  modeOverride?: "live" | "fixture"
): Promise<GitHubSyncResult> {
  const target = parseGitHubTarget(rawInput);
  if (!target) {
    return emptyFailure(
      "invalid_input",
      "profile",
      rawInput.trim(),
      "Enter a valid GitHub username or repository URL (for example: https://github.com/owner/repo)."
    );
  }

  const mode = modeOverride ?? (process.env.ADAPTER_MODE === "fixture" ? "fixture" : "live");

  if (mode === "fixture") {
    const owner = target.kind === "repo" ? target.owner : target.username;
    const fixture = GITHUB_FIXTURES[owner];
    if (!fixture) {
      return emptyFailure(
        "not_found",
        target.kind,
        owner,
        `Sample fixture profile "${owner}" not found. Set ADAPTER_MODE=live to query real GitHub.`,
        target.kind === "repo" ? { repoFullName: target.fullName } : undefined
      );
    }

    if (target.kind === "repo") {
      const repo = fixture.repos.find((r) => r.name.toLowerCase() === target.repo.toLowerCase());
      if (!repo) {
        return emptyFailure(
          "not_found",
          "repo",
          owner,
          `Repository "${target.fullName}" not found in sample fixtures.`,
          { repoFullName: target.fullName, profileUrl: `https://github.com/${target.fullName}` }
        );
      }
      const repoUrl = `https://github.com/${fixture.username}/${repo.name}`;
      return {
        status: "accessible",
        mode: "repo",
        username: fixture.username,
        repoFullName: `${fixture.username}/${repo.name}`,
        profileUrl: repoUrl,
        ...analyzeRepos(fixture.username, [repo], {
          singleRepoFullName: `${fixture.username}/${repo.name}`,
          singleRepoUrl: repoUrl,
        }),
        usedFixture: true,
      };
    }

    return {
      status: "accessible",
      mode: "profile",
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

  // Case 1: User pasted a SPECIFIC repository URL (e.g. https://github.com/user/java-dsa)
  if (target.kind === "repo") {
    try {
      const repoRes = await fetchJsonWithHeaders<{
        name: string;
        full_name: string;
        html_url: string;
        default_branch: string;
        fork: boolean;
        language: string | null;
        pushed_at: string;
        owner: { login: string };
      }>(
        `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`,
        headers
      );

      if (repoRes.status === 404) {
        return emptyFailure(
          "not_found",
          "repo",
          target.owner,
          `Repository "${target.fullName}" was not found or is private.`,
          {
            repoFullName: target.fullName,
            profileUrl: `https://github.com/${target.fullName}`,
            rateLimitRemaining: repoRes.rateLimitRemaining,
          }
        );
      }
      if (repoRes.status === 403 || repoRes.status === 429) {
        return emptyFailure(
          "rate_limited",
          "repo",
          target.owner,
          "GitHub API rate limit reached. Add a free GITHUB_TOKEN in .env.local for 5,000 requests/hour.",
          {
            repoFullName: target.fullName,
            profileUrl: `https://github.com/${target.fullName}`,
            rateLimitRemaining: repoRes.rateLimitRemaining,
          }
        );
      }
      if (!repoRes.ok || !repoRes.data) {
        return emptyFailure(
          "unreachable",
          "repo",
          target.owner,
          `GitHub returned HTTP ${repoRes.status} for repository "${target.fullName}".`,
          {
            repoFullName: target.fullName,
            profileUrl: `https://github.com/${target.fullName}`,
            rateLimitRemaining: repoRes.rateLimitRemaining,
          }
        );
      }

      const repoInfo = repoRes.data;
      const { repoData, rateLimitRemaining } = await inspectLiveRepoDetails({
        owner: repoInfo.owner.login,
        repo: repoInfo.name,
        defaultBranch: repoInfo.default_branch,
        fork: repoInfo.fork,
        primaryLanguage: repoInfo.language,
        pushedAt: repoInfo.pushed_at,
        headers,
        includeCommits: true,
      });

      const analyzed = analyzeRepos(repoInfo.owner.login, [repoData], {
        singleRepoFullName: repoInfo.full_name,
        singleRepoUrl: repoInfo.html_url,
      });

      return {
        status: "accessible",
        mode: "repo",
        username: repoInfo.owner.login,
        repoFullName: repoInfo.full_name,
        profileUrl: repoInfo.html_url,
        publicRepos: 1,
        rateLimitRemaining: rateLimitRemaining ?? repoRes.rateLimitRemaining,
        ...analyzed,
        usedFixture: false,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "TimeoutError";
      return emptyFailure(
        "unreachable",
        "repo",
        target.owner,
        isTimeout
          ? "GitHub timed out before replying. Try again shortly."
          : "Could not reach GitHub API right now.",
        {
          repoFullName: target.fullName,
          profileUrl: `https://github.com/${target.fullName}`,
        }
      );
    }
  }

  // Case 2: User pasted a GitHub profile URL or username
  const username = target.username;
  try {
    const userRes = await fetchJsonWithHeaders<{ login: string; public_repos: number; html_url: string }>(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      headers
    );
    if (userRes.status === 404) {
      return emptyFailure(
        "not_found",
        "profile",
        username,
        `GitHub profile "@${username}" was not found or is not accessible.`,
        { rateLimitRemaining: userRes.rateLimitRemaining }
      );
    }
    if (userRes.status === 403 || userRes.status === 429) {
      return emptyFailure(
        "rate_limited",
        "profile",
        username,
        "GitHub API rate limit reached. Add a free GITHUB_TOKEN in .env.local for 5,000 requests/hour.",
        { rateLimitRemaining: userRes.rateLimitRemaining }
      );
    }
    if (!userRes.ok || !userRes.data) {
      return emptyFailure(
        "unreachable",
        "profile",
        username,
        `GitHub returned HTTP ${userRes.status}.`,
        { rateLimitRemaining: userRes.rateLimitRemaining }
      );
    }

    const reposRes = await fetchJsonWithHeaders<
      Array<{
        name: string;
        owner: { login: string };
        default_branch: string;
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
        "profile",
        userRes.data.login,
        `Could not read public repositories for "@${userRes.data.login}" (HTTP ${reposRes.status}).`,
        { rateLimitRemaining: reposRes.rateLimitRemaining }
      );
    }

    const nonForkRepos = reposRes.data.filter((r) => !r.fork);
    const inspectedPairs = await Promise.all(
      nonForkRepos.slice(0, 6).map((repo) =>
        inspectLiveRepoDetails({
          owner: repo.owner.login,
          repo: repo.name,
          defaultBranch: repo.default_branch,
          fork: false,
          primaryLanguage: repo.language,
          pushedAt: repo.pushed_at,
          headers,
          includeCommits: Boolean(process.env.GITHUB_TOKEN),
        })
      )
    );

    const inspected: GitHubFixtureRepo[] = inspectedPairs.map((p) => p.repoData);
    let latestRemaining = reposRes.rateLimitRemaining;
    for (const p of inspectedPairs) {
      if (typeof p.rateLimitRemaining === "number") {
        latestRemaining = p.rateLimitRemaining;
      }
    }

    for (const repo of nonForkRepos.slice(6, 15)) {
      const days = Math.max(
        1,
        Math.round((Date.now() - new Date(repo.pushed_at).getTime()) / (24 * 60 * 60 * 1000))
      );
      inspected.push({
        name: repo.name,
        fork: false,
        daysSinceLastCommit: days,
        commitsLast12Months: days < 365 ? 8 : 1,
        languages: repo.language ? { [repo.language]: 8000 } : {},
        hasTests: false,
        hasReadme: true,
        hasConfig: false,
        dependencies: [],
      });
    }

    return {
      status: "accessible",
      mode: "profile",
      username: userRes.data.login,
      profileUrl: userRes.data.html_url ?? `https://github.com/${userRes.data.login}`,
      publicRepos: userRes.data.public_repos,
      rateLimitRemaining: latestRemaining,
      ...analyzeRepos(userRes.data.login, inspected),
      usedFixture: false,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return emptyFailure(
      "unreachable",
      "profile",
      username,
      isTimeout
        ? "GitHub timed out before replying. Try again shortly."
        : "Could not reach GitHub API right now."
    );
  }
}
