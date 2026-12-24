import { describe, expect, it } from "vitest";
import {
  computeIndustryWatch,
  computeSigmoidForecast,
  identifyAtRiskStudents,
} from "@/lib/intelligence/forecast";
import { computeFairnessCheck } from "@/lib/intelligence/fairness";
import { detectDriveClashes, proposeClashFreeSlot } from "@/lib/intelligence/scheduler";

describe("Phase 4 Pure Intelligence Engines", () => {
  it("ranks high-demand low-supply skills as top bottlenecks in Industry Watch", () => {
    const items = computeIndustryWatch({
      roleSkills: [
        { roleId: "r1", skillId: "sql", importance: "must" },
        { roleId: "r2", skillId: "sql", importance: "must" },
        { roleId: "r1", skillId: "python", importance: "must" },
        { roleId: "r2", skillId: "python", importance: "must" },
      ],
      verifiedCounts: new Map([
        ["sql", 10],
        ["python", 90],
      ]),
      totalStudents: 100,
    });

    expect(items[0].skillId).toBe("sql");
    expect(items[0].status).toBe("bottleneck");
    expect(items[1].skillId).toBe("python");
    expect(items[1].status).toBe("healthy");
  });

  it("computes bounded, monotonically increasing sigmoid forecast reacting to readiness", () => {
    const low = computeSigmoidForecast({
      totalStudents: 100,
      placedCount: 5,
      shortlistedCount: 10,
      verifiedReadyCount: 20,
    });
    const high = computeSigmoidForecast({
      totalStudents: 100,
      placedCount: 5,
      shortlistedCount: 30,
      verifiedReadyCount: 80,
    });

    expect(high.projectedPct).toBeGreaterThan(low.projectedPct);
    for (let i = 0; i < high.points.length; i++) {
      expect(high.points[i].projectedPct).toBeGreaterThanOrEqual(0);
      expect(high.points[i].projectedPct).toBeLessThanOrEqual(100);
      if (i > 0) {
        expect(high.points[i].projectedPct).toBeGreaterThanOrEqual(
          high.points[i - 1].projectedPct
        );
      }
    }
  });

  it("identifies at-risk students with concrete reasons", () => {
    const flagged = identifyAtRiskStudents([
      {
        studentId: "s-ok",
        name: "Priya",
        branch: "CSE",
        cgpa: 8.8,
        activeBacklogs: 0,
        verifiedCount: 5,
        eligibleDriveCount: 3,
      },
      {
        studentId: "s-risk",
        name: "Kabir",
        branch: "ECE",
        cgpa: 6.1,
        activeBacklogs: 2,
        verifiedCount: 1,
        eligibleDriveCount: 0,
      },
    ]);

    expect(flagged).toHaveLength(1);
    expect(flagged[0].studentId).toBe("s-risk");
    expect(flagged[0].severity).toBe("high");
  });

  it("applies 4/5ths adverse-impact rule and protects small samples", () => {
    const flagged = computeFairnessCheck({
      groupKind: "gender",
      records: [
        { group: "Male", passed: true },
        { group: "Male", passed: true },
        { group: "Male", passed: true },
        { group: "Male", passed: false }, // 75%
        { group: "Female", passed: true },
        { group: "Female", passed: false },
        { group: "Female", passed: false },
        { group: "Female", passed: false }, // 25% -> 25/75 = 0.33 < 0.80
        { group: "Other", passed: false }, // small sample (< 3)
      ],
    });

    expect(flagged.flagged).toBe(true);
    expect(flagged.rows.find((r) => r.group === "Female")?.flagged).toBe(true);
    expect(flagged.rows.find((r) => r.group === "Other")?.smallSample).toBe(true);
    expect(flagged.rows.find((r) => r.group === "Other")?.flagged).toBe(false);
  });

  it("detects room/same-day clashes and proposes a clash-free slot", () => {
    const d1 = new Date("2026-12-28T04:30:00Z");
    const d1End = new Date("2026-12-28T07:30:00Z");

    const events = [
      {
        id: "e1",
        driveId: "drive-1",
        companyName: "Infosys",
        title: "Test",
        startsAt: d1,
        endsAt: d1End,
        room: "Auditorium 1",
      },
      {
        id: "e2",
        driveId: "drive-2",
        companyName: "TCS",
        title: "Interview",
        startsAt: d1,
        endsAt: d1End,
        room: "Auditorium 1",
      },
    ];

    const clashes = detectDriveClashes(events);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].kind).toBe("room_overlap");

    const proposal = proposeClashFreeSlot({
      existingEvents: events,
      preferredStart: d1,
      durationHours: 3,
    });
    expect(proposal.startsAt.toISOString().slice(0, 10)).toBe("2026-12-29");
    expect(proposal.reason).toContain("Shifted +1 day");
  });
});
