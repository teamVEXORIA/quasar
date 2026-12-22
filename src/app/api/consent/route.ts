import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { consents, evidence, students } from "@/lib/db/schema";
import { BRAND } from "@/lib/config/brand";
import { appendAuditLog, type AuditPurpose } from "@/lib/audit/logger";
import { recomputeSkillState } from "@/lib/proof/recompute";

const ConsentActionSchema = z.object({
  purposes: z
    .array(
      z.object({
        purpose: z.enum([
          "profile_building",
          "github_reading",
          "leetcode_reading",
          "recruiter_sharing",
          "mock_analytics",
        ]),
        granted: z.boolean(),
      })
    )
    .optional(),
  withdrawPurpose: z
    .enum([
      "profile_building",
      "github_reading",
      "leetcode_reading",
      "recruiter_sharing",
      "mock_analytics",
    ])
    .optional(),
  keepEvidenceIds: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const body = ConsentActionSchema.parse(await req.json());
    const studentId = session.studentId;
    const now = new Date();

    const result = await withTenant(session.tenantId, session.role, async (tx) => {
      const [student] = await tx
        .select()
        .from(students)
        .where(eq(students.id, studentId))
        .limit(1);

      if (!student) {
        throw new Error("Student record not found");
      }

      // Check under-18 gate (Part 4.1 & 10.1)
      const birthDate = new Date(student.dob);
      const age = Math.floor((now.getTime() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
      if (age < 18) {
        return { blockedUnder18: true, recomputedSkills: [] as string[] };
      }

      const recomputedSkills: string[] = [];

      if (body.purposes) {
        for (const item of body.purposes) {
          const [existing] = await tx
            .select()
            .from(consents)
            .where(and(eq(consents.studentId, studentId), eq(consents.purpose, item.purpose)))
            .limit(1);

          if (item.granted) {
            if (existing) {
              await tx
                .update(consents)
                .set({ grantedAt: now, revokedAt: null, noticeVersion: BRAND.noticeVersion, updatedAt: now })
                .where(eq(consents.id, existing.id));
            } else {
              await tx.insert(consents).values({
                id: crypto.randomUUID(),
                tenantId: session.tenantId,
                studentId,
                purpose: item.purpose,
                grantedAt: now,
                revokedAt: null,
                noticeVersion: BRAND.noticeVersion,
              });
            }
          } else if (existing && !existing.revokedAt) {
            await tx
              .update(consents)
              .set({ revokedAt: now, updatedAt: now })
              .where(eq(consents.id, existing.id));
          }

          if (item.purpose === "recruiter_sharing") {
            await tx
              .update(students)
              .set({ shareWithRecruiters: item.granted, updatedAt: now })
              .where(eq(students.id, studentId));
          }

          await appendAuditLog({
            tx,
            tenantId: session.tenantId,
            actorType: "student",
            actorId: session.userId,
            action: item.granted ? "consent_granted" : "consent_revoked",
            subjectType: "consent",
            subjectId: `${studentId}:${item.purpose}`,
            purpose: "consent_management",
            payload: { purpose: item.purpose, noticeVersion: BRAND.noticeVersion },
          });
        }
      }

      if (body.withdrawPurpose) {
        const purpose = body.withdrawPurpose;
        await tx
          .update(consents)
          .set({ revokedAt: now, updatedAt: now })
          .where(
            and(
              eq(consents.studentId, studentId),
              eq(consents.purpose, purpose),
              isNull(consents.revokedAt)
            )
          );

        if (purpose === "recruiter_sharing") {
          await tx
            .update(students)
            .set({ shareWithRecruiters: false, updatedAt: now })
            .where(eq(students.id, studentId));
        }

        if (purpose === "github_reading" || purpose === "leetcode_reading") {
          const isGithub = purpose === "github_reading";
          await tx
            .update(students)
            .set(isGithub ? { githubUsername: null, updatedAt: now } : { leetcodeUsername: null, updatedAt: now })
            .where(eq(students.id, studentId));

          const evType = isGithub ? "github" : "leetcode";
          const sourceEvidence = await tx
            .select()
            .from(evidence)
            .where(and(eq(evidence.studentId, studentId), eq(evidence.type, evType)));

          const keepSet = new Set(body.keepEvidenceIds ?? []);
          const toDeleteIds = sourceEvidence.filter((e) => !keepSet.has(e.id)).map((e) => e.id);
          const toKeepIds = sourceEvidence.filter((e) => keepSet.has(e.id)).map((e) => e.id);
          const affectedSkillIds = Array.from(new Set(sourceEvidence.map((e) => e.skillId)));

          if (toKeepIds.length > 0) {
            await tx
              .update(evidence)
              .set({ retainedAfterRevoke: true, updatedAt: now })
              .where(inArray(evidence.id, toKeepIds));
          }

          if (toDeleteIds.length > 0) {
            await tx.delete(evidence).where(inArray(evidence.id, toDeleteIds));
          }

          for (const skillId of affectedSkillIds) {
            await recomputeSkillState({
              tx,
              tenantId: session.tenantId,
              studentId,
              skillId,
              actorType: "student",
              actorId: session.userId,
              source: "consent_withdrawal",
            });
            recomputedSkills.push(skillId);
          }
        }

        await appendAuditLog({
          tx,
          tenantId: session.tenantId,
          actorType: "student",
          actorId: session.userId,
          action: "consent_withdrawn",
          subjectType: "consent",
          subjectId: `${studentId}:${purpose}`,
          purpose: (purpose === "github_reading" || purpose === "leetcode_reading"
            ? purpose
            : "consent_management") as AuditPurpose,
          payload: {
            purpose,
            keptEvidenceCount: body.keepEvidenceIds?.length ?? 0,
            recomputedSkills,
          },
        });
      }

      return { blockedUnder18: false, recomputedSkills };
    });

    if (result.blockedUnder18) {
      return NextResponse.json(
        { error: "Parental consent is needed for students under 18 before collecting data." },
        { status: 403 }
      );
    }

    return NextResponse.json({ ok: true, recomputedSkills: result.recomputedSkills });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update consent" },
      { status: 400 }
    );
  }
}
