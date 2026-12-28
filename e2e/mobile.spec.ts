import { expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, watchErrors } from "./helpers";

// Phones and tablets: the menu, the waiting room's keyboard, labels that fit, and the landscape and
// tablet layouts (the "mobile" block at the end of app/site.css). Touch screens only: on the phone
// project as it is, and as a landscape phone and an iPad through test.use below.
// Where a button's label sits in it: its offset from the button's centre, and whether it fits.
// `label` picks the label inside the button; without it, the button's own text is measured.
const centred = (page: Page, button: string, label?: string) =>
  page.locator(button).first().evaluate((b, label) => {
    const range = document.createRange();
    range.selectNodeContents(label ? b.querySelector(label)! : b);
    const l = range.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    return { off: Math.abs(l.left + l.width / 2 - (r.left + r.width / 2)), fits: l.left >= r.left && l.right <= r.right };
  }, label);

test.describe("phones", () => {
  test.beforeEach(async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, "touch screens only");
    // From the site itself, so the opening splash doesn't sit over the first taps.
    const goto = page.goto.bind(page);
    page.goto = (url, opts) => goto(url, { referer: `${baseURL}/`, ...opts });
  });

  test("the menu closes on a tap outside it, and on a link", async ({ page }) => {
    await page.goto("/");
    const menu = page.locator("#cr-menu");
    await page.locator(".cr-burger").tap();
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    await page.touchscreen.tap(8, box.y + box.height + 40);
    await expect(menu).toHaveCount(0);
    await page.locator(".cr-burger").tap();
    await menu.getByRole("link", { name: "FAQ" }).tap();
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(/#faq$/);
  });

  test("the waiting room: Return goes to the next field, and sends from Phone", async ({ page }) => {
    const sent: unknown[] = [];
    await page.route("**/api/waitlist", (r) => {
      sent.push(r.request().postDataJSON());
      return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.goto("/#join");
    const form = page.locator("#join form");
    for (const name of ["school", "chapter", "email", "phone"]) {
      await expect(form.locator(`input[name=${name}]`)).toHaveCSS("font-size", "16px");
    }
    await form.locator("input[name=school]").tap();
    await page.keyboard.type("Lakeshore University");
    await page.keyboard.press("Enter");
    await expect(form.locator("input[name=chapter]")).toBeFocused();
    await page.keyboard.type("Debate Society");
    await page.keyboard.press("Enter");
    await expect(form.locator("input[name=email]")).toBeFocused();
    await page.keyboard.type("someone@example.com");
    await page.keyboard.press("Enter");
    await expect(form.locator("input[name=phone]")).toBeFocused();
    expect(sent).toHaveLength(0);
    await page.keyboard.type("5555550123");
    await page.keyboard.press("Enter");
    await expect(page.locator("#join [role=status]")).toContainText("Lakeshore University");
    expect(sent).toHaveLength(1);
  });

  test("feature and security buttons: the label is centred and fits", async ({ page }) => {
    await page.goto("/#features");
    for (const [button, label] of [
      ["#features .cr-tab:nth-child(6)", ".cr-tab-short"],
      ["#security .cr-tab:nth-child(2)", ".cr-tab-title"],
      ["#officers .cr-pt-tabs button:nth-child(4)", undefined],
    ] as const) {
      const { off, fits } = await centred(page, button, label);
      expect(off, `${button} label off centre`).toBeLessThan(2);
      expect(fits, `${button} label wider than its button`).toBe(true);
    }
  });
});

test.describe("landscape phone", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  test.beforeEach(async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== "phone", "once, on the phone project");
    const goto = page.goto.bind(page);
    page.goto = (url, opts) => goto(url, { referer: `${baseURL}/`, ...opts });
  });

  test("the menu fits the screen, with its button showing", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    await page.goto("/");
    await page.locator(".cr-burger").tap();
    const cta = page.locator("#cr-menu a.cr-menu-cta");
    await expect(cta).toBeVisible();
    expect((await cta.boundingBox())!.y + (await cta.boundingBox())!.height).toBeLessThanOrEqual(390);
    await expectNoSideScroll(page);
    assertClean();
  });

  test("roles and powers: the two phones are a readable size", async ({ page }) => {
    await page.goto("/#hierarchy");
    const widths = await page.locator("#hierarchy .cr-rp-frame").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    for (const w of widths) expect(w).toBeGreaterThan(150);
  });
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true });
  test.beforeEach(async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== "phone", "once, on the phone project");
    const goto = page.goto.bind(page);
    page.goto = (url, opts) => goto(url, { referer: `${baseURL}/`, ...opts });
  });

  test("needs attention: the screen stays inside its tile", async ({ page }) => {
    await page.goto("/#highlights");
    const tile = page.locator('#highlights [data-area="attention"]');
    await tile.scrollIntoViewIfNeeded();
    const img = tile.locator(".cr-lifted");
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    const [t, i] = [(await tile.boundingBox())!, (await img.boundingBox())!];
    expect(i.x + i.width).toBeLessThanOrEqual(t.x + t.width);
    expect(i.width).toBeLessThan(t.width * 0.6);
  });

  test("the waiting room's fields sit two by two", async ({ page }) => {
    await page.goto("/#join");
    const tops = await page.locator("#join .cr-field").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(2);
  });
});
