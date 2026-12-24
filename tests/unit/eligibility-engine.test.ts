import { describe, expect, it } from "vitest";
import {
  diffRuleVersions,
  evaluateStudentAgainstRule,
  ruleToSentence,
  type RuleDefinition,
  type StudentEligibilityFacts,
} from "@/lib/eligibility/rules";
import { runEligibilityBatch } from "@/lib/eligibility/agent";

const infosysRule: RuleDefinition = {
  version: 3,
  name: "Infosys - Systems Engineer",
  all: [
    { fact: "cgpa", op: ">=", value: 6.5 },
    { fact: "active_backlogs", op: "<=", value: 0 },
    { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
  ],
};

const baseStudent: StudentEligibilityFacts = {
  studentId: "s-1",
  cgpa: 7.4,
  active_backlogs: 0,
  branch: "CSE",
  batch: 2027,
  verifiedSkillIds: ["python", "sql"],
};

describe("Eligibility Rule Engine & Batch Agent", () => {
  it("converts a structured rule into a readable English sentence", () => {
    expect(ruleToSentence(infosysRule)).toBe(
      "Students with CGPA at least 6.5, and active backlogs at most 0, and branch is one of CSE, IT, ECE."
    );
  });

  it("evaluates CGPA, backlogs, and branch boundaries accurately", () => {
    const exactPass = evaluateStudentAgainstRule({ ...baseStudent, cgpa: 6.5 }, infosysRule);
    expect(exactPass.eligible).toBe(true);
    expect(exactPass.failed).toEqual([]);

    const justBelow = evaluateStudentAgainstRule({ ...baseStudent, cgpa: 6.49 }, infosysRule);
    expect(justBelow.eligible).toBe(false);
    expect(justBelow.failed[0]).toContain("6.49");

    const withBacklog = evaluateStudentAgainstRule({ ...baseStudent, active_backlogs: 1 }, infosysRule);
    expect(withBacklog.eligible).toBe(false);
    expect(withBacklog.failed[0]).toContain("have 1");

    const excludedBranch = evaluateStudentAgainstRule({ ...baseStudent, branch: "Mechanical" }, infosysRule);
    expect(excludedBranch.eligible).toBe(false);
    expect(excludedBranch.failed[0]).toContain("Mechanical");
  });

  it("supports verified skill count and required verified skill conditions", () => {
    const skillRule: RuleDefinition = {
      name: "Razorpay - Backend",
      all: [
        { fact: "verified_skill_count", op: ">=", value: 2 },
        { fact: "has_verified_skill", op: "includes", value: "sql" },
      ],
    };

    expect(evaluateStudentAgainstRule(baseStudent, skillRule).eligible).toBe(true);
    expect(
      evaluateStudentAgainstRule({ ...baseStudent, verifiedSkillIds: ["python"] }, skillRule).eligible
    ).toBe(false);
  });

  it("supports optional any (OR) group", () => {
    const orRule: RuleDefinition = {
      name: "Flexible Backend",
      all: [{ fact: "cgpa", op: ">=", value: 6.5 }],
      any: [
        { fact: "has_verified_skill", op: "includes", value: "python" },
        { fact: "has_verified_skill", op: "includes", value: "java" },
      ],
    };

    expect(evaluateStudentAgainstRule({ ...baseStudent, verifiedSkillIds: ["java"] }, orRule).eligible).toBe(true);
    expect(evaluateStudentAgainstRule({ ...baseStudent, verifiedSkillIds: ["sql"] }, orRule).eligible).toBe(false);
  });

  it("computes clear diffs between rule versions", () => {
    const nextRule: RuleDefinition = {
      version: 4,
      name: "Infosys - Systems Engineer",
      all: [
        { fact: "cgpa", op: ">=", value: 7.0 },
        { fact: "active_backlogs", op: "<=", value: 0 },
        { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
        { fact: "has_verified_skill", op: "includes", value: "sql" },
      ],
    };

    const diffs = diffRuleVersions(infosysRule, nextRule);
    expect(diffs).toEqual([
      {
        kind: "changed",
        fact: "cgpa",
        before: "CGPA at least 6.5",
        after: "CGPA at least 7",
      },
      {
        kind: "added",
        fact: "has_verified_skill",
        after: "verified proof in SQL",
      },
    ]);
  });

  it("runs batch evaluation with accurate histogram and delta counts", () => {
    const cohort: StudentEligibilityFacts[] = [
      { ...baseStudent, studentId: "s-1", cgpa: 8.1, active_backlogs: 0 },
      { ...baseStudent, studentId: "s-2", cgpa: 7.4, active_backlogs: 1 },
      { ...baseStudent, studentId: "s-3", cgpa: 6.1, active_backlogs: 0 },
    ];
    const prev = new Map<string, boolean>([
      ["s-1", false],
      ["s-2", true],
      ["s-3", false],
    ]);

    const summary = runEligibilityBatch({ students: cohort, definition: infosysRule, previousByStudentId: prev });
    expect(summary.totalEvaluated).toBe(3);
    expect(summary.eligibleCount).toBe(1);
    expect(summary.ineligibleCount).toBe(2);
    expect(summary.eligibleCount + summary.ineligibleCount).toBe(summary.totalEvaluated);
    expect(summary.delta).toEqual({ newlyEligible: 1, newlyIneligible: 1, unchanged: 1 });
    expect(summary.failureReasons.length).toBe(2);
  });
});
