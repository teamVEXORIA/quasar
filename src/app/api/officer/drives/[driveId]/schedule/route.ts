import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq, ne } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  approvals,
  companies,
  driveEvents,
  drives,
  roles,
} from "@/lib/db/schema";
import { detectDriveClashes, proposeClashFreeSlot } from "@/lib/intelligence/scheduler";
import { appendAuditLog } from "@/lib/audit/logger";

export async function POST(
  _req: Request,
  context: { params: Promise<{ driveId: string }> }
) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const { driveId } = await context.params;
  const now = new Date();

  const res = await withTenant(session.tenantId, session.role, async (tx) => {
    const [drive] = await tx
      .select({
        id: drives.id,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .where(eq(drives.id, driveId))
      .limit(1);

    if (!drive) {
      return { errorStatus: 404 as const, errorMessage: "Drive not found." };
    }

    const otherEvents = await tx
      .select({
        id: driveEvents.id,
        driveId: driveEvents.driveId,
        title: driveEvents.title,
        startsAt: driveEvents.startsAt,
        endsAt: driveEvents.endsAt,
        room: driveEvents.room,
        companyName: companies.name,
      })
      .from(driveEvents)
      .innerJoin(drives, eq(driveEvents.driveId, drives.id))
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .where(ne(driveEvents.driveId, driveId));

    const allEvents = await tx
      .select({
        id: driveEvents.id,
        driveId: driveEvents.driveId,
        title: driveEvents.title,
        startsAt: driveEvents.startsAt,
        endsAt: driveEvents.endsAt,
        room: driveEvents.room,
        companyName: companies.name,
      })
      .from(driveEvents)
      .innerJoin(drives, eq(driveEvents.driveId, drives.id))
      .innerJoin(companies, eq(drives.companyId, companies.id));

    const clashes = detectDriveClashes(
      allEvents.map((e) => ({
        ...e,
        startsAt: new Date(e.startsAt),
        endsAt: new Date(e.endsAt),
      }))
    );

    const slot = proposeClashFreeSlot({
      existingEvents: otherEvents.map((e) => ({
        ...e,
        startsAt: new Date(e.startsAt),
        endsAt: new Date(e.endsAt),
      })),
      preferredStart: new Date(drive.windowStart),
      durationHours: 3,
    });

    const actionId = crypto.randomUUID();
    const approvalId = crypto.randomUUID();

    await tx.insert(agentActions).values({
      id: actionId,
      tenantId: session.tenantId,
      agent: "scheduler-agent",
      trigger: `officer:${session.userId}`,
      startedAt: now,
      finishedAt: now,
      inputSummary: { driveId, otherEventCount: otherEvents.length, detectedClashes: clashes.length },
      output: {
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        room: slot.room,
        reason: slot.reason,
      },
      riskClass: "needs_approval",
      status: "proposed",
    });

    await tx.insert(approvals).values({
      id: approvalId,
      tenantId: session.tenantId,
      agentActionId: actionId,
      kind: "slot",
      title: `Confirm slot for ${drive.companyName} — ${drive.roleTitle}`,
      proposal: {
        driveId,
        companyName: drive.companyName,
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        room: slot.room,
        reason: slot.reason,
      },
      evidence: {
        detectedClashes: clashes.length,
        clashSummary: clashes[0]?.description ?? "No existing campus clashes detected.",
      },
      status: "proposed",
    });

    await appendAuditLog({
      tx,
      tenantId: session.tenantId,
      actorType: "agent",
      actorId: "scheduler-agent",
      action: "drive_slot_proposed",
      subjectType: "drive",
      subjectId: driveId,
      purpose: "governance_audit",
      payload: {
        approvalId,
        room: slot.room,
        startsAt: slot.startsAt.toISOString(),
        detectedClashes: clashes.length,
      },
    });

    return {
      approvalId,
      slot: {
        startsAt: slot.startsAt.toISOString(),
        endsAt: slot.endsAt.toISOString(),
        room: slot.room,
        reason: slot.reason,
      },
      clashes,
    };
  });

  if ("errorStatus" in res) {
    return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
  }

  return NextResponse.json({ ok: true, ...res });
}
