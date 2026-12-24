import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getSession, type SessionPayload } from "./session";
import { getSystemDb, withTenant } from "@/lib/db/client";
import { students, tenants } from "@/lib/db/schema";
import { ensureSeeded } from "@/lib/db/seed/data";

const globalForWorkspace = globalThis as unknown as {
  __provenaTenantNames?: Map<string, string>;
};
if (!globalForWorkspace.__provenaTenantNames) {
  globalForWorkspace.__provenaTenantNames = new Map<string, string>();
}

export async function requireWorkspaceSession(): Promise<{
  session: SessionPayload;
  collegeName: string;
}> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  await ensureSeeded();

  const cache = globalForWorkspace.__provenaTenantNames!;
  let collegeName = cache.get(session.tenantId);
  if (!collegeName) {
    const db = await getSystemDb();
    const [tenant] = await db
      .select({ name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, session.tenantId))
      .limit(1);
    collegeName = tenant?.name ?? "Harbour Institute of Technology, Mumbai";
    cache.set(session.tenantId, collegeName);
  }

  return {
    session,
    collegeName,
  };
}

export async function getStudentForSession(session: SessionPayload) {
  if (!session.studentId) return null;
  return withTenant(session.tenantId, session.role, async (tx) => {
    const [st] = await tx
      .select()
      .from(students)
      .where(eq(students.id, session.studentId!))
      .limit(1);
    return st ?? null;
  });
}
