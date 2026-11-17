import { expect, test } from "@playwright/test";
import { expectNoSideScroll, watchErrors } from "./helpers";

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
