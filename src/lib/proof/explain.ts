import type { ComputedSkillResult } from "./engine";
import type { SkillDefinition } from "./taxonomy";

function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function buildSkillExplanation(
  skill: Pick<SkillDefinition, "name" | "kind">,
  result: ComputedSkillResult
): string {
  const active = result.contributions.filter((c) => !c.stale && c.effectiveConfidence > 0);
  const top = [...active].sort((a, b) => b.effectiveConfidence - a.effectiveConfidence)[0];

  switch (result.state) {
    case "claimed":
      return `${skill.name} is Claimed. No verified evidence is attached yet.`;
    case "observed":
      return `${skill.name} is Observed (confidence ${result.confidence.toFixed(2)}). ${top ? `${top.label} gave a weak signal (${top.effectiveConfidence.toFixed(2)}).` : "Only a weak signal was found."}`;
    case "evidence_linked":
      return `${skill.name} is Evidence-linked (confidence ${result.confidence.toFixed(2)}). ${top ? `${top.label} contributed ${top.effectiveConfidence.toFixed(2)}.` : ""} One more strong proof brings it to Verified.`;
    case "verified": {
      const parts = active
        .slice(0, 2)
        .map((c) => `${c.label} contributed ${c.effectiveConfidence.toFixed(2)}`)
        .join("; ");
      const expiryNote = result.expiresAt ? ` Re-verify by ${formatShortDate(result.expiresAt)}.` : "";
      return `${skill.name} is Verified (confidence ${result.confidence.toFixed(2)}). ${parts}.${expiryNote}`;
    }
    case "expired":
      return `${skill.name} is Expired. Its strong evidence is older than the validity window and needs a fresh proof.`;
  }
}

export function buildWhatWouldRaise(
  skill: Pick<SkillDefinition, "id" | "name" | "kind">,
  result: ComputedSkillResult
): { label: string; actionType: "test" | "github" | "leetcode" | "certificate" | "mentor"; href: string } {
  if (result.state === "verified") {
    return {
      label: "Refresh proof before expiry",
      actionType: skill.kind === "theoretical" ? "test" : "github",
      href: skill.kind === "theoretical" ? `/student/tests/${skill.id}` : `/student/evidence?skill=${skill.id}#github`,
    };
  }

  if (skill.kind === "theoretical" || skill.kind === "both") {
    return {
      label: `Take the 10-question ${skill.name} test`,
      actionType: "test",
      href: `/student/tests/${skill.id}`,
    };
  }

  if (skill.kind === "interview") {
    return {
      label: `Request mentor sign-off or complete a mock interview`,
      actionType: "mentor",
      href: "/student/evidence#mentor",
    };
  }

  if (skill.id === "data-structures" || skill.id === "algorithms" || skill.id === "dynamic-programming" || skill.id === "graphs" || skill.id === "trees") {
    return {
      label: `Sync LeetCode solves or complete a coding problem`,
      actionType: "leetcode",
      href: "/student/evidence#leetcode",
    };
  }

  return {
    label: `Link a repository that uses ${skill.name}`,
    actionType: "github",
    href: `/student/evidence?skill=${skill.id}#github`,
  };
}
