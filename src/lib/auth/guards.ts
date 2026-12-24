import { NextResponse } from "next/server";
import type { SessionPayload } from "./session";

export const OFFICER_ROLES = [
  "officer",
  "college_admin",
  "university_admin",
] as const;

export const APPROVER_ROLES = [
  "mentor",
  "officer",
  "college_admin",
  "university_admin",
] as const;

export function requireRole(
  session: SessionPayload | null,
  allowedRoles: readonly string[]
):
  | { ok: true; session: SessionPayload }
  | { ok: false; response: NextResponse } {
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "You do not have permission for this action." },
        { status: 403 }
      ),
    };
  }
  return { ok: true, session };
}

export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE !== "false";
}
