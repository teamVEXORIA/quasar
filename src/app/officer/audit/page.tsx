import { desc } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { auditLog } from "@/lib/db/schema";
import { verifyAuditChain } from "@/lib/audit/chain";
import { AuditClient, type AuditRowItem } from "./AuditClient";

export const dynamic = "force-dynamic";

export default async function OfficerAuditPage() {
  const { session } = await requireWorkspaceSession();

  const { chainResult, recent } = await withTenant(session.tenantId, session.role, async (tx) => {
    const allRows = await tx.select().from(auditLog).orderBy(desc(auditLog.seq));
    const check = verifyAuditChain(
      allRows.map((r) => ({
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

    const mapped: AuditRowItem[] = allRows.slice(0, 100).map((r) => ({
      id: r.id,
      seq: r.seq,
      action: r.action,
      actorType: r.actorType,
      subjectType: r.subjectType,
      purpose: r.purpose,
      rowHash: r.rowHash,
      createdAtIso: new Date(r.createdAt).toISOString(),
    }));

    return {
      chainResult: {
        ...check,
        verifiedAtIso: new Date().toISOString(),
      },
      recent: mapped,
    };
  });

  return <AuditClient initialChain={chainResult} rows={recent} />;
}
