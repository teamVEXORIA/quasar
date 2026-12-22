import { expect, test } from "@playwright/test";

test.describe("Phase 2: Match Layer & 3-Round Mock Drive", () => {
  test("Companies best-fit, JD analyzer, Gap Analysis, Roadmap, and 3-Round Mock Drive to Scorecard", async ({
    page,
  }) => {
    page.on("response", async (res) => {
      if (res.status() >= 400) {
        const body = await res.text().catch(() => "");
        console.log("HTTP_ERROR", res.status(), res.url(), body);
      }
    });
    page.on("pageerror", (err) => console.log("PAGE_ERROR", err.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByRole("button", { name: /Enter as Rahul Mehta/i }).click();
    await page.waitForURL("**/student/today", { timeout: 20000 });

    // Best-fit Companies list
    await page.goto("/student/companies");
    await expect(page.getByRole("heading", { name: /Companies that fit you/i })).toBeVisible();
    await expect(page.getByText(/Rank #1/i)).toBeVisible();
    await page.screenshot({ path: "test-results/p2-companies-1440.png", fullPage: true });

    // Paste external JD analyzer
    await page.getByRole("button", { name: /Analyze pasted JD/i }).click();
    await page
      .getByPlaceholder(/Hiring Backend Engineers/i)
      .fill(
        "Hiring Backend Engineers with strong Python, PostgreSQL, SQL, and Docker experience. Redis is a plus."
      );
    await page.getByRole("button", { name: /Extract skills & score fit/i }).click();
    await expect(page.getByText(/Estimated fit:/i)).toBeVisible();

    // Open role detail & 4-block gap analysis
    await page.getByRole("link", { name: /Open gap analysis/i }).first().click();
    await page.waitForURL("**/student/companies/**");
    await expect(page.getByText(/4-Block Gap Analysis/i)).toBeVisible();
    await expect(page.getByText(/1\. Matched \(Verified\)/i)).toBeVisible();
    await expect(page.getByText(/4\. Implied \/ Adjacent Skills/i)).toBeVisible();

    // Generate dated roadmap
    const genBtn = page.getByRole("button", { name: /dated roadmap/i });
    await genBtn.click();
    await expect(page.getByText(/Produces proof:/i).first()).toBeVisible();
    await page.screenshot({ path: "test-results/p2-role-gap-roadmap-1440.png", fullPage: true });

    // Tablet 768px check on Role Detail
    await page.setViewportSize({ width: 768, height: 1024 });
    const overflow768 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow768).toBe(false);

    // 3-Round Mock Drive flow
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/student/mock-drive");
    await expect(page.getByRole("heading", { name: /3-Round Mock Drive/i })).toBeVisible();
    await page.getByRole("button", { name: /Start new mock drive/i }).click();
    await page.waitForURL("**/student/mock-drive/**");

    // Round 1: Aptitude
    await expect(page.getByText(/Round 1: Aptitude MCQs/i)).toBeVisible();
    await page.getByRole("button", { name: /Demo: fill 80% answers/i }).click();
    await page.getByRole("button", { name: /Submit Round 1/i }).click();

    // Round 2: JS Web Worker Machine Test
    await expect(page.getByText(/Sandboxed JS Web Worker/i)).toBeVisible();
    await page.getByRole("button", { name: /Run test cases/i }).click();
    await expect(page.getByText(/4 \/ 4 passed/i)).toBeVisible();
    await page.getByRole("button", { name: /Submit Round 2/i }).click();

    // Round 3: Rubric Interview
    await expect(page.getByText(/Round 3: Rubric Interview/i)).toBeVisible();
    await page.getByRole("button", { name: /Demo: fill sample answers/i }).click();
    await page.getByRole("button", { name: /Submit Round 3 & build scorecard/i }).click();
    await expect(page.getByText(/Mock Drive completed!/i)).toBeVisible();

    // Scorecard + mobile 390px overflow check
    await page.getByRole("button", { name: /Open printed scorecard/i }).click();
    await page.waitForURL("**/scorecard");
    await expect(page.getByText(/Mock Drive Marksheet/i)).toBeVisible();
    await page.screenshot({ path: "test-results/p2-scorecard-1440.png", fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow390).toBe(false);
    await page.screenshot({ path: "test-results/p2-scorecard-390.png", fullPage: true });
  });
});
