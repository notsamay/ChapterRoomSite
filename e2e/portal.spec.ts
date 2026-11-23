import { expect, test } from "@playwright/test";
import { expectCopyRules, expectNoSideScroll, watchErrors } from "./helpers";

// The officer web portal on its sample data (the tests blank the Supabase settings).
const PAGES = ["/portal", "/portal/events", "/portal/vouchers", "/portal/polls", "/portal/security", "/portal/members", "/portal/roles"];

test.describe("web portal on a computer", () => {
  test.skip(({ isMobile }) => isMobile, "the portal is for computers");

  for (const theme of ["light", "dark"] as const) {
    test(`every page loads cleanly in ${theme} mode`, async ({ page }) => {
      await page.addInitScript((t) => {
        try {
          localStorage.setItem("cr-portal-theme", t);
        } catch {}
      }, theme);
      const { assertClean } = watchErrors(page);
      for (const p of PAGES) {
        await page.goto(p);
        await expect(page.locator(".pt-head h1")).toBeVisible();
        await expect(page.locator(".pt-root")).toHaveAttribute("data-theme", theme);
        await expectNoSideScroll(page);
        expect(await page.evaluate(() => /admin mode/i.test(document.body.innerText)), `${p} mentions Admin mode`).toBe(false);
        await expectCopyRules(page);
      }
      assertClean();
    });
  }

  test("vouchers: open one, then back to the list", async ({ page }) => {
    await page.goto("/portal/vouchers");
    await page.locator("tbody tr").first().click();
    await expect(page).toHaveURL(/\?v=/);
    await page.getByRole("button", { name: /All vouchers/ }).click();
    await expect(page).toHaveURL(/\/portal\/vouchers$/);
  });

  test("security: an entry opens what was on the screen, and can be marked reviewed", async ({ page }) => {
    await page.goto("/portal/security");
    const waiting = page.locator(".pt-log-row");
    const before = await waiting.count();
    await waiting.first().click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.locator(".pt-capture-shot img")).toBeVisible();
    await drawer.getByRole("button", { name: "Mark reviewed" }).click();
    await page.keyboard.press("Escape");
    await expect(waiting).toHaveCount(before - 1);
  });

  test("roles: the grid has the app's powers, and Admin's come locked with it", async ({ page }) => {
    await page.goto("/portal/roles");
    await expect(page.locator(".pt-matrix-h", { hasText: "Scan tickets at the door" })).toBeVisible();
    await expect(page.locator(".pt-matrix-h", { hasText: "Give points" })).toBeVisible();
    await expect(page.locator(".pt-matrix-h")).toHaveCount(10);
    // The Treasurer holds Admin, so every other switch is on and locked.
    const groups = page.getByRole("button", { name: "Manage groups for Treasurer" });
    await expect(groups).toBeDisabled();
    await expect(groups).toHaveAttribute("title", "Comes with Admin");
    await expect(groups).toHaveAttribute("aria-pressed", "true");
  });

  test("polls: a Medium poll still open shows only how many voted", async ({ page }) => {
    await page.goto("/portal/polls");
    await page.getByText("Where should formal be?").click();
    await expect(page.locator(".pt-poll-note")).toContainText(/\d+ of \d+ voted · Results show when it closes/);
    await expect(page.locator(".pt-results")).not.toContainText("%");
    await expect(page.locator(".pt-voters")).toHaveCount(0);
  });

  test("polls: an anonymous poll names no one, and its CSV has no Who column", async ({ page }) => {
    await page.goto("/portal/polls");
    await page.getByText("Approve the spring budget?").click();
    await expect(page.locator(".pt-results")).toContainText("%");
    await expect(page.locator(".pt-voters")).toHaveCount(0);
    await expect(page.locator(".pt-preview .pt-name-link")).toHaveCount(0);
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export" }).click();
    const stream = await (await file).createReadStream();
    let csv = "";
    for await (const chunk of stream) csv += chunk;
    expect(csv.split("\n")[0]).toBe("Option,Votes");
  });

  test("members: the role pickers never offer the top role", async ({ page }) => {
    await page.goto("/portal/members?m=m5");
    const single = await page.getByRole("dialog").getByLabel("Role").locator("option").allTextContents();
    expect(single).not.toContain("President");
    await page.keyboard.press("Escape");
    await page.locator("tbody tr").nth(6).getByRole("checkbox").check();
    const bulk = await page.getByRole("region", { name: "Selected members" }).getByLabel("Change role").locator("option").allTextContents();
    expect(bulk).not.toContain("President");
    expect(bulk).not.toContain("Suspended");
  });

  test("members: the suspend dialog leaves you out", async ({ page }) => {
    await page.goto("/portal/members");
    await page.getByLabel("Status").selectOption("active");
    const n = await page.locator("tbody tr").count();
    await page.getByLabel("Select all shown").check();
    await page.getByRole("region", { name: "Selected members" }).getByRole("button", { name: "Suspend" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading")).toHaveText(`Suspend ${n - 1} members?`);
    await expect(dialog).toContainText("1 will be skipped: you.");
  });

  test("vouchers: a required voucher is owed by its list, with the excused shown as excused", async ({ page }) => {
    await page.goto("/portal/vouchers?v=f1");
    const owed = await page.locator(".pt-stat", { hasText: "Paid in full" }).locator(".pt-stat-num").innerText();
    const total = Number(owed.split(" of ")[1]);
    await expect(page.locator("tbody tr")).toHaveCount(total + 1);
    await expect(page.locator("tbody tr", { hasText: "Excused" })).toHaveCount(1);
    await expect(page.locator("tbody tr", { hasText: "Processing" })).toHaveCount(1);
  });

  test("security: downloads are logged too", async ({ page }) => {
    await page.goto("/portal/security");
    await expect(page.locator(".pt-log-row", { hasText: "downloaded media" })).toBeVisible();
  });

  test("theme switch remembers the choice", async ({ page }) => {
    await page.goto("/portal");
    await page.getByRole("radio", { name: /Dark/ }).click();
    await page.reload();
    await expect(page.locator(".pt-root")).toHaveAttribute("data-theme", "dark");
  });
});

test.describe("web portal on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");
  test("shows the computers-only note instead of the portal", async ({ page }) => {
    await page.goto("/portal");
    await expect(page.locator(".pt-phone-only")).toBeVisible();
    await expect(page.locator(".pt-app")).toBeHidden();
  });
});
