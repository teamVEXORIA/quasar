import { expect, test } from "@playwright/test";

test.describe("Phase 3: Full 3-Role Marketplace Loop (Student <-> Officer <-> Recruiter)", () => {
  test("Student appeals, Officer approves, Recruiter searches (privacy enforced), proposes shortlist, Officer releases", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("/api/student/appeals")) {
        errors.push(`HTTP ${res.status()} ${res.url()}`);
      }
    });

    // 1. Student (Rahul Mehta) files an appeal on Infosys drive
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByRole("button", { name: /Enter as Rahul Mehta/i }).click();
    await page.waitForURL("**/student/today");

    await page.goto("/student/companies");
    await page.getByRole("link", { name: /Open gap analysis/i }).first().click();
    await page.waitForURL("**/student/companies/**");

    const appealBtn = page.getByRole("button", { name: /File eligibility appeal/i });
    if (await appealBtn.isVisible()) {
      await appealBtn.click();
      await page
        .getByPlaceholder(/Share updated backlog clearance/i)
        .fill("Cleared my single backlog in supplementary exams; transcript attached with mentor.");
      await page.getByRole("button", { name: /Submit appeal to officer/i }).click();
      await expect(page.getByText(/Appeal pending/i)).toBeVisible();
    }

    // 2. Recruiter (Ananya Nair) selects a hiring role — Rahul (unconsented) MUST NOT appear
    await page.goto("/login");
    await page.getByRole("button", { name: /Ananya Nair/i }).click();
    await page.waitForURL("**/recruiter/search");
    await expect(page.getByRole("heading", { name: "Candidate search" })).toBeVisible();
    await page.getByLabel("Select hiring role").selectOption({ index: 1 });
    await expect(page.getByText(/Automated hiring funnel/i)).toBeVisible();
    await expect(page.getByText("Rahul Mehta")).toHaveCount(0);

    // Check Requirement page renders
    await page.goto("/recruiter/requirement");
    await expect(page.getByRole("heading", { name: "Role Requirements" })).toBeVisible();

    // Return to Search, pick role, select first consented candidate, propose shortlist
    await page.goto("/recruiter/search");
    await page.getByLabel("Select hiring role").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Select" }).first().click();
    await page.getByRole("button", { name: /Propose shortlist \(1\)/i }).click();
    await expect(page.getByText(/Shortlist proposal/i)).toBeVisible();

    // Shortlist page shows awaiting officer release
    await page.goto("/recruiter/shortlist");
    await expect(page.getByText(/Awaiting Officer Release/i)).toBeVisible();

    // 3. Officer (Dr. Kavita Deshmukh) approves pending tray items
    await page.goto("/login");
    await page.getByRole("button", { name: /Dr\. Kavita Deshmukh/i }).click();
    await page.waitForURL("**/officer/desk");
    await page.goto("/officer/tray");
    const approveBtn = page.getByRole("button", { name: /Approve \[A\]/i });
    while (await approveBtn.isVisible()) {
      await approveBtn.click();
      await expect(page.getByText(/Recorded approved/i)).toBeVisible();
    }

    // 4. Recruiter verifies candidate moved to Released Shortlist & Offers renders
    await page.goto("/login");
    await page.getByRole("button", { name: /Ananya Nair/i }).click();
    await page.waitForURL("**/recruiter/search");
    await page.goto("/recruiter/shortlist");
    await expect(page.getByText(/Released Shortlist/i)).toBeVisible();

    await page.goto("/recruiter/offers");
    await expect(page.getByRole("heading", { name: "Offers" })).toBeVisible();

    // 390px overflow check on Recruiter Search
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/recruiter/search");
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow390).toBe(false);

    expect(errors).toEqual([]);
  });
});
