import { describe, expect, it } from "vitest";
import { computeRoleGap, rankRolesByFit } from "@/lib/match/gap";
import { generateDatedRoadmap } from "@/lib/match/roadmap";

const asOf = new Date("2026-12-22T09:00:00Z");
const daysFromAsOf = (days: number) => new Date(asOf.getTime() + days * 24 * 60 * 60 * 1000);

describe("Match Layer & Gap Analysis Engine", () => {
  it("classifies role skills into matched, partial, missing, and adjacent blocks", () => {
    const gap = computeRoleGap({
      requirements: [
        { skillId: "python", importance: "must", level: "strong" },
        { skillId: "postgresql", importance: "must", level: "working" },
        { skillId: "docker", importance: "should", level: "working" },
        { skillId: "redis", importance: "nice", level: "basic" },
      ],
      studentSkills: [
        { skillId: "python", state: "verified", confidence: 0.88 },
        { skillId: "postgresql", state: "claimed", confidence: 0 },
        { skillId: "docker", state: "evidence_linked", confidence: 0.55 },
        { skillId: "sql", state: "verified", confidence: 0.82 },
      ],
    });

    expect(gap.totalRequired).toBe(4);
    expect(gap.verifiedCount).toBe(1);
    expect(gap.partialCount).toBe(2);
    expect(gap.missingCount).toBe(1);
    expect(gap.mustMet).toBe(1);
    expect(gap.mustTotal).toBe(2);

    // Weighted: must(3)*1.0 + must(3)*0.15 + should(2)*0.6 + nice(1)*0 = 4.65 / 9 = 51.67% -> 52
    expect(gap.matchScore).toBe(52);

    expect(gap.blocks.matched.map((s) => s.skillId)).toEqual(["python"]);
    expect(gap.blocks.partial.map((s) => s.skillId)).toEqual(["postgresql", "docker"]);
    expect(gap.blocks.missing.map((s) => s.skillId)).toEqual(["redis"]);

    // postgresql implies sql & dbms via SKILL_ADJACENCY
    const adjacentIds = gap.blocks.adjacent.map((a) => a.skillId);
    expect(adjacentIds).toContain("sql");
    expect(adjacentIds).toContain("dbms");
    expect(adjacentIds).not.toContain("postgresql");

    const sqlAdj = gap.blocks.adjacent.find((a) => a.skillId === "sql")!;
    expect(sqlAdj.state).toBe("verified");
    expect(sqlAdj.impliedBySkillId).toBe("postgresql");

    // Ribbon segments preserve must -> should -> nice order
    expect(gap.ribbonSegments.map((r) => r.importance)).toEqual(["must", "must", "should", "nice"]);
  });

  it("deduplicates repeated role requirements by keeping highest importance", () => {
    const gap = computeRoleGap({
      requirements: [
        { skillId: "sql", importance: "nice" },
        { skillId: "sql", importance: "must" },
      ],
      studentSkills: [{ skillId: "sql", state: "verified", confidence: 0.9 }],
    });

    expect(gap.totalRequired).toBe(1);
    expect(gap.mustTotal).toBe(1);
    expect(gap.mustMet).toBe(1);
    expect(gap.matchScore).toBe(100);
  });

  it("ranks roles deterministically by matchScore, then must ratio, then title", () => {
    const ranked = rankRolesByFit(
      [
        {
          roleId: "r-low",
          title: "Cloud Engineer",
          requirements: [
            { skillId: "kubernetes", importance: "must" },
            { skillId: "terraform", importance: "must" },
          ],
        },
        {
          roleId: "r-high",
          title: "Python Developer",
          requirements: [
            { skillId: "python", importance: "must" },
            { skillId: "sql", importance: "should" },
          ],
        },
        {
          roleId: "r-mid",
          title: "Backend Developer",
          requirements: [
            { skillId: "python", importance: "must" },
            { skillId: "docker", importance: "must" },
          ],
        },
      ],
      [
        { skillId: "python", state: "verified", confidence: 0.9 },
        { skillId: "sql", state: "verified", confidence: 0.8 },
      ]
    );

    expect(ranked.map((r) => r.role.roleId)).toEqual(["r-high", "r-mid", "r-low"]);
    expect(ranked[0].gap.matchScore).toBe(100);
    expect(ranked[1].gap.matchScore).toBe(50);
    expect(ranked[2].gap.matchScore).toBe(0);
  });

  it("returns 0 match score cleanly for empty requirements", () => {
    const gap = computeRoleGap({ requirements: [], studentSkills: [] });
    expect(gap.matchScore).toBe(0);
    expect(gap.totalRequired).toBe(0);
    expect(gap.blocks.adjacent).toEqual([]);
  });

  it("generates an ordered dated roadmap prioritizing must -> should -> nice -> adjacent", () => {
    const gap = computeRoleGap({
      requirements: [
        { skillId: "python", importance: "must" },
        { skillId: "postgresql", importance: "must" },
        { skillId: "docker", importance: "should" },
        { skillId: "system-design", importance: "nice" },
      ],
      studentSkills: [
        { skillId: "python", state: "verified", confidence: 0.9 },
        { skillId: "postgresql", state: "claimed", confidence: 0 },
        { skillId: "docker", state: "expired", confidence: 0 },
      ],
    });

    const steps = generateDatedRoadmap({
      gap,
      targetDate: daysFromAsOf(12),
      asOf,
      maxAdjacentSteps: 1,
    });

    // Core gaps (3): postgresql (must, prove), docker (should, retake), system-design (nice, learn)
    // Plus 1 unverified adjacent skill (dbms or sql from postgresql)
    expect(steps.length).toBe(4);
    expect(steps[0].skillId).toBe("postgresql");
    expect(steps[0].kind).toBe("prove");
    expect(steps[1].skillId).toBe("docker");
    expect(steps[1].kind).toBe("retake");
    expect(steps[2].skillId).toBe("system-design");
    expect(steps[2].kind).toBe("learn");
    expect(steps[3].kind).toBe("learn");

    // Step numbers strictly sequential and due dates non-decreasing before target date
    for (let i = 0; i < steps.length; i++) {
      expect(steps[i].stepOrder).toBe(i + 1);
      expect(steps[i].dueOn.getTime()).toBeGreaterThan(asOf.getTime());
      expect(steps[i].dueOn.getTime()).toBeLessThan(daysFromAsOf(12).getTime());
      if (i > 0) {
        expect(steps[i].dueOn.getTime()).toBeGreaterThanOrEqual(steps[i - 1].dueOn.getTime());
      }
    }
  });

  it("handles past or same-day drive dates without creating past due dates", () => {
    const gap = computeRoleGap({
      requirements: [
        { skillId: "sql", importance: "must" },
        { skillId: "react", importance: "should" },
      ],
      studentSkills: [],
    });

    const steps = generateDatedRoadmap({
      gap,
      targetDate: daysFromAsOf(-2),
      asOf,
    });

    expect(steps.length).toBe(2);
    expect(steps[0].dueOn.getTime()).toBeGreaterThan(asOf.getTime());
    expect(steps[1].dueOn.getTime()).toBeGreaterThan(steps[0].dueOn.getTime());
    expect(steps[0].kind).toBe("learn");
    expect(steps[1].kind).toBe("build");
  });

  it("returns an empty roadmap when all role and adjacent skills are verified", () => {
    const gap = computeRoleGap({
      requirements: [{ skillId: "python", importance: "must" }],
      studentSkills: [{ skillId: "python", state: "verified", confidence: 0.9 }],
    });

    const steps = generateDatedRoadmap({ gap, targetDate: daysFromAsOf(10), asOf });
    expect(steps).toEqual([]);
  });
});
