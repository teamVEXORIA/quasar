import { desc } from "drizzle-orm";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { auditLog } from "@/lib/db/schema";
import { verifyAuditChain } from "@/lib/audit/chain";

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
    return { chainResult: check, recent: allRows.slice(0, 25) };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            Tamper-Evident SHA-256 Ledger
          </p>
          <h1 className="page-title mt-1">Audit Log</h1>
        </div>

        <div
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl border font-semibold text-[15px] ${
            chainResult.intact
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {chainResult.intact ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <ShieldAlert className="w-4 h-4" />
          )}
          <span>
            {chainResult.intact
              ? `Chain intact (${chainResult.checkedCount} rows verified)`
              : `Integrity alert at seq ${chainResult.brokenSeq}`}
          </span>
        </div>
      </div>

      <section className="studio-desk p-6 space-y-3">
        {recent.map((row) => (
          <div
            key={row.id}
            className="rounded-xl border border-[#E5E0D5] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="font-mono-proof text-[14px] font-bold text-[#15201A]">
                #{row.seq} · {row.action}
              </p>
              <p className="text-[14px] text-[#5C6860]">
                {row.actorType} · {row.subjectType} · {row.purpose}
              </p>
            </div>
            <span className="font-mono-proof text-[13px] text-[#5C6860]">
              {row.rowHash.slice(0, 12)}...
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
