"use client";

import { useEffect, useState } from "react";

export function AnimatedNumber({
  value,
  duration = 480,
  className = "",
  suffix = "",
}: {
  value: number;
  duration?: number;
  className?: string;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const from = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return (
    <span className={className}>
      {display}
      {suffix}
    </span>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = "emerald",
  className = "h-1.5",
  delayMs = 0,
}: {
  value: number;
  max?: number;
  tone?: "emerald" | "ochre" | "rose" | "stone";
  className?: string;
  delayMs?: number;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const barColor =
    tone === "emerald"
      ? "bg-[#1E4D3B]"
      : tone === "ochre"
        ? "bg-[#C27824]"
        : tone === "rose"
          ? "bg-rose-600"
          : "bg-[#8D968F]";

  return (
    <div className={`w-full rounded-full bg-[#EFEBE2] overflow-hidden ${className}`}>
      <div
        className={`h-full rounded-full animate-progress-fill ${barColor}`}
        style={{
          width: `${pct}%`,
          animationDelay: `${delayMs}ms`,
        }}
      />
    </div>
  );
}
