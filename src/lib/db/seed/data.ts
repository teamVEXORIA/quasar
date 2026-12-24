import crypto from "node:crypto";
import { count } from "drizzle-orm";
import { getSystemDb } from "@/lib/db/client";
import {
  companies,
  consents,
  driveEvents,
  drives,
  eligibilityDecisions,
  evidence,
  notifications,
  questionBank,
  recruiterAccess,
  roleSkills,
  roles,
  ruleSets,
  skillAdjacency,
  skills,
  students,
  tenants,
  users,
} from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/session";
import { BRAND } from "@/lib/config/brand";
import { SKILL_ADJACENCY, SKILL_TAXONOMY } from "@/lib/proof/taxonomy";
import { syncGitHubProfile } from "@/lib/adapters/github";
import { syncLeetCodeProfile } from "@/lib/adapters/leetcode";
import { recomputeSkillState } from "@/lib/proof/recompute";
import { getSeedQuestionsForAllTestableSkills } from "./questions";

// Deterministic UUIDs for repeatable demo links
export const SEED_IDS = {
  universityId: "10000000-0000-4000-8000-000000000001",
  tenantA: "20000000-0000-4000-8000-000000000001",
  tenantB: "20000000-0000-4000-8000-000000000002",
  users: {
    uniAdmin: "30000000-0000-4000-8000-000000000001",
    collegeAdminA: "30000000-0000-4000-8000-000000000002",
    collegeAdminB: "30000000-0000-4000-8000-000000000003",
    officerA1: "30000000-0000-4000-8000-000000000004",
    officerA2: "30000000-0000-4000-8000-000000000005",
    mentorA1: "30000000-0000-4000-8000-000000000006",
    recruiterA1: "30000000-0000-4000-8000-000000000007",
    rahulUser: "30000000-0000-4000-8000-000000000010",
  },
  rahulStudent: "40000000-0000-4000-8000-000000000010",
} as const;

const NAMED_STUDENTS = [
  { name: "Rahul Mehta", email: "rahul.mehta@hit.edu.in", roll: "HIT23CS010", branch: "CSE", cgpa: 7.4, backlogs: 1, gender: "Male", category: "General", tier: "Tier-2", gh: "rahul-mehta-dev", lc: "rahul_codes", share: false },
  { name: "Ananya Joshi", email: "ananya.joshi@hit.edu.in", roll: "HIT23CS011", branch: "CSE", cgpa: 8.7, backlogs: 0, gender: "Female", category: "General", tier: "Tier-2", gh: "ananya-web-craft", lc: "ananya_js", share: true },
  { name: "Priya Nair", email: "priya.nair@hit.edu.in", roll: "HIT23IT012", branch: "IT", cgpa: 9.1, backlogs: 0, gender: "Female", category: "OBC", tier: "Tier-2", gh: "priya-systems", lc: "priya_sys", share: true },
  { name: "Rohan Kulkarni", email: "rohan.kulkarni@hit.edu.in", roll: "HIT23CS013", branch: "CSE", cgpa: 8.2, backlogs: 0, gender: "Male", category: "General", tier: "Tier-2", gh: "rohan-ml-lab", lc: "rohan_ml", share: true },
  { name: "Kabir Verma", email: "kabir.verma@hit.edu.in", roll: "HIT23EC014", branch: "ECE", cgpa: 6.4, backlogs: 2, gender: "Male", category: "SC", tier: "Tier-2", gh: "kabir-sparse", lc: "kabir_v", share: true },
  { name: "Sneha Deshpande", email: "sneha.deshpande@hit.edu.in", roll: "HIT23IT015", branch: "IT", cgpa: 8.4, backlogs: 0, gender: "Female", category: "General", tier: "Tier-2", gh: "ananya-web-craft", lc: "ananya_js", share: true },
  { name: "Vikram Patil", email: "vikram.patil@hit.edu.in", roll: "HIT23CS016", branch: "CSE", cgpa: 7.9, backlogs: 0, gender: "Male", category: "OBC", tier: "Tier-2", gh: "rahul-mehta-dev", lc: "rahul_codes", share: true },
  { name: "Meera Iyer", email: "meera.iyer@hit.edu.in", roll: "HIT23CS017", branch: "CSE", cgpa: 8.9, backlogs: 0, gender: "Female", category: "General", tier: "Tier-2", gh: "priya-systems", lc: "priya_sys", share: true },
  { name: "Arjun Sawant", email: "arjun.sawant@hit.edu.in", roll: "HIT23EC018", branch: "ECE", cgpa: 7.2, backlogs: 0, gender: "Male", category: "General", tier: "Tier-2", gh: "rohan-ml-lab", lc: "rohan_ml", share: true },
  { name: "Divya Menon", email: "divya.menon@hit.edu.in", roll: "HIT23IT019", branch: "IT", cgpa: 8.0, backlogs: 0, gender: "Female", category: "General", tier: "Tier-2", gh: "ananya-web-craft", lc: "ananya_js", share: true },
  { name: "Siddharth Rao", email: "siddharth.rao@hit.edu.in", roll: "HIT23ME020", branch: "Mechanical", cgpa: 7.1, backlogs: 0, gender: "Male", category: "EWS", tier: "Tier-2", gh: "kabir-sparse", lc: "kabir_v", share: true },
  { name: "Tanvi Sharma", email: "tanvi.sharma@hit.edu.in", roll: "HIT23CS021", branch: "CSE", cgpa: 8.5, backlogs: 0, gender: "Female", category: "General", tier: "Tier-2", gh: "priya-systems", lc: "priya_sys", share: true },
];

const FIRST_NAMES = ["Aarav", "Ishaan", "Neha", "Pooja", "Aditya", "Riya", "Karan", "Nikhil", "Shruti", "Pranav", "Sakshi", "Omkar"];
const LAST_NAMES = ["Kulkarni", "Joshi", "Sharma", "Patel", "Nair", "Deshmukh", "Reddy", "Iyer", "Chavan", "Gupta", "Bhat", "Shetty"];
const BRANCHES = ["CSE", "IT", "ECE", "Mechanical"];
const GENDERS = ["Male", "Female"];
const CATEGORIES = ["General", "OBC", "SC", "ST", "EWS"];

export async function runSeed(force = false): Promise<{ seeded: boolean; message: string }> {
  const db = await getSystemDb();
  const [{ value: existingTenants }] = await db.select({ value: count() }).from(tenants);

  if (existingTenants > 0 && !force) {
    return { seeded: false, message: "Database already seeded." };
  }

  const demoPasswordHash = hashPassword("provena-demo");
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
  const daysFromNow = (d: number) => new Date(now.getTime() + d * 86400000);

  // 1. Tenants (1 University, 2 Colleges)
  await db
    .insert(tenants)
    .values([
      {
        id: SEED_IDS.tenantA,
        name: "Harbour Institute of Technology, Mumbai",
        shortCode: "HITM",
        city: "Mumbai",
        universityId: SEED_IDS.universityId,
        config: {
          siloedStorage: false,
          retentionGithubDays: 90,
          validityDaysDefault: 365,
        },
      },
      {
        id: SEED_IDS.tenantB,
        name: "Deccan College of Engineering, Pune",
        shortCode: "DCEP",
        city: "Pune",
        universityId: SEED_IDS.universityId,
        config: {
          siloedStorage: true,
          storageBucketPrefix: "silo-dcep/",
          retentionGithubDays: 90,
          validityDaysDefault: 365,
        },
      },
    ])
    .onConflictDoNothing();

  // 2. Global Skill Taxonomy (55 skills) + Adjacency
  for (const sk of SKILL_TAXONOMY) {
    await db
      .insert(skills)
      .values({
        id: sk.id,
        name: sk.name,
        group: sk.group,
        kind: sk.kind,
        validityDays: sk.validityDays,
        aliases: sk.aliases,
        taxonomy: sk.mappedAliases,
      })
      .onConflictDoNothing();
  }

  const [{ value: existingAdj }] = await db.select({ value: count() }).from(skillAdjacency);
  if (existingAdj === 0) {
    for (const edge of SKILL_ADJACENCY) {
      await db.insert(skillAdjacency).values({
        id: crypto.randomUUID(),
        skillId: edge.skillId,
        impliesSkillId: edge.impliesSkillId,
        reason: edge.reason,
      });
    }
  }

  // 3. Question Banks for all testable skills
  const [{ value: existingQs }] = await db.select({ value: count() }).from(questionBank);
  if (existingQs === 0) {
    const allQs = getSeedQuestionsForAllTestableSkills();
    for (const tenantId of [SEED_IDS.tenantA, SEED_IDS.tenantB]) {
      const rows = allQs.map((q) => ({
        id: crypto.randomUUID(),
        tenantId,
        skillId: q.skillId,
        topic: q.topic,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
        answerIndex: q.answerIndex,
        explanation: q.explanation,
        retired: false,
      }));
      // Insert in chunks
      for (let i = 0; i < rows.length; i += 100) {
        await db.insert(questionBank).values(rows.slice(i, i + 100));
      }
    }
  }

  // 4. Staff & Recruiter Users
  await db
    .insert(users)
    .values([
      {
        id: SEED_IDS.users.uniAdmin,
        tenantId: SEED_IDS.tenantA,
        role: "university_admin",
        name: "Dr. Suresh Gokhale",
        email: "suresh.gokhale@witu.edu.in",
        passwordHash: demoPasswordHash,
        department: "University Governance",
      },
      {
        id: SEED_IDS.users.collegeAdminA,
        tenantId: SEED_IDS.tenantA,
        role: "college_admin",
        name: "Dr. Madhuri Phadke",
        email: "principal@hit.edu.in",
        passwordHash: demoPasswordHash,
        department: "Administration",
      },
      {
        id: SEED_IDS.users.collegeAdminB,
        tenantId: SEED_IDS.tenantB,
        role: "college_admin",
        name: "Prof. Milind Oak",
        email: "principal@dcep.edu.in",
        passwordHash: demoPasswordHash,
        department: "Administration",
      },
      {
        id: SEED_IDS.users.officerA1,
        tenantId: SEED_IDS.tenantA,
        role: "officer",
        name: "Dr. Kavita Deshmukh",
        email: "kavita.deshmukh@hit.edu.in",
        passwordHash: demoPasswordHash,
        department: "Training and Placement",
      },
      {
        id: SEED_IDS.users.officerA2,
        tenantId: SEED_IDS.tenantA,
        role: "officer",
        name: "Rajesh Sawant",
        email: "rajesh.sawant@hit.edu.in",
        passwordHash: demoPasswordHash,
        department: "Training and Placement",
      },
      {
        id: SEED_IDS.users.mentorA1,
        tenantId: SEED_IDS.tenantA,
        role: "mentor",
        name: "Prof. Arvind Kulkarni",
        email: "arvind.kulkarni@hit.edu.in",
        passwordHash: demoPasswordHash,
        department: "CSE",
      },
      {
        id: SEED_IDS.users.recruiterA1,
        tenantId: SEED_IDS.tenantA,
        role: "recruiter",
        name: "Ananya Nair",
        email: "ananya.nair@infosys.example",
        passwordHash: demoPasswordHash,
        department: "Campus Hiring",
      },
    ])
    .onConflictDoNothing();

  // 5. Named Students + Cohort (120 in Tenant A, 30 in Tenant B)
  const seededStudents: Array<{ studentId: string; userId: string; gh: string; lc: string; isRahul: boolean; branch: string; cgpa: number; backlogs: number }> = [];

  for (let i = 0; i < NAMED_STUDENTS.length; i++) {
    const st = NAMED_STUDENTS[i];
    const isRahul = i === 0;
    const userId = isRahul ? SEED_IDS.users.rahulUser : crypto.randomUUID();
    const studentId = isRahul ? SEED_IDS.rahulStudent : crypto.randomUUID();

    await db
      .insert(users)
      .values({
        id: userId,
        tenantId: SEED_IDS.tenantA,
        role: "student",
        name: st.name,
        email: st.email,
        passwordHash: demoPasswordHash,
        department: st.branch,
      })
      .onConflictDoNothing();

    await db
      .insert(students)
      .values({
        id: studentId,
        tenantId: SEED_IDS.tenantA,
        userId,
        rollNo: st.roll,
        branch: st.branch,
        batch: 2027,
        cgpa: st.cgpa,
        activeBacklogs: st.backlogs,
        gender: st.gender,
        category: st.category,
        collegeTier: st.tier,
        targetRole: "Backend Developer",
        shareWithRecruiters: st.share,
        githubUsername: st.gh,
        leetcodeUsername: st.lc,
      })
      .onConflictDoNothing();

    const consentPurposes = ["profile_building", "github_reading", "leetcode_reading", "mock_analytics"];
    if (st.share) consentPurposes.push("recruiter_sharing");
    for (const purpose of consentPurposes) {
      await db.insert(consents).values({
        id: crypto.randomUUID(),
        tenantId: SEED_IDS.tenantA,
        studentId,
        purpose,
        grantedAt: daysAgo(30),
        revokedAt: null,
        noticeVersion: BRAND.noticeVersion,
      });
    }

    seededStudents.push({
      studentId,
      userId,
      gh: st.gh,
      lc: st.lc,
      isRahul,
      branch: st.branch,
      cgpa: st.cgpa,
      backlogs: st.backlogs,
    });
  }

  // Remaining 108 students in Tenant A
  for (let i = NAMED_STUDENTS.length; i < 120; i++) {
    const fname = FIRST_NAMES[i % FIRST_NAMES.length];
    const lname = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const branch = BRANCHES[i % BRANCHES.length];
    const userId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const cgpa = Number((5.8 + ((i * 17) % 38) / 10).toFixed(1));
    const backlogs = i % 7 === 0 ? 1 : 0;

    await db.insert(users).values({
      id: userId,
      tenantId: SEED_IDS.tenantA,
      role: "student",
      name: `${fname} ${lname}`,
      email: `student.${i + 1}@hit.edu.in`,
      passwordHash: demoPasswordHash,
      department: branch,
    });

    await db.insert(students).values({
      id: studentId,
      tenantId: SEED_IDS.tenantA,
      userId,
      rollNo: `HIT23${branch.slice(0, 2).toUpperCase()}${String(i + 1).padStart(3, "0")}`,
      branch,
      batch: i % 4 === 0 ? 2026 : 2027,
      cgpa,
      activeBacklogs: backlogs,
      gender: GENDERS[i % 2],
      category: CATEGORIES[i % CATEGORIES.length],
      collegeTier: "Tier-2",
      targetRole: i % 3 === 0 ? "Frontend Developer" : "Backend Developer",
      shareWithRecruiters: i % 2 === 0,
      githubUsername: i % 3 === 0 ? "ananya-web-craft" : "rahul-mehta-dev",
      leetcodeUsername: i % 3 === 0 ? "ananya_js" : "rahul_codes",
    });

    // Give cohort sample verified skills (Python for many, SQL sparse for CSE alert)
    const sampleSkills = i % 5 === 0 ? ["python", "sql", "git"] : ["python", "git"];
    for (const skId of sampleSkills) {
      await db.insert(evidence).values({
        id: crypto.randomUUID(),
        tenantId: SEED_IDS.tenantA,
        studentId,
        skillId: skId,
        type: "github",
        sourceUrl: "https://github.com/sample",
        capturedAt: daysAgo(15),
        strength: "strong",
        baseConfidence: 0.74,
        summary: { repoCount: 4, latestCommitDays: 15 },
      });
      await recomputeSkillState({
        tx: db,
        tenantId: SEED_IDS.tenantA,
        studentId,
        skillId: skId,
        actorType: "system",
        actorId: "seed",
      });
    }
  }

  // 30 students in Tenant B (isolated college)
  for (let i = 0; i < 30; i++) {
    const fname = FIRST_NAMES[(i + 4) % FIRST_NAMES.length];
    const lname = LAST_NAMES[(i + 5) % LAST_NAMES.length];
    const branch = BRANCHES[i % BRANCHES.length];
    const userId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    await db.insert(users).values({
      id: userId,
      tenantId: SEED_IDS.tenantB,
      role: "student",
      name: `${fname} ${lname}`,
      email: `dcep.student.${i + 1}@dcep.edu.in`,
      passwordHash: demoPasswordHash,
      department: branch,
    });
    await db.insert(students).values({
      id: studentId,
      tenantId: SEED_IDS.tenantB,
      userId,
      rollNo: `DCEP23${branch.slice(0, 2).toUpperCase()}${String(i + 1).padStart(3, "0")}`,
      branch,
      batch: 2027,
      cgpa: Number((6.5 + (i % 30) / 10).toFixed(1)),
      activeBacklogs: 0,
      gender: GENDERS[i % 2],
      category: CATEGORIES[i % CATEGORIES.length],
      collegeTier: "Tier-2",
      targetRole: "Software Engineer",
      shareWithRecruiters: true,
    });
  }

  // 6. Hydrate Named Students' GitHub + LeetCode + Rahul's specific demo story!
  for (const st of seededStudents) {
    const ghRes = await syncGitHubProfile(st.gh, "fixture");
    const lcRes = await syncLeetCodeProfile(st.lc, "fixture");
    const touchedSkills = new Set<string>();

    for (const sig of ghRes.signals) {
      // For Rahul, keep python Verified, javascript Evidence-linked, and ensure sql/docker/dbms stay Claimed
      if (st.isRahul && !["python", "javascript", "git", "rest-apis", "pandas"].includes(sig.skillId)) {
        continue;
      }
      await db.insert(evidence).values({
        id: crypto.randomUUID(),
        tenantId: SEED_IDS.tenantA,
        studentId: st.studentId,
        skillId: sig.skillId,
        type: "github",
        sourceUrl: sig.sourceUrl,
        capturedAt: daysAgo(sig.latestCommitDays),
        strength: sig.strength,
        baseConfidence: sig.baseConfidence,
        summary: sig.summary,
      });
      touchedSkills.add(sig.skillId);
    }

    for (const sig of lcRes.signals) {
      await db.insert(evidence).values({
        id: crypto.randomUUID(),
        tenantId: SEED_IDS.tenantA,
        studentId: st.studentId,
        skillId: sig.skillId,
        type: "leetcode",
        sourceUrl: `https://leetcode.com/u/${st.lc}/`,
        capturedAt: daysAgo(4),
        strength: sig.strength,
        baseConfidence: sig.baseConfidence,
        summary: sig.summary,
      });
      touchedSkills.add(sig.skillId);
    }

    // Rahul's extra story items (Part 13.1):
    // - Python certificate without link (weak 0.20)
    // - Resume claims: 14 skills including SQL, Docker, DBMS as Claimed (no evidence)
    if (st.isRahul) {
      await db.insert(evidence).values({
        id: crypto.randomUUID(),
        tenantId: SEED_IDS.tenantA,
        studentId: st.studentId,
        skillId: "python",
        type: "certificate",
        sourceUrl: null,
        capturedAt: daysAgo(25),
        strength: "weak",
        baseConfidence: 0.20,
        summary: { title: "Python Campus Bootcamp", issuer: "HIT Coding Club" },
      });
      touchedSkills.add("python");

      // Also give Rahul JavaScript partial evidence (0.42 -> Evidence-linked)
      // Check if JS was weak/below 0.70 from GitHub; if above, keep realistic
      const claimedFromResume = [
        "sql",
        "docker",
        "dbms",
        "react",
        "nodejs",
        "operating-systems",
        "computer-networks",
        "oop",
      ];
      for (const claimId of claimedFromResume) {
        touchedSkills.add(claimId);
      }
    } else {
      // Give Ananya/Priya verified SQL & Docker for Recruiter Search demo!
      if (st.gh === "ananya-web-craft" || st.gh === "priya-systems") {
        for (const extraSkill of ["sql", "docker", "python"]) {
          await db.insert(evidence).values({
            id: crypto.randomUUID(),
            tenantId: SEED_IDS.tenantA,
            studentId: st.studentId,
            skillId: extraSkill,
            type: extraSkill === "sql" ? "assessment" : "github",
            sourceUrl: extraSkill === "sql" ? null : `https://github.com/${st.gh}`,
            capturedAt: daysAgo(12),
            strength: "strong",
            baseConfidence: extraSkill === "sql" ? 0.75 : 0.74,
            summary: extraSkill === "sql" ? { scorePercent: 84, skillName: "SQL" } : { repoCount: 4, latestCommitDays: 12 },
          });
          touchedSkills.add(extraSkill);
        }
      }
    }

    for (const skId of touchedSkills) {
      await recomputeSkillState({
        tx: db,
        tenantId: SEED_IDS.tenantA,
        studentId: st.studentId,
        skillId: skId,
        actorType: "agent",
        actorId: "ingestion-agent",
        source: "seed",
      });
    }
  }

  // 7. Seed Upcoming Companies, Roles & Drives (so Student Today & Phase 2/3 connect seamlessly)
  const infosysId = crypto.randomUUID();
  const infosysRoleId = crypto.randomUUID();
  const infosysDriveId = crypto.randomUUID();
  const tcsId = crypto.randomUUID();
  const tcsRoleId = crypto.randomUUID();
  const tcsDriveId = crypto.randomUUID();
  const razorpayId = crypto.randomUUID();
  const razorpayRoleId = crypto.randomUUID();
  const razorpayDriveId = crypto.randomUUID();

  await db.insert(companies).values([
    {
      id: infosysId,
      tenantId: SEED_IDS.tenantA,
      name: "Infosys Technologies",
      contactName: "Ananya Nair",
      contactEmail: "ananya.nair@infosys.example",
      notes: "Annual Systems Engineer campus drive.",
    },
    {
      id: tcsId,
      tenantId: SEED_IDS.tenantA,
      name: "TCS Digital",
      contactName: "Vikramaditya Sen",
      contactEmail: "campus.west@tcs.example",
      notes: "Digital cadre full-stack & backend hiring.",
    },
    {
      id: razorpayId,
      tenantId: SEED_IDS.tenantA,
      name: "Razorpay",
      contactName: "Shreya Bose",
      contactEmail: "university@razorpay.example",
      notes: "Backend & distributed payments engineering.",
    },
  ]);

  await db.insert(roles).values([
    {
      id: infosysRoleId,
      tenantId: SEED_IDS.tenantA,
      companyId: infosysId,
      title: "Systems Engineer",
      jdText: "Looking for Systems Engineers strong in Python, Data Structures, Algorithms, SQL, DBMS, Git, REST APIs, Problem Solving, Docker, Operating Systems, and Communication.",
      packageRange: "6.5 - 9.5 LPA",
      minCgpa: 6.5,
      maxBacklogs: 0,
      reviewed: true,
    },
    {
      id: tcsRoleId,
      tenantId: SEED_IDS.tenantA,
      companyId: tcsId,
      title: "Software Engineer (Digital)",
      jdText: "Hiring engineers with verified Java or Python, SQL, REST APIs, React, Git, and Computer Networks.",
      packageRange: "7.0 - 9.0 LPA",
      minCgpa: 7.0,
      maxBacklogs: 0,
      reviewed: true,
    },
    {
      id: razorpayRoleId,
      tenantId: SEED_IDS.tenantA,
      companyId: razorpayId,
      title: "Backend Engineer",
      jdText: "Backend role requiring Go or Python, PostgreSQL, SQL, Docker, Redis, System Design basics, and Data Structures.",
      packageRange: "16 - 22 LPA",
      minCgpa: 7.5,
      maxBacklogs: 0,
      reviewed: true,
    },
  ]);

  // 11 skills for Infosys so Rahul matches 7 of 11 needs!
  const infosysSkills: Array<{ id: string; imp: "must" | "should" | "nice" }> = [
    { id: "python", imp: "must" },
    { id: "data-structures", imp: "must" },
    { id: "algorithms", imp: "must" },
    { id: "git", imp: "must" },
    { id: "problem-solving", imp: "should" },
    { id: "javascript", imp: "nice" },
    { id: "rest-apis", imp: "should" },
    { id: "sql", imp: "must" },
    { id: "docker", imp: "should" },
    { id: "dbms", imp: "should" },
    { id: "communication", imp: "nice" },
  ];
  for (const sk of infosysSkills) {
    await db.insert(roleSkills).values({
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      roleId: infosysRoleId,
      skillId: sk.id,
      importance: sk.imp,
      level: "working",
    });
  }

  for (const sk of [
    { id: "python", imp: "must" },
    { id: "sql", imp: "must" },
    { id: "react", imp: "should" },
    { id: "rest-apis", imp: "should" },
    { id: "computer-networks", imp: "nice" },
  ]) {
    await db.insert(roleSkills).values({
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      roleId: tcsRoleId,
      skillId: sk.id,
      importance: sk.imp,
      level: "working",
    });
  }

  for (const sk of [
    { id: "python", imp: "must" },
    { id: "postgresql", imp: "must" },
    { id: "sql", imp: "must" },
    { id: "docker", imp: "must" },
    { id: "system-design", imp: "should" },
    { id: "data-structures", imp: "must" },
  ]) {
    await db.insert(roleSkills).values({
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      roleId: razorpayRoleId,
      skillId: sk.id,
      importance: sk.imp,
      level: "strong",
    });
  }

  const infosysRuleId = crypto.randomUUID();
  const tcsRuleId = crypto.randomUUID();
  const razorpayRuleId = crypto.randomUUID();

  await db.insert(ruleSets).values([
    {
      id: infosysRuleId,
      tenantId: SEED_IDS.tenantA,
      driveId: infosysDriveId,
      name: "Infosys - Systems Engineer",
      version: 3,
      sentence: "Students with CGPA at least 6.5, and active backlogs at most 0, and branch is one of CSE, IT, ECE.",
      definition: {
        version: 3,
        name: "Infosys - Systems Engineer",
        all: [
          { fact: "cgpa", op: ">=", value: 6.5 },
          { fact: "active_backlogs", op: "<=", value: 0 },
          { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
        ],
      },
      createdBy: SEED_IDS.users.officerA1,
    },
    {
      id: tcsRuleId,
      tenantId: SEED_IDS.tenantA,
      driveId: tcsDriveId,
      name: "TCS Digital - Software Engineer",
      version: 1,
      sentence: "Students with CGPA at least 7.0, and active backlogs at most 0, and branch is one of CSE, IT, ECE.",
      definition: {
        version: 1,
        name: "TCS Digital - Software Engineer",
        all: [
          { fact: "cgpa", op: ">=", value: 7.0 },
          { fact: "active_backlogs", op: "<=", value: 0 },
          { fact: "branch", op: "in", value: ["CSE", "IT", "ECE"] },
        ],
      },
      createdBy: SEED_IDS.users.officerA1,
    },
    {
      id: razorpayRuleId,
      tenantId: SEED_IDS.tenantA,
      driveId: razorpayDriveId,
      name: "Razorpay - Backend Engineer",
      version: 1,
      sentence: "Students with CGPA at least 7.5, and active backlogs at most 0, and branch is one of CSE, IT.",
      definition: {
        version: 1,
        name: "Razorpay - Backend Engineer",
        all: [
          { fact: "cgpa", op: ">=", value: 7.5 },
          { fact: "active_backlogs", op: "<=", value: 0 },
          { fact: "branch", op: "in", value: ["CSE", "IT"] },
        ],
      },
      createdBy: SEED_IDS.users.officerA1,
    },
  ]);

  await db.insert(drives).values([
    {
      id: infosysDriveId,
      tenantId: SEED_IDS.tenantA,
      companyId: infosysId,
      roleId: infosysRoleId,
      stage: "Eligible list approved",
      windowStart: daysFromNow(8),
      windowEnd: daysFromNow(9),
      ruleSetId: infosysRuleId,
      mode: "On-campus",
    },
    {
      id: tcsDriveId,
      tenantId: SEED_IDS.tenantA,
      companyId: tcsId,
      roleId: tcsRoleId,
      stage: "JD received",
      windowStart: daysFromNow(13),
      windowEnd: daysFromNow(14),
      ruleSetId: tcsRuleId,
      mode: "On-campus",
    },
    {
      id: razorpayDriveId,
      tenantId: SEED_IDS.tenantA,
      companyId: razorpayId,
      roleId: razorpayRoleId,
      stage: "Accepted",
      windowStart: daysFromNow(17),
      windowEnd: daysFromNow(18),
      ruleSetId: razorpayRuleId,
      mode: "Hybrid",
    },
  ]);

  await db.insert(driveEvents).values([
    {
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      driveId: infosysDriveId,
      kind: "visit",
      title: "Infosys Technologies — Systems Engineer Drive",
      startsAt: daysFromNow(8),
      endsAt: daysFromNow(8),
      room: "Auditorium 1",
      status: "confirmed",
    },
    {
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      driveId: tcsDriveId,
      kind: "test",
      title: "TCS Digital — Online Technical Test",
      startsAt: daysFromNow(13),
      endsAt: daysFromNow(13),
      room: "Lab 2",
      status: "confirmed",
    },
    {
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      driveId: razorpayDriveId,
      kind: "visit",
      title: "Razorpay — Backend Engineering Drive",
      startsAt: daysFromNow(17),
      endsAt: daysFromNow(17),
      room: "Placement Hall A",
      status: "confirmed",
    },
  ]);

  // Seed Rahul's eligibility decisions so My Drives works out of the box
  await db.insert(eligibilityDecisions).values([
    {
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      driveId: infosysDriveId,
      studentId: SEED_IDS.rahulStudent,
      ruleSetId: infosysRuleId,
      ruleVersion: 3,
      eligible: false,
      passed: ["CGPA is 7.4 (at least 6.5)", "Branch is CSE (in CSE, IT, ECE)"],
      failed: ["Active backlogs must be 0 and you have 1."],
      inputs: { cgpa: 7.4, active_backlogs: 1, branch: "CSE" },
      status: "approved",
      decidedBy: SEED_IDS.users.officerA1,
    },
    {
      id: crypto.randomUUID(),
      tenantId: SEED_IDS.tenantA,
      driveId: tcsDriveId,
      studentId: SEED_IDS.rahulStudent,
      ruleSetId: tcsRuleId,
      ruleVersion: 1,
      eligible: false,
      passed: ["CGPA is 7.4 (at least 7.0)", "Branch is CSE"],
      failed: ["Active backlogs must be 0 and you have 1."],
      inputs: { cgpa: 7.4, active_backlogs: 1, branch: "CSE" },
      status: "approved",
      decidedBy: SEED_IDS.users.officerA1,
    },
  ]);

  await db.insert(recruiterAccess).values({
    id: crypto.randomUUID(),
    tenantId: SEED_IDS.tenantA,
    userId: SEED_IDS.users.recruiterA1,
    companyId: infosysId,
    status: "Approved",
    allowedDriveIds: [infosysDriveId],
  });

  await db.insert(notifications).values({
    id: crypto.randomUUID(),
    tenantId: SEED_IDS.tenantA,
    userId: SEED_IDS.users.rahulUser,
    text: "SQL is still Claimed on your profile. Take the 10-question test to verify it before Infosys.",
    link: "/student/tests/sql",
  });

  return { seeded: true, message: "Seeded Provena demo universe (150 students, 55 skills, 3 companies)." };
}

const globalForSeed = globalThis as unknown as {
  __provenaSeeded?: boolean;
  __provenaSeedPromise?: Promise<void>;
};

export async function ensureSeeded(): Promise<void> {
  if (globalForSeed.__provenaSeeded) return;
  if (!globalForSeed.__provenaSeedPromise) {
    globalForSeed.__provenaSeedPromise = runSeed(false)
      .then(() => {
        globalForSeed.__provenaSeeded = true;
      })
      .finally(() => {
        globalForSeed.__provenaSeedPromise = undefined;
      });
  }
  await globalForSeed.__provenaSeedPromise;
}
