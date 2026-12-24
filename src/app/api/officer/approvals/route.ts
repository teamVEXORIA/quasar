import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { agentActions, approvals } from "@/lib/db/schema";

export async function GET() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const rows = await withTenant(session.tenantId, session.role, async (tx) => {
    const items = await tx
      .select({
        id: approvals.id,
        agentActionId: approvals.agentActionId,
        kind: approvals.kind,
        title: approvals.title,
        proposal: approvals.proposal,
        evidence: approvals.evidence,
        status: approvals.status,
        decidedBy: approvals.decidedBy,
        decidedAt: approvals.decidedAt,
        decisionNote: approvals.decisionNote,
        createdAt: approvals.createdAt,
        agentName: agentActions.agent,
        ruleVersion: agentActions.ruleVersion,
      })
      .from(approvals)
      .leftJoin(agentActions, eq(approvals.agentActionId, agentActions.id))
      .orderBy(desc(approvals.createdAt));

    return items;
  });

  const pending = rows.filter((r) => r.status === "proposed");
  const decided = rows.filter((r) => r.status !== "proposed").slice(0, 20);

  return NextResponse.json({ pending, decided });
}
