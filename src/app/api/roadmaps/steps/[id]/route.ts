import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { withTenant } from "@/lib/db/client";
import { roadmaps, roadmapSteps } from "@/lib/db/schema";
import { appendAuditLog } from "@/lib/audit/logger";

const UpdateStepSchema = z.object({
  status: z.enum(["pending", "waiting_for_proof", "completed"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session || !session.studentId) {
    return NextResponse.json({ error: "Sign in as a student first." }, { status: 401 });
  }

  try {
    const { id: stepId } = await context.params;
    const body = UpdateStepSchema.parse(await req.json());

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [row] = await tx
        .select({
          step: roadmapSteps,
          studentId: roadmaps.studentId,
        })
        .from(roadmapSteps)
        .innerJoin(roadmaps, eq(roadmapSteps.roadmapId, roadmaps.id))
        .where(eq(roadmapSteps.id, stepId))
        .limit(1);

      if (!row || row.studentId !== session.studentId) {
        return { errorStatus: 404 as const, errorMessage: "Roadmap step not found." };
      }

      const now = new Date();
      await tx
        .update(roadmapSteps)
        .set({ status: body.status, updatedAt: now })
        .where(eq(roadmapSteps.id, stepId));

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "student",
        actorId: session.userId,
        action: "roadmap_step_updated",
        subjectType: "roadmap_step",
        subjectId: stepId,
        purpose: "profile_building",
        payload: {
          beforeStatus: row.step.status,
          afterStatus: body.status,
          skillId: row.step.skillId,
        },
      });

      return {
        step: {
          ...row.step,
          status: body.status,
          updatedAt: now,
        },
      };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update roadmap step" },
      { status: 400 }
    );
  }
}
