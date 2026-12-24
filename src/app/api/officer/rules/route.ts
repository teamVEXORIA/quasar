import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { companies, drives, roles, ruleSets } from "@/lib/db/schema";
import {
  diffRuleVersions,
  RuleDefinitionSchema,
  ruleToSentence,
  type RuleDefinition,
} from "@/lib/eligibility/rules";
import { appendAuditLog } from "@/lib/audit/logger";

const CreateRuleSchema = z.object({
  driveId: z.string().uuid(),
  definition: RuleDefinitionSchema,
});

export async function GET() {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const driveRows = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        ruleSetId: drives.ruleSetId,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id));

    const allRules = await tx
      .select()
      .from(ruleSets)
      .orderBy(desc(ruleSets.version), desc(ruleSets.createdAt));

    const grouped = driveRows.map((d) => {
      const versions = allRules
        .filter((r) => r.driveId === d.driveId)
        .sort((a, b) => b.version - a.version);

      const withDiffs = versions.map((v, idx) => {
        const prev = versions[idx + 1];
        const parsedCurrent = RuleDefinitionSchema.safeParse(v.definition);
        const parsedPrev = prev ? RuleDefinitionSchema.safeParse(prev.definition) : null;
        return {
          ...v,
          diffFromPrevious:
            parsedCurrent.success
              ? diffRuleVersions(
                  parsedPrev && parsedPrev.success ? parsedPrev.data : null,
                  parsedCurrent.data
                )
              : [],
        };
      });

      return {
        ...d,
        activeRuleSetId: d.ruleSetId,
        versions: withDiffs,
      };
    });

    return grouped;
  });

  return NextResponse.json({ drives: data });
}

export async function POST(req: Request) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = CreateRuleSchema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [drive] = await tx
        .select()
        .from(drives)
        .where(eq(drives.id, body.driveId))
        .limit(1);
      if (!drive) {
        return { errorStatus: 404 as const, errorMessage: "Drive not found." };
      }

      const existing = await tx
        .select()
        .from(ruleSets)
        .where(eq(ruleSets.driveId, body.driveId))
        .orderBy(desc(ruleSets.version));

      const latest = existing[0] ?? null;
      const nextVersion = latest ? latest.version + 1 : 1;

      const normalizedDef: RuleDefinition = {
        ...body.definition,
        version: nextVersion,
      };
      const sentence = ruleToSentence(normalizedDef);
      const newRuleId = crypto.randomUUID();

      // Insert-only: rule_sets table has an immutability trigger preventing UPDATE/DELETE
      await tx.insert(ruleSets).values({
        id: newRuleId,
        tenantId: session.tenantId,
        driveId: body.driveId,
        name: normalizedDef.name,
        version: nextVersion,
        definition: normalizedDef as unknown as Record<string, unknown>,
        sentence,
        createdBy: session.userId,
      });

      await tx
        .update(drives)
        .set({ ruleSetId: newRuleId, updatedAt: new Date() })
        .where(eq(drives.id, body.driveId));

      const parsedPrev = latest ? RuleDefinitionSchema.safeParse(latest.definition) : null;
      const diffFromPrevious = diffRuleVersions(
        parsedPrev && parsedPrev.success ? parsedPrev.data : null,
        normalizedDef
      );

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: "rule_set_version_created",
        subjectType: "rule_set",
        subjectId: newRuleId,
        purpose: "eligibility_evaluation",
        payload: {
          driveId: body.driveId,
          version: nextVersion,
          sentence,
          diffCount: diffFromPrevious.length,
        },
      });

      return {
        ruleSet: {
          id: newRuleId,
          driveId: body.driveId,
          name: normalizedDef.name,
          version: nextVersion,
          definition: normalizedDef,
          sentence,
          diffFromPrevious,
        },
      };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save rule version" },
      { status: 400 }
    );
  }
}
