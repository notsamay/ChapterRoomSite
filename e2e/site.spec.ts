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

  test("officers: the web portal and four tools from the app, with a pause button", async ({ page }) => {
    await page.goto("/#officers");
    const band = page.locator("#officers");
    await expect(band.locator(".cr-tile")).toHaveCount(5);
    await expect(band.locator("#portal")).toBeVisible();
    const pause = band.getByRole("button", { name: "Pause" });
    await pause.click();
    await expect(band.getByRole("button", { name: "Play" })).toHaveAttribute("aria-pressed", "true");
  });

  test("setup: three numbered steps, each with its screen, and picking one holds it", async ({ page, isMobile }) => {
    await page.goto("/#how");
    const steps = page.locator("#how .cr-setup-step");
    await expect(steps).toHaveCount(3);
    await expect(page.locator(isMobile ? "#how .cr-setup-inline img" : "#how .cr-setup-stage img")).toHaveCount(3);
    await steps.nth(2).click();
    await expect(steps.nth(2)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#how .cr-setup-steps > li").nth(2)).toHaveAttribute("data-on", "true");
    // Every step's screen sits inside the page, with room around it, at every size.
    await expectNoSideScroll(page);
  });

  test("the FAQ opens and closes", async ({ page }) => {
    await page.goto("/#faq");
    const first = page.locator("#faq details").first();
    await expect(page.locator("#faq details")).toHaveCount(5);
    await first.locator("summary").click();
    await expect(first).toHaveAttribute("open", "");
    await first.locator("summary").click();
    await expect(first).not.toHaveAttribute("open", "");
  });

  test("4.0 is the first public version: nothing is called new, and no version number shows", async ({ page }) => {
    await page.goto("/");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/\b4\.0\b/);
    expect(text).not.toMatch(/what[’']s new|new in /i);
  });

  test("the CR watermark is on the first section only", async ({ page }) => {
    await page.goto("/");
    const marked = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("main > section"))
        .filter((s) => /cr-mark/.test(getComputedStyle(s, "::after").backgroundImage + getComputedStyle(s, "::before").backgroundImage))
        .map((s) => s.id)
    );
    expect(marked).toEqual(["top"]);
  });

  test("web portal section steps through its pages", async ({ page }) => {
    await page.goto("/#portal");
    const tabs = page.locator("#portal [role=tab]");
    await expect(tabs).toHaveCount(4);
    await tabs.nth(2).click();
    await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");
  });

  test("phones are the 3D model from the brand graphics: two on the cover with nothing floating over them", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".cr-hero-phone img")).toHaveCount(2);
    // The stage holds the two phones and nothing else.
    await expect(page.locator(".cr-hero-stage > *")).toHaveCount(2);
    await expect(page.locator(".cr-float")).toHaveCount(0);
    for (const img of await page.locator(".cr-hero-phone img").all()) {
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    }
    const frame = page.locator("#features .cr-phone-frame").first();
    await frame.scrollIntoViewIfNeeded();
    await expect.poll(() => frame.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(700);
  });

  test("the cover's phones turn towards the pointer while it is over them, the front one more", async ({ page, isMobile }) => {
    test.skip(isMobile, "a mouse; on a phone, a finger on the phones does it");
    await page.goto("/");
    const stage = page.locator(".cr-hero-stage");
    const front = page.locator('.cr-hero-phone[data-side="front"] img');
    const back = page.locator('.cr-hero-phone[data-side="back"] img');
    const angle = (el: typeof front) =>
      el.evaluate((img) => {
        const m = new DOMMatrix(getComputedStyle(img).transform);
        return Math.abs((Math.atan2(-m.m13, m.m11) * 180) / Math.PI);
      });
    expect(await angle(front)).toBeLessThan(0.01);
    const box = (await stage.boundingBox())!;
    // Beside the phones (over the words): nothing moves.
    await page.mouse.move(40, box.y + box.height / 2, { steps: 4 });
    await page.waitForTimeout(600);
    expect(await angle(front)).toBeLessThan(0.01);
    // Over the right edge of the phone behind. Keep moving until the page has loaded its script and
    // the phones have eased round.
    const phone = (await page.locator('.cr-hero-phone[data-side="back"]').boundingBox())!;
    let wiggle = 0;
    await expect
      .poll(async () => {
        await page.mouse.move(phone.x + phone.width * 0.9 - (wiggle++ % 2), phone.y + phone.height / 2);
        return angle(front);
      })
      .toBeGreaterThan(0.5);
    expect(await angle(front)).toBeGreaterThan(await angle(back));
    expect(await angle(front)).toBeLessThanOrEqual(7);
    // Off them again: they settle back.
    await page.mouse.move(40, box.y + box.height / 2, { steps: 4 });
    await expect.poll(() => angle(front)).toBeLessThan(0.05);
  });

  test("the big phones stand on a still reflection, with no live mirror or blend", async ({ page, isMobile }) => {
    await page.goto("/");
    const floor = page.locator("#features .cr-phone-floor");
    await expect(floor).toHaveCount(1);
    // Nothing asks the browser to draw a phone and its video twice.
    const costly = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>(".cr-phone, .cr-phone-screen, .cr-phone-glass")).filter((el) => {
          const cs = getComputedStyle(el) as CSSStyleDeclaration & { webkitBoxReflect?: string };
          return cs.mixBlendMode !== "normal" || (!!cs.webkitBoxReflect && cs.webkitBoxReflect !== "none");
        }).length
    );
    expect(costly).toBe(0);
    if (isMobile) {
      // Phones show no reflection.
      await expect(floor).toBeHidden();
      return;
    }
    await floor.scrollIntoViewIfNeeded();
    await expect(floor).toBeVisible();
    // It shows the recording's first frame.
    const video = page.locator("#features .cr-phone-screen video");
    await expect(video).toHaveAttribute("poster", /-poster\.jpg$/);
    const poster = await video.getAttribute("poster");
    await expect(floor.locator("img")).toHaveAttribute("src", poster!);
    await expect.poll(() => floor.locator("img").evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  });

  test("a recording that is off screen is not playing", async ({ page }) => {
    await page.goto("/");
    // The first recording has loaded (it is near), but it is under the cover.
    await expect(page.locator("#features .cr-phone-screen video")).toHaveAttribute("src", /\.mp4$/);
    expect(await page.evaluate(() => Array.from(document.querySelectorAll("video")).filter((v) => !v.paused).length)).toBe(0);
  });

  test("the setup ring rests until the steps are on screen", async ({ page, isMobile }) => {
    test.skip(isMobile, "phones show the steps as cards, with no ring");
    await page.goto("/");
    const ring = page.locator(".cr-setup-stage .cr-live-ring");
    await expect(ring).toHaveCSS("animation-play-state", "paused");
    await page.locator("#how .cr-setup-stage").scrollIntoViewIfNeeded();
    await expect(ring).toHaveCSS("animation-play-state", "running");
  });

  test("every section after the cover starts with an eyebrow", async ({ page }) => {
    await page.goto("/");
    const missing = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>("main > section:not(#top)"))
        .filter((s) => !s.querySelector(".cr-eyebrow"))
        .map((s) => s.id)
    );
    expect(missing).toEqual([]);
  });

  test("terms and privacy read like the company documents", async ({ page }) => {
    for (const [p, title] of [
      ["/privacy", "Privacy Policy"],
      ["/terms", "Terms of Service"],
    ] as const) {
      const { assertClean } = watchErrors(page);
      await page.goto(p);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.locator(".cr-paper-run")).toContainText(`${title}, `);
      await expect(page.locator(".cr-lg-particulars")).toContainText("Last updated");
      await expect(page.locator(".cr-paper-notice")).toBeVisible();
      await expect(page.locator(".cr-paper-body h2").first()).toContainText("Section 1");
      // Every contents entry jumps to its section.
      const links = page.locator(".cr-paper-contents a");
      const n = await links.count();
      expect(n).toBeGreaterThan(10);
      for (const href of await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
        await expect(page.locator(`[id="${href!.slice(1)}"]`)).toHaveCount(1);
      }
      await expectNoSideScroll(page);
      await expectCopyRules(page);
      assertClean();
    }
  });

  test("the policies match the app", async ({ page }) => {
    await page.goto("/privacy");
    const privacy = await page.locator(".cr-paper").innerText();
    expect(privacy).toMatch(/Off\.[\s\S]*Medium\.[\s\S]*Max\./);
    expect(privacy).not.toMatch(/Low, Medium or High|Admin Mode|Fontshare|under Settings\./);
    expect(privacy).toContain("Profile › Privacy and safety › Delete account");
    await page.goto("/terms");
    const terms = await page.locator(".cr-paper").innerText();
    expect(terms).not.toContain("[Fee, if any");
    expect(terms).toContain("Off, Medium or Max");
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

test.describe("opening screen", () => {
  test("writes the logo on as the app does, on the green grounds' grain", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    // A fresh visit (no referrer from the site), so the opening screen plays.
    await page.goto("/");
    const splash = page.locator(".cr-splash");
    await expect(splash.locator("canvas.cr-splash-logo")).toHaveCount(1);
    await expect(splash.locator(".cr-splash-ground")).toHaveCSS("background-image", /grain-soft\.png/);
    // The script sized the canvas for the screen and drew the finished logo by the end.
    await expect.poll(() => splash.locator("canvas").evaluate((c: HTMLCanvasElement) => c.width)).not.toBe(600);
    const lit = () =>
      splash.locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
        return n / (c.width * c.height);
      });
    await expect.poll(lit).toBeGreaterThan(0.1);
    // Then it goes, and the page is there.
    await expect(splash).toBeHidden({ timeout: 4000 });
    await expect(page.locator("h1")).toBeVisible();
    assertClean();
  });
});
