import type { RibbonSegment } from "@/components/SkillRibbon";
import type { SkillState } from "@/lib/proof/engine";
import { SKILL_ADJACENCY, SKILL_BY_ID, type SkillAdjacencyEdge, type SkillGroup, type SkillKind } from "@/lib/proof/taxonomy";

export type SkillImportance = "must" | "should" | "nice";
export type SkillLevel = "basic" | "working" | "strong";

export interface RoleSkillRequirement {
  skillId: string;
  importance: SkillImportance;
  level?: SkillLevel;
}

export interface StudentSkillSnapshot {
  skillId: string;
  state: SkillState;
  confidence: number;
  expiresAt?: Date | string | null;
}

export interface GapSkillItem {
  skillId: string;
  skillName: string;
  group: SkillGroup;
  kind: SkillKind;
  importance: SkillImportance;
  level: SkillLevel;
  state: SkillState | "missing";
  confidence: number;
  actionHint: string;
  actionHref: string;
}

export interface AdjacentSkillItem {
  skillId: string;
  skillName: string;
  group: SkillGroup;
  kind: SkillKind;
  impliedBySkillId: string;
  impliedBySkillName: string;
  reason: string;
  state: SkillState | "missing";
  confidence: number;
  actionHref: string;
}

export interface RoleGapAnalysis {
  matchScore: number; // 0..100 integer
  totalRequired: number;
  verifiedCount: number;
  partialCount: number;
  missingCount: number;
  mustMet: number;
  mustTotal: number;
  ribbonSegments: RibbonSegment[];
  blocks: {
    matched: GapSkillItem[];
    partial: GapSkillItem[];
    missing: GapSkillItem[];
    adjacent: AdjacentSkillItem[];
  };
}

export interface RoleFitInput {
  roleId: string;
  title: string;
  requirements: RoleSkillRequirement[];
}

export interface RankedRoleFit<T extends RoleFitInput = RoleFitInput> {
  role: T;
  gap: RoleGapAnalysis;
}

const IMPORTANCE_WEIGHT: Record<SkillImportance, number> = {
  must: 3,
  should: 2,
  nice: 1,
};

const IMPORTANCE_ORDER: Record<SkillImportance, number> = {
  must: 0,
  should: 1,
  nice: 2,
};

const STATE_CREDIT: Record<SkillState | "missing", number> = {
  verified: 1.0,
  evidence_linked: 0.6,
  observed: 0.3,
  claimed: 0.15,
  expired: 0.1,
  missing: 0,
};

function getActionForSkill(
  skillId: string,
  skillName: string,
  kind: SkillKind,
  state: SkillState | "missing"
): { hint: string; href: string } {
  if (state === "verified") {
    return { hint: "Verified proof on file", href: "/student/proof" };
  }
  if (state === "expired") {
    if (kind === "theoretical" || kind === "both") {
      return { hint: `Retake the ${skillName} test to refresh proof`, href: `/student/tests/${skillId}` };
    }
    return { hint: `Sync recent ${skillName} activity to refresh proof`, href: `/student/evidence?skill=${skillId}#github` };
  }
  if (kind === "theoretical" || kind === "both") {
    return { hint: `Take the 10-question ${skillName} test`, href: `/student/tests/${skillId}` };
  }
  if (kind === "interview") {
    return { hint: `Complete a mock drive or mentor sign-off`, href: "/student/evidence#mentor" };
  }
  if (
    skillId === "data-structures" ||
    skillId === "algorithms" ||
    skillId === "dynamic-programming" ||
    skillId === "graphs" ||
    skillId === "trees"
  ) {
    return { hint: `Sync LeetCode solves for ${skillName}`, href: "/student/evidence#leetcode" };
  }
  return { hint: `Link a repository demonstrating ${skillName}`, href: `/student/evidence?skill=${skillId}#github` };
}

/**
 * Pure deterministic gap analysis between a student's skill profile and a role's requirements.
 * Groups skills into 4 blocks: matched (verified), partial (needs proof/refresh), missing, and adjacent.
 */
export function computeRoleGap(params: {
  requirements: RoleSkillRequirement[];
  studentSkills: StudentSkillSnapshot[];
  adjacency?: SkillAdjacencyEdge[];
}): RoleGapAnalysis {
  const adjacency = params.adjacency ?? SKILL_ADJACENCY;
  const studentMap = new Map(params.studentSkills.map((s) => [s.skillId, s]));

  // Deduplicate role requirements, keeping highest importance if repeated
  const reqMap = new Map<string, RoleSkillRequirement>();
  for (const req of params.requirements) {
    const existing = reqMap.get(req.skillId);
    if (!existing || IMPORTANCE_ORDER[req.importance] < IMPORTANCE_ORDER[existing.importance]) {
      reqMap.set(req.skillId, req);
    }
  }

  const orderedReqs = Array.from(reqMap.values()).sort((a, b) => {
    const diff = IMPORTANCE_ORDER[a.importance] - IMPORTANCE_ORDER[b.importance];
    if (diff !== 0) return diff;
    return a.skillId.localeCompare(b.skillId);
  });

  const matched: GapSkillItem[] = [];
  const partial: GapSkillItem[] = [];
  const missing: GapSkillItem[] = [];
  const ribbonSegments: RibbonSegment[] = [];

  let weightedScoreSum = 0;
  let totalWeight = 0;
  let mustTotal = 0;
  let mustMet = 0;

  for (const req of orderedReqs) {
    const def = SKILL_BY_ID.get(req.skillId);
    if (!def) continue;

    const studentRow = studentMap.get(req.skillId);
    const state: SkillState | "missing" = studentRow ? studentRow.state : "missing";
    const confidence = studentRow ? Number(studentRow.confidence.toFixed(2)) : 0;
    const level: SkillLevel = req.level ?? "working";
    const action = getActionForSkill(def.id, def.name, def.kind, state);

    const item: GapSkillItem = {
      skillId: def.id,
      skillName: def.name,
      group: def.group,
      kind: def.kind,
      importance: req.importance,
      level,
      state,
      confidence,
      actionHint: action.hint,
      actionHref: action.href,
    };

    const weight = IMPORTANCE_WEIGHT[req.importance];
    totalWeight += weight;
    weightedScoreSum += weight * STATE_CREDIT[state];

    if (req.importance === "must") {
      mustTotal += 1;
      if (state === "verified") {
        mustMet += 1;
      }
    }

    if (state === "verified") {
      matched.push(item);
    } else if (state === "missing") {
      missing.push(item);
    } else {
      partial.push(item);
    }

    ribbonSegments.push({
      skillId: def.id,
      skillName: def.name,
      state,
      importance: req.importance,
    });
  }

  // Stack adjacency expansion: implied skills not already explicitly required by the role
  const adjacent: AdjacentSkillItem[] = [];
  const seenAdjacent = new Set<string>();
  const requiredIds = new Set(orderedReqs.map((r) => r.skillId));

  for (const req of orderedReqs) {
    for (const edge of adjacency) {
      if (edge.skillId !== req.skillId) continue;
      if (requiredIds.has(edge.impliesSkillId) || seenAdjacent.has(edge.impliesSkillId)) continue;

      const impliedDef = SKILL_BY_ID.get(edge.impliesSkillId);
      const sourceDef = SKILL_BY_ID.get(edge.skillId);
      if (!impliedDef || !sourceDef) continue;

      seenAdjacent.add(edge.impliesSkillId);
      const studentRow = studentMap.get(impliedDef.id);
      const state: SkillState | "missing" = studentRow ? studentRow.state : "missing";
      const confidence = studentRow ? Number(studentRow.confidence.toFixed(2)) : 0;
      const action = getActionForSkill(impliedDef.id, impliedDef.name, impliedDef.kind, state);

      adjacent.push({
        skillId: impliedDef.id,
        skillName: impliedDef.name,
        group: impliedDef.group,
        kind: impliedDef.kind,
        impliedBySkillId: sourceDef.id,
        impliedBySkillName: sourceDef.name,
        reason: edge.reason,
        state,
        confidence,
        actionHref: action.href,
      });
    }
  }

  const matchScore = totalWeight > 0 ? Math.round((weightedScoreSum / totalWeight) * 100) : 0;

  return {
    matchScore,
    totalRequired: orderedReqs.length,
    verifiedCount: matched.length,
    partialCount: partial.length,
    missingCount: missing.length,
    mustMet,
    mustTotal,
    ribbonSegments,
    blocks: {
      matched,
      partial,
      missing,
      adjacent,
    },
  };
}

/**
 * Ranks roles descending by fit for a student's verified/partial skill profile.
 * Deterministic tie-breaking: matchScore -> mustMet ratio -> verifiedCount -> fewer missing -> title.
 */
export function rankRolesByFit<T extends RoleFitInput>(
  roles: T[],
  studentSkills: StudentSkillSnapshot[],
  adjacency?: SkillAdjacencyEdge[]
): RankedRoleFit<T>[] {
  return roles
    .map((role) => ({
      role,
      gap: computeRoleGap({
        requirements: role.requirements,
        studentSkills,
        adjacency,
      }),
    }))
    .sort((a, b) => {
      if (b.gap.matchScore !== a.gap.matchScore) {
        return b.gap.matchScore - a.gap.matchScore;
      }
      const aMustRatio = a.gap.mustTotal > 0 ? a.gap.mustMet / a.gap.mustTotal : 1;
      const bMustRatio = b.gap.mustTotal > 0 ? b.gap.mustMet / b.gap.mustTotal : 1;
      if (bMustRatio !== aMustRatio) {
        return bMustRatio - aMustRatio;
      }
      if (b.gap.verifiedCount !== a.gap.verifiedCount) {
        return b.gap.verifiedCount - a.gap.verifiedCount;
      }
      if (a.gap.missingCount !== b.gap.missingCount) {
        return a.gap.missingCount - b.gap.missingCount;
      }
      return a.role.title.localeCompare(b.role.title);
    });
}
