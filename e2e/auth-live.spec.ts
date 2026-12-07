import { devices, expect, test, type Page } from "@playwright/test";
import { expectNoSideScroll, watchErrors } from "./helpers";

// Account emails and the portal's sign-in against a fake Supabase Auth. The "live" project serves a
// build whose NEXT_PUBLIC_SUPABASE_URL is https://e2e-fake.supabase.co; page.route() answers
// /auth/v1/* the way the hosted Supabase Auth answers, and records what the page sent.

const SB = "https://e2e-fake.supabase.co";
const USER = { id: "8d0f3f43-2b7e-4e8b-9a52-5f1a8a1b7c01", aud: "authenticated", role: "authenticated", email: "jordan@wisc.edu", app_metadata: {}, user_metadata: {}, created_at: "2026-11-30T00:00:00Z" };
const SESSION = { access_token: "e2e.access.token", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "e2e-refresh", user: USER };
const EXPIRED = { status: 403, json: { code: "otp_expired", error_code: "otp_expired", msg: "Email link is invalid or has expired" } };

type Answer = { status: number; json: unknown };
type Sent = { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> | null };

async function fakeAuth(page: Page, answers: Partial<Record<string, Answer>> = {}) {
  const sent: Sent[] = [];
  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const asked = req.headers()["access-control-request-headers"] ?? "authorization, apikey, content-type, x-client-info, x-supabase-api-version";
    // Supabase Auth exposes its API version header, which is what lets supabase-js read error codes.
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": asked, "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS", "access-control-expose-headers": "x-supabase-api-version" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postData() ? JSON.parse(req.postData()!) : null;
    } catch {}
    const path = url.pathname.replace(/^\/auth\/v1/, "");
    sent.push({ method: req.method(), path, query: url.searchParams, body });
    const key = `${req.method()} ${path}`;
    const defaults: Record<string, Answer> = {
      "POST /verify": { status: 200, json: SESSION },
      "PUT /user": { status: 200, json: USER },
      "POST /logout": { status: 204, json: null },
      "POST /resend": { status: 200, json: {} },
      "POST /recover": { status: 200, json: {} },
      "POST /token": { status: 400, json: { code: "invalid_credentials", error_code: "invalid_credentials", msg: "Invalid login credentials" } },
    };
    const a = answers[key] ?? defaults[key] ?? { status: 404, json: { msg: `not faked: ${key}` } };
    return route.fulfill({
      status: a.status,
      headers: { ...cors, "content-type": "application/json", "x-supabase-api-version": "2024-01-01" },
      body: a.status === 204 ? "" : JSON.stringify(a.json),
    });
  });
  return { sent, calls: (key: string) => sent.filter((s) => `${s.method} ${s.path}` === key) };
}

test.describe("confirming a new account", () => {
  test("nothing is used up until the button is pressed", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    const fake = await fakeAuth(page);
    await page.goto("/auth/confirm?token_hash=pkce_abc123&type=email");
    await expect(page.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
    // What a mail scanner does: open the page. That must not spend the link.
    await page.waitForTimeout(500);
    expect(fake.calls("POST /verify")).toHaveLength(0);

    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page.getByRole("heading", { name: "You’re confirmed" })).toBeVisible();
    const verify = fake.calls("POST /verify");
    expect(verify).toHaveLength(1);
    expect(verify[0].body).toMatchObject({ token_hash: "pkce_abc123", type: "email" });
    // The session the check made is ended, not kept in this browser.
    expect(fake.calls("POST /logout")).toHaveLength(1);
    const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("auth")));
    expect(stored).toEqual([]);
    await expectNoSideScroll(page);
    assertClean();
  });

  test("an expired link offers a new one", async ({ page }) => {
    const fake = await fakeAuth(page, { "POST /verify": EXPIRED });
    await page.goto("/auth/confirm?token_hash=old&type=email");
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
    await page.getByLabel("Email").fill("jordan@wisc.edu");
    await page.getByRole("button", { name: "Send a new link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    const resend = fake.calls("POST /resend");
    expect(resend).toHaveLength(1);
    expect(resend[0].body).toMatchObject({ type: "signup", email: "jordan@wisc.edu" });
    expect(resend[0].query.get("redirect_to")).toMatch(/\/auth\/confirm$/);
  });

  test("a resend too soon says how long to wait", async ({ page }) => {
    await fakeAuth(page, {
      "POST /verify": EXPIRED,
      "POST /resend": { status: 429, json: { code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 41 seconds." } },
    });
    await page.goto("/auth/confirm?token_hash=old&type=email");
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await page.getByLabel("Email").fill("jordan@wisc.edu");
    await page.getByRole("button", { name: "Send a new link" }).click();
    await expect(page.locator("p[role=alert]")).toHaveText("Wait 41 seconds, then try again.");
  });

  test("an older link that already failed shows the expired page", async ({ page }) => {
    await fakeAuth(page);
    await page.goto("/auth/confirm#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  });

  test("an older link that worked is confirmed, and its tokens leave the address bar", async ({ page }) => {
    const fake = await fakeAuth(page);
    await page.goto("/auth/confirm#access_token=old.access&expires_in=3600&refresh_token=r1&token_type=bearer&type=signup");
    await expect(page.getByRole("heading", { name: "You’re confirmed" })).toBeVisible();
    expect(page.url()).not.toContain("access_token");
    expect(fake.calls("POST /verify")).toHaveLength(0);
  });
});

test.describe("setting a new password", () => {
  test("checks the link only when saving, then sets the password", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    const fake = await fakeAuth(page);
    await page.goto("/auth/confirm?token_hash=pkce_reset1&type=recovery");
    await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
    await page.waitForTimeout(300);
    expect(fake.calls("POST /verify")).toHaveLength(0);
    await page.getByLabel("New password").fill("a brand new one");
    await page.getByLabel("Type it again").fill("a brand new one");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
    expect(fake.calls("POST /verify")[0].body).toMatchObject({ token_hash: "pkce_reset1", type: "recovery" });
    expect(fake.calls("PUT /user")[0].body).toMatchObject({ password: "a brand new one" });
    expect(fake.calls("POST /logout")).toHaveLength(1);
    assertClean();
  });

  test("a refused password can be changed and saved without a new link", async ({ page }) => {
    let tries = 0;
    const fake = await fakeAuth(page);
    await page.route(`${SB}/auth/v1/user`, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      tries++;
      return route.fulfill({
        status: tries === 1 ? 422 : 200,
        headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "x-supabase-api-version", "content-type": "application/json", "x-supabase-api-version": "2024-01-01" },
        body: JSON.stringify(tries === 1 ? { code: "same_password", msg: "New password should be different from the old password." } : USER),
      });
    });
    await page.goto("/auth/confirm?token_hash=pkce_reset2&type=recovery");
    await page.getByLabel("New password").fill("the old password");
    await page.getByLabel("Type it again").fill("the old password");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.locator("p[role=alert]")).toHaveText("That’s your current password. Choose a new one.");
    await page.getByLabel("New password").fill("a different one");
    await page.getByLabel("Type it again").fill("a different one");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
    expect(fake.calls("POST /verify"), "the link is checked once").toHaveLength(1);
  });

  test("an expired reset link sends a new reset link", async ({ page }) => {
    const fake = await fakeAuth(page, { "POST /verify": EXPIRED });
    await page.goto("/auth/confirm?token_hash=old&type=recovery");
    await page.getByLabel("New password").fill("a brand new one");
    await page.getByLabel("Type it again").fill("a brand new one");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
    await page.getByLabel("Email").fill("jordan@wisc.edu");
    await page.getByRole("button", { name: "Send a new reset link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(fake.calls("POST /recover")[0].body).toMatchObject({ email: "jordan@wisc.edu" });
  });
});

test.describe("on a phone", () => {
  // The live project is a computer; these use a phone's screen and browser.
  const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
  void _ignored;
  test.use(pixel);

  test("confirming ends with a way back into the app", async ({ page }) => {
    await fakeAuth(page);
    await page.goto("/auth/confirm?token_hash=pkce_abc&type=email");
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page.getByRole("link", { name: "Open Chapter Room" })).toHaveAttribute("href", "chapterroom://auth-callback");
    await expectNoSideScroll(page);
  });
});

test.describe("portal sign-in", () => {
  const signIn = async (page: Page) => {
    await page.goto("/portal");
    await page.getByLabel("Email").fill("officer@wisc.edu");
    await page.getByLabel("Password").fill("correct horse");
    await page.getByRole("button", { name: "Sign in" }).click();
  };

  test("a wrong password says so", async ({ page }) => {
    await fakeAuth(page);
    await signIn(page);
    await expect(page.locator("p[role=alert]")).toHaveText("That email and password don’t match an account.");
    await expect(page.getByRole("button", { name: "Send the link again" })).toHaveCount(0);
  });

  test("an unconfirmed address can have the link sent again", async ({ page }) => {
    const fake = await fakeAuth(page, { "POST /token": { status: 400, json: { code: "email_not_confirmed", msg: "Email not confirmed" } } });
    await signIn(page);
    await expect(page.locator("p[role=alert]")).toContainText("Confirm your email first");
    await page.getByRole("button", { name: "Send the link again" }).click();
    await expect(page.getByRole("status")).toContainText("Open the link we emailed to officer@wisc.edu");
    expect(fake.calls("POST /resend")[0].body).toMatchObject({ type: "signup", email: "officer@wisc.edu" });
  });

  test("Forgot password sends a reset link that lands on the website", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    const fake = await fakeAuth(page);
    await page.goto("/portal");
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    await page.getByLabel("Email").fill("officer@wisc.edu");
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    const recover = fake.calls("POST /recover");
    expect(recover[0].body).toMatchObject({ email: "officer@wisc.edu" });
    expect(recover[0].query.get("redirect_to")).toMatch(/\/auth\/confirm$/);
    await page.getByRole("button", { name: "Back to sign in" }).click();
    await expect(page.getByRole("heading", { name: "Officer portal" })).toBeVisible();
    assertClean();
  });
});
