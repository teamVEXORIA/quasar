import { describe, expect, it } from "vitest";
import {
  buildMockDriveReport,
  getChallengeForRole,
  getDefaultInterviewQuestions,
  scoreInterviewAnswer,
} from "@/lib/mock-drive/content";

describe("Mock Drive Content & Rubric Scoring", () => {
  it("selects role-appropriate coding challenges with visible and hidden cases", () => {
    const backend = getChallengeForRole("Backend Engineer");
    const systems = getChallengeForRole("Systems Engineer");
    expect(backend.id).toBe("merge-intervals");
    expect(systems.id).toBe("two-sum");
    expect(backend.testCases.some((c) => c.hidden)).toBe(true);
    expect(backend.testCases.some((c) => !c.hidden)).toBe(true);
  });

  it("scores interview answers against rubric keywords with evidence quotes", () => {
    const [sqlQuestion] = getDefaultInterviewQuestions("Systems Engineer");
    const result = scoreInterviewAnswer(
      "First I run EXPLAIN ANALYZE to inspect the query plan. Then I add a composite index on (customer_id, created_at). Indexes add write overhead, so I limit extra indexes and use pagination.",
      sqlQuestion.rubric
    );

    expect(result.coveredIndices).toEqual([0, 1, 2, 3]);
    expect(result.evidenceQuotes.length).toBe(4);
    expect(result.evidenceQuotes[0]).toContain("EXPLAIN ANALYZE");
  });

  it("returns empty rubric matches for blank answers", () => {
    const [sqlQuestion] = getDefaultInterviewQuestions("Systems Engineer");
    const result = scoreInterviewAnswer("   ", sqlQuestion.rubric);
    expect(result.coveredIndices).toEqual([]);
    expect(result.evidenceQuotes).toEqual([]);
  });

  it("builds a ScorecardData report with topic losses and previousTotal comparison", () => {
    const report = buildMockDriveReport({
      role: "Systems Engineer",
      aptitudeScore: 24,
      aptitudeMax: 30,
      aptitudeTopics: [
        { topic: "Probability", correct: 2, total: 4 },
        { topic: "Percentages", correct: 3, total: 3 },
      ],
      machineScore: 30,
      machineMax: 40,
      machineTopic: "Hash Maps",
      interviewScore: 22,
      interviewMax: 30,
      interviewTopics: [{ topic: "SQL & Databases", covered: 3, total: 4 }],
      previousTotal: 64,
    });

    expect(report.aptitude.score).toBe(24);
    expect(report.machine.score).toBe(30);
    expect(report.interview.score).toBe(22);
    expect(report.previousTotal).toBe(64);
    expect(report.lostByTopic.some((t) => t.topic === "Probability" && t.lost === 2)).toBe(true);
    expect(report.lostByTopic.some((t) => t.topic.includes("Hash Maps"))).toBe(true);
    expect(report.lostByTopic.some((t) => t.topic.includes("SQL & Databases"))).toBe(true);
  });
});
