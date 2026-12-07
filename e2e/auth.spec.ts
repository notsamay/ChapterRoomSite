import { test, expect } from "@playwright/test";
import { expectCopyRules, expectNoSideScroll, watchErrors } from "./helpers";

// The email-link page (/auth/confirm) on its sample states, at every size. With no Supabase
// settings it never calls anything; e2e/auth-live.spec.ts covers what it sends.

const STATES = [
  ["confirm", "Confirm your email", "Confirm my email"],
  ["confirmed", "You’re confirmed", null],
  ["reset", "Set a new password", "Save password"],
  ["reset_done", "Password updated", null],
  ["expired", "This link has expired", "Send a new link"],
  ["reset_expired", "This link has expired", "Send a new reset link"],
  ["sent", "Check your email", null],
] as const;

test.describe("email-link page", () => {
  for (const [sample, heading, button] of STATES) {
    test(`${sample}: "${heading}"`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.goto(`/auth/confirm?sample=${sample}`);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      if (button) await expect(page.getByRole("button", { name: button })).toBeVisible();
      await expectNoSideScroll(page);
      await expectCopyRules(page);
      errors.assertClean();
    });
  }

  test("a phone gets a way back into the app; a computer is told to use the phone", async ({ page, isMobile }) => {
    await page.goto("/auth/confirm?sample=confirmed");
    const open = page.getByRole("link", { name: "Open Chapter Room" });
    if (isMobile) {
      await expect(open).toHaveAttribute("href", "chapterroom://auth-callback");
    } else {
      await expect(open).toHaveCount(0);
      await expect(page.getByText("Open Chapter Room on your phone")).toBeVisible();
      await expect(page.getByRole("link", { name: "sign in to the web portal" })).toHaveAttribute("href", "/portal");
    }
  });

  test("a new password is checked before anything is sent", async ({ page }) => {
    await page.goto("/auth/confirm?sample=reset");
    await page.getByLabel("New password").fill("short");
    await page.getByLabel("Type it again").fill("short");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.locator("p[role=alert]")).toHaveText("Use at least 8 characters.");
    await page.getByLabel("New password").fill("a long password");
    await page.getByLabel("Type it again").fill("a long passwort");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.locator("p[role=alert]")).toHaveText("Those passwords don’t match.");
    await page.getByLabel("Type it again").fill("a long password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
  });

  test("is kept out of search and never names itself to other sites", async ({ page }) => {
    await page.goto("/auth/confirm");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  });
});
