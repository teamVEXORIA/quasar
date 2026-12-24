import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  companies,
  drives,
  eligibilityDecisions,
  roadmaps,
  roadmapSteps,
  roleSkills,
  roles,
  studentSkills,
} from "@/lib/db/schema";
import { SKILL_BY_ID, SKILL_GROUPS } from "@/lib/proof/taxonomy";
import { LedgerLine } from "@/components/LedgerLine";
import { ScrollReveal } from "@/components/ScrollReveal";

export const dynamic = "force-dynamic";

export default async function StudentTodayPage() {
  const { session } = await requireWorkspaceSession();
  if (!session.studentId) {
    redirect("/login");
  }

  const data = await withTenant(session.tenantId, session.role, async (tx) => {
    const mySkills = await tx
      .select()
      .from(studentSkills)
      .where(eq(studentSkills.studentId, session.studentId!));

    const upcomingDrives = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleId: roles.id,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .orderBy(asc(drives.windowStart))
      .limit(3);

    const decisions = await tx
      .select()
      .from(eligibilityDecisions)
      .where(
        and(
          eq(eligibilityDecisions.studentId, session.studentId!),
          eq(eligibilityDecisions.status, "approved")
        )
      );

    const firstDrive = upcomingDrives[0];
    const firstRoleSkills = firstDrive
      ? await tx.select().from(roleSkills).where(eq(roleSkills.roleId, firstDrive.roleId))
      : [];

    const [latestRoadmap] = await tx
      .select({
        id: roadmaps.id,
        roleId: roadmaps.roleId,
        roleTitle: roles.title,
      })
      .from(roadmaps)
      .innerJoin(roles, eq(roadmaps.roleId, roles.id))
      .where(and(eq(roadmaps.studentId, session.studentId!), isNull(roadmaps.supersededBy)))
      .orderBy(desc(roadmaps.createdAt))
      .limit(1);

    const nextRoadmapStep = latestRoadmap
      ? (
          await tx
            .select()
            .from(roadmapSteps)
            .where(
              and(
                eq(roadmapSteps.roadmapId, latestRoadmap.id),
                ne(roadmapSteps.status, "completed")
              )
            )
            .orderBy(asc(roadmapSteps.stepOrder))
            .limit(1)
        )[0] ?? null
      : null;

    return { mySkills, upcomingDrives, decisions, firstDrive, firstRoleSkills, latestRoadmap, nextRoadmapStep };
  });

  const skillStateMap = new Map(data.mySkills.map((s) => [s.skillId, s]));
  const verifiedSkills = data.mySkills.filter((s) => s.state === "verified");

  const firstRoleNeeds = data.firstRoleSkills.length;
  const firstRoleMatched = data.firstRoleSkills.filter((rs) => {
    const st = skillStateMap.get(rs.skillId)?.state;
    return st === "verified" || st === "evidence_linked";
  }).length;

  // Dynamically pick the highest-priority unverified skill for the student's next drive
  const priorityOrder = { must: 0, should: 1, nice: 2 } as const;
  const topGapSkill = [...data.firstRoleSkills]
    .sort((a, b) => {
      const pa = priorityOrder[a.importance as keyof typeof priorityOrder] ?? 2;
      const pb = priorityOrder[b.importance as keyof typeof priorityOrder] ?? 2;
      return pa - pb;
    })
    .find((rs) => skillStateMap.get(rs.skillId)?.state !== "verified");

  const topGapDef = topGapSkill ? SKILL_BY_ID.get(topGapSkill.skillId) : undefined;
  const topGapRow = topGapSkill ? skillStateMap.get(topGapSkill.skillId) : undefined;
  const isTopGapTestable = topGapDef?.kind === "theoretical" || topGapDef?.kind === "both";
  const nextDriveName = data.firstDrive?.companyName ?? "your next campus drive";

  const nextAction = topGapDef
    ? {
        title: isTopGapTestable
          ? `Take the 10-question ${topGapDef.name} test`
          : `Add verified proof for ${topGapDef.name}`,
        detail: `${topGapDef.name} is currently ${topGapRow?.state ?? "missing"} and is a ${topGapSkill?.importance ?? "required"} skill for ${nextDriveName}.`,
        cta: isTopGapTestable ? `Start ${topGapDef.name} test` : "Link evidence",
        href: isTopGapTestable ? `/student/tests/${topGapDef.id}` : `/student/evidence?skill=${topGapDef.id}#github`,
        note: `Verifying ${topGapDef.name} improves your match before ${nextDriveName} visits.`,
      }
    : {
        title: "Explore companies that fit your verified proof",
        detail: "Compare your verified skills against upcoming campus drives and build a dated roadmap.",
        cta: "View target companies",
        href: "/student/companies",
        note: "Every roadmap step produces new verifiable evidence.",
      };

  const groupStrip = SKILL_GROUPS.map((group) => {
    const inGroup = data.mySkills.filter((row) => SKILL_BY_ID.get(row.skillId)?.group === group);
    const ver = inGroup.filter((row) => row.state === "verified").length;
    return { group, verified: ver, total: inGroup.length };
  }).filter((g) => g.total > 0);

  const decisionByDrive = new Map(data.decisions.map((d) => [d.driveId, d]));

  const quickStripSkills = ["python", "sql", "docker", "data-structures", "javascript"]
    .map((id) => {
      const sk = SKILL_BY_ID.get(id);
      const row = skillStateMap.get(id);
      if (!sk || !row) return null;
      return { id, name: sk.name, state: row.state, confidence: row.confidence };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div className="space-y-6">
      {/* Eye-Level Quick Status Strip (Tradeverse style) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {quickStripSkills.map((sk) => {
          const isVer = sk.state === "verified";
          return (
            <Link
              key={sk.id}
              href={sk.id === "sql" && !isVer ? "/student/tests/sql" : "/student/proof"}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-[14px] font-semibold transition-all hover:-translate-y-0.5 ${
                isVer
                  ? "bg-white border-[#DDE1EC] text-[#15201A] hover:border-[#1E4D3B]"
                  : "bg-[#F0EDE4] border-[#E5E0D5] text-[#15201A] hover:border-[#C27824]"
              }`}
            >
              {isVer ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <Clock className="w-4 h-4 text-[#C27824]" />
              )}
              <span>{sk.name}</span>
              <span className="font-mono-proof text-[14px] text-[#5C6860]">
                {isVer ? sk.confidence.toFixed(2) : sk.state}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Unified Studio Desk */}
      <div className="studio-desk">
        <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-[15px] font-bold text-[#15201A]">Student Readiness Desk</span>
            <span className="font-mono-proof text-[14px] text-[#5C6860]">
              {data.firstDrive
                ? `${data.firstDrive.companyName} · ${new Date(data.firstDrive.windowStart).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                : "Placement Season 2026–27"}
            </span>
          </div>

          <div className="flex items-center gap-3 bg-[#111114] border border-[#3F3F46] px-4 py-2 rounded-2xl text-white">
            <span className="text-[14px] text-[#A1A1AA] font-semibold">Verified</span>
            <span className="font-mono-proof text-[15px] font-bold text-emerald-400">
              {verifiedSkills.length} / {data.mySkills.length}
            </span>
          </div>
        </div>

        <div className="p-6 sm:p-8 bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Headline + Group Coverage + Upcoming Drives */}
          <div className="lg:col-span-8 space-y-6">
            <h1 className="text-[28px] sm:text-[34px] font-extrabold tracking-tight text-[#15201A] leading-[1.2]">
              <span className="text-[#1E4D3B]">{verifiedSkills.length} skills</span> are verified this month.{" "}
              {data.firstDrive ? (
                <>
                  {data.firstDrive.companyName} visits on{" "}
                  {new Date(data.firstDrive.windowStart).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  })}{" "}
                  and you match{" "}
                  <span className="text-[#C27824]">
                    {firstRoleMatched} of {firstRoleNeeds}
                  </span>{" "}
                  needs.
                </>
              ) : (
                "Link GitHub or take a skill test to build your proof."
              )}
            </h1>

            <div className="studio-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="section-heading">My proof by group</h2>
                <Link href="/student/proof" className="btn-text">
                  View all {data.mySkills.length} skills
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {groupStrip.map((g) => (
                  <Link
                    key={g.group}
                    href="/student/proof"
                    className="rounded-xl bg-[#F6F4EE] border border-[#E5E0D5] p-3.5 hover:border-[#1E4D3B] transition-colors"
                  >
                    <p className="text-[15px] font-semibold text-[#15201A]">{g.group}</p>
                    <p className="mt-1 font-mono-proof text-[14px] text-[#5C6860]">
                      <span className="text-emerald-700 font-bold">{g.verified}</span> / {g.total} verified
                    </p>
                  </Link>
                ))}
              </div>
            </div>

            <ScrollReveal direction="up" delay={60}>
              <div className="studio-card p-5 space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <h2 className="section-heading">Upcoming campus drives</h2>
                  <Link href="/student/evidence" className="btn-text">
                    Link evidence
                  </Link>
                </div>
                {data.upcomingDrives.map((drive) => {
                  const dec = decisionByDrive.get(drive.driveId);
                  const dateStr = new Date(drive.windowStart).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  });
                  const statusText = dec
                    ? dec.eligible
                      ? `Eligible (Rule v${dec.ruleVersion})`
                      : `Not eligible: ${dec.failed[0] ?? "See rule details"}`
                    : `${drive.roleTitle} · ${drive.stage}`;

                  return (
                    <LedgerLine
                      key={drive.driveId}
                      label={`${dateStr} — ${drive.companyName}`}
                      value={statusText}
                      highlight={dec ? (dec.eligible ? "leaf" : "chilli") : "default"}
                    />
                  );
                })}
              </div>
            </ScrollReveal>
          </div>

          {/* Right 4 Columns: Action Desk Card */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="rounded-2xl bg-white border border-[#DDE1EC] p-6 shadow-xs space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-[14px] font-semibold text-[#C27824]">
                Recommended Next Step
              </div>
              <h2 className="text-[22px] font-extrabold text-[#15201A] leading-snug">
                {nextAction.title}
              </h2>
              <p className="text-[15px] text-[#5C6860]">{nextAction.detail}</p>
              <Link href={nextAction.href} className="btn-emerald w-full">
                <span>{nextAction.cta}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link href="/student/proof" className="btn-moondust w-full">
                Open My proof
              </Link>
            </div>

            <div className="rounded-2xl bg-[#111114] border border-[#3F3F46] p-5 text-white space-y-2">
              <p className="font-mono-proof text-[14px] text-[#A1A1AA] uppercase tracking-wider">
                Proof Policy
              </p>
              <p className="text-[15px] text-white leading-relaxed">{nextAction.note}</p>
            </div>

            {data.latestRoadmap && data.nextRoadmapStep && (
              <div className="rounded-2xl bg-white border border-[#DDE1EC] p-5 shadow-xs space-y-3">
                <p className="font-mono-proof text-[14px] text-[#1E4D3B] font-semibold">
                  Active Roadmap · {data.latestRoadmap.roleTitle}
                </p>
                <p className="text-[16px] font-bold text-[#15201A]">
                  {data.nextRoadmapStep.title}
                </p>
                <p className="text-[14px] text-[#5C6860]">
                  Due{" "}
                  {new Date(data.nextRoadmapStep.dueOn).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  })}{" "}
                  · ~{data.nextRoadmapStep.hours}h
                </p>
                <Link
                  href={`/student/companies/${data.latestRoadmap.roleId}`}
                  className="btn-text inline-flex items-center gap-1"
                >
                  <span>Open full roadmap</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
