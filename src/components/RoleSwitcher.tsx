"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type DemoRoleKey = "student" | "officer" | "recruiter";

export function RoleSwitcher({
  currentRole,
  compact = false,
}: {
  currentRole: string;
  userName?: string;
  collegeName?: string;
  showDemoTag?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [switching, setSwitching] = useState<string | null>(null);

  async function switchTo(target: DemoRoleKey) {
    setSwitching(target);
    try {
      const res = await fetch("/api/auth/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: target }),
      });
      if (res.ok) {
        const dest =
          target === "student"
            ? "/student/today"
            : target === "officer"
              ? "/officer/desk"
              : "/recruiter/search";
        router.push(dest);
      }
    } finally {
      setSwitching(null);
    }
  }

  const roles: Array<{ key: DemoRoleKey; label: string }> = [
    { key: "student", label: "Student" },
    { key: "officer", label: "Officer" },
    { key: "recruiter", label: "Recruiter" },
  ];

  return (
    <div
      className={`inline-flex items-center bg-[#E7ECF5] p-0.5 sm:p-1 rounded-full border border-[#D4DAE6] shrink-0 ${
        compact ? "gap-0.5" : "gap-1"
      }`}
      role="group"
      aria-label="Demo workspace role switcher"
    >
      {roles.map((r) => {
        const active = currentRole === r.key;
        return (
          <button
            key={r.key}
            type="button"
            disabled={switching !== null}
            onClick={() => switchTo(r.key)}
            className={`px-2 sm:px-3 py-1 rounded-full text-[14px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
              active
                ? "bg-[#111111] text-white shadow-xs"
                : "text-[#525866] hover:text-[#15201A]"
            }`}
          >
            {switching === r.key ? "..." : r.label}
          </button>
        );
      })}
    </div>
  );
}
