# Provena — Project Handoff & Build Progress

> **Last updated:** 2026-12-24 · **Latest commit on `main`:** `212df24` (synced with `origin/main`)
> **Overall completion (Core Product Phases 1–4):** **~82%**
> - Phase 1 (Foundation, Proof Engine, Live Adapters): **100%**
> - Phase 2 (Match Layer, Roadmaps, 3-Round Mock Drive): **100%**
> - Phase 3 (Officer Workflow, Appeals, Recruiter Flow): **100%**
> - Phase 4 (Intelligence, Scheduling, Fairness & Governance): **~45%** *(pure engines + 5 APIs done; Tray decision handlers + Officer UI upgrades + leak/E2E tests remaining)*
> - Phase 5 (Optional Tier-3 Polish): **0%** *(only do after Phase 4 is airtight)*

---

## 1. Project Essence (Read This First)

**Provena** (formerly Pramaan) is a **multi-tenant university placement intelligence platform** built around one non-negotiable invariant:

> **Every skill on a student's profile is backed by stored, verifiable evidence — or stands honestly as a claim.**

It connects three real workspaces on a single tamper-evident PostgreSQL ledger:
1. **Students** (`/student/*`) — Prove skills via live GitHub, live LeetCode, verified certificate/project links, faculty mentor attestations, and 10-question theory tests; match against real campus drives with 4-block gap analysis & stack adjacency; generate dated prep roadmaps; practice via a 3-round Mock Drive (Aptitude, sandboxed JS Web Worker coding, Rubric Interview); file eligibility appeals; control DPDP consent/export/deletion.
2. **T&P Officers** (`/officer/*`) — Author immutable versioned eligibility rules with live English sentence preview; run the Eligibility Agent; review every high-risk proposal (`eligibility`, `shortlist`, `appeal`, and next: `slot`, `fairness`, `at_risk`) in one **Approval Tray** (`A / R / E` keyboard shortcuts); manage campus drives & recruiter access; inspect cohort coverage & SHA-256 audit chain integrity.
3. **Recruiters** (`/recruiter/*`) — Gated by `recruiterAccess.status === 'Approved'` and `allowedDriveIds`; search **only consented, non-deleted students** with verified skills (demographic fields `dob`, `gender`, `category` are never exposed); propose shortlists (released only after Officer approval); record offers.

---

## 2. Stack & Non-Negotiable Architecture Rules

- **Framework:** Next.js 15 (App Router, TypeScript), React 19, Tailwind CSS v4, Lucide icons, GSAP + `ScrollReveal`, local `@fontsource` fonts.
- **Database:** PostgreSQL 16 via Drizzle ORM — zero-install embedded **PGlite** persisted at `./.provena-pgdata` by default, or standard `pg` pool when `DATABASE_URL` is set.
  - Schema: `src/lib/db/schema.ts` · Migration: `src/lib/db/migrations/0001_init.sql` · Client: `src/lib/db/client.ts`
  - **Global tables (3):** `tenants`, `skills`, `skill_adjacency`
  - **Tenant-scoped RLS tables (30):** `users`, `students`, `consents`, `student_skills`, `evidence`, `question_bank`, `attempts`, `mock_drives`, `interview_sets`, `companies`, `roles`, `role_skills`, `drives`, `drive_events`, `rule_sets`, `eligibility_decisions`, `appeals`, `applications`, `offers`, `roadmaps`, `roadmap_steps`, `agent_actions`, `approvals`, `audit_log`, `email_threads`, `notifications`, `fairness_reports`, `interventions`, `recruiter_access`, `grievances`
  - **CRITICAL:** Every tenant-scoped DB query/mutation **MUST** run inside `withTenant(session.tenantId, session.role, async (tx) => ...)`, which executes `SET LOCAL ROLE provena_app`, `app.tenant_id`, and `app.user_role` for `FORCE ROW LEVEL SECURITY` across all 30 tenant tables.
- **Database-Enforced Triggers (never bypass):**
  1. `student_skills_verified_guard` — Physically blocks `state = 'verified'` without `confidence >= 0.70` and strong, non-stale evidence.
  2. `audit_no_update` — Makes `audit_log` strictly append-only (SHA-256 hash chain using `pg_advisory_xact_lock` in `src/lib/audit/logger.ts`, verified by `verifyAuditChain()` in `src/lib/audit/chain.ts`).
  3. `rule_sets_immutable` — Blocks `UPDATE`/`DELETE` on `rule_sets` (always insert a new version).
- **Single Skill-State Entry Point:** Every skill state change MUST go through `recomputeSkillState()` in `src/lib/proof/recompute.ts`.
- **RBAC Helper:** Use `requireRole(session, allowedRoles)` from `src/lib/auth/guards.ts` (`OFFICER_ROLES`, `APPROVER_ROLES`, `isDemoModeEnabled()`).
- **Design Lint (`npm run design-lint`):** Forbids `<table>`, `<thead>`, `<tbody>`, emojis, and `lorem ipsum` anywhere under `src/`. Always use responsive cards/`LedgerLine`/`DossierStrip`/`DeskTray`.
- **Windows / PowerShell Note:** Shell is Windows PowerShell 5.1 — never use `&&` in `run_command`; use `; if ($LASTEXITCODE -eq 0) { ... }`.

---

## 3. Environment & Quick Start

Copy `.env.example` → `.env.local` (already exists locally, ignored by `.gitignore`):
- `ADAPTER_MODE=live` *(default — real GitHub REST API & LeetCode public GraphQL; set `fixture` only for offline testing)*
- `GITHUB_TOKEN=` *(optional **FREE** classic token, no scopes needed: raises GitHub limit from 60 req/hr → 5,000 req/hr)*
- `AI_MODE=fixture` *(deterministic keyword/rubric engine — zero paid keys needed)*
- `DEMO_MODE=true` *(enables 1-click role switcher & `demoAnswerIndex` helpers; set `DEMO_MODE=false` + strong `SESSION_SECRET` for public deployment)*

### Demo Accounts (Password: `provena-demo`)
- **Student:** Rahul Mehta (`rahul.mehta@hit.edu.in`) — `CSE 2027 · CGPA 7.4 · 1 active backlog · shareWithRecruiters: false`
- **T&P Officer:** Dr. Kavita Deshmukh (`kavita.deshmukh@hit.edu.in`)
- **Recruiter:** Ananya Nair (`ananya.nair@infosys.example`) — Approved for Infosys drive
- **Faculty Mentor:** Prof. Arvind Kulkarni (`arvind.kulkarni@hit.edu.in`)

### Essential Commands
```powershell
npm run typecheck     # tsc --noEmit
npm run design-lint   # checks no <table>, emojis, lorem ipsum
npm run lint          # eslint .
npm run test:unit     # vitest run tests/unit
npm run test:leak     # vitest run tests/leak
npm run seed          # seeds ./.provena-pgdata (150 students, 55 skills, 3 companies)
npm run build         # next build
npm run test:e2e      # playwright test (uses msedge channel against http://127.0.0.1:3000)
```
*(If PGlite throws `unreachable` or `.next` hits a OneDrive `EINVAL` lock, delete `.provena-pgdata` and re-run `npm run seed`, or delete `.next` before `npm run build`.)*

---

## 4. What Is Completed & Verified `[x]`

### Phase 1: Foundation, Proof Engine & Live Evidence (100%)
- [x] Next.js 15 + Tailwind v4 + `@fontsource` + Moondust/Forest Emerald design system + `scripts/design-lint.ts`
- [x] Postgres 16 schema (`src/lib/db/schema.ts`), forced RLS (`0001_init.sql`), SHA-256 `audit_log` chain, `verified` DB trigger, `rule_sets_immutable` trigger
- [x] Auth (`scrypt` + HMAC-SHA256 `httpOnly` cookie): `src/lib/auth/session.ts`, `current-user.ts`, `guards.ts`
- [x] `POST /api/auth/login`, `logout`, `signup`, `switch` (gated by `isDemoModeEnabled()`)
- [x] Pure Skill Proof Engine (`src/lib/proof/taxonomy.ts` — 55 skills + `SKILL_ADJACENCY`, `config.ts`, `engine.ts` Noisy-OR + linear recency decay, `explain.ts`, `recompute.ts`)
- [x] **Real Live Adapters** (verified against live public profiles `octocat` and `neal_wu`):
  - `src/lib/adapters/github.ts` — URL/handle parser, honest statuses (`accessible | not_found | rate_limited | unreachable | invalid_input`), real `/languages` byte counts, root contents + `package.json`/`requirements.txt` manifest parsing, **no silent Rahul fallback**
  - `src/lib/adapters/leetcode.ts` — URL/handle parser, live GraphQL `submitStatsGlobal` + `tagProblemCounts` + `userCalendar.submissionCalendar`, **no silent Rahul fallback**
  - `src/lib/adapters/link-check.ts` — SSRF-safe public URL reachability verifier (`HEAD` with `GET` fallback, 5s timeout, blocks loopback/private/internal IPs)
- [x] Evidence APIs:
  - `POST /api/evidence/github/sync` (records consent, snapshots & recomputes removed skills, returns honest HTTP status without wiping existing evidence on failure)
  - `POST /api/evidence/leetcode/sync` (same)
  - `POST /api/evidence/certificate` (verifies URL reachability via `link-check.ts`; broken/unreachable URLs stay `weak`)
  - `GET / POST /api/evidence/attest` (RBAC-protected: students cannot self-approve)
  - `POST /api/resume/import`
- [x] DPDP Consent & Privacy APIs: `POST /api/consent` (cleans up GitHub & LeetCode evidence on revoke), `POST /api/privacy/export`, `POST /api/privacy/delete`
- [x] Profile & Skill Test APIs: `GET / POST /api/profile`, `GET /api/profile/skill/[id]/why`, `POST /api/tests/start` (uses shared `src/lib/utils/shuffle.ts`), `POST /api/tests/[id]/submit` (double-submit `409` guard + `skill_test` kind guard)
- [x] Student Pages: `/login`, `/consent`, `/student/today`, `/student/proof`, `/student/evidence`, `/student/tests/[skillId]`, `/student/privacy`
- [x] Auto-completion of matching active `roadmapSteps` when `recomputeSkillState()` promotes a skill to `verified`
- [x] Fixed `student/today` unapproved-decision leak (`status = 'approved'`) and removed hardcoded `SQL`/`Infosys` `nextAction`

### Phase 2: Match Layer & 3-Round Mock Drive (100%)
- [x] Pure Match & Roadmap engines: `src/lib/match/gap.ts` (4-block gap + weighted score + `SKILL_ADJACENCY`), `src/lib/match/roadmap.ts` (dated steps before drive date)
- [x] Match APIs: `GET /api/companies`, `GET /api/companies/[roleId]`, `POST /api/jd/extract`, `POST /api/roadmaps/generate` (supersedes old active roadmap via `supersededBy`), `PATCH /api/roadmaps/steps/[id]`
- [x] Match UI: `/student/companies` (`CompaniesClient.tsx` + live JD analyzer + `SkillRibbon`), `/student/companies/[roleId]` (`RoleDetailClient.tsx` — JD reader, 4-block gap, dated roadmap, appeal button)
- [x] Pure Mock Drive module: `src/lib/mock-drive/content.ts` (3 coding challenges with visible/hidden JS cases, role-based interview rubrics, `scoreInterviewAnswer()`, `buildMockDriveReport()`)
- [x] Mock Drive APIs: `GET / POST /api/mock-drives`, `GET /api/mock-drives/[id]`, `POST /api/mock-drives/[id]/round/{1,2,3}` (double-submit `409` guards, Round 3 records `walkthrough` evidence when >= 50% rubric covered)
- [x] Mock Drive UI: `/student/mock-drive`, `/student/mock-drive/[id]` (Round 2 executes JS inside an isolated **Blob Web Worker** with 2000ms timeout), `/student/mock-drive/[id]/scorecard` (print-friendly `Scorecard`)

### Phase 3: Officer Workflow, Appeals & Recruiter Flow (100%)
- [x] Shared helpers: `src/lib/utils/shuffle.ts`, `src/lib/auth/guards.ts`
- [x] Pure Eligibility engine: `src/lib/eligibility/rules.ts` (`RuleDefinitionSchema`, `ruleToSentence()`, `evaluateStudentAgainstRule()`, `diffRuleVersions()`), `src/lib/eligibility/agent.ts` (`runEligibilityBatch()`)
- [x] Officer APIs: `GET / POST /api/officer/rules` (immutable versioning), `POST /api/officer/drives/[driveId]/evaluate`, `GET /api/officer/approvals`, `POST /api/officer/approvals/[id]/decide` (handles `eligibility`, `shortlist`, `appeal`), `GET / PATCH /api/officer/recruiters`
- [x] Officer UI (all live DB-backed): `/officer/layout.tsx`, `/officer/desk`, `/officer/rules`, `/officer/tray` (`DeskTray` with `A / R / E` shortcuts), `/officer/drives`, `/officer/cohort` (`TerrainMosaic`), `/officer/audit` (`verifyAuditChain()`)
- [x] Student Appeals: `GET / POST /api/student/appeals` (approved-ineligible check, duplicate `409` guard, routes to Officer Tray) + integrated UI on `/student/companies/[roleId]`
- [x] Recruiter APIs (hard privacy filters: `shareWithRecruiters = true`, `softDeletedAt IS NULL`, `hiddenFromRecruiters = false`, `allowedDriveIds`, **never** exposes `dob`/`gender`/`category`): `GET /api/recruiter/search`, `GET / POST /api/recruiter/shortlist`, `GET / POST /api/recruiter/offers`
- [x] Recruiter UI: `/recruiter/layout.tsx`, `/recruiter/search` (`DossierStrip`), `/recruiter/requirement`, `/recruiter/shortlist`, `/recruiter/offers`
- [x] Cross-tenant leak test: `tests/leak/phase3-rls.test.ts`

### Phase 4 — Already Done (~45% complete)
- [x] Pure Intelligence engines (`src/lib/intelligence/`):
  - `forecast.ts` — `computeIndustryWatch()`, `computeSigmoidForecast()`, `identifyAtRiskStudents()`
  - `fairness.ts` — `computeFairnessCheck()` (4/5ths / 80% adverse-impact rule with small-sample protection `< 3`)
  - `scheduler.ts` — `detectDriveClashes()`, `proposeClashFreeSlot()`
- [x] 5 Officer Phase 4 APIs (all RBAC + `withTenant` + `audit_log`):
  - `POST /api/officer/drives/[driveId]/schedule` (`scheduler-agent` → `approvals` `kind: "slot"`)
  - `POST /api/officer/fairness/check` (saves `fairnessReports`; if flagged → `approvals` `kind: "fairness"`)
  - `GET / POST / PATCH /api/officer/interventions` (captures real `before` & `after` cohort verified % lift)
  - `POST /api/officer/at-risk/propose` (`at-risk-monitor` → `approvals` `kind: "at_risk"`)
  - `POST /api/officer/audit/verify` (on-demand `verifyAuditChain()`)
- [x] **Unit test suite verified (2026-12-24):** `npm run typecheck` (0 errors), `npm run design-lint` (128 files, 0 violations), `npm run lint` (0 errors), `npm run test:unit` (**9/9 files, 41/41 tests passed**): `auth-guards` (4), `db-guards` (1), `eligibility-engine` (6), `intelligence-engines` (5), `live-adapters` (4), `match-engine` (7), `mock-drive` (4), `officer-workflow` (1), `proof-engine` (9).
- [x] **E2E specs written** (`4` files under `tests/e2e/`): `phase1`, `phase2`, `phase3`, `officer-smoke`.
- [x] **Reusable UI Components (`src/components/`):** `DeskTray`, `DossierStrip`, `EvidenceSlip`, `LedgerLine`, `ProofTicks`, `RoleSwitcher`, `Scorecard`, `ScrollReveal`, `SeasonStrip`, `SkillRibbon`, `Stamp`, `TerrainMosaic`, `WhyDrawer`, `WorkspaceShell`.
- [x] **Fixtures & Prompts:** `src/fixtures/github/profiles.ts`, `src/fixtures/leetcode/profiles.ts`, `src/prompts/jd-extract.v1.txt`, `src/prompts/resume-extract.v1.txt`.
- [x] **Commit History (oldest → newest):**
  - `b51eceb` — Phase 1 foundation, proof engine, Tradeverse-aligned UI
  - `a12589c` — untrack `tsconfig.tsbuildinfo`
  - `88a7be2` — Phase 2 (Match Layer & 3-Round Mock Drive) + Phase 1 bug fixes
  - `488e14f` — Phase 3 (Officer Workflow, Appeals & Recruiter Flow)
  - `212df24` — Live GitHub/LeetCode/link verification, Phase 3 data-flow fixes, Phase 4 engines & 5 APIs

---

## 5. Honest Senior-Engineer Critique (What Needs Fixing / Hardening)

Before calling Provena "hackathon-final", keep these exact gaps in mind:

1. **AI Extraction & Rubric Scoring (`src/lib/adapters/ai.ts`)** — Even when `AI_MODE=live`, `runAiTask()` currently falls back to `fixtureFn()` (`model: "fixture-fallback"`). Be honest in pitches (*"deterministic, auditable rubric & keyword engine with an LLM adapter boundary"*) — or optionally wire Gemini 2.5 Flash inside `ai.ts` with Zod retry + deterministic fallback.
2. **Mock Drive Round 2 Trusts Client-Reported Pass Counts (`src/app/api/mock-drives/[id]/round/2/route.ts`)** — Browser Web Worker execution is safe from server RCE, but the server only clamps `passedCases`. Fine for a **practice mock** — do NOT let Round 2 scores directly stamp `verified` skill evidence unless you add server-side sandboxed execution.
3. **Hardcoded Signup Defaults (`src/app/api/auth/signup/route.ts`)** — New signups hardcode `cgpa: 7.5`, `gender: "Male"`, `category: "General"`, `batch: 2027`, and `tenantId: SEED_IDS.tenantA`. Collect these on onboarding or let students edit them before final deployment.
4. **Demo Role Switcher & `demoAnswerIndex`** — `auth/switch` and `demoAnswerIndex` are great for demos, **but** any real deployment MUST set `DEMO_MODE=false`, `AI_MODE=live`, and a strong `SESSION_SECRET`.
5. **Silent Error Handling & Missing Link-Check Feedback in `src/app/student/evidence/EvidenceClient.tsx`** *(concrete bug found during handoff audit)*
   - `previewGithub()`, `syncGithub()`, and `syncLeetCode()` only call `setGhPreview/setGhResult/setLcResult` when `res.ok` is true — if the live API returns `400 / 404 / 429 / 502` (invalid URL, profile not found, rate limit, unreachable), the user sees **nothing** instead of an honest error message.
   - `addCertificate()` does not display `data.linkCheck` (`reachable` / `unreachable`, HTTP status, reason) in `certMsg`.
   - Default fallback handles `"rahul-mehta-dev"` / `"rahul_codes"` are fixture-only names and will 404 against real GitHub/LeetCode when `ADAPTER_MODE=live`.
6. **Minor UX Polish on `/styleguide`** — De-emphasize the `UI Kit` (`/styleguide`) link in `src/components/WorkspaceShell.tsx` during a demo pitch so only real product routes stand out.
7. **GitHub Live Verification Caveat (`src/lib/adapters/github.ts`)** — Currently inspects up to 6 non-fork repos for `/languages` + root contents (`package.json` / `requirements.txt`). Without `GITHUB_TOKEN`, hitting 60 req/hr happens fast; with a free token in `.env.local`, limit is 5,000 req/hr. Consider caching or surfacing `rateLimitRemaining` in the UI.
8. **Current Live Status Snapshot (verified 2026-12-24):** `typecheck`, `design-lint` (128 files), `eslint`, and `test:unit` (9/9 files, **41/41 tests**) all **PASS**. Note that `npm run test:leak` (only Phase 3 exists so far), `npm run build`, and `npm run test:e2e` should be re-run after Phase 4 UI changes are complete.

---

## 6. Exact Remaining Plan to Finish Phase 4 `[ ]`

A new agent can pick up **immediately** from these 4 concise steps:

### Step 4A — Wire Remaining Approval Kinds in `decide/route.ts`
Edit [src/app/api/officer/approvals/[id]/decide/route.ts](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/api/officer/approvals/%5Bid%5D/decide/route.ts) to handle the 3 new `approvals.kind` values created by the Phase 4 APIs:
- [ ] **`slot`**: on `approved`/`edited`, insert or update a `driveEvents` row (`startsAt`, `endsAt`, `room`, `status: 'confirmed'`) and update `drives.windowStart`/`windowEnd`.
- [ ] **`fairness`**: record officer acknowledgement note (`decisionNote`) and optionally write an officer `notifications` entry / audit payload referencing `reportId`.
- [ ] **`at_risk`**: on `approved`/`edited`, bulk-update `students.needsSupportFlag = true` for `proposal.studentIds` and insert `notifications` for mentors (`users.role = 'mentor'`).

### Step 4B — Upgrade the 4 Existing Officer Pages (Zero New Bloat Tabs)
- [ ] **`/officer/desk`** ([src/app/officer/desk/page.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/officer/desk/page.tsx))
  - Add SVG **Sigmoid Placement Forecast** chart (powered by `computeSigmoidForecast()` from real `offers`, `applications`, and verified-ready student counts).
  - Add **Industry Watch** bottleneck card (`computeIndustryWatch()` from `roleSkills` vs. `studentSkills`).
  - Add 1-click **Propose At-Risk Support** button calling `POST /api/officer/at-risk/propose`.
- [ ] **`/officer/cohort`** ([src/app/officer/cohort/page.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/officer/cohort/page.tsx))
  - Make `TerrainMosaic` clickable to show that skill's `verified / partial / claimed` counts and pre-fill an intervention workshop.
  - Add **Interventions Tracker** client component wired to `GET / POST / PATCH /api/officer/interventions` showing real `before → after` verified % lift.
- [ ] **`/officer/drives`** ([src/app/officer/drives/page.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/officer/drives/page.tsx) & `DrivesWorkflowClient.tsx`)
  - Embed existing [SeasonStrip.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/components/SeasonStrip.tsx) fed by real `driveEvents` + `detectDriveClashes()` (clashes highlighted in rose).
  - Add **Run Scheduler Agent** button per drive (`POST /api/officer/drives/[driveId]/schedule`).
  - Add per-drive **Fairness Check** (`gender | category | branch` selector → `POST /api/officer/fairness/check` displaying 4/5ths ratio bars & adverse-impact flag badge).
- [ ] **`/officer/audit`** ([src/app/officer/audit/page.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/officer/audit/page.tsx))
  - Add interactive **Verify Hash Chain Now** button (`POST /api/officer/audit/verify`) showing live `verifiedAt` timestamp and actor/purpose filter pills.

### Step 4C — Fix & Surface Live Adapter Feedback in `/student/evidence`
- [ ] Update [src/app/student/evidence/EvidenceClient.tsx](file:///c:/Users/kadam/OneDrive/Pictures/Documents/quasar-1/src/app/student/evidence/EvidenceClient.tsx):
  - Display real API error states (`400` invalid handle/URL, `404` not found, `429` rate limited, `502` unreachable) on `previewGithub()`, `syncGithub()`, and `syncLeetCode()`.
  - Display `rateLimitRemaining` when returned by GitHub sync/preview.
  - Display `data.linkCheck.status`, `httpStatus`, and `reason` after submitting a certificate/project URL.
  - Remove hardcoded `"rahul-mehta-dev"` / `"rahul_codes"` defaults (use empty placeholders showing real URL examples like `https://github.com/octocat` and `https://leetcode.com/u/neal_wu/`).
  - De-emphasize the `/styleguide` ("UI Kit") link in `WorkspaceShell.tsx` so demo navigation stays focused.

### Phase 4 Possibilities & What Is Still Lacking
- **Must definitely implement for a hackathon-winning Phase 4:**
  - Closing the loop on `slot`, `fairness`, and `at_risk` inside the **single** Officer Approval Tray (`decide/route.ts`).
  - Live data-driven charts on `/officer/desk` (Sigmoid forecast reacting to real offers/verified skills, Industry Watch demand-vs-supply bottlenecks).
  - Actionable **Interventions Tracker** (`before → after` verified % lift) tied directly to clickable `TerrainMosaic` skill tiles.
  - Real `SeasonStrip` clash detection + Scheduler Agent + **4/5ths adverse-impact fairness report**.
  - Interactive cryptographic **Verify Hash Chain Now** button on `/officer/audit`.
  - Honest error feedback on `/student/evidence` so a judge typing their own GitHub/LeetCode URL gets real truth (`accessible`, `not_found`, `rate_limited`, `unreachable`).
- **Currently lacking (worth noting for Phase 4/5):**
  - No `before` / `after` visual snapshot of cohort readiness stored over time (only live point-in-time + intervention `before`/`after` JSON).
  - No mentor-facing dedicated `/mentor` view to act on `at_risk` notifications & pending `mentor` attestations (currently routed through `/student/evidence#mentor` or officer role).
  - `POST /api/officer/fairness/check` currently evaluates `approved` `eligibilityDecisions`; extending it to also check `applications.stage === 'shortlisted'` and `'offered'` would give full-funnel fairness coverage.
  - `SeasonStrip` and `TerrainMosaic` SVGs should be verified at `390px` mobile width for horizontal scroll/legibility.

### Step 4D — Verification, Cross-Tenant Leak Suite & Phase 4 E2E
- [ ] Add `tests/unit/phase4-workflow.test.ts` testing `slot`, `fairness`, and `at_risk` tray flows, intervention `before → after` deltas, and `verifyAuditChain().intact === true`.
- [ ] Add `tests/leak/phase4-rls.test.ts` verifying Tenant B reads `0` rows from Tenant A across `driveEvents`, `fairnessReports`, `interventions`, `offers`, `mockDrives`, `roadmaps`, and `auditLog`.
- [ ] Add `tests/e2e/phase4.spec.ts` walking Officer through `/officer/desk` → `/officer/cohort` (click mosaic + create intervention) → `/officer/drives` (`SeasonStrip` + Scheduler Agent + Fairness Check) → `/officer/tray` (approve proposals) → `/officer/audit` (click **Verify Hash Chain Now**), checking zero console/HTTP errors and zero horizontal overflow at `390px`, `768px`, and `1440px`.
- [ ] Run final acceptance gate: `typecheck` → `design-lint` → `lint` → `test:unit` → `test:leak` → clean `build` → clean `seed` → `test:e2e`.

---

## 7. Optional Future Scope (Phase 5 — Post-Hackathon / Tier 3)
- [ ] Optional live LLM provider inside `src/lib/adapters/ai.ts` (Gemini 2.5 Flash with Zod retry + deterministic fallback)
- [ ] Server-side sandboxed grading for Mock Drive Round 2 (only if promoting coding scores to `verified` evidence)
- [ ] NAAC/NIRF export (CSV/Excel via `exceljs` or PDF via `@react-pdf/renderer`, both already installed in `package.json`)
- [ ] Open Badges 3.0 verifiable credential export for Verified skills
- [ ] University hierarchy rollup view (`university_admin` across Tenant A & Tenant B) and Retention/Breach governance page
- [ ] Real onboarding form for `cgpa`, `branch`, `batch`, `dob` on `/signup`
