import { expect, test } from "@playwright/test";
import { expectCopyRules, expectNoSideScroll, watchErrors } from "./helpers";

test.describe("marketing site", () => {
  // Arriving from another page of the site skips the opening splash (see Splash.tsx), so every
  // visit here sends the site itself as the referrer.
  test.beforeEach(async ({ page, baseURL }) => {
    const goto = page.goto.bind(page);
    page.goto = (url, opts) => goto(url, { referer: `${baseURL}/`, ...opts });
  });

  test("home page loads cleanly", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    await page.goto("/");
    await expect(page.locator("h1")).toContainText("run your whole org");
    await expectNoSideScroll(page);
    await expectCopyRules(page);
    assertClean();
  });

  test("every section fits one screen on a computer", async ({ page, isMobile }) => {
    test.skip(isMobile, "phones scroll normally");
    await page.goto("/");
    const tooTall = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("main > section.cr-page, main section.cr-page"))
        .filter((s) => getComputedStyle(s).display !== "none")
        .filter((s) => s.getBoundingClientRect().height > window.innerHeight + 20)
        .map((s) => s.id || s.className)
    );
    expect(tooTall, "sections taller than the screen").toEqual([]);
  });

  test("nav Web portal button opens the portal", async ({ page, isMobile }) => {
    test.skip(isMobile, "the phone nav hides it");
    await page.goto("/");
    await page.getByRole("link", { name: "Web portal" }).first().click();
    await expect(page).toHaveURL(/\/portal/);
  });

  test("officer tools: hovering a tile shows the phone, leaving hides it", async ({ page, isMobile }) => {
    test.skip(isMobile, "hover is computer only");
    await page.goto("/#more");
    const tile = page.locator(".cr-ot-tile").first();
    await tile.scrollIntoViewIfNeeded();
    await tile.hover();
    const phone = page.locator(".cr-ot-lift[data-on]");
    await expect(phone).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(phone).toHaveCount(0);
  });

  test("web portal section steps through its pages", async ({ page }) => {
    await page.goto("/#portal");
    const tabs = page.locator("#portal [role=tab]");
    await expect(tabs).toHaveCount(4);
    await tabs.nth(2).click();
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  });

  test("support, privacy and terms pages load", async ({ page }) => {
    for (const p of ["/support", "/privacy", "/terms"]) {
      const res = await page.goto(p);
      expect(res?.status(), p).toBeLessThan(400);
      await expectNoSideScroll(page);
    }
  });
});

// The public pay page. The tests run with no Supabase settings, so it shows its sample states and
// never asks a server or Stripe for anything.
test.describe("pay link page", () => {
  test("with nothing to ask, it says so plainly", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/pay/abc");
    await expect(page.getByRole("heading", { name: "We couldn’t open this just now" })).toBeVisible();
    await expect(page.getByText("Nothing was charged.")).toBeVisible();
    await expectNoSideScroll(page);
    await expectCopyRules(page);
    errors.assertClean();
  });

  test("something to pay shows who it is for, the fees and the total", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/pay/abc?sample=ready");
    await expect(page.getByRole("heading", { name: "Pay for Jordan B." })).toBeVisible();
    // On a phone the order is folded into one row with the total; open it to see the details.
    const fold = page.getByRole("button", { name: /Spring Retreat/ });
    if (await fold.isVisible()) {
      await expect(fold).toContainText("$63.96");
      await fold.click();
    }
    const sum = page.locator(".cr-pay-sum");
    await expect(sum.getByText("Payment 2 of 3")).toBeVisible();
    await expect(sum.getByText("Processing fees")).toBeVisible();
    await expect(sum.getByText("$63.96", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay $63.96" })).toBeVisible();
    await expectNoSideScroll(page);
    await expectCopyRules(page);
    errors.assertClean();
  });

  test("a link for two shows the number and one total for both", async ({ page }) => {
    await page.goto("/pay/abc?sample=two");
    const fold = page.getByRole("button", { name: /2 × Club Hoodie/ });
    if (await fold.isVisible()) await fold.click();
    const sum = page.locator(".cr-pay-sum");
    await expect(sum.getByRole("heading", { name: "Club Hoodie" })).toBeVisible();
    await expect(sum.getByText("2 × $45 · L")).toBeVisible();
    await expect(sum.getByText("$90", { exact: true })).toBeVisible();
    await expect(sum.getByText("$95.78", { exact: true })).toBeVisible();
    await expectNoSideScroll(page);
  });

  for (const [sample, heading] of [
    ["paid", "Already paid"],
    ["closed", "This can’t be paid any more"],
    ["expired", "This link has expired"],
    ["done", "Payment received"],
  ] as const) {
    test(`a ${sample} link says "${heading}"`, async ({ page }) => {
      await page.goto(`/pay/abc?sample=${sample}`);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
    });
  }
});
