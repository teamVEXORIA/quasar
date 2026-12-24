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
import { ScrollReveal } from "@/components/ScrollReveal";
import { AnimatedNumber, ProgressBar } from "@/components/MotionPrimitives";
import {
  CompanySkillRadar,
  DriveFitComparisonChart,
  ProofBreakdownDonut,
  type DriveFitBarItem,
  type RadarSkillDatum,
} from "@/components/StudentCharts";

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
    const allRoleSkills = await tx.select().from(roleSkills);
    const firstRoleSkills = firstDrive
      ? allRoleSkills.filter((rs) => rs.roleId === firstDrive.roleId)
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

    return { mySkills, upcomingDrives, decisions, firstDrive, allRoleSkills, firstRoleSkills, latestRoadmap, nextRoadmapStep };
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

  const targetByLevel = { basic: 0.45, working: 0.7, strong: 0.85 } as const;
  const radarData: RadarSkillDatum[] = [...data.firstRoleSkills]
    .sort((a, b) => {
      const pa = priorityOrder[a.importance as keyof typeof priorityOrder] ?? 2;
      const pb = priorityOrder[b.importance as keyof typeof priorityOrder] ?? 2;
      return pa - pb;
    })
    .slice(0, 7)
    .map((rs) => {
      const def = SKILL_BY_ID.get(rs.skillId);
      const row = skillStateMap.get(rs.skillId);
      const lvl = (rs.level === "basic" || rs.level === "strong" ? rs.level : "working") as keyof typeof targetByLevel;
      const imp = (rs.importance === "must" || rs.importance === "nice" ? rs.importance : "should") as "must" | "should" | "nice";
      return {
        skillId: rs.skillId,
        label: def?.name ?? rs.skillId,
        studentScore: row ? row.confidence : 0,
        targetScore: targetByLevel[lvl],
        state: row?.state ?? "missing",
        importance: imp,
      };
    });

  const proofMixCounts = {
    verified: data.mySkills.filter((s) => s.state === "verified").length,
    evidenceLinked: data.mySkills.filter((s) => s.state === "evidence_linked").length,
    observed: data.mySkills.filter((s) => s.state === "observed").length,
    claimed: data.mySkills.filter((s) => s.state === "claimed").length,
  };

  const driveFitBars: DriveFitBarItem[] = data.upcomingDrives.map((drive) => {
    const reqs = data.allRoleSkills.filter((rs) => rs.roleId === drive.roleId);
    let matched = 0;
    let partial = 0;
    for (const rs of reqs) {
      const st = skillStateMap.get(rs.skillId)?.state;
      if (st === "verified") matched += 1;
      else if (st === "evidence_linked" || st === "observed") partial += 1;
    }
    const dec = decisionByDrive.get(drive.driveId);
    return {
      driveId: drive.driveId,
      roleId: drive.roleId,
      companyName: drive.companyName,
      dateLabel: new Date(drive.windowStart).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
      }),
      matched,
      partial,
      missing: Math.max(0, reqs.length - matched - partial),
      total: reqs.length,
      eligible: dec ? dec.eligible : null,
    };
  });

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
      {/* Eye-Level Quick Status Strip */}
      <div className="flex flex-wrap items-center gap-2 animate-stagger-in">
        {quickStripSkills.map((sk) => {
          const isVer = sk.state === "verified";
          return (
            <Link
              key={sk.id}
              href={sk.id === "sql" && !isVer ? "/student/tests/sql" : "/student/proof"}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[13.5px] font-semibold transition-all hover:-translate-y-0.5 ${
                isVer
                  ? "bg-white border-[#D6DDD8] text-[#15201A] hover:border-[#1E4D3B]"
                  : "bg-[#FBF3E7]/60 border-[#EAD4B3] text-[#15201A] hover:border-[#C27824]"
              }`}
            >
              {isVer ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1E4D3B]" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-[#C27824]" />
              )}
              <span>{sk.name}</span>
              <span className="font-mono-proof text-[12.5px] text-[#5C6860]">
                {isVer ? sk.confidence.toFixed(2) : sk.state.replace(/_/g, " ")}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Unified Studio Desk — Swiss Ledger Layout */}
      <div className="studio-desk animate-archetype-fade">
        <div className="bg-[#FAF9F6] border-b border-[#E5E0D5] px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[14px] font-bold text-[#15201A]">Readiness Desk</span>
            {data.firstDrive && (
              <span className="font-mono-proof text-[13px] text-[#5C6860]">
                {data.firstDrive.companyName} ·{" "}
                {new Date(data.firstDrive.windowStart).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                })}
              </span>
            )}
          </div>

          <div className="pill-emerald font-mono-proof">
            <span className="w-1.5 h-1.5 rounded-full bg-[#1E4D3B] animate-telemetry-pulse" />
            <span>
              <AnimatedNumber value={verifiedSkills.length} /> / {data.mySkills.length} verified
            </span>
          </div>
        </div>

        <div className="p-6 sm:p-8 bg-white grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Left 8 Columns: Concise Headline + Progress Bars + Drives */}
          <div className="lg:col-span-8 space-y-6">
            <div className="space-y-3">
              <h1 className="text-[28px] sm:text-[34px] font-extrabold tracking-tight text-[#15201A] leading-[1.18]">
                <span className="text-[#1E4D3B]">
                  <AnimatedNumber value={verifiedSkills.length} /> verified
                </span>
                {data.firstDrive ? (
                  <>
                    {" "}
                    ·{" "}
                    <span className="text-[#C27824]">
                      <AnimatedNumber value={firstRoleMatched} />/{firstRoleNeeds}
                    </span>{" "}
                    skills match {data.firstDrive.companyName}
                  </>
                ) : (
                  " skills on your ledger"
                )}
              </h1>
              <div className="max-w-md space-y-1.5">
                <ProgressBar
                  value={verifiedSkills.length}
                  max={Math.max(1, data.mySkills.length)}
                  tone="emerald"
                  className="h-2"
                />
                <p className="font-mono-proof text-[12.5px] text-[#5C6860]">
                  {data.mySkills.length > 0
                    ? `${Math.round((verifiedSkills.length / data.mySkills.length) * 100)}% of tracked skills backed by proof`
                    : "Link evidence to begin"}
                </p>
              </div>
            </div>

            <div className="studio-card p-5">
              <CompanySkillRadar
                companyName={data.firstDrive?.companyName ?? "Target Role"}
                data={radarData}
              />
            </div>

            <div className="pt-1 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E5E0D5] pb-2">
                <h2 className="section-heading">Proof by group</h2>
                <Link href="/student/proof" className="btn-text text-[14px] min-h-[32px]">
                  All {data.mySkills.length} skills
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {groupStrip.map((g, idx) => (
                  <Link
                    key={g.group}
                    href="/student/proof"
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className="studio-card hover-lift p-3.5 space-y-2.5 animate-stagger-in"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14.5px] font-semibold text-[#15201A] truncate">{g.group}</p>
                      <span className="font-mono-proof text-[13px] font-bold text-[#1E4D3B] shrink-0">
                        {g.verified}/{g.total}
                      </span>
                    </div>
                    <ProgressBar
                      value={g.verified}
                      max={Math.max(1, g.total)}
                      tone={g.verified === 0 ? "ochre" : "emerald"}
                      delayMs={idx * 50}
                    />
                  </Link>
                ))}
              </div>
            </div>

            <ScrollReveal direction="up" delay={50}>
              <DriveFitComparisonChart drives={driveFitBars} />
            </ScrollReveal>
          </div>

          {/* Right 4 Columns: Proof Mix Donut + Clean Action Card */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="studio-card p-5">
              <ProofBreakdownDonut counts={proofMixCounts} />
            </div>

            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5E0D5] p-5 space-y-4">
              <span className="pill-ochre text-[12.5px] px-3 py-1">
                Next step
              </span>
              <h2 className="text-[20px] font-extrabold text-[#15201A] leading-snug">
                {nextAction.title}
              </h2>
              <p className="text-[14px] text-[#5C6860] leading-relaxed">{nextAction.detail}</p>
              <div className="space-y-2.5 pt-1">
                <Link href={nextAction.href} className="btn-emerald w-full">
                  <span>{nextAction.cta}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/student/proof" className="btn-outline w-full">
                  Open My proof
                </Link>
              </div>
              <p className="text-[12.5px] text-[#5C6860] pt-2 border-t border-[#E5E0D5]">
                {nextAction.note}
              </p>
            </div>

            {data.latestRoadmap && data.nextRoadmapStep && (
              <div className="studio-card hover-lift p-5 space-y-2.5">
                <p className="font-mono-proof text-[12.5px] text-[#1E4D3B] font-semibold uppercase tracking-wide">
                  Roadmap · {data.latestRoadmap.roleTitle}
                </p>
                <p className="text-[15px] font-bold text-[#15201A]">
                  {data.nextRoadmapStep.title}
                </p>
                <p className="font-mono-proof text-[13px] text-[#5C6860]">
                  Due{" "}
                  {new Date(data.nextRoadmapStep.dueOn).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                  })}{" "}
                  · ~{data.nextRoadmapStep.hours}h
                </p>
                <Link
                  href={`/student/companies/${data.latestRoadmap.roleId}`}
                  className="btn-text text-[14px] min-h-[32px] px-0"
                >
                  <span>Full roadmap</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
