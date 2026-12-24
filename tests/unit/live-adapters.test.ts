import { describe, expect, it } from "vitest";
import { parseGitHubUsername, syncGitHubProfile } from "@/lib/adapters/github";
import { parseLeetCodeUsername, syncLeetCodeProfile } from "@/lib/adapters/leetcode";
import { isSafePublicHttpUrl } from "@/lib/adapters/link-check";

describe("Live Profile Parsers, SSRF Guard & Honest Failure Handling", () => {
  it("parses raw GitHub handles and full URLs", () => {
    expect(parseGitHubUsername("torvalds")).toBe("torvalds");
    expect(parseGitHubUsername("@OctoCat")).toBe("octocat");
    expect(parseGitHubUsername("https://github.com/vercel/next.js")).toBe("vercel");
    expect(parseGitHubUsername("https://gitlab.com/someone")).toBeNull();
    expect(parseGitHubUsername("not valid handle!")).toBeNull();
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

  it("blocks private, loopback, and non-HTTP URLs in SSRF guard", () => {
    expect(isSafePublicHttpUrl("https://coursera.org/verify/ABC123").ok).toBe(true);
    expect(isSafePublicHttpUrl("http://localhost:3000/secret").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://127.0.0.1/admin").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(isSafePublicHttpUrl("http://10.0.0.1/internal").ok).toBe(false);
    expect(isSafePublicHttpUrl("file:///etc/passwd").ok).toBe(false);
  });
});
