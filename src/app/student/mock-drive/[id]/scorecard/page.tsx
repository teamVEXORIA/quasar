import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import { mockDrives } from "@/lib/db/schema";
import type { ScorecardData } from "@/components/Scorecard";
import { ScorecardClient } from "./ScorecardClient";

export const dynamic = "force-dynamic";

export default async function StudentMockDriveScorecardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { session } = await requireWorkspaceSession();

  const row = await withTenant(session.tenantId, session.role, async (tx) => {
    const [drive] = await tx
      .select()
      .from(mockDrives)
      .where(eq(mockDrives.id, id))
      .limit(1);

    if (!drive || (session.studentId && drive.studentId !== session.studentId)) {
      return null;
    }
    return drive;
  });

  if (!row) {
    notFound();
  }

  if (!row.report) {
    return (
      <div className="studio-desk p-8 max-w-xl space-y-4">
        <h1 className="page-title">Scorecard not ready yet</h1>
        <p className="text-[16px] text-[#5C6860]">
          Finish all three rounds of your mock drive to generate your marksheet.
        </p>
        <Link href={`/student/mock-drive/${row.id}`} className="btn-emerald">
          Resume mock drive
        </Link>
      </div>
    );
  }

  return (
    <ScorecardClient
      mockDriveId={row.id}
      completedAtIso={new Date(row.updatedAt).toISOString()}
      data={row.report as unknown as ScorecardData}
    />
  );
}
