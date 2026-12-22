import type { AdjacentSkillItem, GapSkillItem, RoleGapAnalysis } from "./gap";

export type RoadmapStepKind = "prove" | "learn" | "build" | "retake";

export interface GeneratedRoadmapStep {
  stepOrder: number;
  kind: RoadmapStepKind;
  skillId: string;
  title: string;
  producesProof: string;
  hours: number;
  dueOn: Date;
  resource: {
    href: string;
    ctaLabel: string;
    reason: string;
  };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const IMPORTANCE_RANK = {
  must: 0,
  should: 1,
  nice: 2,
} as const;

function buildStepForGapSkill(item: GapSkillItem): Omit<GeneratedRoadmapStep, "stepOrder" | "dueOn"> {
  if (item.state === "expired") {
    const isTest = item.kind === "theoretical" || item.kind === "both";
    return {
      kind: "retake",
      skillId: item.skillId,
      title: `Refresh ${item.skillName} proof`,
      producesProof: isTest
        ? `Fresh 10-question ${item.skillName} test score (>= 70%)`
        : `Updated recent ${item.skillName} evidence`,
      hours: isTest ? 1 : 2,
      resource: {
        href: item.actionHref,
        ctaLabel: isTest ? `Retake ${item.skillName} test` : "Sync fresh evidence",
        reason: `Your previous strong proof for ${item.skillName} expired and needs a refresh before the drive.`,
      },
    };
  }

  if (item.state === "missing") {
    if (item.kind === "practical") {
      return {
        kind: "build",
        skillId: item.skillId,
        title: `Build a small ${item.skillName} project`,
        producesProof: `GitHub repository or synced coding evidence using ${item.skillName}`,
        hours: 4,
        resource: {
          href: item.actionHref,
          ctaLabel: "Link project evidence",
          reason: `${item.skillName} is a ${item.importance} skill currently missing from your profile.`,
        },
      };
    }
    if (item.kind === "interview") {
      return {
        kind: "build",
        skillId: item.skillId,
        title: `Practice ${item.skillName} with mentor feedback`,
        producesProof: `Mentor sign-off or mock interview rubric score for ${item.skillName}`,
        hours: 2,
        resource: {
          href: item.actionHref,
          ctaLabel: "Request mentor sign-off",
          reason: `${item.skillName} is evaluated via walkthrough or rubric interview.`,
        },
      };
    }
    return {
      kind: "learn",
      skillId: item.skillId,
      title: `Learn ${item.skillName} fundamentals & test`,
      producesProof: `10-question ${item.skillName} test score (>= 70% stamps Verified)`,
      hours: 3,
      resource: {
        href: item.actionHref,
        ctaLabel: `Take ${item.skillName} test`,
        reason: `${item.skillName} is a ${item.importance} skill currently missing from your profile.`,
      },
    };
  }

  // partial: claimed | observed | evidence_linked
  const isTest = item.kind === "theoretical" || item.kind === "both";
  return {
    kind: "prove",
    skillId: item.skillId,
    title: isTest
      ? `Prove ${item.skillName} with a 10-question test`
      : `Add strong evidence for ${item.skillName}`,
    producesProof: isTest
      ? `${item.skillName} test score (>= 70% upgrades ${item.state} to Verified)`
      : `Strong repository or LeetCode evidence upgrading ${item.state} to Verified`,
    hours: isTest ? 1 : 2,
    resource: {
      href: item.actionHref,
      ctaLabel: isTest ? `Start ${item.skillName} test` : "Link strong proof",
      reason: `${item.skillName} is currently ${item.state} (${item.confidence.toFixed(2)}). One strong proof brings it to Verified.`,
    },
  };
}

function buildStepForAdjacentSkill(item: AdjacentSkillItem): Omit<GeneratedRoadmapStep, "stepOrder" | "dueOn"> {
  const isTest = item.kind === "theoretical" || item.kind === "both";
  return {
    kind: "learn",
    skillId: item.skillId,
    title: `Close implied gap: ${item.skillName}`,
    producesProof: isTest
      ? `${item.skillName} skill test score`
      : `Repository or activity evidence for ${item.skillName}`,
    hours: 2,
    resource: {
      href: item.actionHref,
      ctaLabel: isTest ? `Take ${item.skillName} test` : "Link evidence",
      reason: item.reason,
    },
  };
}

/**
 * Pure deterministic dated roadmap generator.
 * Orders gaps by importance (must -> should -> nice), then adds up to maxAdjacentSteps unverified implied skills.
 * Spreads due dates evenly between asOf and (targetDate - 1 day), never assigning dates in the past.
 */
export function generateDatedRoadmap(params: {
  gap: RoleGapAnalysis;
  targetDate: Date;
  asOf?: Date;
  maxAdjacentSteps?: number;
}): GeneratedRoadmapStep[] {
  const asOf = params.asOf ?? new Date();
  const maxAdjacent = params.maxAdjacentSteps ?? 2;

  const coreGaps = [...params.gap.blocks.partial, ...params.gap.blocks.missing].sort((a, b) => {
    const impDiff = IMPORTANCE_RANK[a.importance] - IMPORTANCE_RANK[b.importance];
    if (impDiff !== 0) return impDiff;
    // Prefer proving/retaking existing partial skills slightly before missing ones of the same importance
    const aMissing = a.state === "missing" ? 1 : 0;
    const bMissing = b.state === "missing" ? 1 : 0;
    if (aMissing !== bMissing) return aMissing - bMissing;
    return a.skillName.localeCompare(b.skillName);
  });

  const draftSteps: Array<Omit<GeneratedRoadmapStep, "stepOrder" | "dueOn">> = coreGaps.map(
    buildStepForGapSkill
  );

  const unverifiedAdjacent = params.gap.blocks.adjacent
    .filter((a) => a.state !== "verified")
    .slice(0, maxAdjacent);

  for (const adj of unverifiedAdjacent) {
    draftSteps.push(buildStepForAdjacentSkill(adj));
  }

  if (draftSteps.length === 0) {
    return [];
  }

  // Buffer 1 day before the drive visit date when possible
  const startMs = asOf.getTime();
  const targetBufferMs = params.targetDate.getTime() - MS_PER_DAY;
  const availableDays = Math.floor((targetBufferMs - startMs) / MS_PER_DAY);

  return draftSteps.map((step, index) => {
    let dayOffset: number;
    if (availableDays >= draftSteps.length) {
      dayOffset = Math.max(
        1,
        Math.round(((index + 1) * availableDays) / draftSteps.length)
      );
    } else if (availableDays >= 1) {
      // Compress evenly within the tight window
      dayOffset = Math.max(
        1,
        Math.min(availableDays, Math.ceil(((index + 1) * availableDays) / draftSteps.length))
      );
    } else {
      // Drive is today or in the past: space steps sequentially starting tomorrow
      dayOffset = index + 1;
    }

    const dueOn = new Date(startMs + dayOffset * MS_PER_DAY);
    return {
      ...step,
      stepOrder: index + 1,
      dueOn,
    };
  });
}
