export interface FairnessRecord {
  group: string;
  passed: boolean;
}

export interface FairnessGroupRow {
  group: string;
  total: number;
  passed: number;
  rate: number; // 0..1
  ratioToMax: number; // 0..1
  smallSample: boolean;
  flagged: boolean;
}

export interface FairnessCheckResult {
  groupKind: string;
  maxRate: number;
  thresholdRate: number;
  flagged: boolean;
  summary: string;
  rows: FairnessGroupRow[];
}

/**
 * Evaluates the 4/5ths (80%) adverse-impact rule across demographic or academic groups.
 * Groups smaller than `minGroupSize` are still reported for transparency but do not trigger flags.
 */
export function computeFairnessCheck(params: {
  groupKind: string;
  records: FairnessRecord[];
  minGroupSize?: number;
  ratioThreshold?: number;
}): FairnessCheckResult {
  const minGroupSize = params.minGroupSize ?? 3;
  const ratioThreshold = params.ratioThreshold ?? 0.8;

  if (params.records.length === 0) {
    return {
      groupKind: params.groupKind,
      maxRate: 0,
      thresholdRate: 0,
      flagged: false,
      summary: "No records available to evaluate fairness at this stage.",
      rows: [],
    };
  }

  const agg = new Map<string, { total: number; passed: number }>();
  for (const rec of params.records) {
    const label = rec.group.trim() || "Unknown";
    const cur = agg.get(label) ?? { total: 0, passed: 0 };
    cur.total += 1;
    if (rec.passed) cur.passed += 1;
    agg.set(label, cur);
  }

  const preliminary = Array.from(agg.entries()).map(([group, stats]) => ({
    group,
    total: stats.total,
    passed: stats.passed,
    rate: stats.total > 0 ? Number((stats.passed / stats.total).toFixed(4)) : 0,
    smallSample: stats.total < minGroupSize,
  }));

  const eligibleForBaseline = preliminary.filter((r) => !r.smallSample);
  const baselinePool = eligibleForBaseline.length > 0 ? eligibleForBaseline : preliminary;
  const maxRate = baselinePool.reduce((m, r) => Math.max(m, r.rate), 0);
  const thresholdRate = Number((maxRate * ratioThreshold).toFixed(4));

  const rows: FairnessGroupRow[] = preliminary
    .map((r) => {
      const ratioToMax = maxRate > 0 ? Number((r.rate / maxRate).toFixed(2)) : 1;
      const flagged = maxRate > 0 && !r.smallSample && ratioToMax < ratioThreshold;
      return {
        ...r,
        ratioToMax,
        flagged,
      };
    })
    .sort((a, b) => a.ratioToMax - b.ratioToMax || b.total - a.total);

  const flaggedGroups = rows.filter((r) => r.flagged);
  const flagged = flaggedGroups.length > 0;
  const summary = flagged
    ? `Adverse-impact flag: ${flaggedGroups.map((g) => `${g.group} (${Math.round(g.ratioToMax * 100)}% of top rate)`).join(", ")} fell below the 80% threshold.`
    : `All ${eligibleForBaseline.length} evaluated ${params.groupKind} group(s) are at or above the 80% selection-rate threshold.`;

  return {
    groupKind: params.groupKind,
    maxRate: Number(maxRate.toFixed(2)),
    thresholdRate: Number(thresholdRate.toFixed(2)),
    flagged,
    summary,
    rows,
  };
}
