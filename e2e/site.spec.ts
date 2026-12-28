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
    await expect.poll(() => frame.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    // The model's frame: 700px wide, or the 1100px render of it on 2x and 3x screens.
    expect(await frame.evaluate((el: HTMLImageElement) => el.currentSrc)).toMatch(/\/kit\/phone\/frame(-1100)?\.webp$/);
  });

  test("the phones, recordings and portal pages have at least as many pixels as the screen shows", async ({ page }) => {
    await page.goto("/");
    // Scroll through so everything lazy has loaded.
    await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
    });
    const pictures = [
      ".cr-hero-phone img",
      "#features .cr-phone-frame",
      "#highlights .cr-phone-frame",
      "#features .cr-phone-screen video",
      "#highlights .cr-phone-screen video",
      "#officers .cr-pt-screen img[data-on=true]",
    ];
    for (const sel of pictures) {
      const el = page.locator(sel).first();
      await el.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          el.evaluate(async (e: HTMLImageElement | HTMLVideoElement) => {
            // The file's own width (naturalWidth is divided by the srcset density, so load it alone).
            let have = 0;
            if (e instanceof HTMLVideoElement) have = e.videoWidth;
            else if (e.complete && e.currentSrc) {
              const file = new Image();
              file.src = e.currentSrc;
              await file.decode().catch(() => {});
              have = file.naturalWidth;
            }
            const need = (e as HTMLElement).offsetWidth * window.devicePixelRatio;
            return have > 0 && have >= need * 0.99;
          }),
          { message: sel }
        )
        .toBe(true);
    }
  });

  test("the Highlights cards: a 3x phone gets the 3x cut, a 1x computer the 2x one", async ({ browser, baseURL, isMobile }) => {
    test.skip(!isMobile, "runs once, with screens of its own");
    for (const [viewport, dpr, hi] of [
      [{ width: 390, height: 844 }, 3, true],
      [{ width: 1440, height: 900 }, 1, false],
    ] as const) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: dpr === 3, hasTouch: dpr === 3 });
      const page = await ctx.newPage();
      await page.goto(`${baseURL}/`, { referer: `${baseURL}/` });
      const cards = page.locator("#highlights .cr-lifted");
      await expect(cards).toHaveCount(6);
      for (let i = 0; i < 6; i++) {
        const card = cards.nth(i);
        await card.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            card.evaluate(async (e: HTMLImageElement) => {
              if (!e.complete || !e.currentSrc) return "loading";
              const file = new Image();
              file.src = e.currentSrc;
              await file.decode().catch(() => {});
              const enough = file.naturalWidth >= e.offsetWidth * window.devicePixelRatio * 0.99;
              return `${e.currentSrc.includes("-1290.") ? "3x" : "2x"} ${enough ? "sharp" : "stretched"}`;
            }),
            { message: `card ${i} at ${viewport.width}px, ${dpr}x` }
          )
          .toBe(`${hi ? "3x" : "2x"} sharp`);
      }
      await ctx.close();
    }
  });

  test("the setup screens: a 3x phone gets the 3x capture, and every screen has the pixels it shows", async ({ browser, baseURL, isMobile }) => {
    test.skip(!isMobile, "runs once, with screens of its own");
    for (const [viewport, dpr, sel, hi] of [
      [{ width: 390, height: 844 }, 3, "#how .cr-setup-inline img", true],
      [{ width: 1440, height: 900 }, 2, "#how .cr-setup-stage img", true],
      [{ width: 1440, height: 900 }, 1, "#how .cr-setup-stage img", false],
    ] as const) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
      const page = await ctx.newPage();
      await page.goto(`${baseURL}/`, { referer: `${baseURL}/` });
      const shots = page.locator(sel);
      await expect(shots).toHaveCount(3);
      for (let i = 0; i < 3; i++) {
        const shot = shots.nth(i);
        if (viewport.width > 500) await page.locator("#how .cr-setup-step").nth(i).click();
        await shot.scrollIntoViewIfNeeded().catch(() => {});
        await expect
          .poll(() =>
            shot.evaluate(async (e: HTMLImageElement) => {
              if (!e.currentSrc) return "loading";
              const file = new Image();
              file.src = e.currentSrc;
              await file.decode().catch(() => {});
              const enough = file.naturalWidth >= e.getBoundingClientRect().width * window.devicePixelRatio * 0.99;
              return `${e.currentSrc.includes("-1170.") ? "3x" : "2x"} ${enough ? "sharp" : "stretched"}`;
            }),
            { message: `setup screen ${i} at ${viewport.width}px, ${dpr}x` }
          )
          .toBe(`${hi ? "3x" : "2x"} sharp`);
      }
      await ctx.close();
    }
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
    // At rest the phones have no transform at all, so they are drawn sharp, not from a 3D layer.
    const transform = (el: typeof front) => el.evaluate((img) => getComputedStyle(img).transform);
    expect(await transform(front)).toBe("none");
    expect(await transform(back)).toBe("none");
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
    // Hold still until they have finished easing, then read both phones in the same frame (read one
    // after the other while they still move, the second has turned further).
    let last = -1;
    await expect
      .poll(
        async () => {
          const now = await angle(front);
          const still = Math.abs(now - last) < 0.005;
          last = now;
          return still;
        },
        { intervals: [150] }
      )
      .toBe(true);
    const [f, b] = await page.evaluate(() =>
      ["front", "back"].map((side) => {
        const img = document.querySelector(`.cr-hero-phone[data-side="${side}"] img`)!;
        const m = new DOMMatrix(getComputedStyle(img).transform);
        return Math.abs((Math.atan2(-m.m13, m.m11) * 180) / Math.PI);
      })
    );
    expect(f).toBeGreaterThan(b);
    expect(f).toBeLessThanOrEqual(7);
    // Off them again: they settle back.
    await page.mouse.move(40, box.y + box.height / 2, { steps: 4 });
    await expect.poll(() => angle(front)).toBeLessThan(0.05);
    await expect.poll(() => transform(front)).toBe("none");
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
    await expect(video).toHaveAttribute("poster", /-poster\.(jpg|webp)$/);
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

  test("section backgrounds are plain layers: no blending and no mask, which Safari can barely scroll past", async ({ page, isMobile }) => {
    const missing: string[] = [];
    page.on("response", (res) => res.url().includes("/kit/ground/") && res.status() >= 400 && missing.push(res.url()));
    await page.goto("/", { waitUntil: "load" });
    const grounds = await page.locator(".cr-g-emerald, .cr-g-ivory, .cr-g-black").evaluateAll((els) =>
      els.map((el) => {
        const g = getComputedStyle(el);
        const grid = getComputedStyle(el, "::before");
        return { id: el.id, blend: g.backgroundBlendMode, mix: grid.mixBlendMode, mask: grid.maskImage, grain: /ground\/grain-/.test(g.backgroundImage), corners: grid.backgroundImage.split("/kit/ground/grid-").length - 1 };
      })
    );
    expect(grounds.length).toBeGreaterThan(8);
    for (const g of grounds) {
      expect(g.blend.replace(/normal|[, ]/g, ""), g.id).toBe("");
      expect(g.mix, g.id).toBe("normal");
      expect(g.mask, g.id).toBe("none");
      expect(g.grain, g.id).toBe(true);
      expect(g.corners, g.id).toBeGreaterThanOrEqual(isMobile ? 2 : 4);
    }
    expect(missing).toEqual([]);
  });

  test("sections fade in once, and give their layer back when the page comes to rest", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    const head = page.locator("#features [data-reveal]").first();
    await expect(page.locator(".cr-site.cr-js")).toHaveCount(1);
    await head.scrollIntoViewIfNeeded();
    await expect(head).toHaveClass(/is-in/);
    await expect(head).toHaveCSS("opacity", "1");
    await expect(head).toHaveClass(/is-done/);
    await expect(head).toHaveCSS("will-change", "auto");
  });

  test("a recording starts once the page stops moving, not in the middle of a scroll", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    // Creeps along over the recording for a second; it must not have started by the end of that.
    const during = await page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = "auto";
      const video = document.querySelector<HTMLVideoElement>("#features video")!;
      const top = video.getBoundingClientRect().top + scrollY - innerHeight / 3;
      const until = performance.now() + 1000;
      let y = top - 60;
      let started = false;
      while (performance.now() < until) {
        scrollTo(0, (y += 1));
        await new Promise(requestAnimationFrame);
        started ||= !video.paused;
      }
      return started;
    });
    expect(during).toBe(false);
    await expect.poll(() => page.locator("#features video").first().evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  });

  test("the map: a school's label shows only when it's pointed at, and picking it fills the form", async ({ page, isMobile }) => {
    test.skip(isMobile, "phones have no map");
    await page.goto("/#join", { waitUntil: "load" });
    const dot = page.locator('.cr-map [data-school="University of Wisconsin–Madison"]');
    await dot.scrollIntoViewIfNeeded();
    await expect(page.locator(".cr-map .tip").filter({ visible: true })).toHaveCount(0);
    await dot.locator(".hit").hover();
    await expect(dot.locator(".tip")).toBeVisible();
    await expect(page.locator(".cr-map .tip").filter({ visible: true })).toHaveCount(1);
    await dot.locator(".hit").click();
    await expect(page.locator("#join input").first()).toHaveValue(/Wisconsin/);
  });

  test("the nav takes the colour of the section under it", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    const nav = page.locator(".cr-nav");
    for (const [id, ground] of [["top", "emerald"], ["features", "ivory"], ["highlights", "emerald"], ["security", "black"], ["launch", "ivory"]] as const) {
      await page.evaluate((i) => {
        document.documentElement.style.scrollBehavior = "auto";
        scrollTo(0, document.getElementById(i)!.getBoundingClientRect().top + scrollY + 4);
      }, id);
      await expect(nav, id).toHaveAttribute("data-ground", ground);
    }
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
    // What the app sends elsewhere, and what App Store Connect's App Privacy answers say it collects.
    for (const fact of ["OpenStreetMap", "Stripe", "crash report", "We do not sell personal information or location"]) expect(privacy.toLowerCase()).toContain(fact.toLowerCase());
    expect(privacy).not.toMatch(/never (share|collect) (your )?location/i);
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
  test("is plain, like the app's launch screen: the logo standing still on flat Emerald", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    // A fresh visit (no referrer from the site), so the opening screen shows.
    await page.goto("/");
    const splash = page.locator(".cr-splash");
    await expect(splash).toHaveCSS("background-color", "rgb(18, 58, 46)");
    await expect(splash).toHaveCSS("background-image", "none");
    // The logo is drawn inline (no file to wait for), and nothing on it moves: no write-on, no
    // canvas, no animation on the logo itself.
    const logo = splash.locator("svg.cr-splash-logo");
    await expect(logo).toBeVisible();
    await expect(logo.locator("path")).toHaveCount(2);
    await expect(splash.locator("canvas, img, script[src]")).toHaveCount(0);
    expect(await logo.evaluate((e) => e.getAnimations().length)).toBe(0);
    // It sits in the middle of the screen.
    const box = (await logo.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.abs(box.x + box.width / 2 - vp.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - vp.height / 2)).toBeLessThan(2);
    // Then it goes, and the page is there.
    await expect(splash).toBeHidden({ timeout: 2500 });
    await expect(page.locator("h1")).toBeVisible();
    assertClean();
  });
});

// How the pages load (Dec 7): what is fetched first, and what is cached. See FontPreload.tsx,
// Splash.tsx and next.config.mjs.
test.describe("loading", () => {
  test("each page preloads its first screen's fonts, and every preloaded font is served", async ({ page, request }) => {
    for (const path of ["/", "/support", "/privacy"]) {
      await page.goto(path);
      const hrefs = await page.locator('link[rel="preload"][as="font"]').evaluateAll((links) => links.map((l) => (l as HTMLLinkElement).href));
      expect(hrefs.length, `${path} preloads its first screen's fonts`).toBeGreaterThan(0);
      // A font file that changes gets a new name; FontPreload.tsx says where to find it.
      for (const href of hrefs) expect((await request.get(href)).status(), `${href} is served`).toBe(200);
    }
  });

  test("the opening screen needs no files of its own", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(r.url()));
    await page.goto("/", { waitUntil: "load" });
    await expect(page.locator(".cr-splash")).toHaveCount(1);
    expect(asked.filter((u) => /splash-writeon|logo-draw\.svg/.test(u))).toEqual([]);
  });

  test("pictures, recordings and scripts in public/ are cached for a while", async ({ request }) => {
    for (const path of ["/kit/ground/grain-emerald.webp", "/kit/lockup-on-emerald.png", "/media/group-chat-poster.jpg"]) {
      const cache = (await request.get(path)).headers()["cache-control"];
      expect(cache, path).toContain("max-age=3600");
      expect(cache, path).toContain("stale-while-revalidate");
    }
  });
});
