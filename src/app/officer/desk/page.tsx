import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Scale,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { requireWorkspaceSession } from "@/lib/auth/current-user";
import { withTenant } from "@/lib/db/client";
import {
  applications,
  approvals,
  companies,
  drives,
  eligibilityDecisions,
  offers,
  roleSkills,
  roles,
  studentSkills,
  students,
  users,
} from "@/lib/db/schema";
import {
  computeIndustryWatch,
  computeSigmoidForecast,
  identifyAtRiskStudents,
} from "@/lib/intelligence/forecast";
import { LedgerLine } from "@/components/LedgerLine";
import { AnimatedNumber, ProgressBar } from "@/components/MotionPrimitives";
import { AtRiskProposeButton } from "./AtRiskProposeButton";

export const dynamic = "force-dynamic";

function SigmoidForecastChart({
  forecast,
}: {
  forecast: ReturnType<typeof computeSigmoidForecast>;
}) {
  const width = 620;
  const height = 210;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const n = Math.max(1, forecast.points.length - 1);

  const xFor = (idx: number) => padL + (idx / n) * plotW;
  const yFor = (pct: number) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

  const projPath = forecast.points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(1)} ${yFor(p.projectedPct).toFixed(1)}`)
    .join(" ");

  const upperPts = forecast.points
    .map((p, i) => `${xFor(i).toFixed(1)},${yFor(Math.min(100, p.projectedPct + 6)).toFixed(1)}`)
    .join(" ");
  const lowerPts = [...forecast.points]
    .reverse()
    .map((p, revIdx) => {
      const i = forecast.points.length - 1 - revIdx;
      return `${xFor(i).toFixed(1)},${yFor(Math.max(0, p.projectedPct - 6)).toFixed(1)}`;
    })
    .join(" ");

  const actualPoints = forecast.points.filter((p) => typeof p.actualPct === "number");
  const actualPath = actualPoints
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${xFor(forecast.points.indexOf(p)).toFixed(1)} ${yFor(p.actualPct ?? 0).toFixed(1)}`
    )
    .join(" ");

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[460px] h-auto"
        role="img"
        aria-label="Sigmoid placement forecast curve"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E5E0D5" strokeWidth="1" />
              <text x={4} y={y + 4} fill="#5C6860" fontSize="11" fontFamily="monospace">
                {tick}%
              </text>
            </g>
          );
        })}

        <polygon points={`${upperPts} ${lowerPts}`} fill="#1E4D3B" opacity="0.10" />

        <path
          d={projPath}
          fill="none"
          stroke="#1E4D3B"
          strokeWidth="2.5"
          strokeDasharray="6 4"
        />

        {actualPath && (
          <path d={actualPath} fill="none" stroke="#C27824" strokeWidth="3" />
        )}

        {forecast.points.map((p, i) => (
          <g key={p.week}>
            {(i === 0 || i === forecast.points.length - 1 || i % 2 === 1) && (
              <text
                x={xFor(i)}
                y={height - 10}
                textAnchor="middle"
                fill="#5C6860"
                fontSize="11"
                fontFamily="monospace"
              >
                {p.label}
              </text>
            )}
            <circle cx={xFor(i)} cy={yFor(p.projectedPct)} r="3" fill="#1E4D3B" />
            {typeof p.actualPct === "number" && (
              <circle cx={xFor(i)} cy={yFor(p.actualPct)} r="3.5" fill="#C27824" />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export default async function OfficerDeskPage() {
  const { session, collegeName } = await requireWorkspaceSession();

  const stats = await withTenant(session.tenantId, session.role, async (tx) => {
    const activeStudents = await tx
      .select({
        id: students.id,
        name: users.name,
        branch: students.branch,
        cgpa: students.cgpa,
        activeBacklogs: students.activeBacklogs,
        shareWithRecruiters: students.shareWithRecruiters,
      })
      .from(students)
      .innerJoin(users, eq(students.userId, users.id))
      .where(isNull(students.softDeletedAt));

    const consentedCount = activeStudents.filter((s) => s.shareWithRecruiters).length;

    const verifiedRows = await tx
      .select({ studentId: studentSkills.studentId, skillId: studentSkills.skillId })
      .from(studentSkills)
      .where(eq(studentSkills.state, "verified"));

    const verifiedByStudent = new Map<string, number>();
    const verifiedBySkill = new Map<string, number>();
    for (const v of verifiedRows) {
      verifiedByStudent.set(v.studentId, (verifiedByStudent.get(v.studentId) ?? 0) + 1);
      verifiedBySkill.set(v.skillId, (verifiedBySkill.get(v.skillId) ?? 0) + 1);
    }
    const verifiedStudents = verifiedByStudent.size;
    const verifiedReadyCount = Array.from(verifiedByStudent.values()).filter((c) => c >= 2).length;

    const pendingApprovals = await tx
      .select({ id: approvals.id, kind: approvals.kind, title: approvals.title })
      .from(approvals)
      .where(eq(approvals.status, "proposed"));

    const driveRows = await tx
      .select({
        driveId: drives.id,
        stage: drives.stage,
        mode: drives.mode,
        windowStart: drives.windowStart,
        companyName: companies.name,
        roleTitle: roles.title,
      })
      .from(drives)
      .innerJoin(companies, eq(drives.companyId, companies.id))
      .innerJoin(roles, eq(drives.roleId, roles.id))
      .orderBy(asc(drives.windowStart));

    const approvedDecisions = await tx
      .select({ studentId: eligibilityDecisions.studentId })
      .from(eligibilityDecisions)
      .where(and(eq(eligibilityDecisions.status, "approved"), eq(eligibilityDecisions.eligible, true)));

    const eligibleByStudent = new Map<string, number>();
    for (const dec of approvedDecisions) {
      eligibleByStudent.set(dec.studentId, (eligibleByStudent.get(dec.studentId) ?? 0) + 1);
    }

    const appRows = await tx
      .select({
        id: applications.id,
        studentId: applications.studentId,
        stage: applications.stage,
      })
      .from(applications);
    const appStudentById = new Map(appRows.map((a) => [a.id, a.studentId]));
    const shortlistedSet = new Set(
      appRows
        .filter((a) => a.stage === "shortlisted" || a.stage === "interviewed" || a.stage === "offered")
        .map((a) => a.studentId)
    );

    const offerRows = await tx
      .select({ applicationId: offers.applicationId, status: offers.status })
      .from(offers);
    const placedSet = new Set(
      offerRows
        .filter((o) => o.status === "offered" || o.status === "accepted" || o.status === "joined")
        .map((o) => appStudentById.get(o.applicationId))
        .filter((id): id is string => Boolean(id))
    );

    const roleSkillRows = await tx
      .select({
        roleId: roleSkills.roleId,
        skillId: roleSkills.skillId,
        importance: roleSkills.importance,
      })
      .from(roleSkills);

    const forecast = computeSigmoidForecast({
      totalStudents: activeStudents.length,
      placedCount: placedSet.size,
      shortlistedCount: shortlistedSet.size,
      verifiedReadyCount,
    });

    const industryWatch = computeIndustryWatch({
      roleSkills: roleSkillRows.map((rs) => ({
        roleId: rs.roleId,
        skillId: rs.skillId,
        importance:
          rs.importance === "must" || rs.importance === "should" || rs.importance === "nice"
            ? rs.importance
            : "should",
      })),
      verifiedCounts: verifiedBySkill,
      totalStudents: activeStudents.length,
      limit: 6,
    });

    const atRiskFlags = identifyAtRiskStudents(
      activeStudents.map((s) => ({
        studentId: s.id,
        name: s.name,
        branch: s.branch,
        cgpa: s.cgpa,
        activeBacklogs: s.activeBacklogs,
        verifiedCount: verifiedByStudent.get(s.id) ?? 0,
        eligibleDriveCount: eligibleByStudent.get(s.id) ?? 0,
      }))
    );

    return {
      totalStudents: activeStudents.length,
      consentedCount,
      verifiedStudents,
      pendingApprovals,
      driveRows,
      approvedEligibleDecisions: approvedDecisions.length,
      placedCount: placedSet.size,
      shortlistedCount: shortlistedSet.size,
      verifiedReadyCount,
      forecast,
      industryWatch,
      atRiskCount: atRiskFlags.length,
    };
  });

  return (
    <div className="space-y-6 animate-archetype-fade">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-proof text-[14px] text-[#5C6860] uppercase tracking-wider">
            T&amp;P Officer Workspace · {collegeName}
          </p>
          <h1 className="page-title mt-1">Officer desk</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/officer/rules" className="btn-moondust">
            <Scale className="w-4 h-4" />
            <span>Rule builder</span>
          </Link>
          <Link href="/officer/tray" className="btn-emerald">
            <ClipboardCheck className="w-4 h-4" />
            <span>Approval tray ({stats.pendingApprovals.length})</span>
          </Link>
        </div>
      </div>

      {/* Live DB KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="studio-card hover-lift p-5 space-y-1 animate-stagger-in" style={{ animationDelay: "0ms" }}>
          <p className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#5C6860]">
            <Users className="w-4 h-4 text-[#1E4D3B]" />
            Cohort
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#15201A]">
            <AnimatedNumber value={stats.totalStudents} />
          </p>
          <p className="text-[13px] text-[#5C6860]">{stats.consentedCount} consented</p>
        </div>

        <div className="studio-card hover-lift p-5 space-y-1 animate-stagger-in" style={{ animationDelay: "45ms" }}>
          <p className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#5C6860]">
            <ShieldCheck className="w-4 h-4 text-[#1E4D3B]" />
            Verified Proof
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#1E4D3B]">
            <AnimatedNumber value={stats.verifiedStudents} />
          </p>
          <ProgressBar
            value={stats.verifiedStudents}
            max={Math.max(1, stats.totalStudents)}
            tone="emerald"
            delayMs={120}
          />
        </div>

        <div className="studio-card hover-lift p-5 space-y-1 animate-stagger-in" style={{ animationDelay: "90ms" }}>
          <p className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#5C6860]">
            <ClipboardCheck className="w-4 h-4 text-[#C27824]" />
            Pending Tray
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#C27824]">
            <AnimatedNumber value={stats.pendingApprovals.length} />
          </p>
          <p className="text-[13px] text-[#5C6860]">Awaiting review</p>
        </div>

        <div className="studio-card hover-lift p-5 space-y-1 animate-stagger-in" style={{ animationDelay: "135ms" }}>
          <p className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#5C6860]">
            <CheckCircle2 className="w-4 h-4 text-[#1E4D3B]" />
            Active Drives
          </p>
          <p className="font-mono-proof text-[30px] font-extrabold text-[#15201A]">
            <AnimatedNumber value={stats.driveRows.length} />
          </p>
          <p className="text-[13px] text-[#5C6860]">
            {stats.approvedEligibleDecisions} eligible entries
          </p>
        </div>
      </div>

      {/* Phase 4 Intelligence Row: Sigmoid Forecast + Industry Watch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 studio-desk p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono-proof text-[13px] uppercase text-[#5C6860] inline-flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#1E4D3B]" />
                <span>Sigmoid Placement Forecast</span>
              </p>
              <h2 className="section-heading mt-0.5">
                Projected season outcome: {stats.forecast.projectedPct}%
              </h2>
            </div>
            <span className="font-mono-proof text-[13px] px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
              Band {stats.forecast.lowBandPct}% – {stats.forecast.highBandPct}%
            </span>
          </div>

          <SigmoidForecastChart forecast={stats.forecast} />

          <div className="flex flex-wrap gap-5 pt-2 border-t border-[#E5E0D5] font-mono-proof text-[13px] text-[#5C6860]">
            <span>
              Actual placed: <strong className="text-[#C27824]">{stats.placedCount} ({stats.forecast.currentPct}%)</strong>
            </span>
            <span>
              Shortlisted: <strong className="text-[#15201A]">{stats.shortlistedCount}</strong>
            </span>
            <span>
              Verified-ready (2+ skills): <strong className="text-[#1E4D3B]">{stats.verifiedReadyCount}</strong>
            </span>
          </div>
        </section>

        <section className="lg:col-span-5 studio-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-heading">Industry Watch</h2>
            <Link href="/officer/cohort" className="btn-text inline-flex items-center gap-1">
              <span>Cohort &amp; workshops</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {stats.industryWatch.length === 0 ? (
            <p className="text-[14px] text-[#5C6860]">
              Add role skill requirements to track campus supply-vs-demand bottlenecks.
            </p>
          ) : (
            <div className="space-y-3">
              {stats.industryWatch.map((item) => {
                const badgeClass =
                  item.status === "bottleneck"
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : item.status === "watch"
                      ? "bg-amber-50 border-amber-200 text-[#C27824]"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800";
                return (
                  <div key={item.skillId} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                      <span className="font-semibold text-[#15201A]">
                        {item.skillName}{" "}
                        <span className="font-normal text-[#5C6860]">({item.rolesRequiring} role{item.rolesRequiring === 1 ? "" : "s"})</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full border text-[12px] font-semibold uppercase ${badgeClass}`}>
                        {item.status}
                      </span>
                    </div>
                    <ProgressBar
                      value={item.verifiedPct}
                      tone={
                        item.status === "bottleneck"
                          ? "rose"
                          : item.status === "watch"
                            ? "ochre"
                            : "emerald"
                      }
                      className="h-2"
                    />
                    <p className="font-mono-proof text-[12px] text-[#5C6860]">
                      {item.verifiedCount}/{item.totalStudents} verified ({item.verifiedPct}%) · gap pressure {item.gapPressure}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* At-Risk Support Escalation */}
      <section className="studio-card p-6">
        <AtRiskProposeButton previewCount={stats.atRiskCount} />
      </section>

      {/* Main Split: Drives + Pending Tray */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 studio-desk p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="section-heading">Upcoming Campus Drives</h2>
            <Link href="/officer/drives" className="btn-text inline-flex items-center gap-1">
              <span>Manage drives</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {stats.driveRows.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">No campus drives found for this tenant.</p>
          ) : (
            <div>
              {stats.driveRows.map((d) => {
                const dateStr = new Date(d.windowStart).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                });
                return (
                  <LedgerLine
                    key={d.driveId}
                    label={`${dateStr} — ${d.companyName} (${d.roleTitle})`}
                    value={`${d.stage} · ${d.mode}`}
                    highlight={d.stage.includes("approved") || d.stage.includes("released") ? "leaf" : "default"}
                  />
                );
              })}
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 studio-card p-6 space-y-4">
          <h2 className="section-heading">Approval Tray Queue</h2>
          {stats.pendingApprovals.length === 0 ? (
            <p className="text-[15px] text-[#5C6860]">
              All AI proposals have been reviewed. Run the Eligibility Agent from Rule Builder to generate a fresh batch.
            </p>
          ) : (
            <div className="space-y-2.5">
              {stats.pendingApprovals.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-amber-50/70 border border-amber-200 px-3.5 py-2.5"
                >
                  <p className="font-mono-proof text-[13px] uppercase text-[#C27824] font-semibold">
                    {item.kind}
                  </p>
                  <p className="text-[15px] font-semibold text-[#15201A]">{item.title}</p>
                </div>
              ))}
            </div>
          )}
          <Link href="/officer/tray" className="btn-emerald w-full">
            <span>Open Approval Tray</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </aside>
      </div>
    </div>
  );
}
