"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, Sparkles } from "lucide-react";
import { BRAND } from "@/lib/config/brand";
import { RoleSwitcher } from "./RoleSwitcher";

export interface NavItem {
  label: string;
  href: string;
}

const STUDENT_NAV: NavItem[] = [
  { label: "Today", href: "/student/today" },
  { label: "My proof", href: "/student/proof" },
  { label: "Evidence", href: "/student/evidence" },
  { label: "Companies", href: "/student/companies" },
  { label: "Mock Drive", href: "/student/mock-drive" },
  { label: "Privacy", href: "/student/privacy" },
];

const OFFICER_NAV: NavItem[] = [
  { label: "Desk", href: "/officer/desk" },
  { label: "Tray", href: "/officer/tray" },
  { label: "Cohort", href: "/officer/cohort" },
  { label: "Drives", href: "/officer/drives" },
  { label: "Rules", href: "/officer/rules" },
  { label: "Audit", href: "/officer/audit" },
];

const RECRUITER_NAV: NavItem[] = [
  { label: "Search", href: "/recruiter/search" },
  { label: "Requirement", href: "/recruiter/requirement" },
  { label: "Shortlist", href: "/recruiter/shortlist" },
  { label: "Offers", href: "/recruiter/offers" },
];

export function WorkspaceShell({
  role,
  userName,
  collegeName,
  children,
}: {
  role: string;
  userName: string;
  collegeName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navItems =
    role === "officer" || role === "college_admin" || role === "university_admin" || role === "mentor"
      ? OFFICER_NAV
      : role === "recruiter"
        ? RECRUITER_NAV
        : STUDENT_NAV;

  return (
    <div className="min-h-screen flex flex-col pb-24 md:pb-14">
      {/* Tradeverse-style Floating Pill Capsule Navbar */}
      <div className="fixed top-2.5 sm:top-3.5 left-0 right-0 z-50 w-full px-2.5 sm:px-6 lg:px-8 flex justify-center pointer-events-none transition-all duration-700 ease-out">
        <header
          className={`pointer-events-auto w-full bg-white/95 backdrop-blur-md border border-[#DDD6C7] rounded-full transition-[max-width,padding,background-color,box-shadow,border-color] duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isScrolled
              ? "max-w-[calc(100%-1rem)] sm:max-w-[1220px] py-1.5 px-3 sm:px-6 shadow-[0_8px_30px_rgba(0,0,0,0.1)] bg-white/90 border-[#DDD6C7]/80"
              : "max-w-7xl py-1.5 sm:py-2.5 px-3.5 sm:px-7 shadow-[0_4px_16px_rgba(0,0,0,0.05)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Brand + Desktop Nav */}
            <div className="flex items-center gap-5 lg:gap-7 min-w-0">
              <Link
                href={navItems[0].href}
                className="flex items-center gap-2 shrink-0 group"
              >
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#1E4D3B] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <span className="hidden sm:inline text-[20px] font-extrabold tracking-tight text-[#15201A]">
                  {BRAND.name}
                </span>
              </Link>

              <nav
                aria-label="Primary workspace navigation"
                className="hidden lg:flex items-center space-x-5 whitespace-nowrap"
              >
                {navItems.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(item.href + "/");
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`font-semibold whitespace-nowrap transition-all duration-300 py-1 text-[15px] ${
                        active
                          ? "text-[#C27824] border-b-2 border-[#C27824]"
                          : "text-[#15201A] hover:text-[#C27824]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>

            {/* Right Controls: Role Switcher + Metallic User Pill */}
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <div className="hidden xl:flex items-center">
                <Link
                  href="/styleguide"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#1E3A8A] text-[14px] font-medium transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>UI Kit</span>
                </Link>
              </div>

              <RoleSwitcher currentRole={role} compact />

              <Link
                href="/login"
                title={`${userName} · ${collegeName}`}
                className="hidden md:inline-flex items-center gap-2 bg-[#111114] border border-[#3F3F46] px-3.5 py-1.5 rounded-full text-white text-[14px] font-semibold hover:bg-[#1E4D3B] transition-colors"
              >
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-telemetry-pulse" />
                <span className="max-w-[125px] truncate">{userName}</span>
              </Link>
            </div>
          </div>
        </header>
      </div>

      {/* Main Content below fixed capsule */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-28">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#5C6860]">
          <span>
            {collegeName} · <strong className="text-[#15201A]">{userName}</strong>
          </span>
          <span className="font-mono-proof px-2.5 py-0.5 rounded-full bg-[#F0EDE4] border border-[#E5E0D5] text-[#15201A]">
            {BRAND.demoTag}
          </span>
        </div>
        {children}
      </main>

      {/* Mobile & Tablet bottom strip */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DDD6C7] px-2 py-2 flex items-center gap-1 overflow-x-auto justify-start sm:justify-around shadow-lg"
      >
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`min-h-[44px] px-3 shrink-0 flex items-center text-[14px] font-semibold whitespace-nowrap ${
                active
                  ? "text-[#C27824] border-b-2 border-[#C27824]"
                  : "text-[#5C6860]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
