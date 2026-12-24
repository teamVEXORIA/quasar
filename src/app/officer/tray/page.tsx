import { desc, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { agentActions, approvals } from "@/lib/db/schema";
import { ApprovalTrayClient, type TrayRecord } from "./ApprovalTrayClient";

export const dynamic = "force-dynamic";

function toLines(obj: Record<string, unknown>): Array<{ label: string; value: string }> {
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .slice(0, 6)
    .map(([k, v]) => ({
      label: k.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim(),
      value: String(v),
    }));
}

export default async function OfficerTrayPage() {
  const { session } = await requireWorkspaceSession();

  const records: TrayRecord[] = await withTenant(session.tenantId, session.role, async (tx) => {
    const rows = await tx
      .select({
        id: approvals.id,
        kind: approvals.kind,
        title: approvals.title,
        proposal: approvals.proposal,
        evidence: approvals.evidence,
        status: approvals.status,
        decisionNote: approvals.decisionNote,
        decidedAt: approvals.decidedAt,
        agentName: agentActions.agent,
        ruleVersion: agentActions.ruleVersion,
      })
      .from(approvals)
      .leftJoin(agentActions, eq(approvals.agentActionId, agentActions.id))
      .orderBy(desc(approvals.createdAt));

    return rows.map((r) => {
      const proposalLines = toLines(r.proposal ?? {});
      const evidenceObj = (r.evidence ?? {}) as Record<string, unknown>;
      const evidenceLines = toLines(evidenceObj);
      if (Array.isArray(evidenceObj.failureReasons)) {
        const top = (evidenceObj.failureReasons as Array<{ reason: string; count: number }>)
          .slice(0, 3)
          .map((f) => `${f.reason} (${f.count})`)
          .join(", ");
        if (top) {
          evidenceLines.push({ label: "Top failure reasons", value: top });
        }
      }
      return {
        id: r.id,
        kind: r.kind,
        title: r.title,
        agentName: r.agentName ?? "system-agent",
        ruleVersion: r.ruleVersion ? `Rule v${r.ruleVersion}` : undefined,
        proposalLines,
        evidenceLines,
        status: r.status,
        decisionNote: r.decisionNote,
        decidedAtIso: r.decidedAt ? new Date(r.decidedAt).toISOString() : null,
      };
    });
  });

  return (
    <ApprovalTrayClient
      initialPending={records.filter((r) => r.status === "proposed")}
      initialDecided={records.filter((r) => r.status !== "proposed").slice(0, 20)}
    />
  );
}
