import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { requireRole } from "@/lib/auth/guards";
import { withTenant } from "@/lib/db/client";
import { companies, drives, recruiterAccess, roleSkills, roles } from "@/lib/db/schema";
import { SKILL_BY_ID } from "@/lib/proof/taxonomy";
import { extractSkillsDeterministic } from "@/lib/adapters/ai";
import { appendAuditLog } from "@/lib/audit/logger";

const UpdateRequirementSchema = z.object({
  driveId: z.string().uuid(),
  companyName: z.string().min(2).max(120).optional(),
  contactName: z.string().min(2).max(120).optional(),
  contactEmail: z.string().email().optional(),
  companyNotes: z.string().max(1000).optional(),
  title: z.string().min(2).max(120),
  jdText: z.string().min(10).max(5000),
  packageRange: z.string().min(2).max(60),
  mode: z.enum(["On-campus", "Online", "Hybrid"]),
  minCgpa: z.number().min(0).max(10),
  maxBacklogs: z.number().int().min(0).max(10),
  autoExtractSkills: z.boolean().default(false),
  skills: z
    .array(
      z.object({
        skillId: z.string().min(1),
        importance: z.enum(["must", "should", "nice"]),
        level: z.enum(["basic", "working", "strong"]).default("working"),
      })
    )
    .optional(),
});

export async function PATCH(req: Request) {
  const guard = requireRole(await getSession(), ["recruiter"]);
  if (!guard.ok) return guard.response;
  const { session } = guard;

  try {
    const body = UpdateRequirementSchema.parse(await req.json());
    const now = new Date();

    const res = await withTenant(session.tenantId, session.role, async (tx) => {
      const [access] = await tx
        .select()
        .from(recruiterAccess)
        .where(eq(recruiterAccess.userId, session.userId))
        .limit(1);

      if (!access || access.status !== "Approved") {
        return { errorStatus: 403 as const, errorMessage: "Recruiter access is not approved." };
      }
      if (!access.allowedDriveIds.includes(body.driveId)) {
        return { errorStatus: 403 as const, errorMessage: "You do not have access to edit this drive." };
      }

      const [drive] = await tx
        .select({
          id: drives.id,
          companyId: drives.companyId,
          roleId: drives.roleId,
        })
        .from(drives)
        .where(eq(drives.id, body.driveId))
        .limit(1);

      if (!drive) {
        return { errorStatus: 404 as const, errorMessage: "Drive not found." };
      }

      // Update role requirements
      await tx
        .update(roles)
        .set({
          title: body.title.trim(),
          jdText: body.jdText.trim(),
          packageRange: body.packageRange.trim(),
          minCgpa: body.minCgpa,
          maxBacklogs: body.maxBacklogs,
          updatedAt: now,
        })
        .where(eq(roles.id, drive.roleId));

      await tx
        .update(drives)
        .set({ mode: body.mode, updatedAt: now })
        .where(eq(drives.id, drive.id));

      // Optionally update company hiring details
      const companyPatch: Record<string, unknown> = { updatedAt: now };
      if (body.companyName) companyPatch.name = body.companyName.trim();
      if (body.contactName) companyPatch.contactName = body.contactName.trim();
      if (body.contactEmail) companyPatch.contactEmail = body.contactEmail.trim();
      if (typeof body.companyNotes === "string") companyPatch.notes = body.companyNotes.trim();
      if (Object.keys(companyPatch).length > 1) {
        await tx
          .update(companies)
          .set(companyPatch)
          .where(eq(companies.id, drive.companyId));
      }

      // Update required skills (manual list or automatic JD extraction)
      let finalSkills = (body.skills ?? []).filter((s) => SKILL_BY_ID.has(s.skillId));
      let extractedCount = 0;
      if (body.autoExtractSkills) {
        const detectedIds = extractSkillsDeterministic(`${body.title} ${body.jdText}`);
        const existingMap = new Map(finalSkills.map((s) => [s.skillId, s]));
        for (let i = 0; i < detectedIds.length; i++) {
          const sid = detectedIds[i];
          if (!existingMap.has(sid) && SKILL_BY_ID.has(sid)) {
            existingMap.set(sid, {
              skillId: sid,
              importance: i < 4 ? "must" : i < 8 ? "should" : "nice",
              level: i < 4 ? "working" : "basic",
            });
            extractedCount += 1;
          }
        }
        finalSkills = Array.from(existingMap.values());
      }

      if (body.skills || body.autoExtractSkills) {
        await tx.delete(roleSkills).where(eq(roleSkills.roleId, drive.roleId));
        for (const sk of finalSkills) {
          await tx.insert(roleSkills).values({
            id: crypto.randomUUID(),
            tenantId: session.tenantId,
            roleId: drive.roleId,
            skillId: sk.skillId,
            importance: sk.importance,
            level: sk.level,
          });
        }
      }

      await appendAuditLog({
        tx,
        tenantId: session.tenantId,
        actorType: "recruiter",
        actorId: session.userId,
        action: "recruiter_requirement_updated",
        subjectType: "role",
        subjectId: drive.roleId,
        purpose: "recruiter_sharing",
        payload: {
          driveId: drive.id,
          title: body.title.trim(),
          minCgpa: body.minCgpa,
          maxBacklogs: body.maxBacklogs,
          mode: body.mode,
          skillCount: finalSkills.length,
          extractedCount,
        },
      });

      const savedSkills = await tx
        .select()
        .from(roleSkills)
        .where(and(eq(roleSkills.roleId, drive.roleId)));

      return {
        roleId: drive.roleId,
        extractedCount,
        skills: savedSkills.map((s) => ({
          id: s.skillId,
          name: SKILL_BY_ID.get(s.skillId)?.name ?? s.skillId,
          importance: s.importance,
          level: s.level,
        })),
      };
    });

    if ("errorStatus" in res) {
      return NextResponse.json({ error: res.errorMessage }, { status: res.errorStatus });
    }

    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update hiring requirement." },
      { status: 400 }
    );
  }
}
