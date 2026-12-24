import { describe, expect, it } from "vitest";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import type { SessionPayload } from "@/lib/auth/session";
import { seededShuffle } from "@/lib/utils/shuffle";

function makeSession(role: string): SessionPayload {
  return {
    userId: "u-1",
    tenantId: "t-1",
    role,
    name: "Test User",
    email: "test@example.edu",
    exp: Date.now() + 60_000,
  };
}

describe("Shared Auth Guards & Shuffle Utility", () => {
  it("returns 401 when session is null", () => {
    const res = requireRole(null, OFFICER_ROLES);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(401);
    }
  });

  it("returns 403 when role is not allowed", () => {
    const res = requireRole(makeSession("student"), OFFICER_ROLES);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(403);
    }
  });

  it("accepts allowed roles and preserves session", () => {
    const res = requireRole(makeSession("officer"), OFFICER_ROLES);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.session.role).toBe("officer");
    }
  });

  it("seededShuffle is deterministic and does not mutate input", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const snapshot = [...input];
    const a = seededShuffle(input, "seed-alpha");
    const b = seededShuffle(input, "seed-alpha");
    const c = seededShuffle(input, "seed-beta");

    expect(input).toEqual(snapshot);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.sort((x, y) => x - y)).toEqual(input);
  });
});
