import { expect, test } from "@playwright/test";

test.describe("Phase 4: Intelligence, Scheduling, Fairness & Governance", () => {
  test("Officer navigates desk, cohort, drives, tray, and audit with zero errors or overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(`PAGEERROR: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() >= 400) {
        errors.push(`HTTP ${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");
    await page.getByRole("button", { name: /Dr\. Kavita Deshmukh/i }).click();
    await page.waitForURL("**/officer/desk");

    // 1. Officer Desk: Sigmoid forecast + Industry Watch + Propose At-Risk Support
    await expect(page.getByText(/Sigmoid Placement Forecast/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Industry Watch" })).toBeVisible();
    await page.getByRole("button", { name: /Propose At-Risk Support/i }).click();
    await expect(
      page.getByText(/Queued proposal|No students currently require mentor support/i)
    ).toBeVisible();

    // 2. Officer Cohort: Mosaic + Workshop pre-fill + Interventions Tracker
    await page.goto("/officer/cohort");
    await expect(page.getByRole("heading", { name: "Cohort Overview" })).toBeVisible();
    await page.getByRole("button", { name: /Pre-fill workshop/i }).click();
    await page.getByRole("button", { name: /^Launch$/i }).click();
    await expect(page.getByText(/Intervention created with baseline snapshot/i)).toBeVisible();
    await page.getByRole("button", { name: /Measure after/i }).first().click();
    await expect(page.getByText(/Measured updated verified coverage/i)).toBeVisible();

    // 3. Officer Drives: SeasonStrip + Scheduler Agent + Fairness Check
    await page.goto("/officer/drives");
    await expect(page.getByRole("heading", { name: "Season Schedule Timeline" })).toBeVisible();
    await page.getByRole("button", { name: /Run Scheduler Agent/i }).first().click();
    await expect(page.getByText(/Scheduler proposed/i)).toBeVisible();
    await page.getByRole("button", { name: /Run Fairness Check/i }).first().click();
    await expect(page.getByText(/Fairness Pass|Adverse-Impact Flag/i)).toBeVisible();

    // 4. Officer Tray: Approve pending Phase 4 proposals
    await page.goto("/officer/tray");
    const approveBtn = page.getByRole("button", { name: /Approve \[A\]/i });
    let approvedCount = 0;
    while ((await approveBtn.isVisible()) && approvedCount < 6) {
      await approveBtn.click();
      await expect(page.getByText(/Recorded approved/i)).toBeVisible();
      approvedCount += 1;
    }

    // 5. Officer Audit: Interactive hash chain verification
    await page.goto("/officer/audit");
    await page.getByRole("button", { name: /Verify Hash Chain Now/i }).click();
    await expect(page.getByText(/Chain intact/i)).toBeVisible();
    await expect(page.getByText(/Last verified:/i)).toBeVisible();

    // Responsive overflow checks across 390px, 768px, and 1440px
    for (const width of [390, 768, 1440]) {
      const height = width === 390 ? 844 : 900;
      await page.setViewportSize({ width, height });
      for (const route of [
        "/officer/desk",
        "/officer/cohort",
        "/officer/drives",
        "/officer/audit",
      ]) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth
        );
        expect(overflow, `Horizontal overflow on ${route} at ${width}px`).toBe(false);
      }
    }

    expect(errors).toEqual([]);
  });
});
