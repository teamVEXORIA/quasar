import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { studentSkills } from "@/lib/db/schema";
import { extractSkillsDeterministic, JdExtractSchema, runAiTask } from "@/lib/adapters/ai";
import { computeRoleGap, type SkillImportance, type SkillLevel } from "@/lib/match/gap";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import type { SkillState } from "@/lib/proof/engine";

const ExtractJdSchema = z.object({
  jdText: z.string().min(15),
});

function inferImportanceForSkill(jdText: string, skillId: string): {
  importance: SkillImportance;
  level: SkillLevel;
} {
  const def = SKILL_BY_ID.get(skillId);
  const terms = def ? [def.name.toLowerCase(), def.id, ...def.aliases.map((a) => a.toLowerCase())] : [skillId];
  const sentences = jdText.split(/[.!?\n;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);

  for (const sentence of sentences) {
    const mentionsSkill = terms.some((t) => sentence.includes(t));
    if (!mentionsSkill) continue;

    if (/\b(bonus|plus|nice to have|preferred|good to have|optional)\b/.test(sentence)) {
      return { importance: "nice", level: "basic" };
    }
    if (/\b(must|required|mandatory|essential|strong|expert|proficient)\b/.test(sentence)) {
      return { importance: "must", level: "strong" };
    }
  }

  return { importance: "should", level: "working" };
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = ExtractJdSchema.parse(await req.json());
    const aiOut = await runAiTask({
      task: "jd_skill_extract",
      input: { jdText: body.jdText },
      schema: JdExtractSchema,
      fixtureFn: () => {
        const ids = extractSkillsDeterministic(body.jdText);
        return {
          skills: ids.map((skillId) => {
            const inferred = inferImportanceForSkill(body.jdText, skillId);
            return {
              skillId,
              importance: inferred.importance,
              level: inferred.level,
            };
          }),
        };
      },
    });

    const requirements = aiOut.data.skills.filter((s) => SKILL_BY_ID.has(s.skillId));

    let gap = null;
    if (session.studentId) {
      gap = await withTenant(session.tenantId, session.role, async (tx) => {
        const mySkills = await tx
          .select({
            skillId: studentSkills.skillId,
            state: studentSkills.state,
            confidence: studentSkills.confidence,
            expiresAt: studentSkills.expiresAt,
          })
          .from(studentSkills)
          .where(eq(studentSkills.studentId, session.studentId!));

        return computeRoleGap({
          requirements,
          studentSkills: mySkills.map((s) => ({
            skillId: s.skillId,
            state: s.state as SkillState,
            confidence: s.confidence,
            expiresAt: s.expiresAt,
          })),
        });
      });
    }

    return NextResponse.json({
      ok: true,
      usedFixture: aiOut.usedFixture,
      promptVersion: aiOut.promptVersion,
      skills: requirements.map((r) => ({
        ...r,
        skillName: SKILL_BY_ID.get(r.skillId)?.name ?? r.skillId,
      })),
      gap,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not extract skills from JD" },
      { status: 400 }
    );
  }
}
