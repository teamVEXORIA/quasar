import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { OFFICER_ROLES, requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import {
  agentActions,
  appeals,
  applications,
  approvals,
  drives,
  eligibilityDecisions,
  notifications,
  students,
} from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const DecideSchema = z.object({
  decision: z.enum(["approved", "rejected", "edited"]),
  note: z.string().max(1000).optional(),
  overrideEligible: z.boolean().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const guard = requireRole(await getSession(), OFFICER_ROLES);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const { id: approvalId } = await context.params;
    const body = DecideSchema.parse(await req.json());
    if (body.decision === "rejected" && (!body.note || body.note.trim().length < 3)) {
      return NextResponse.json(
        { error: "Please add a short note when rejecting a proposal." },
        { status: 400 }
      );
    }

    const now = new Date();
    const note = body.note?.trim() || null;

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [item] = await tx
        .select()
        .from(approvals)
        .where(eq(approvals.id, approvalId))
        .limit(1);

      if (!item) {
        return { errorStatus: 404 as const, errorMessage: "Approval item not found." };
      }
      if (item.status !== "proposed") {
        return { errorStatus: 409 as const, errorMessage: "This approval item has already been decided." };
      }

      const isAccepted = body.decision === "approved" || body.decision === "edited";

      await tx
        .update(approvals)
        .set({
          status: body.decision,
          decidedBy: session.userId,
          decidedAt: now,
          decisionNote: note,
          updatedAt: now,
        })
        .where(eq(approvals.id, item.id));

      await tx
        .update(agentActions)
        .set({
          status: body.decision,
          decidedBy: session.userId,
          decidedAt: now,
          decisionNote: note,
          updatedAt: now,
        })
        .where(eq(agentActions.id, item.agentActionId));

      let affectedCount = 0;

      if (item.kind === "eligibility") {
        const driveId = typeof item.proposal.driveId === "string" ? item.proposal.driveId : null;
        const ruleSetId = typeof item.proposal.ruleSetId === "string" ? item.proposal.ruleSetId : null;

        if (driveId && ruleSetId) {
          const proposed = await tx
            .select()
            .from(eligibilityDecisions)
            .where(
              and(
                eq(eligibilityDecisions.driveId, driveId),
                eq(eligibilityDecisions.ruleSetId, ruleSetId),
                eq(eligibilityDecisions.status, "proposed")
              )
            );

          if (proposed.length > 0) {
            const ids = proposed.map((p) => p.id);
            await tx
              .update(eligibilityDecisions)
              .set({
                status: isAccepted ? "approved" : "rejected",
                decidedBy: session.userId,
                updatedAt: now,
              })
              .where(inArray(eligibilityDecisions.id, ids));
            affectedCount = proposed.length;

            if (isAccepted) {
              await tx
                .update(drives)
                .set({ stage: "Eligible list approved", updatedAt: now })
                .where(eq(drives.id, driveId));

              // Ensure eligible students have an application row
              const eligibleStudents = proposed.filter((p) => p.eligible);
              const existingApps = await tx
                .select({ studentId: applications.studentId })
                .from(applications)
                .where(eq(applications.driveId, driveId));
              const hasApp = new Set(existingApps.map((a) => a.studentId));

              for (const dec of eligibleStudents) {
                if (!hasApp.has(dec.studentId)) {
                  await tx.insert(applications).values({
                    id: crypto.randomUUID(),
                    tenantId: session.tenantId,
                    driveId,
                    studentId: dec.studentId,
                    stage: "eligible",
                  });
                }
              }
            }
          }
        }
      } else if (item.kind === "shortlist") {
        const driveId = typeof item.proposal.driveId === "string" ? item.proposal.driveId : null;
        const studentIds = Array.isArray(item.proposal.studentIds)
          ? (item.proposal.studentIds as string[])
          : [];

        if (driveId && studentIds.length > 0) {
          await tx
            .update(applications)
            .set({
              stage: isAccepted ? "shortlisted" : "eligible",
              shortlistedAt: isAccepted ? now : null,
              updatedAt: now,
            })
            .where(
              and(
                eq(applications.driveId, driveId),
                inArray(applications.studentId, studentIds),
                eq(applications.stage, "shortlisted_proposed")
              )
            );
          affectedCount = studentIds.length;

          if (isAccepted) {
            await tx
              .update(drives)
              .set({ stage: "Shortlist released", updatedAt: now })
              .where(eq(drives.id, driveId));

            const stRows = await tx
              .select({ userId: students.userId })
              .from(students)
              .where(inArray(students.id, studentIds));
            for (const st of stRows) {
              await tx.insert(notifications).values({
                id: crypto.randomUUID(),
                tenantId: session.tenantId,
                userId: st.userId,
                text: `You have been shortlisted for ${item.title}.`,
                link: "/student/companies",
              });
            }
          }
        }
      } else if (item.kind === "appeal") {
        const appealId = typeof item.proposal.appealId === "string" ? item.proposal.appealId : null;
        const decisionId = typeof item.proposal.decisionId === "string" ? item.proposal.decisionId : null;
        const studentId = typeof item.proposal.studentId === "string" ? item.proposal.studentId : null;

        if (appealId) {
          await tx
            .update(appeals)
            .set({
              status: isAccepted ? "approved" : "rejected",
              officerNote: note ?? (isAccepted ? "Approved on review." : "Declined."),
              updatedAt: now,
            })
            .where(eq(appeals.id, appealId));
          affectedCount = 1;
        }

        if (decisionId && isAccepted && (body.overrideEligible ?? true)) {
          const [dec] = await tx
            .select()
            .from(eligibilityDecisions)
            .where(eq(eligibilityDecisions.id, decisionId))
            .limit(1);

          if (dec) {
            await tx
              .update(eligibilityDecisions)
              .set({
                eligible: true,
                status: "approved",
                decidedBy: session.userId,
                updatedAt: now,
              })
              .where(eq(eligibilityDecisions.id, decisionId));

            // Create application if missing
            const [existingApp] = await tx
              .select()
              .from(applications)
              .where(
                and(
                  eq(applications.driveId, dec.driveId),
                  eq(applications.studentId, dec.studentId)
                )
              )
              .limit(1);
            if (!existingApp) {
              await tx.insert(applications).values({
                id: crypto.randomUUID(),
                tenantId: session.tenantId,
                driveId: dec.driveId,
                studentId: dec.studentId,
                stage: "eligible",
              });
            }
          }
        }

        if (studentId) {
          const [st] = await tx
            .select({ userId: students.userId })
            .from(students)
            .where(eq(students.id, studentId))
            .limit(1);
          if (st) {
            await tx.insert(notifications).values({
              id: crypto.randomUUID(),
              tenantId: session.tenantId,
              userId: st.userId,
              text: `Your eligibility appeal was ${isAccepted ? "approved" : "rejected"}${note ? `: ${note}` : "."}`,
              link: "/student/companies",
            });
          }
        }
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "officer",
        actorId: session.userId,
        action: `approval_${body.decision}`,
        subjectType: "approval",
        subjectId: item.id,
        purpose: "eligibility_evaluation",
        payload: {
          kind: item.kind,
          decision: body.decision,
          note,
          affectedCount,
        },
      });

      return { id: item.id, status: body.decision, kind: item.kind, affectedCount };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not record decision" },
      { status: 400 }
    );
  }
}
