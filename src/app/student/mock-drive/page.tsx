import { desc, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { mockDrives, roles } from "@/lib/db/schema";
import { MockDriveLauncherClient, type PastMockDriveRow } from "./MockDriveLauncherClient";

export const dynamic = "force-dynamic";

export default async function StudentMockDrivePage() {
  const { session } = await requireWorkspaceSession();

  const { roleOptions, pastDrives } = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const roleRows = await tx.select({ title: roles.title }).from(roles);
      const uniqueTitles = Array.from(new Set(roleRows.map((r) => r.title)));
      const options =
        uniqueTitles.length > 0
          ? uniqueTitles
          : ["Systems Engineer", "Software Engineer (Digital)", "Backend Engineer"];

      const drivesRows = session.studentId
        ? await tx
            .select()
            .from(mockDrives)
            .where(eq(mockDrives.studentId, session.studentId))
            .orderBy(desc(mockDrives.createdAt))
        : [];

      const mapped: PastMockDriveRow[] = drivesRows.map((d) => {
        const rep = d.report as
          | {
              aptitude?: { score?: number; max?: number };
              machine?: { score?: number; max?: number };
              interview?: { score?: number; max?: number };
            }
          | null;

        const completed = Boolean(rep && typeof rep.aptitude?.score === "number");
        const totalScore = completed
          ? (rep?.aptitude?.score ?? 0) +
            (rep?.machine?.score ?? 0) +
            (rep?.interview?.score ?? 0)
          : null;
        const maxScore =
          (rep?.aptitude?.max ?? 30) +
          (rep?.machine?.max ?? 40) +
          (rep?.interview?.max ?? 30);

        return {
          id: d.id,
          role: d.role,
          createdAtIso: new Date(d.createdAt).toISOString(),
          completed,
          totalScore,
          maxScore,
        };
      });

      return { roleOptions: options, pastDrives: mapped };
    }
  );

  return <MockDriveLauncherClient roleOptions={roleOptions} pastDrives={pastDrives} />;
}
