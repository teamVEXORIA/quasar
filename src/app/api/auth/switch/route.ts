import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getSystemDb, withTenant } from "@/lib/db/client";
import { students, users } from "@/lib/db/schema";
import { ensureSeeded, SEED_IDS } from "@/lib/db/seed/data";
import { setSessionCookie } from "@/lib/auth/session";
import { isDemoModeEnabled } from "@/lib/auth/guards";
import { appendAuditLog } from "@/lib/audit/logger";

const SwitchSchema = z.object({
  role: z.enum(["student", "officer", "recruiter", "mentor", "university_admin", "college_admin"]),
});

export async function POST(req: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Demo role switching is disabled." },
      { status: 403 }
    );
  }

  try {
    const body = SwitchSchema.parse(await req.json());
    await ensureSeeded();
    const db = await getSystemDb();

    const targetUserId =
      body.role === "student"
        ? SEED_IDS.users.rahulUser
        : body.role === "officer"
          ? SEED_IDS.users.officerA1
          : body.role === "recruiter"
            ? SEED_IDS.users.recruiterA1
            : body.role === "mentor"
              ? SEED_IDS.users.mentorA1
              : body.role === "university_admin"
                ? SEED_IDS.users.uniAdmin
                : SEED_IDS.users.collegeAdminA;

    const [user] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!user) {
      return NextResponse.json({ error: "Demo user not found." }, { status: 404 });
    }

    let studentId: string | undefined;
    if (user.role === "student") {
      const [st] = await db.select().from(students).where(eq(students.userId, user.id)).limit(1);
      studentId = st?.id;
    }

    await setSessionCookie({
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      name: user.name,
      email: user.email,
      studentId,
    });

    await withTenant(user.tenantId, user.role, async (tx) => {
      await appendAuditLog({
        tx,
        tenantId: user.tenantId,
        actorType: user.role === "student" ? "student" : user.role === "recruiter" ? "recruiter" : "officer",
        actorId: user.id,
        action: "demo_role_switched",
        subjectType: "user",
        subjectId: user.id,
        purpose: "governance_audit",
        payload: { role: user.role, email: user.email },
      });
    });

    return NextResponse.json({
      ok: true,
      role: user.role,
      name: user.name,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to switch role" },
      { status: 400 }
    );
  }
}
