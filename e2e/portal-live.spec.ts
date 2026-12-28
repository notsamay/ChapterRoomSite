import { expect, test, type Page } from "@playwright/test";
import { FakeSupabase, MAX_ROWS } from "./fixtures/backend";
import { CHAPTER, ROLES, STATES, type Handle } from "./fixtures/org";
import { expectCopyRules, expectNoSideScroll, watchErrors } from "./helpers";

// The officer portal in live mode against a fake Supabase (TESTING.md §4.6). The "live" project
// serves a build whose NEXT_PUBLIC_SUPABASE_URL is https://e2e-fake.supabase.co; each test plants a
// session for one fixture member and answers every table, function and storage call from
// e2e/fixtures. The fake refuses a select naming a column that 20261201 removed or that a migration
// it hasn't run would add, as the real database does.

async function open(page: Page, viewer: Handle | null = "pres", state: keyof typeof STATES = "storage") {
  const fake = new FakeSupabase(state, viewer);
  await fake.install(page);
  return fake;
}
const ready = (page: Page) => expect(page.locator(".pt-app .pt-head h1")).toBeVisible();
const toast = (page: Page, text: string | RegExp) => expect(page.locator(".pt-toast", { hasText: text })).toBeVisible();

test.describe("access", () => {
  test("signed out shows the sign-in screen", async ({ page }) => {
    await open(page, null);
    await page.goto("/portal");
    await expect(page.getByRole("heading", { name: "Officer portal" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("a member without officer powers is asked to see an officer", async ({ page }) => {
    await open(page, "pat");
    await page.goto("/portal");
    await expect(page.getByRole("heading", { name: "Ask an officer" })).toBeVisible();
    await expect(page.getByText(/can’t open the portal/)).toBeVisible();
  });

  test("an officer gets the portal, in every migration state", async ({ page }) => {
    const { assertClean } = watchErrors(page);
    for (const state of Object.keys(STATES) as (keyof typeof STATES)[]) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      const fake = await open(page, "pres", state);
      await page.goto("/portal");
      await expect(page.locator(".pt-head h1"), `loads in state ${state}`).toHaveText(/, Paula$/);
      // Nothing that state doesn't have yet is ever asked for.
      // (Only the one-column probes ask; the reads that follow don't.)
      if (!STATES[state].sweep) expect(fake.selects("tickets").filter((x) => x.includes("paid_at")).join(" ")).not.toContain("ach_processing_since");
      if (!STATES[state].hardening) {
        expect(fake.selects("admin_audit").every((x) => x === "id")).toBe(true);
        expect(fake.sent.some((s) => s.table === "chapter_bans" || s.table === "group_join_requests")).toBe(false);
        expect(fake.selects("chapters").join(" ")).not.toContain("default_role_id");
      }
      await expectNoSideScroll(page);
      await expectCopyRules(page);
    }
    assertClean();
  });
});

test.describe("part 1", () => {
  test("task 1: loads after 20261201 and reads reviewed_at", async ({ page }) => {
    const fake = await open(page);
    await page.goto("/portal/security");
    await ready(page);
    const sel = fake.selects("security_events")[0];
    expect(sel).toContain("reviewed_at");
    expect(sel.split(",").map((c) => c.trim())).not.toContain("reviewed");
    expect(sel).not.toMatch(/\barchived\b/);
    expect(fake.selects("messages")).toEqual([]);
    await expect(page.getByRole("radio", { name: /Not reviewed \(1\)/ })).toBeVisible();
    await page.getByRole("radio", { name: "Everything" }).click();
    const done = page.locator(".pt-log-row[data-reviewed=true]");
    await expect(done).toHaveCount(1);
    await done.click();
    await expect(page.getByRole("dialog").getByText(/Reviewed by Victor Vice/)).toBeVisible();
  });

  test("task 2: a switch keeps every other power the role has", async ({ page }) => {
    const fake = await open(page);
    await page.goto("/portal/roles");
    await expect(page.locator(".pt-matrix-h", { hasText: "Scan tickets at the door" })).toBeVisible();
    await expect(page.locator(".pt-matrix-h", { hasText: "Give points" })).toBeVisible();
    const sent = page.waitForRequest((r) => r.url().includes("/rpc/set_role_permissions"));
    await page.getByRole("button", { name: "Manage groups for Officer" }).click();
    const body = (await sent).postDataJSON();
    expect(body.p_role_id).toBe("r-officer");
    expect(body.p_keys).toEqual(expect.arrayContaining(["redeem_tickets", "manage_points", "promote_members", "manage_groups"]));
    expect(body.p_keys).toHaveLength(4);
    // The grants were read again right before.
    expect(fake.sent.some((s) => s.table === "role_permissions" && s.query.get("role_id") === "eq.r-officer")).toBe(true);
  });

  test("task 3: polls come from the polls table with poll_results' rules", async ({ page }) => {
    const fake = await open(page);
    await page.goto("/portal/polls");
    await expect(page.getByText("Pizza or tacos?")).toBeVisible();
    await expect(page.locator("tr", { hasText: "Pizza or tacos?" })).toContainText("Committee chat");
    expect(fake.calls("poll_results").length).toBeGreaterThan(0);
    expect(fake.sent.some((s) => s.table === "posts" || s.table === "messages")).toBe(false);

    // Medium, still open: only the head count.
    await page.getByText("Pick the retreat date").click();
    await expect(page.locator(".pt-poll-note")).toContainText(/3 of \d+ voted · Results show when it closes/);
    await expect(page.locator(".pt-results")).not.toContainText("%");
    await expect(page.locator(".pt-voters")).toHaveCount(0);

    // Anonymous: counts, never names, and no Who column.
    await page.goto("/portal/polls?p=poll-anon");
    await expect(page.locator(".pt-results")).toContainText("2 · 67%");
    await expect(page.locator(".pt-voters")).toHaveCount(0);
    await expect(page.locator(".pt-preview .pt-name-link")).toHaveCount(0);
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export" }).click();
    const csv = await (await file).createReadStream().then(async (s) => {
      let out = "";
      for await (const chunk of s) out += chunk;
      return out;
    });
    expect(csv.split("\n")[0]).toBe("Option,Votes");
  });

  test("task 4: a capture loads from storage with the session, as a blob, only when opened", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __revoked: string[] };
      w.__revoked = [];
      const orig = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (u: string) => {
        w.__revoked.push(u);
        orig(u);
      };
    });
    const fake = await open(page);
    await page.goto("/portal/security");
    await ready(page);
    expect(fake.sent.some((s) => s.path.includes("/storage/"))).toBe(false);
    const row = page.locator(".pt-log-row", { hasText: "downloaded media" });
    await expect(row).toBeVisible();
    await row.click();
    const img = page.getByRole("dialog").locator(".pt-capture-shot img");
    await expect(img).toHaveAttribute("src", /^blob:/);
    const src = await img.getAttribute("src");
    expect(fake.sent.some((s) => s.path.includes("/sign"))).toBe(false);
    await page.keyboard.press("Escape");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __revoked: string[] }).__revoked)).toContain(src);
  });

  test("task 5: role pickers offer only roles below yours, and the toast uses the count", async ({ page }) => {
    const fake = await open(page, "officer");
    fake.rpcs.set_members_role = () => 1;
    await page.goto("/portal/members?m=m-vp");
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByLabel("Role")).toBeDisabled();
    await expect(drawer.getByText("Ranked at or above you.")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByLabel("Select Ben Member").check();
    await page.getByLabel("Select Cal Member").check();
    const picker = page.getByRole("region", { name: "Selected members" }).getByLabel("Change role");
    const labels = await picker.locator("option").allTextContents();
    expect(labels).toEqual(["Change role…", "Moderator", "Member"]);
    await picker.selectOption({ label: "Moderator" });
    await page.getByRole("dialog").getByRole("button", { name: "Move 2" }).click();
    await toast(page, "1 moved to Moderator, 1 skipped");
    expect(fake.calls("set_members_role")[0]).toEqual({ p_member_ids: ["m-b", "m-c"], p_role_id: "r-mod" });
  });

  test("task 6: bulk suspend leaves out you, the top role and the founder", async ({ page }) => {
    const fake = await open(page, "vp");
    await page.goto("/portal/members");
    await page.getByLabel("Status").selectOption("active");
    await page.getByLabel("Select all shown").check();
    await page.getByRole("region", { name: "Selected members" }).getByRole("button", { name: "Suspend" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("3 will be skipped:");
    await expect(dialog).toContainText("Paula President (they hold the top role)");
    await expect(dialog).toContainText("Ann Founder (only the top role can suspend or remove the founder)");
    await expect(dialog).toContainText(/skipped:.*\byou\b/);
    await dialog.getByLabel("Reason").fill("Testing");
    await dialog.getByRole("button", { name: /^Suspend/ }).click();
    await toast(page, "7 suspended, 3 skipped");
    const ids = fake.calls("set_members_suspended")[0].p_member_ids as string[];
    expect(ids).toHaveLength(7);
    for (const no of ["m-vp", "m-pres", "m-a"]) expect(ids).not.toContain(no);
  });

  test("task 7: a member with only Create events and moderate sees just their sections", async ({ page }) => {
    await open(page, "mod");
    await page.goto("/portal");
    await ready(page);
    const nav = page.getByRole("navigation", { name: "Portal" });
    await expect(nav.getByRole("link", { name: /Events/ })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Polls/ })).toBeVisible();
    for (const hidden of [/Members/, /Roles and groups/, /Vouchers/, /Security/]) await expect(nav.getByRole("link", { name: hidden })).toHaveCount(0);

    await page.goto("/portal/roles");
    await expect(page.getByText(/needs Admin/)).toBeVisible();
    await expect(page.locator(".pt-switch")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /New group|Rotate/ })).toHaveCount(0);

    await page.goto("/portal/events?event=e-past");
    await expect(page.getByRole("radiogroup", { name: "Attendance for Ann Founder" })).toBeVisible();
    await expect(page.getByRole("tab", { name: /Excuses/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Approve|Deny)/ })).toHaveCount(0);
  });

  test("task 7: a refused switch shows the server's words and puts the real state back", async ({ page }) => {
    const fake = await open(page);
    fake.rpcs.set_role_permissions = () => ({ error: "You do not have permission to manage roles" });
    await page.goto("/portal/roles");
    const sw = page.getByRole("button", { name: "Manage groups for Officer" });
    await expect(sw).toHaveAttribute("aria-pressed", "false");
    await sw.click();
    await toast(page, "You do not have permission to manage roles");
    await expect(sw).toHaveAttribute("aria-pressed", "false");
  });

  test("task 8: every type the app logs shows, media_exported included", async ({ page }) => {
    await open(page);
    await page.goto("/portal/security");
    await expect(page.locator(".pt-log-row", { hasText: "downloaded media" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Not reviewed \(1\)/ })).toBeVisible();
  });

  test("task 9: the roster is the event's people who had joined before it started", async ({ page }) => {
    await open(page);
    await page.goto("/portal/events?event=e-past");
    const sheet = page.locator(".pt-attendance");
    await expect(sheet).toContainText("Oscar Officer"); // in the event's chat
    await expect(sheet).toContainText("Ben Member");
    await expect(sheet).not.toContainText("Lia Late"); // joined after it started
    await expect(sheet).not.toContainText("Sam Suspended");
  });

  test("tasks 10 and 11: who owes a voucher, processing bank payments and guests-only vouchers", async ({ page }) => {
    await open(page);
    await page.goto("/portal/vouchers?v=v-req");
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(4);
    await expect(page.locator("tr", { hasText: "Ann Founder" })).toContainText("Paid");
    await expect(page.locator("tr", { hasText: "Ben Member" })).toContainText("Processing");
    await expect(page.locator("tr", { hasText: "Pat Plain" })).toContainText("overdue");
    await expect(page.locator("tr", { hasText: "Cal Member" })).toContainText("Excused");
    await expect(page.locator(".pt-stat", { hasText: "Overdue" }).locator(".pt-stat-num")).toHaveText("1");

    await page.goto("/portal/vouchers?v=v-guests");
    await expect(page.getByText(/Sold to guests only/)).toBeVisible();
    await expect(page.getByText(/overdue/)).toHaveCount(0);
  });

  test("task 12: the sidebar counts are officer_waiting_counts()", async ({ page }) => {
    await open(page);
    await page.goto("/portal");
    await ready(page);
    const count = (href: string) => page.locator(`.pt-nav a[href="${href}"] .pt-count span[aria-hidden="true"]`);
    await expect(count("/portal/events")).toHaveText("2");
    await expect(count("/portal/vouchers")).toHaveText("3");
    await expect(count("/portal/security")).toHaveText("7");
  });

  test("task 13: Close poll and the New poll form", async ({ page }) => {
    await open(page);
    await page.goto("/portal/polls?p=poll-med");
    await page.getByRole("button", { name: "Close poll" }).click();
    const sent = page.waitForRequest((r) => r.url().includes("/rpc/close_poll"));
    await page.getByRole("dialog").getByRole("button", { name: "Close poll" }).click();
    expect((await sent).postDataJSON()).toEqual({ p_poll_id: "poll-med" });

    await page.goto("/portal/polls");
    await page.getByRole("button", { name: "New poll" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radiogroup", { name: "Security" }).getByRole("radio", { name: "Medium" }).click();
    await expect(dialog.locator("option", { hasText: "Stays open" })).toHaveAttribute("disabled", "");
    await expect(dialog.getByRole("radiogroup", { name: "Security" }).getByRole("radio", { name: "Max" })).toBeVisible();
  });

  test("task 13: Max isn't offered without Manage security", async ({ page }) => {
    await open(page, "mod");
    await page.goto("/portal/polls");
    await page.getByRole("button", { name: "New poll" }).click();
    const levels = page.getByRole("dialog").getByRole("radiogroup", { name: "Security" }).getByRole("radio");
    await expect(levels).toHaveText(["Off", "Medium"]);
  });

  test("task 14: Remind sends voucher_remind and toasts its count", async ({ page }) => {
    const fake = await open(page);
    await page.goto("/portal/vouchers?v=v-req");
    await page.getByRole("button", { name: /^Remind 1 not paid/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Send/ }).click();
    await toast(page, "Reminder sent to 2 members");
    expect(fake.calls("voucher_remind")[0]).toEqual({ p_event_id: "v-req", p_member_id: null });
    expect(fake.sent.some((s) => s.table === "tickets" && s.method !== "GET" && s.method !== "HEAD")).toBe(false);
  });
});

test.describe("part 2 (20261202 and 20261203)", () => {
  test("an Admin who isn't the top role can't suspend a higher Admin", async ({ page }) => {
    const fake = await open(page, "exec", "hardening");
    await page.goto("/portal/members?m=m-vp");
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByRole("button", { name: "Suspend" })).toBeDisabled();
    await expect(drawer.getByRole("button", { name: "Remove from org" })).toBeDisabled();
    await expect(drawer.getByText("Ranked at or above you.").first()).toBeVisible();
    await expect.poll(() => fake.calls("can_act_on")).toContainEqual({ p_target: "m-vp" });
  });

  test("the Payouts switch is locked for an Admin without Payouts, and other switches stay as they are", async ({ page }) => {
    const fake = await open(page, "vp", "hardening");
    await page.goto("/portal/roles");
    const payouts = page.getByRole("button", { name: "Payouts for Officer" });
    await expect(payouts).toBeDisabled();
    await expect(payouts).toHaveAttribute("title", "Only someone with Payouts can give or remove Payouts");
    await expect(page.getByRole("button", { name: "Manage groups for Executive" })).toHaveAttribute("title", "Comes with Admin");
    await expect(page.getByRole("button", { name: "Payouts for Executive" })).not.toHaveAttribute("title", "Comes with Admin");
    await expect(page.getByRole("button", { name: "Manage groups for President" })).toBeDisabled();
    const sent = page.waitForRequest((r) => r.url().includes("/rpc/set_role_permissions"));
    await page.getByRole("button", { name: "Manage groups for Officer" }).click();
    expect([...(await sent).postDataJSON().p_keys].sort()).toEqual(["manage_groups", "manage_points", "promote_members", "redeem_tickets"]);
    await expect.poll(() => fake.calls("set_role_permissions")).toHaveLength(1);
  });

  test("a voucher with a paid ticket offers Archive, not Delete", async ({ page }) => {
    const fake = await open(page, "pres", "hardening");
    await page.goto("/portal/vouchers?v=v-req");
    await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await page.getByRole("button", { name: "Archive" }).click();
    await expect.poll(() => fake.calls("archive_event")).toContainEqual({ p_event_id: "v-req" });
  });

  test("the activity log lists a role change after one is made", async ({ page }) => {
    await open(page, "pres", "hardening");
    await page.goto("/portal/roles");
    const sent = page.waitForResponse((r) => r.url().includes("/rpc/set_role_permissions"));
    await page.getByRole("button", { name: "Manage groups for Officer" }).click();
    await sent;
    await page.getByRole("navigation", { name: "Portal" }).getByRole("link", { name: /Security/ }).click();
    const log = page.getByRole("region", { name: "Activity log" });
    await expect(log).toContainText("Paula President changed the powers of Officer");
    await log.getByRole("radio", { name: "Money" }).click();
    await expect(log).not.toContainText("changed the powers of");
  });

  test("bans, the default role, join policies and code limits show once 20261202 has run", async ({ page }) => {
    const fake = await open(page, "pres", "hardening");
    await page.goto("/portal/members");
    const bans = page.getByRole("region", { name: "Banned" });
    await expect(bans).toContainText("A former member");
    await bans.getByRole("button", { name: "Unban" }).click();
    await expect.poll(() => fake.calls("unban_member")).toContainEqual({ p_member_id: "m-gone" });

    await page.goto("/portal/roles");
    await expect(page.getByLabel("New members join as")).toHaveValue("r-member");
    await page.goto("/portal/roles?tab=groups");
    await expect(page.getByLabel("Who can join Build Team")).toHaveValue("approval");
    await expect(page.getByRole("region", { name: "Requests to join" })).toContainText("Cal Member");
    await page.goto("/portal/roles?tab=codes");
    await expect(page.locator(".pt-code-card", { hasText: "Member" }).first()).toContainText("used 3 of 20");
  });

  test("after 20261203 the catalog's new labels show and attendance needs Create events", async ({ page }) => {
    await open(page, "pres", "explicit");
    await page.goto("/portal/roles");
    await expect(page.locator(".pt-matrix-h", { hasText: /^Create events$/ })).toBeVisible();
    await expect(page.locator(".pt-matrix-h", { hasText: /^Moderate$/ })).toBeVisible();
    await expect(page.locator(".pt-matrix-h", { hasText: /^Payouts$/ })).toBeVisible();
  });

  test("your own excuse has no Approve or Deny", async ({ page }) => {
    await open(page, "vp", "hardening");
    await page.goto("/portal/events?tab=excuses");
    const ben = page.locator(".pt-excuse", { hasText: "Ben Member" });
    const mine = page.locator(".pt-excuse", { hasText: "Victor Vice" });
    await expect(ben.getByRole("button", { name: "Approve" })).toBeVisible();
    await expect(mine).toContainText("Your own: another officer decides");
    await expect(mine.getByRole("button", { name: /Approve|Deny/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Approve all/ })).toHaveCount(0);
  });
});

// ── Big orgs and quick changes ───────────────────────────────────────────────────────────────────

test.describe("big orgs", () => {
  /** [people] more members, each with a reply to every one of [events] past events. */
  function grow(fake: FakeSupabase, people: number, events: number) {
    const t = fake.tables;
    const past = t.events.find((e) => e.id === "e-past")!;
    const joined = new Date(Date.now() - 300 * 864e5).toISOString();
    for (let i = 0; i < people; i++) {
      const n = String(i).padStart(4, "0");
      t.members.push({ id: `big-${n}`, chapter_id: CHAPTER, first_name: "Big", last_name: n, role_id: ROLES.member.id, prior_role_id: null, suspended: false, created_at: joined });
    }
    for (let e = 0; e < events; e++) {
      t.events.push({ ...past, id: `big-e${e}`, title: `Big meeting ${e}`, space_chat_id: null, space_feed_id: null, audience_roles: [ROLES.member.id], audience_groups: [] });
      for (let i = 0; i < people; i++) {
        const n = String(i).padStart(4, "0");
        t.event_rsvps.push({ id: `big-r${e}-${n}`, event_id: `big-e${e}`, chapter_id: CHAPTER, member_id: `big-${n}`, status: "going", attendance_status: "present", checked_in_at: past.starts_at, excuse_category: null, excuse_status: null, updated_at: past.starts_at });
      }
    }
  }

  test("replies past the server's 1,000-row answer all count", async ({ page }) => {
    const fake = await open(page);
    grow(fake, 260, 9);
    expect(fake.tables.event_rsvps.length).toBeGreaterThan(2 * MAX_ROWS);
    await page.goto("/portal/events?event=big-e8");
    // Every one of the last event's 260 replies, which are all past row 2,000.
    await expect(page.locator(".pt-attendance tr", { hasText: "Big 0259" }).getByRole("radio", { name: "On time" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('.pt-attendance [role="radio"][data-k="present"][aria-checked="true"]')).toHaveCount(260);
  });

  test("a long list draws every row without a scroll, and search finds one far down", async ({ page }) => {
    const fake = await open(page);
    grow(fake, 260, 1);
    await page.goto("/portal/members");
    await expect(page.locator("tbody tr", { hasText: "Big 0" })).toHaveCount(260);
    await page.locator(".pt-main .pt-search input").fill("big 0259");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr")).toContainText("Big 0259");
  });

  test("names on screen don't ask the site for their pages until one is pointed at", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      if (/\/portal\/members\?m=/.test(r.url())) asked.push(r.url());
    });
    await open(page);
    await page.goto("/portal/events?event=e-past");
    const name = page.locator(".pt-attendance .pt-name-link").first();
    await expect(name).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
    await name.hover();
    await expect.poll(() => asked.length).toBe(1);
  });
});

test.describe("a change", () => {
  test("reads back only what it touched, and shows", async ({ page }) => {
    const fake = await open(page);
    await page.goto("/portal/security");
    const review = page.getByRole("button", { name: "Mark reviewed" }).first();
    await expect(review).toBeVisible();
    await page.waitForLoadState("networkidle");
    const before = fake.sent.length;
    await review.click();
    await expect(page.getByRole("radio", { name: /^Not reviewed\s*$/ })).toBeVisible();
    await expect.poll(() => fake.sent.slice(before).some((s) => s.table === "security_events")).toBe(true);
    await page.waitForLoadState("networkidle");
    const after = new Set(fake.sent.slice(before).map((s) => s.fn ?? s.table));
    expect(Array.from(after).filter((x) => !["mark_security_reviewed", "security_events", "officer_waiting_counts", "admin_audit"].includes(String(x)))).toEqual([]);
    await expect(page.getByRole("radio", { name: /^Not reviewed\s*$/ })).toBeVisible();
  });

  test("a refused attendance mark goes back to what the server has", async ({ page }) => {
    const fake = await open(page);
    fake.rpcs.set_attendance_status = () => ({ error: "That event is locked" });
    await page.goto("/portal/events?event=e-past");
    const row = page.locator(".pt-attendance tr", { hasText: "Ben Member" });
    const was = row.locator('[role="radio"][aria-checked="true"]');
    await expect(row).toBeVisible();
    const had = (await was.count()) ? await was.first().getAttribute("data-k") : null;
    const other = had === "absent" ? "Late" : "Missed";
    await row.getByRole("radio", { name: other }).click();
    await toast(page, "That event is locked");
    await expect(row.getByRole("radio", { name: other })).toHaveAttribute("aria-checked", "false");
    if (had) await expect(row.locator(`[data-k="${had}"]`)).toHaveAttribute("aria-checked", "true");
  });
});
