import { desc, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { companies, drives, roles, ruleSets } from "@/lib/db/schema";
import { diffRuleVersions, RuleDefinitionSchema, type RuleDefinition } from "@/lib/eligibility/rules";
import { SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import { RulesBuilderClient, type DriveRuleBundle } from "./RulesBuilderClient";

export const dynamic = "force-dynamic";

export default async function OfficerRulesPage() {
  const { session } = await requireWorkspaceSession();

  const bundles: DriveRuleBundle[] = await withTenant(session.tenantId, session.role, async (tx) => {
    const driveRows = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        ruleSetId: drives.ruleSetId,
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

    return driveRows.map((d) => {
      const versions = allRules
        .filter((r) => r.driveId === d.driveId)
        .sort((a, b) => b.version - a.version);

      return {
        driveId: d.driveId,
        companyName: d.companyName,
        roleTitle: d.roleTitle,
        stage: d.stage,
        activeRuleSetId: d.ruleSetId,
        versions: versions.map((v, idx) => {
          const prev = versions[idx + 1];
          const curParsed = RuleDefinitionSchema.safeParse(v.definition);
          const prevParsed = prev ? RuleDefinitionSchema.safeParse(prev.definition) : null;
          const fallbackDef: RuleDefinition = {
            name: v.name,
            version: v.version,
            all: [{ fact: "cgpa", op: ">=", value: 6.5 }],
          };
          return {
            id: v.id,
            name: v.name,
            version: v.version,
            sentence: v.sentence,
            definition: curParsed.success ? curParsed.data : fallbackDef,
            createdAtIso: new Date(v.createdAt).toISOString(),
            diffFromPrevious: curParsed.success
              ? diffRuleVersions(prevParsed && prevParsed.success ? prevParsed.data : null, curParsed.data)
              : [],
          };
        }),
      };
    });
  });

  const skillOptions = SKILL_TAXONOMY.map((s) => ({ id: s.id, name: s.name })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  return <RulesBuilderClient drives={bundles} skillOptions={skillOptions} />;
}
