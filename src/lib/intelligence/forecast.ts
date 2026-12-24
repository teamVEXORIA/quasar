import { SKILL_BY_ID } from "@/lib/proof/taxonomy";

export interface RoleSkillDemandInput {
  roleId: string;
  skillId: string;
  importance: "must" | "should" | "nice";
}

export interface IndustryWatchItem {
  skillId: string;
  skillName: string;
  demandScore: number;
  rolesRequiring: number;
  verifiedCount: number;
  totalStudents: number;
  verifiedPct: number;
  gapPressure: number; // higher = more urgent bottleneck
  status: "bottleneck" | "watch" | "healthy";
}

const IMPORTANCE_WEIGHT = {
  must: 3,
  should: 2,
  nice: 1,
} as const;

/**
 * Compares weighted campus role demand against cohort verified supply.
 * Surfaces the highest-pressure skill bottlenecks so T&P officers know which workshop to run next.
 */
export function computeIndustryWatch(params: {
  roleSkills: RoleSkillDemandInput[];
  verifiedCounts: Map<string, number>;
  totalStudents: number;
  limit?: number;
}): IndustryWatchItem[] {
  const demandMap = new Map<string, { score: number; roles: Set<string> }>();
  for (const rs of params.roleSkills) {
    const entry = demandMap.get(rs.skillId) ?? { score: 0, roles: new Set<string>() };
    entry.score += IMPORTANCE_WEIGHT[rs.importance];
    entry.roles.add(rs.roleId);
    demandMap.set(rs.skillId, entry);
  }

  const total = Math.max(1, params.totalStudents);
  const items: IndustryWatchItem[] = [];

  for (const [skillId, agg] of demandMap.entries()) {
    const verifiedCount = params.verifiedCounts.get(skillId) ?? 0;
    const verifiedRatio = Math.min(1, verifiedCount / total);
    const verifiedPct = Math.round(verifiedRatio * 100);
    const gapPressure = Number((agg.score * (1 - verifiedRatio)).toFixed(2));
    const status: IndustryWatchItem["status"] =
      verifiedPct < 30 && agg.score >= 3
        ? "bottleneck"
        : verifiedPct < 60
          ? "watch"
          : "healthy";

    items.push({
      skillId,
      skillName: SKILL_BY_ID.get(skillId)?.name ?? skillId,
      demandScore: agg.score,
      rolesRequiring: agg.roles.size,
      verifiedCount,
      totalStudents: params.totalStudents,
      verifiedPct,
      gapPressure,
      status,
    });
  }

  return items
    .sort((a, b) => b.gapPressure - a.gapPressure || b.demandScore - a.demandScore || a.skillName.localeCompare(b.skillName))
    .slice(0, params.limit ?? 8);
}

export interface ForecastPoint {
  week: number;
  label: string;
  projectedPct: number;
  actualPct?: number;
}

export interface SigmoidForecastResult {
  currentPct: number;
  projectedPct: number;
  lowBandPct: number;
  highBandPct: number;
  points: ForecastPoint[];
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, Number(n.toFixed(1))));
}

/**
 * Deterministic logistic (sigmoid) placement forecast calibrated to live cohort readiness.
 */
export function computeSigmoidForecast(params: {
  totalStudents: number;
  placedCount: number;
  shortlistedCount: number;
  verifiedReadyCount: number;
  currentWeek?: number;
  totalWeeks?: number;
}): SigmoidForecastResult {
  const total = Math.max(1, params.totalStudents);
  const totalWeeks = params.totalWeeks ?? 10;
  const currentWeek = Math.max(1, Math.min(totalWeeks, params.currentWeek ?? 4));

  const currentPct = clampPct((params.placedCount / total) * 100);
  const shortlistRatio = Math.min(1, params.shortlistedCount / total);
  const readinessRatio = Math.min(1, params.verifiedReadyCount / total);

  // Carrying capacity blends readiness, shortlist velocity, and already-placed students
  const ceiling = clampPct(
    Math.max(
      currentPct + 4,
      18 + readinessRatio * 52 + shortlistRatio * 24
    )
  );
  const midpoint = Math.max(2.5, totalWeeks * 0.56);
  const steepness = 0.68;

  const logistic = (w: number) => 1 / (1 + Math.exp(-steepness * (w - midpoint)));
  const minL = logistic(0);
  const maxL = logistic(totalWeeks);

  const points: ForecastPoint[] = [];
  for (let w = 1; w <= totalWeeks; w++) {
    const norm = (logistic(w) - minL) / Math.max(0.0001, maxL - minL);
    const projectedPct = clampPct(norm * ceiling);
    const point: ForecastPoint = {
      week: w,
      label: `Wk ${w}`,
      projectedPct,
    };
    if (w <= currentWeek) {
      point.actualPct = clampPct((currentPct * w) / currentWeek);
    }
    points.push(point);
  }

  const projectedPct = points[points.length - 1]?.projectedPct ?? ceiling;
  const spread = 6;
  return {
    currentPct,
    projectedPct,
    lowBandPct: clampPct(projectedPct - spread),
    highBandPct: clampPct(projectedPct + spread),
    points,
  };
}

export interface AtRiskStudentInput {
  studentId: string;
  name: string;
  branch: string;
  cgpa: number;
  activeBacklogs: number;
  verifiedCount: number;
  eligibleDriveCount: number;
}

export interface AtRiskStudentFlag extends AtRiskStudentInput {
  reasons: string[];
  severity: "high" | "medium";
}

/**
 * Flags students who need targeted T&P mentoring based on real proof, backlog, and eligibility signals.
 */
export function identifyAtRiskStudents(
  students: AtRiskStudentInput[]
): AtRiskStudentFlag[] {
  const flagged: AtRiskStudentFlag[] = [];

  for (const s of students) {
    const reasons: string[] = [];
    if (s.activeBacklogs > 0) {
      reasons.push(`${s.activeBacklogs} active backlog(s)`);
    }
    if (s.verifiedCount < 2) {
      reasons.push(`Only ${s.verifiedCount} verified skill(s)`);
    }
    if (s.cgpa < 6.5) {
      reasons.push(`CGPA ${s.cgpa.toFixed(1)} below common cutoff`);
    }
    if (s.eligibleDriveCount === 0) {
      reasons.push("0 approved eligible drives");
    }

    if (reasons.length >= 2 || s.activeBacklogs >= 2) {
      flagged.push({
        ...s,
        reasons,
        severity: reasons.length >= 3 || s.activeBacklogs >= 2 ? "high" : "medium",
      });
    }
  }

  return flagged.sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1) ||
      b.reasons.length - a.reasons.length ||
      a.cgpa - b.cgpa
  );
}
