import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { interventions, studentSkills, students } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { appendAuditLog } from "@/lib/audit/logger";

const CreateInterventionSchema = z.object({
  skillId: z.string().min(1),
  title: z.string().min(3).max(160),
  branch: z.string().default("All"),
});

const CloseInterventionSchema = z.object({
  id: z.string().uuid(),
});

async function measureSkillMetrics(
  tx: Parameters<Parameters<typeof withTenant>[2]>[0],
  skillId: string
) {
  const active = await tx
    .select({ id: students.id })
    .from(students)
    .where(isNull(students.softDeletedAt));
  const verifiedRows = await tx
    .select({ confidence: studentSkills.confidence })
    .from(studentSkills)
    .where(and(eq(studentSkills.skillId, skillId), eq(studentSkills.state, "verified")));

  const totalStudents = Math.max(1, active.length);
  const verifiedCount = verifiedRows.length;
  const avgConfidence =
    verifiedCount > 0
      ? Number(
          (verifiedRows.reduce((s, r) => s + r.confidence, 0) / verifiedCount).toFixed(2)
        )
      : 0;

  return {
    totalStudents: active.length,
    verifiedCount,
    verifiedPct: Math.round((verifiedCount / totalStudents) * 100),
    avgConfidence,
    measuredAt: new Date().toISOString(),
  };
}

export async function GET() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const rows = await withTenant(session.tenantId, session.role, async (tx) =>
    tx.select().from(interventions).orderBy(desc(interventions.heldOn))
  );

  return NextResponse.json({ interventions: rows });
}

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = CreateInterventionSchema.parse(await req.json());
    if (!SKILL_BY_ID.has(body.skillId)) {
      return NextResponse.json({ error: "Unknown skill." }, { status: 400 });
    }

    const row = await withTenant(session.tenantId, session.role, async (tx) => {
      const before = await measureSkillMetrics(tx, body.skillId);
      const id = crypto.randomUUID();
      const heldOn = new Date();

      await tx.insert(interventions).values({
        id,
        tenantId: session.tenantId,
        skillId: body.skillId,
        title: body.title.trim(),
        cohort: { branch: body.branch, skillName: SKILL_BY_ID.get(body.skillId)?.name ?? body.skillId },
        heldOn,
        before,
        after: null,
      });

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: "intervention_created",
        subjectType: "intervention",
        subjectId: id,
        purpose: "governance_audit",
        payload: { skillId: body.skillId, title: body.title, beforeVerifiedPct: before.verifiedPct },
      });

      return { id, skillId: body.skillId, title: body.title.trim(), heldOn, before, after: null };
    });

    return NextResponse.json({ ok: true, intervention: row });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create intervention" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = CloseInterventionSchema.parse(await req.json());
    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [existing] = await tx
        .select()
        .from(interventions)
        .where(eq(interventions.id, body.id))
        .limit(1);
      if (!existing) {
        return { errorStatus: 404 as const, errorMessage: "Intervention not found." };
      }

      const after = await measureSkillMetrics(tx, existing.skillId);
      await tx
        .update(interventions)
        .set({ after, updatedAt: new Date() })
        .where(eq(interventions.id, existing.id));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: "intervention_measured",
        subjectType: "intervention",
        subjectId: existing.id,
        purpose: "governance_audit",
        payload: { skillId: existing.skillId, afterVerifiedPct: after.verifiedPct },
      });

      return { intervention: { ...existing, after } };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not measure intervention" },
      { status: 400 }
    );
  }
}
