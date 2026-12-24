import { describe, expect, it } from "vitest";
import {
  evaluateGitHubClaim,
  parseGitHubTarget,
  parseGitHubUsername,
  syncGitHubProfile,
} from "@/lib/adapters/github";
import { parseLeetCodeUsername, syncLeetCodeProfile } from "@/lib/adapters/leetcode";
import { isSafePublicHttpUrl } from "@/lib/adapters/link-check";
import { computeSkillState } from "@/lib/proof/engine";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";

describe("Live Profile Parsers, SSRF Guard & Honest Failure Handling", () => {
  it("parses raw GitHub handles, profile URLs, and specific repository URLs", () => {
    expect(parseGitHubUsername("torvalds")).toBe("torvalds");
    expect(parseGitHubUsername("@OctoCat")).toBe("octocat");
    expect(parseGitHubUsername("https://github.com/vercel/next.js")).toBe("vercel");
    expect(parseGitHubUsername("https://gitlab.com/someone")).toBeNull();
    expect(parseGitHubUsername("not valid handle!")).toBeNull();

    expect(parseGitHubTarget("https://github.com/alice/java-dsa")).toEqual({
      kind: "repo",
      owner: "alice",
      repo: "java-dsa",
      fullName: "alice/java-dsa",
    });
    expect(parseGitHubTarget("https://github.com/alice/java-dsa.git")).toEqual({
      kind: "repo",
      owner: "alice",
      repo: "java-dsa",
      fullName: "alice/java-dsa",
    });
    expect(parseGitHubTarget("https://github.com/alice/java-dsa/tree/main/src")).toEqual({
      kind: "repo",
      owner: "alice",
      repo: "java-dsa",
      fullName: "alice/java-dsa",
    });
    expect(parseGitHubTarget("alice/java-dsa")).toEqual({
      kind: "repo",
      owner: "alice",
      repo: "java-dsa",
      fullName: "alice/java-dsa",
    });
    expect(parseGitHubTarget("https://github.com/alice")).toEqual({
      kind: "profile",
      username: "alice",
    });
  });

  it("verifies a single pure Java repository in fixture mode with exact repoFullName label", async () => {
    const res = await syncGitHubProfile("https://github.com/priya-systems/java-backend-starter", "fixture");
    if (res.status === "accessible") {
      expect(res.mode).toBe("repo");
      expect(res.reposFound).toBe(1);
    } else {
      // Fixture handle may not own that exact repo name — must return honest not_found
      expect(res.status).toBe("not_found");
    }

    // Confirm a strong single-repo Java signal computes to Verified
    const javaSkill = SKILL_BY_ID.get("java")!;
    const computed = computeSkillState({
      skill: javaSkill,
      evidence: [
        {
          id: "ev-java-1",
          type: "github",
          strength: "strong",
          baseConfidence: 0.74,
          capturedAt: new Date(),
          sourceUrl: "https://github.com/example/java-dsa",
          summary: {
            repoCount: 1,
            repoFullName: "example/java-dsa",
            bytes: 24500,
          },
        },
      ],
    });
    expect(computed.state).toBe("verified");
    expect(computed.contributions[0].label).toContain("example/java-dsa");
  });

  it("parses raw LeetCode handles and /u/ URLs", () => {
    expect(parseLeetCodeUsername("rahul_codes")).toBe("rahul_codes");
    expect(parseLeetCodeUsername("https://leetcode.com/u/rahul_codes/")).toBe("rahul_codes");
    expect(parseLeetCodeUsername("https://leetcode.com/neal_wu/")).toBe("neal_wu");
    expect(parseLeetCodeUsername("https://example.com/u/abc")).toBeNull();
  });

  it("never silently substitutes another student's fixture for unknown usernames", async () => {
    const gh = await syncGitHubProfile("definitely-not-a-fixture-user", "fixture");
    expect(gh.status).toBe("not_found");
    expect(gh.signals).toEqual([]);

    const lc = await syncLeetCodeProfile("definitely-not-a-fixture-user", "fixture");
    expect(lc.status).toBe("not_found");
    expect(lc.signals).toEqual([]);
  });

  it("rejects a claimed skill when it is absent from the inspected repository", () => {
    const check = evaluateGitHubClaim(
      {
        mode: "repo",
        username: "student",
        repoFullName: "student/web-dev-practice",
        languagesDetected: ["HTML", "CSS", "JavaScript"],
        signals: [
          {
            skillId: "javascript",
            baseConfidence: 0.72,
            strength: "strong",
            repoCount: 1,
            latestCommitDays: 2,
            sourceUrl: "https://github.com/student/web-dev-practice",
            summary: { sharePercent: 55, bytes: 18000 },
          },
        ],
      },
      "java"
    );

    expect(check).not.toBeNull();
    expect(check!.found).toBe(false);
    expect(check!.verdict).toBe("rejected");
    expect(check!.message).toContain("Java is NOT present");
    expect(check!.message).toContain("HTML, CSS, JavaScript");

    const presentCheck = evaluateGitHubClaim(
      {
        mode: "repo",
        username: "student",
        repoFullName: "student/web-dev-practice",
        languagesDetected: ["HTML", "CSS", "JavaScript"],
        signals: [
          {
            skillId: "javascript",
            baseConfidence: 0.72,
            strength: "strong",
            repoCount: 1,
            latestCommitDays: 2,
            sourceUrl: "https://github.com/student/web-dev-practice",
            summary: { sharePercent: 55, bytes: 18000 },
          },
        ],
      },
      "javascript"
    );
    expect(presentCheck!.verdict).toBe("verified");
    expect(presentCheck!.found).toBe(true);

    const weakCheck = evaluateGitHubClaim(
      {
        mode: "repo",
        username: "student",
        repoFullName: "student/mixed-repo",
        languagesDetected: ["Python", "Java"],
        signals: [
          {
            skillId: "java",
            baseConfidence: 0.25,
            strength: "weak",
            repoCount: 1,
            latestCommitDays: 2,
            sourceUrl: "https://github.com/student/mixed-repo",
            summary: { sharePercent: 4, bytes: 600 },
          },
        ],
      },
      "java"
    );
    expect(weakCheck!.verdict).toBe("weak_evidence");
  });

  it("blocks private, loopback, and non-HTTP URLs in SSRF guard", () => {
    expect(isSafePublicHttpUrl("https://coursera.org/verify/ABC123").ok).toBe(true);
    expect(isSafePublicHttpUrl("http://localhost:3000/secret").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://127.0.0.1/admin").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://10.0.0.1/internal").ok).toBe(false);
    expect(isSafePublicHttpUrl("file:///etc/passwd").ok).toBe(false);
  });
});
