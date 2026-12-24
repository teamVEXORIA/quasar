import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { auditLog } from "@/lib/db/schema";
import { verifyAuditChain } from "@/lib/audit/chain";

export async function POST() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const result = await withTenant(session.tenantId, session.role, async (tx) => {
    const rows = await tx.select().from(auditLog).orderBy(asc(auditLog.seq));
    return verifyAuditChain(
      rows.map((r) => ({
        seq: r.seq,
        tenantId: r.tenantId,
        actorId: r.actorId,
        action: r.action,
        subjectId: r.subjectId,
        payload: r.payload,
        createdAt: new Date(r.createdAt).toISOString(),
        prevHash: r.prevHash,
        rowHash: r.rowHash,
      }))
    );
  });

  return NextResponse.json({
    ok: true,
    ...result,
    verifiedAt: new Date().toISOString(),
  });
}
