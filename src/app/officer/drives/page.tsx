import { asc, eq } from "drizzle-orm";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  companies,
  driveEvents,
  drives,
  eligibilityDecisions,
  recruiterAccess,
  roles,
  users,
} from "@/lib/db/schema";
import { detectDriveClashes } from "@/lib/intelligence/scheduler";
import type { SeasonEvent } from "@/components/SeasonStrip";
import {
  DrivesWorkflowClient,
  type DriveWorkflowRow,
  type RecruiterAccessRow,
} from "./DrivesWorkflowClient";

export const dynamic = "force-dynamic";

export default async function OfficerDrivesPage() {
  const { session } = await requireWorkspaceSession();

  const { driveRows, recruiterRows, seasonEvents, clashSentence } = await withTenant(
    session.tenantId,
    session.role,
    async (tx) => {
      const rawDrives = await tx
        .select({
          driveId: drives.id,
          stage: drives.stage,
          mode: drives.mode,
          windowStart: drives.windowStart,
          companyName: companies.name,
          roleTitle: roles.title,
          packageRange: roles.packageRange,
        })
        .from(drives)
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .innerJoin(roles, eq(drives.roleId, roles.id))
        .orderBy(asc(drives.windowStart));

      const allDecs = await tx.select().from(eligibilityDecisions);
      const allApps = await tx.select().from(applications);

      const mappedDrives: DriveWorkflowRow[] = rawDrives.map((d) => {
        const dDecs = allDecs.filter((x) => x.driveId === d.driveId);
        const dApps = allApps.filter((x) => x.driveId === d.driveId);
        return {
          driveId: d.driveId,
          companyName: d.companyName,
          roleTitle: d.roleTitle,
          stage: d.stage,
          mode: d.mode,
          packageRange: d.packageRange,
          windowStartIso: new Date(d.windowStart).toISOString(),
          approvedEligibleCount: dDecs.filter((x) => x.status === "approved" && x.eligible).length,
          proposedCount: dDecs.filter((x) => x.status === "proposed").length,
          shortlistedCount: dApps.filter((x) => x.stage === "shortlisted").length,
        };
      });

      const rawEvents = await tx
        .select({
          id: driveEvents.id,
          driveId: driveEvents.driveId,
          title: driveEvents.title,
          startsAt: driveEvents.startsAt,
          endsAt: driveEvents.endsAt,
          room: driveEvents.room,
          companyName: companies.name,
        })
        .from(driveEvents)
        .innerJoin(drives, eq(driveEvents.driveId, drives.id))
        .innerJoin(companies, eq(drives.companyId, companies.id))
        .orderBy(asc(driveEvents.startsAt));

      const parsedEvents = rawEvents.map((e) => ({
        ...e,
        startsAt: new Date(e.startsAt),
        endsAt: new Date(e.endsAt),
      }));

      const clashes = detectDriveClashes(parsedEvents);
      const clashEventIds = new Set<string>();
      for (const c of clashes) {
        clashEventIds.add(c.eventAId);
        clashEventIds.add(c.eventBId);
      }

      const nowMs = Date.now();
      const baseMs =
        parsedEvents.length > 0
          ? Math.min(nowMs, parsedEvents[0].startsAt.getTime())
          : nowMs;

      const mappedSeasonEvents: SeasonEvent[] = parsedEvents.map((e) => {
        const dayOffset = Math.max(0, Math.round((e.startsAt.getTime() - baseMs) / 86400000));
        const timeLabel = `${e.startsAt.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        })} · ${e.room}`;
        return {
          id: e.id,
          company: e.companyName,
          title: e.title,
          dayOffset,
          timeLabel,
          clash: clashEventIds.has(e.id),
        };
      });

      const rawRec = await tx
        .select({
          id: recruiterAccess.id,
          status: recruiterAccess.status,
          allowedDriveIds: recruiterAccess.allowedDriveIds,
          recruiterName: users.name,
          recruiterEmail: users.email,
          companyName: companies.name,
        })
        .from(recruiterAccess)
        .innerJoin(users, eq(recruiterAccess.userId, users.id))
        .innerJoin(companies, eq(recruiterAccess.companyId, companies.id));

      const mappedRecs: RecruiterAccessRow[] = rawRec.map((r) => ({
        id: r.id,
        recruiterName: r.recruiterName,
        recruiterEmail: r.recruiterEmail,
        companyName: r.companyName,
        status: r.status,
        allowedDriveCount: r.allowedDriveIds.length,
      }));

      return {
        driveRows: mappedDrives,
        recruiterRows: mappedRecs,
        seasonEvents: mappedSeasonEvents,
        clashSentence:
          clashes.length > 0
            ? `${clashes.length} campus schedule clash(es) detected: ${clashes[0].description}`
            : undefined,
      };
    }
  );

  return (
    <DrivesWorkflowClient
      drives={driveRows}
      initialRecruiters={recruiterRows}
      seasonEvents={seasonEvents}
      clashSentence={clashSentence}
    />
  );
}
