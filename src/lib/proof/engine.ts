import { PROOF_CONFIG } from "./config";
import type { SkillDefinition } from "./taxonomy";

export type SkillState =
  | "claimed"
  | "observed"
  | "evidence_linked"
  | "verified"
  | "expired";

export type EvidenceType =
  | "github"
  | "leetcode"
  | "assessment"
  | "certificate"
  | "mentor"
  | "walkthrough"
  | "competition"
  | "lab"
  | "internship";

export type EvidenceStrength = "strong" | "weak";

export interface EvidenceInput {
  id: string;
  type: EvidenceType;
  strength: EvidenceStrength;
  baseConfidence: number;
  capturedAt: Date;
  sourceUrl?: string | null;
  summary?: Record<string, unknown> | null;
}

export interface ContributionRecord {
  evidenceId: string;
  type: EvidenceType;
  strength: EvidenceStrength;
  baseConfidence: number;
  recencyFactor: number;
  effectiveConfidence: number;
  stale: boolean;
  capturedAt: string;
  label: string;
}

export interface ComputedSkillResult {
  state: SkillState;
  confidence: number;
  contributions: ContributionRecord[];
  verifiedAt: Date | null;
  expiresAt: Date | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Pure recency decay:
 * 1.0 up to 6 months (validityDays * 0.5), falling linearly to 0.5 at validityDays (default 365).
 * Strictly beyond validityDays -> 0 (stale).
 */
export function computeRecencyFactor(
  capturedAt: Date,
  asOf: Date,
  validityDays: number = PROOF_CONFIG.validityDaysDefault
): number {
  const ageDays = (asOf.getTime() - capturedAt.getTime()) / MS_PER_DAY;
  if (ageDays <= 0) return 1.0;
  if (ageDays > validityDays) return 0;

  const fullWindow = validityDays * PROOF_CONFIG.recencyFullWindowRatio;
  if (ageDays <= fullWindow) return 1.0;

  const span = validityDays - fullWindow;
  if (span <= 0) return PROOF_CONFIG.recencyAtLimit;
  const fractionPastHalf = (ageDays - fullWindow) / span;
  const factor = 1.0 - (1.0 - PROOF_CONFIG.recencyAtLimit) * fractionPastHalf;
  return Math.max(PROOF_CONFIG.recencyAtLimit, Math.min(1.0, Number(factor.toFixed(4))));
}

function summarizeEvidenceLabel(item: EvidenceInput): string {
  const s = item.summary ?? {};
  switch (item.type) {
    case "github": {
      const repoFullName = typeof s.repoFullName === "string" ? s.repoFullName : undefined;
      const bytes = typeof s.bytes === "number" ? s.bytes : undefined;
      if (repoFullName) {
        const sizeLabel =
          bytes !== undefined
            ? bytes >= 1024
              ? ` (${(bytes / 1024).toFixed(1)} KB)`
              : ` (${bytes} B)`
            : "";
        return `GitHub repo: ${repoFullName}${sizeLabel}`;
      }
      const repos = typeof s.repoCount === "number" ? s.repoCount : undefined;
      return repos !== undefined
        ? `GitHub code in ${repos} ${repos === 1 ? "repository" : "repositories"}`
        : "GitHub repository analysis";
    }
    case "leetcode": {
      const solved = typeof s.totalSolved === "number" ? s.totalSolved : undefined;
      return solved !== undefined ? `LeetCode (${solved} solved problems)` : "LeetCode statistics";
    }
    case "assessment": {
      const pct = typeof s.scorePercent === "number" ? s.scorePercent : undefined;
      return pct !== undefined ? `Skill assessment (${pct}%)` : "Skill assessment";
    }
    case "certificate":
      return typeof s.title === "string" ? `Certificate: ${s.title}` : "Certificate";
    case "mentor":
      return typeof s.mentorName === "string" ? `Mentor sign-off by ${s.mentorName}` : "Faculty mentor sign-off";
    case "walkthrough":
      return "Project walkthrough integrity check";
    case "competition":
      return typeof s.title === "string" ? `Competition: ${s.title}` : "Competition result";
    case "lab":
      return typeof s.title === "string" ? `Lab work: ${s.title}` : "Academic lab work";
    case "internship":
      return typeof s.title === "string" ? `Internship letter: ${s.title}` : "Internship letter";
  }
}

/**
 * Pure deterministic Skill Proof Engine.
 * Zero DB or network calls.
 */
export function computeSkillState(params: {
  skill: Pick<SkillDefinition, "id" | "name" | "validityDays">;
  evidence: EvidenceInput[];
  asOf?: Date;
}): ComputedSkillResult {
  const asOf = params.asOf ?? new Date();
  const validityDays = params.skill.validityDays || PROOF_CONFIG.validityDaysDefault;

  if (params.evidence.length === 0) {
    return {
      state: "claimed",
      confidence: 0,
      contributions: [],
      verifiedAt: null,
      expiresAt: null,
    };
  }

  const contributions: ContributionRecord[] = params.evidence.map((item) => {
    const recencyFactor = computeRecencyFactor(item.capturedAt, asOf, validityDays);
    const clampedBase = Math.max(0, Math.min(1, item.baseConfidence));
    const effective = Number((clampedBase * recencyFactor).toFixed(4));
    return {
      evidenceId: item.id,
      type: item.type,
      strength: item.strength,
      baseConfidence: Number(clampedBase.toFixed(4)),
      recencyFactor,
      effectiveConfidence: effective,
      stale: recencyFactor === 0,
      capturedAt: item.capturedAt.toISOString(),
      label: summarizeEvidenceLabel(item),
    };
  });

  const nonStale = contributions.filter((c) => !c.stale && c.effectiveConfidence > 0);
  const strongNonStale = nonStale.filter((c) => c.strength === "strong");
  const hadExpiredStrong = contributions.some(
    (c) => c.strength === "strong" && c.baseConfidence > 0 && c.stale
  );

  // Noisy-OR combination over non-stale contributions
  let productMiss = 1;
  for (const item of nonStale) {
    productMiss *= 1 - item.effectiveConfidence;
  }
  const rawConfidence = nonStale.length > 0 ? 1 - productMiss : 0;
  const confidence = Number(
    Math.min(PROOF_CONFIG.maxConfidence, Math.max(0, rawConfidence)).toFixed(2)
  );

  let state: SkillState;
  if (hadExpiredStrong && strongNonStale.length === 0) {
    state = "expired";
  } else if (confidence >= PROOF_CONFIG.thresholds.verifiedMin && strongNonStale.length > 0) {
    state = "verified";
  } else if (
    nonStale.length > 0 &&
    strongNonStale.length === 0 &&
    confidence < PROOF_CONFIG.thresholds.observedBelow
  ) {
    state = "observed";
  } else if (nonStale.length > 0) {
    state = "evidence_linked";
  } else {
    state = "claimed";
  }

  let verifiedAt: Date | null = null;
  let expiresAt: Date | null = null;

  if (strongNonStale.length > 0) {
    const sortedDates = strongNonStale
      .map((c) => new Date(c.capturedAt))
      .sort((a, b) => b.getTime() - a.getTime());
    verifiedAt = state === "verified" ? sortedDates[0] : null;
    // Earliest expiry among strong active items
    const earliestActive = sortedDates[sortedDates.length - 1];
    expiresAt = new Date(earliestActive.getTime() + validityDays * MS_PER_DAY);
  } else if (state === "expired") {
    const allStrongDates = contributions
      .filter((c) => c.strength === "strong")
      .map((c) => new Date(c.capturedAt))
      .sort((a, b) => b.getTime() - a.getTime());
    if (allStrongDates[0]) {
      expiresAt = new Date(allStrongDates[0].getTime() + validityDays * MS_PER_DAY);
    }
  }

  return {
    state,
    confidence,
    contributions,
    verifiedAt,
    expiresAt,
  };
}
