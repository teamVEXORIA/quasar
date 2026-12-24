export interface ScheduledEventInput {
  id: string;
  driveId: string;
  companyName: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  room: string;
}

export interface ScheduleClash {
  kind: "room_overlap" | "same_day_conflict";
  eventAId: string;
  eventBId: string;
  description: string;
}

export interface ProposedSlot {
  startsAt: Date;
  endsAt: Date;
  room: string;
  reason: string;
}

export const DEFAULT_CAMPUS_ROOMS = [
  "Placement Hall A",
  "Auditorium 1",
  "Lab 2",
  "Seminar Room 3",
] as const;

function sameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/**
 * Detects room overlaps and same-day scheduling clashes across different drives.
 */
export function detectDriveClashes(events: ScheduledEventInput[]): ScheduleClash[] {
  const clashes: ScheduleClash[] = [];

  for (let i = 0; i < events.length; i++) {
    for (let j = i + 1; j < events.length; j++) {
      const a = events[i];
      const b = events[j];
      if (a.driveId === b.driveId) continue;

      if (a.room === b.room && intervalsOverlap(a.startsAt, a.endsAt, b.startsAt, b.endsAt)) {
        clashes.push({
          kind: "room_overlap",
          eventAId: a.id,
          eventBId: b.id,
          description: `${a.companyName} and ${b.companyName} both booked ${a.room} at overlapping times.`,
        });
      } else if (sameCalendarDay(a.startsAt, b.startsAt)) {
        clashes.push({
          kind: "same_day_conflict",
          eventAId: a.id,
          eventBId: b.id,
          description: `${a.companyName} and ${b.companyName} are scheduled on the same day (${a.startsAt.toISOString().slice(0, 10)}).`,
        });
      }
    }
  }

  return clashes;
}

/**
 * Finds the earliest clash-free campus slot (avoiding same-day collisions and overlapping rooms).
 */
export function proposeClashFreeSlot(params: {
  existingEvents: ScheduledEventInput[];
  preferredStart: Date;
  durationHours?: number;
  rooms?: readonly string[];
  maxDaysToSearch?: number;
}): ProposedSlot {
  const durationMs = (params.durationHours ?? 3) * 60 * 60 * 1000;
  const rooms = params.rooms ?? DEFAULT_CAMPUS_ROOMS;
  const maxDays = params.maxDaysToSearch ?? 30;

  const base = new Date(params.preferredStart);
  base.setUTCHours(4, 30, 0, 0); // 10:00 IST

  for (let dayOffset = 0; dayOffset <= maxDays; dayOffset++) {
    const start = new Date(base.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + durationMs);

    const hasSameDayOther = params.existingEvents.some((ev) => sameCalendarDay(ev.startsAt, start));
    if (hasSameDayOther) continue;

    const freeRoom = rooms.find(
      (room) =>
        !params.existingEvents.some(
          (ev) => ev.room === room && intervalsOverlap(ev.startsAt, ev.endsAt, start, end)
        )
    );

    if (freeRoom) {
      return {
        startsAt: start,
        endsAt: end,
        room: freeRoom,
        reason:
          dayOffset === 0
            ? `Preferred date is clear with ${freeRoom} available.`
            : `Shifted +${dayOffset} day(s) to avoid campus drive clash; ${freeRoom} is free.`,
      };
    }
  }

  // Fallback: day after last searched day
  const fallbackStart = new Date(base.getTime() + (maxDays + 1) * 24 * 60 * 60 * 1000);
  return {
    startsAt: fallbackStart,
    endsAt: new Date(fallbackStart.getTime() + durationMs),
    room: rooms[0],
    reason: `No empty day found within ${maxDays} days; proposed next available slot.`,
  };
}
