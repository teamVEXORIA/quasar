import { z } from "zod";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";

export const RuleFactSchema = z.enum([
  "cgpa",
  "active_backlogs",
  "branch",
  "batch",
  "verified_skill_count",
  "has_verified_skill",
]);

export const RuleOperatorSchema = z.enum([
  ">=",
  "<=",
  ">",
  "==",
  "in",
  "not_in",
  "includes",
]);

export const RuleConditionSchema = z.object({
  fact: RuleFactSchema,
  op: RuleOperatorSchema,
  value: z.union([z.number(), z.string(), z.array(z.string()), z.array(z.number())]),
});

export const RuleDefinitionSchema = z.object({
  version: z.number().int().min(1).optional(),
  name: z.string().min(2).max(160),
  all: z.array(RuleConditionSchema).min(1),
  any: z.array(RuleConditionSchema).optional(),
});

export type RuleFact = z.infer<typeof RuleFactSchema>;
export type RuleOperator = z.infer<typeof RuleOperatorSchema>;
export type RuleCondition = z.infer<typeof RuleConditionSchema>;
export type RuleDefinition = z.infer<typeof RuleDefinitionSchema>;

export interface StudentEligibilityFacts {
  studentId: string;
  cgpa: number;
  active_backlogs: number;
  branch: string;
  batch: number;
  verifiedSkillIds: string[];
}

export interface StudentRuleEvaluation {
  studentId: string;
  eligible: boolean;
  passed: string[];
  failed: string[];
  inputs: Record<string, unknown>;
}

export interface RuleDiffItem {
  kind: "added" | "removed" | "changed";
  fact: RuleFact;
  before?: string;
  after?: string;
}

function formatFactLabel(fact: RuleFact): string {
  switch (fact) {
    case "cgpa":
      return "CGPA";
    case "active_backlogs":
      return "active backlogs";
    case "branch":
      return "branch";
    case "batch":
      return "batch";
    case "verified_skill_count":
      return "verified skills";
    case "has_verified_skill":
      return "verified skill";
  }
}

function formatSkillName(skillId: string): string {
  return SKILL_BY_ID.get(skillId)?.name ?? skillId;
}

function formatConditionClause(cond: RuleCondition): string {
  const label = formatFactLabel(cond.fact);
  if (cond.fact === "has_verified_skill") {
    const id = typeof cond.value === "string" ? cond.value : String(cond.value);
    return `verified proof in ${formatSkillName(id)}`;
  }
  if (cond.op === ">=") return `${label} at least ${cond.value}`;
  if (cond.op === "<=") return `${label} at most ${cond.value}`;
  if (cond.op === ">") return `${label} above ${cond.value}`;
  if (cond.op === "==") return `${label} is ${cond.value}`;
  if (cond.op === "in") {
    const list = Array.isArray(cond.value) ? cond.value.join(", ") : String(cond.value);
    return `${label} is one of ${list}`;
  }
  if (cond.op === "not_in") {
    const list = Array.isArray(cond.value) ? cond.value.join(", ") : String(cond.value);
    return `${label} is not one of ${list}`;
  }
  return `${label} includes ${String(cond.value)}`;
}

/**
 * Generates a human-readable English sentence from a structured rule definition.
 */
export function ruleToSentence(definition: RuleDefinition): string {
  const allClauses = definition.all.map(formatConditionClause);
  let sentence = `Students with ${allClauses.join(", and ")}`;
  if (definition.any && definition.any.length > 0) {
    const anyClauses = definition.any.map(formatConditionClause);
    sentence += `, plus at least one of: ${anyClauses.join(" or ")}`;
  }
  return `${sentence}.`;
}

function evaluateCondition(
  cond: RuleCondition,
  student: StudentEligibilityFacts
): { pass: boolean; message: string; inputKey: string; inputVal: unknown } {
  const verifiedSet = new Set(student.verifiedSkillIds);

  switch (cond.fact) {
    case "cgpa": {
      const target = Number(cond.value);
      const val = student.cgpa;
      const pass =
        cond.op === ">="
          ? val >= target
          : cond.op === "<="
            ? val <= target
            : cond.op === ">"
              ? val > target
              : val === target;
      const message = pass
        ? `CGPA is ${val} (at least ${target})`
        : `CGPA must be ${cond.op === ">" ? "above" : cond.op === "<=" ? "at most" : "at least"} ${target} and yours is ${val}.`;
      return { pass, message, inputKey: "cgpa", inputVal: val };
    }

    case "active_backlogs": {
      const target = Number(cond.value);
      const val = student.active_backlogs;
      const pass = cond.op === "==" ? val === target : val <= target;
      const message = pass
        ? `Active backlogs is ${val} (allowed up to ${target})`
        : `Active backlogs must be ${cond.op === "==" ? "exactly" : "at most"} ${target} and you have ${val}.`;
      return { pass, message, inputKey: "active_backlogs", inputVal: val };
    }

    case "branch": {
      const list = Array.isArray(cond.value) ? cond.value.map(String) : [String(cond.value)];
      const val = student.branch;
      const inList = list.includes(val);
      const pass = cond.op === "not_in" ? !inList : inList;
      const message = pass
        ? `Branch is ${val} (${cond.op === "not_in" ? "not in" : "in"} ${list.join(", ")})`
        : `Branch ${val} is not allowed (${cond.op === "not_in" ? "excluded" : "allowed"}: ${list.join(", ")}).`;
      return { pass, message, inputKey: "branch", inputVal: val };
    }

    case "batch": {
      const val = student.batch;
      if (Array.isArray(cond.value)) {
        const list = cond.value.map(Number);
        const pass = cond.op === "not_in" ? !list.includes(val) : list.includes(val);
        return {
          pass,
          message: pass
            ? `Batch ${val} matches (${list.join(", ")})`
            : `Batch ${val} does not match allowed batches (${list.join(", ")}).`,
          inputKey: "batch",
          inputVal: val,
        };
      }
      const target = Number(cond.value);
      const pass = cond.op === ">=" ? val >= target : cond.op === "<=" ? val <= target : val === target;
      return {
        pass,
        message: pass ? `Batch is ${val}` : `Batch must be ${target} and yours is ${val}.`,
        inputKey: "batch",
        inputVal: val,
      };
    }

    case "verified_skill_count": {
      const target = Number(cond.value);
      const val = student.verifiedSkillIds.length;
      const pass = cond.op === ">" ? val > target : cond.op === "==" ? val === target : val >= target;
      return {
        pass,
        message: pass
          ? `${val} verified skills (at least ${target})`
          : `Requires at least ${target} verified skills and you have ${val}.`,
        inputKey: "verified_skill_count",
        inputVal: val,
      };
    }

    case "has_verified_skill": {
      const skillId = typeof cond.value === "string" ? cond.value : String(cond.value);
      const skillName = formatSkillName(skillId);
      const pass = verifiedSet.has(skillId);
      return {
        pass,
        message: pass
          ? `${skillName} is Verified`
          : `Requires Verified proof in ${skillName}.`,
        inputKey: `verified:${skillId}`,
        inputVal: pass,
      };
    }
  }
}

/**
 * Pure deterministic evaluator for one student against a structured eligibility rule.
 */
export function evaluateStudentAgainstRule(
  student: StudentEligibilityFacts,
  definition: RuleDefinition
): StudentRuleEvaluation {
  const passed: string[] = [];
  const failed: string[] = [];
  const inputs: Record<string, unknown> = {};

  for (const cond of definition.all) {
    const res = evaluateCondition(cond, student);
    inputs[res.inputKey] = res.inputVal;
    if (res.pass) {
      passed.push(res.message);
    } else {
      failed.push(res.message);
    }
  }

  let anySatisfied = true;
  if (definition.any && definition.any.length > 0) {
    const anyResults = definition.any.map((cond) => {
      const res = evaluateCondition(cond, student);
      inputs[res.inputKey] = res.inputVal;
      return res;
    });
    anySatisfied = anyResults.some((r) => r.pass);
    if (anySatisfied) {
      const firstHit = anyResults.find((r) => r.pass);
      if (firstHit) passed.push(firstHit.message);
    } else {
      failed.push(
        `Must satisfy at least one: ${definition.any.map(formatConditionClause).join(" or ")}.`
      );
    }
  }

  const eligible = failed.length === 0 && anySatisfied;
  return {
    studentId: student.studentId,
    eligible,
    passed,
    failed,
    inputs,
  };
}

/**
 * Summarizes threshold and condition changes between two rule versions.
 */
export function diffRuleVersions(
  prevDef: RuleDefinition | null,
  nextDef: RuleDefinition
): RuleDiffItem[] {
  if (!prevDef) {
    return nextDef.all.map((c) => ({
      kind: "added",
      fact: c.fact,
      after: formatConditionClause(c),
    }));
  }

  const diffs: RuleDiffItem[] = [];
  const prevKeyMap = new Map<string, RuleCondition>();
  const nextKeyMap = new Map<string, RuleCondition>();

  const condKey = (c: RuleCondition) =>
    c.fact === "has_verified_skill" ? `${c.fact}:${String(c.value)}` : c.fact;

  for (const c of prevDef.all) prevKeyMap.set(condKey(c), c);
  for (const c of nextDef.all) nextKeyMap.set(condKey(c), c);

  for (const [key, prevCond] of prevKeyMap.entries()) {
    const nextCond = nextKeyMap.get(key);
    if (!nextCond) {
      diffs.push({
        kind: "removed",
        fact: prevCond.fact,
        before: formatConditionClause(prevCond),
      });
    } else {
      const beforeStr = formatConditionClause(prevCond);
      const afterStr = formatConditionClause(nextCond);
      if (beforeStr !== afterStr) {
        diffs.push({
          kind: "changed",
          fact: prevCond.fact,
          before: beforeStr,
          after: afterStr,
        });
      }
    }
  }

  for (const [key, nextCond] of nextKeyMap.entries()) {
    if (!prevKeyMap.has(key)) {
      diffs.push({
        kind: "added",
        fact: nextCond.fact,
        after: formatConditionClause(nextCond),
      });
    }
  }

  return diffs;
}
