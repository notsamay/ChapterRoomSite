import { expect, type Page } from "@playwright/test";

/** Collects uncaught page errors and console errors; call `assertClean()` at the end of a test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // Media that a headless browser can't play is noise, not a bug.
    if (m.type() === "error" && !/Failed to load resource|NotAllowedError|AbortError/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return { assertClean: () => expect(errors, errors.join("\n")).toEqual([]) };
}

/** Nothing on the page may make it wider than the screen. */
export async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra, "page is wider than the screen").toBeLessThanOrEqual(0);
}

/** Words the site's copy must never use (see TESTING.md, "Copy rules"). Recordings are exempt. */
export const BANNED_WORDS = [/\bdues\b/i, /\bbrothers?\b/i, /\bpledges?\b/i, /\badmin mode\b/i];

export async function expectCopyRules(page: Page) {
  const text = await page.evaluate(() => document.body.innerText);
  for (const w of BANNED_WORDS) expect(text, `copy uses ${w}`).not.toMatch(w);
}
