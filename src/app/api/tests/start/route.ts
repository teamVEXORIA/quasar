import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { attempts, questionBank } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { PROOF_CONFIG } from "@/lib/proof/config";

const StartTestSchema = z.object({
  skillId: z.string(),
});

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const nextRand = () => {
    hash += 0x6d2b79f5;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = StartTestSchema.parse(await req.json());
    const skill = SKILL_BY_ID.get(body.skillId);
    if (!skill) {
      return NextResponse.json({ error: "Unknown skill." }, { status: 404 });
    }
    if (skill.kind !== "theoretical" && skill.kind !== "both") {
      return NextResponse.json(
        { error: `${skill.name} is proved through code or interview, not a written test.` },
        { status: 400 }
      );
    }

    const result = await withTenant(session.tenantId, session.role, async (tx) => {
      const priorAttempts = await tx
        .select()
        .from(attempts)
        .where(
          and(
            eq(attempts.studentId, session.studentId!),
            eq(attempts.kind, "skill_test"),
            eq(attempts.skillId, skill.id)
          )
        )
        .orderBy(desc(attempts.startedAt));

      const latestFinished = priorAttempts.find((a) => a.finishedAt !== null);
      if (latestFinished && latestFinished.finishedAt) {
        const daysSince =
          (Date.now() - new Date(latestFinished.finishedAt).getTime()) / (24 * 60 * 60 * 1000);
        if (daysSince < PROOF_CONFIG.assessment.retakeCooldownDays) {
          const waitDays = Math.ceil(PROOF_CONFIG.assessment.retakeCooldownDays - daysSince);
          return { cooldownDays: waitDays } as const;
        }
      }

      const bank = await tx
        .select()
        .from(questionBank)
        .where(and(eq(questionBank.skillId, skill.id), eq(questionBank.retired, false)));

      const attemptNumber = priorAttempts.length + 1;
      const seed = `${session.studentId}:${skill.id}:attempt-${attemptNumber}`;
      const chosen = seededShuffle(bank, seed).slice(0, 10);

      if (chosen.length === 0) {
        return { noQuestions: true } as const;
      }

      const attemptId = crypto.randomUUID();
      await tx.insert(attempts).values({
        id: attemptId,
        tenantId: session.tenantId,
        studentId: session.studentId!,
        kind: "skill_test",
        skillId: skill.id,
        seed,
        startedAt: new Date(),
        score: 0,
        maxScore: chosen.length,
        detail: {
          questionIds: chosen.map((q) => q.id),
          attemptNumber,
        },
      });

      return {
        attemptId,
        skillId: skill.id,
        skillName: skill.name,
        attemptNumber,
        questions: chosen.map((q) => ({
          id: q.id,
          topic: q.topic,
          difficulty: q.difficulty,
          prompt: q.prompt,
          options: q.options,
          // Exposed only for demo quick-fill helper in fixture mode, never shown visually
          demoAnswerIndex: process.env.AI_MODE !== "live" ? q.answerIndex : undefined,
        })),
      } as const;
    });

    if ("cooldownDays" in result) {
      return NextResponse.json(
        { error: `Retake opens in ${result.cooldownDays} day(s). Practice the missed topics first.` },
        { status: 429 }
      );
    }
    if ("noQuestions" in result) {
      return NextResponse.json(
        { error: `No questions are currently available for ${skill.name}.` },
        { status: 400 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not start test" },
      { status: 400 }
    );
  }
}
