import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { evidence, notifications, users } from "@/lib/db/schema";
import { PROOF_CONFIG } from "@/lib/proof/config";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { appendAuditLog } from "@/lib/audit/logger";

const AttestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("request"),
    skillId: z.string(),
    mentorUserId: z.string(),
    note: z.string().min(3),
  }),
  z.object({
    mode: z.literal("approve"),
    evidenceId: z.string(),
    mentorNote: z.string().optional(),
  }),
]);

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const mentors = await tx
      .select({ id: users.id, name: users.name, department: users.department })
      .from(users)
      .where(eq(users.role, "mentor"));

    const pending = await tx
      .select()
      .from(evidence)
      .where(and(eq(evidence.type, "mentor"), eq(evidence.mentorStatus, "pending")));

    return { mentors, pending };
  });

  return NextResponse.json(data);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = AttestSchema.parse(await req.json());

    if (body.mode === "request") {
      if (!session.studentId) {
        return NextResponse.json({ error: "Student session required." }, { status: 403 });
      }
      if (!SKILL_BY_ID.has(body.skillId)) {
        return NextResponse.json({ error: "Unknown skill." }, { status: 400 });
      }

      const id = crypto.randomUUID();
      await withTenant(session.tenantId, session.role, async (tx) => {
        const [mentor] = await tx
          .select()
          .from(users)
          .where(eq(users.id, body.mentorUserId))
          .limit(1);

        await tx.insert(evidence).values({
          id,
          tenantId: session.tenantId,
          studentId: session.studentId!,
          skillId: body.skillId,
          type: "mentor",
          sourceUrl: null,
          capturedAt: new Date(),
          strength: "strong",
          baseConfidence: PROOF_CONFIG.mentorAttestation.confidence,
          mentorStatus: "pending",
          summary: {
            mentorId: body.mentorUserId,
            mentorName: mentor?.name ?? "Faculty Mentor",
            studentNote: body.note.trim(),
          },
        });

        if (mentor) {
          await tx.insert(notifications).values({
            id: crypto.randomUUID(),
            tenantId: session.tenantId,
            userId: mentor.id,
            text: `${session.name} requested mentor sign-off for ${SKILL_BY_ID.get(body.skillId)?.name}.`,
            link: "/student/evidence#mentor",
          });
        }

        await appendAuditLog({
          tx,
          tenantId: session.tenantId,
          actorType: "student",
          actorId: session.userId,
          action: "mentor_attestation_requested",
          subjectType: "evidence",
          subjectId: id,
          purpose: "profile_building",
          payload: { skillId: body.skillId, mentorUserId: body.mentorUserId },
        });
      });

      return NextResponse.json({ ok: true, id, status: "pending" });
    } else {
      // Only mentors or T&P officers/admins may attest evidence
      const allowedApproverRoles = new Set(["mentor", "officer", "college_admin", "university_admin"]);
      if (!allowedApproverRoles.has(session.role)) {
        return NextResponse.json(
          { error: "Only a faculty mentor or T&P officer can approve attestations." },
          { status: 403 }
        );
      }

      const updated = await withTenant(session.tenantId, session.role, async (tx) => {
        const [ev] = await tx
          .select()
          .from(evidence)
          .where(eq(evidence.id, body.evidenceId))
          .limit(1);
        if (!ev) return { errorStatus: 404 as const, errorMessage: "Attestation request not found." };
        if (ev.type !== "mentor" || ev.mentorStatus !== "pending") {
          return { errorStatus: 409 as const, errorMessage: "Attestation request is no longer pending." };
        }

        await tx
          .update(evidence)
          .set({
            mentorStatus: "attested",
            capturedAt: new Date(),
            summary: {
              ...ev.summary,
              mentorNote: body.mentorNote ?? "Verified in lab review.",
              attestedBy: session.name,
            },
            updatedAt: new Date(),
          })
          .where(eq(evidence.id, ev.id));

        return recomputeSkillState({
          tx,
          tenantId: session.tenantId,
          studentId: ev.studentId,
          skillId: ev.skillId,
          actorType: "officer",
          actorId: session.userId,
          source: "mentor",
        });
      });

      if ("errorStatus" in updated) {
        return NextResponse.json({ error: updated.errorMessage }, { status: updated.errorStatus });
      }

      return NextResponse.json({ ok: true, result: updated });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Attestation error" },
      { status: 400 }
    );
  }
}
