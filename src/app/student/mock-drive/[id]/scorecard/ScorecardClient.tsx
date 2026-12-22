"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import { Scorecard, type ScorecardData } from "@/components/Scorecard";

export function ScorecardClient({
  mockDriveId,
  completedAtIso,
  data,
}: {
  mockDriveId: string;
  completedAtIso: string;
  data: ScorecardData;
}) {
  const dateStr = new Date(completedAtIso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <Link href="/student/mock-drive" className="btn-text inline-flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" />
            <span>All Mock Drives</span>
          </Link>
          <h1 className="page-title mt-1">Mock Drive Scorecard</h1>
          <p className="font-mono-proof text-[14px] text-[#5C6860]">
            Completed {dateStr} · ID {mockDriveId.slice(0, 8)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-emerald"
          >
            <Printer className="w-4 h-4" />
            <span>Print scorecard</span>
          </button>
          <Link href="/student/companies" className="btn-moondust">
            Explore target roles
          </Link>
        </div>
      </div>

      <Scorecard data={data} />
    </div>
  );
}
