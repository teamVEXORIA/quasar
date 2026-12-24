import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { companies, recruiterAccess, users } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const UpdateRecruiterSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["Invited", "Approved", "Suspended"]),
  allowedDriveIds: z.array(z.string().uuid()).optional(),
});

export async function GET() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const rows = await withTenant(session.tenantId, session.role, async (tx) =>
    tx
      .select({
        id: recruiterAccess.id,
        userId: recruiterAccess.userId,
        companyId: recruiterAccess.companyId,
        status: recruiterAccess.status,
        allowedDriveIds: recruiterAccess.allowedDriveIds,
        invitedAt: recruiterAccess.invitedAt,
        recruiterName: users.name,
        recruiterEmail: users.email,
        companyName: companies.name,
      })
      .from(recruiterAccess)
      .innerJoin(users, eq(recruiterAccess.userId, users.id))
      .innerJoin(companies, eq(recruiterAccess.companyId, companies.id))
  );

  return NextResponse.json({ recruiters: rows });
}

export async function PATCH(req: Request) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = UpdateRecruiterSchema.parse(await req.json());
    const now = new Date();

    const updated = await withTenant(session.tenantId, session.role, async (tx) => {
      const [existing] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.id, body.id))
        .limit(1);
      if (!existing) {
        return { errorStatus: 404 as const, errorMessage: "Recruiter access record not found." };
      }

      const nextAllowed = body.allowedDriveIds ?? existing.allowedDriveIds;
      await tx
        .update(recruiterAccess)
        .set({
          status: body.status,
          allowedDriveIds: nextAllowed,
          firstEngagedAt:
            body.status === "Approved" && !existing.firstEngagedAt ? now : existing.firstEngagedAt,
          updatedAt: now,
        })
        .where(eq(recruiterAccess.id, body.id));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: "recruiter_access_updated",
        subjectType: "recruiter_access",
        subjectId: body.id,
        purpose: "governance_audit",
        payload: {
          beforeStatus: existing.status,
          afterStatus: body.status,
          allowedDriveCount: nextAllowed.length,
        },
      });

      return { id: body.id, status: body.status, allowedDriveIds: nextAllowed };
    });

    if ("errorStatus" in updated) {
      return NextResponse.json({ error: updated.errorMessage }, { status: updated.errorStatus });
    }

    return NextResponse.json({ ok: true, recruiter: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update recruiter access" },
      { status: 400 }
    );
  }
}
