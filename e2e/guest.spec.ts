import { test, expect } from "@playwright/test";
import { expectCopyRules, expectNoSideScroll, watchErrors } from "./helpers";

// Guest tickets: the public buy page (/v/<link>), the guest's ticket page (/t/<token>) and the email
// in between. With no Supabase settings these show sample states only.

test.describe("guest ticket page", () => {
  test("shows the event, then checkout with the price and fees", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/v/abc?sample=ready");
    await expect(page.getByRole("heading", { name: "Winter Showcase" })).toBeVisible();
    await expect(page.getByText("Friday, December 4")).toBeVisible();
    await expect(page.getByText("Memorial Union, Great Hall")).toBeVisible();

    const more = page.getByRole("button", { name: "One more" });
    await more.click();
    await expect(page.getByRole("button", { name: "Get 2 tickets · $32.14" })).toBeVisible();
    await more.click();
    await more.click();
    await expect(more).toBeDisabled();
    await expectNoSideScroll(page);
    await expectCopyRules(page);

    await page.getByRole("button", { name: /^Get 4 tickets/ }).click();
    await expect(page.getByRole("heading", { name: "checkout" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay $63.96" })).toBeVisible();
    await expectNoSideScroll(page);
    errors.assertClean();
  });

  test("asks for a name and an email before paying, then points to the tickets", async ({ page }) => {
    await page.goto("/v/abc?sample=checkout");
    await page.getByRole("button", { name: /^Pay / }).click();
    await expect(page.getByRole("heading", { name: /you’re in/i })).toHaveCount(0);
    await page.getByLabel("Name").fill("Jordan Lee");
    await page.getByLabel("Email").fill("jordan@example.com");
    await page.getByRole("button", { name: /^Pay / }).click();
    await expect(page.getByRole("heading", { name: /you’re in/i })).toBeVisible();
    await expect(page.getByText(/jordan@example\.com/)).toBeVisible();
    await expect(page.getByText("Total paid")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open your tickets" })).toHaveAttribute("href", "/t/sample");
  });

  for (const [sample, heading] of [
    ["soldout", "Sold out"],
    ["closed", "Sales have closed"],
    ["not_found", "We can’t find that link"],
  ] as const) {
    test(`a ${sample} link says "${heading}"`, async ({ page }) => {
      await page.goto(`/v/abc?sample=${sample}`);
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
      await expect(page.getByRole("button", { name: /^(Get|Pay) / })).toHaveCount(0);
      await expectNoSideScroll(page);
    });
  }

  test("is kept out of search", async ({ page }) => {
    await page.goto("/v/abc");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  });
});

test.describe("guest tickets", () => {
  test("shows whose tickets and how many", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/t/abc?sample=ready");
    await expect(page.getByRole("heading", { name: "Winter Showcase" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Jordan Lee" })).toBeVisible();
    await expect(page.getByText("Friday, December 4")).toBeVisible();
    await expect(page.getByText("2 tickets · General admission")).toBeVisible();
    await expect(page.getByRole("button", { name: "Hold to admit 2" })).toBeVisible();
    await expectNoSideScroll(page);
    await expectCopyRules(page);
    errors.assertClean();
  });

  test("holding admits; a tap or letting go early does nothing", async ({ page }) => {
    await page.goto("/t/abc?sample=ready");
    const hold = page.getByRole("button", { name: "Hold to admit 2" });
    await hold.click();
    await hold.click({ delay: 400 });
    await expect(page.getByRole("heading", { name: "Admitted" })).toHaveCount(0);

    await hold.click({ delay: 1200 });
    await expect(page.getByRole("heading", { name: "Admitted" })).toBeVisible();
    await expect(page.getByText("2 people · Jordan Lee")).toBeVisible();
    await expect(page.getByRole("button", { name: /Hold to admit/ })).toHaveCount(0);
  });

  test("part of a group can come in first", async ({ page }) => {
    await page.goto("/t/abc?sample=ready");
    await page.getByRole("button", { name: "One fewer" }).click();
    await page.getByRole("button", { name: "Hold to admit 1" }).press("Space", { delay: 1200 });
    await expect(page.getByText(/^1 person already in/)).toBeVisible();
    await page.getByRole("button", { name: "Hold to admit 1" }).press("Space", { delay: 1200 });
    await expect(page.getByRole("heading", { name: "Admitted" })).toBeVisible();
  });

  test("tickets already used say when, with nothing left to hold", async ({ page }) => {
    await page.goto("/t/abc?sample=checked");
    await expect(page.getByRole("heading", { name: "Admitted" })).toBeVisible();
    await expect(page.getByText("7:12 PM", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hold to admit/ })).toHaveCount(0);
  });

  test("an order that isn’t paid yet has no button", async ({ page }) => {
    await page.goto("/t/abc?sample=pending");
    await expect(page.getByRole("heading", { name: "Waiting for your payment" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hold to admit/ })).toHaveCount(0);
  });

  test("refunded tickets say so", async ({ page }) => {
    await page.goto("/t/abc?sample=refunded");
    await expect(page.getByRole("heading", { name: "These tickets were refunded" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Hold to admit/ })).toHaveCount(0);
  });

  test("is private", async ({ page }) => {
    await page.goto("/t/abc");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
  });
});

test("the guest tickets email preview fills every placeholder", async ({ page }) => {
  await page.goto("/emails/guest-tickets");
  const mail = page.frameLocator('iframe[title="Guest tickets email"]');
  await expect(mail.getByRole("heading", { name: "You’re in for Winter Showcase" })).toBeVisible();
  await expect(mail.getByRole("link", { name: "View your tickets" })).toHaveAttribute("href", "/t/sample");
  await expect(mail.getByText("$32.14")).toBeVisible();
  const html = await mail.locator("body").innerHTML();
  expect(html).not.toContain("{{");
});
