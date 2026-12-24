import {
  evaluateStudentAgainstRule,
  type RuleDefinition,
  type StudentEligibilityFacts,
  type StudentRuleEvaluation,
} from "./rules";

export interface EligibilityBatchSummary {
  totalEvaluated: number;
  eligibleCount: number;
  ineligibleCount: number;
  failureReasons: Array<{ reason: string; count: number }>;
  delta: {
    newlyEligible: number;
    newlyIneligible: number;
    unchanged: number;
  };
  decisions: StudentRuleEvaluation[];
}

function normalizeFailureBucket(msg: string): string {
  if (msg.startsWith("CGPA must be")) return "CGPA below threshold";
  if (msg.startsWith("Active backlogs must be")) return "Active backlogs exceed limit";
  if (msg.startsWith("Branch ")) return "Branch not eligible";
  if (msg.startsWith("Batch ")) return "Batch not eligible";
  if (msg.startsWith("Requires Verified proof in ")) return msg;
  if (msg.startsWith("Requires at least ")) return "Insufficient verified skills";
  return msg;
}

/**
 * Pure batch evaluator used by the Eligibility Agent.
 * Produces counts, failure histogram, and delta against prior decisions.
 */
export function runEligibilityBatch(params: {
  students: StudentEligibilityFacts[];
  definition: RuleDefinition;
  previousByStudentId?: Map<string, boolean>;
}): EligibilityBatchSummary {
  const prev = params.previousByStudentId ?? new Map<string, boolean>();
  const decisions: StudentRuleEvaluation[] = [];
  const reasonCounts = new Map<string, number>();

  let eligibleCount = 0;
  let ineligibleCount = 0;
  let newlyEligible = 0;
  let newlyIneligible = 0;
  let unchanged = 0;

  for (const student of params.students) {
    const evalRes = evaluateStudentAgainstRule(student, params.definition);
    decisions.push(evalRes);

    if (evalRes.eligible) {
      eligibleCount += 1;
    } else {
      ineligibleCount += 1;
      for (const failMsg of evalRes.failed) {
        const bucket = normalizeFailureBucket(failMsg);
        reasonCounts.set(bucket, (reasonCounts.get(bucket) ?? 0) + 1);
      }
    }

    if (prev.has(student.studentId)) {
      const wasEligible = prev.get(student.studentId)!;
      if (!wasEligible && evalRes.eligible) newlyEligible += 1;
      else if (wasEligible && !evalRes.eligible) newlyIneligible += 1;
      else unchanged += 1;
    } else {
      if (evalRes.eligible) newlyEligible += 1;
      else newlyIneligible += 1;
    }
  }

  const failureReasons = Array.from(reasonCounts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));

  return {
    totalEvaluated: params.students.length,
    eligibleCount,
    ineligibleCount,
    failureReasons,
    delta: {
      newlyEligible,
      newlyIneligible,
      unchanged,
    },
    decisions,
  };
}
