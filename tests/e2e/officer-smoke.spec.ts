import { expect, test } from "@playwright/test";

test.describe("Officer Workspace Live Smoke & End-to-End Flow", () => {
  test("Officer desk, rule versioning, eligibility agent, approval tray, drives, cohort, and audit chain", async ({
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

    // Sign in as Officer (Dr. Kavita Deshmukh)
    await page.getByRole("button", { name: /Dr\. Kavita Deshmukh/i }).click();
    await page.waitForURL("**/officer/desk");
    await expect(page.getByRole("heading", { name: "Officer desk" })).toBeVisible();
    await expect(page.getByText("Active Cohort", { exact: true })).toBeVisible();

    // Cohort Mosaic (real DB data)
    await page.goto("/officer/cohort");
    await expect(page.getByRole("heading", { name: "Cohort Overview" })).toBeVisible();
    await expect(page.getByText("Verified Skill Coverage Mosaic")).toBeVisible();

    // Drives & Recruiter Access
    await page.goto("/officer/drives");
    await expect(page.getByRole("heading", { name: /Drives & Recruiter Access/i })).toBeVisible();
    await expect(page.getByText(/Ananya Nair/i)).toBeVisible();

    // Rule Builder: save a new immutable version + run Eligibility Agent
    await page.goto("/officer/rules");
    await expect(page.getByRole("heading", { name: "Sentence Rule Builder" })).toBeVisible();
    await expect(page.getByText("Live Sentence Preview")).toBeVisible();
    await page.getByRole("button", { name: /Save as new version/i }).click();
    await expect(page.getByText(/Saved immutable Rule v/i)).toBeVisible();

    await page.getByRole("button", { name: /Run Eligibility Agent/i }).click();
    await expect(page.getByText(/Eligibility Agent proposed/i)).toBeVisible();

    // Approval Tray: approve the newly created proposal
    await page.goto("/officer/tray");
    await expect(page.getByRole("heading", { name: "Approval Tray" })).toBeVisible();
    await page.getByRole("button", { name: /Approve \[A\]/i }).click();
    await expect(page.getByText(/Recorded approved/i)).toBeVisible();

    // Audit Log: verify intact SHA-256 chain
    await page.goto("/officer/audit");
    await expect(page.getByRole("heading", { name: "Audit Log" })).toBeVisible();
    await expect(page.getByText(/Chain intact/i)).toBeVisible();

    // Mobile 390px overflow check on Officer Desk
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/officer/desk");
    const overflow390 = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow390).toBe(false);

    expect(errors).toEqual([]);
  });
});
