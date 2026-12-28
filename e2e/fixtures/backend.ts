import type { Page, Route } from "@playwright/test";
import { DROPPED, makeTables, NOT_YET, POLL_RESULTS, PEOPLE, ROLES, SPACES, STATES, WAITING, id, type Handle, type Migrations, type Row } from "./org";

// A fake Supabase for the simulated-live portal tests (TESTING.md §4.6). The live test server is
// built with NEXT_PUBLIC_SUPABASE_URL pointing here; page.route() answers PostgREST reads per
// table, the app's functions (rpc/...) and storage downloads from the fixture org, and records
// every request so tests can check the select lists and the bodies sent. Like the real database
// it refuses a select that names a column a migration removed or hasn't added yet.

export const SB = "https://e2e-fake.supabase.co";
/** Supabase's default cap on the rows in one answer. */
export const MAX_ROWS = 1000;

export type Sent = { method: string; path: string; table?: string; fn?: string; select?: string; query: URLSearchParams; body: Row | null };
type Answer = { status?: number; json?: unknown } | undefined;

export class FakeSupabase {
  readonly m: Migrations;
  readonly tables: Record<string, Row[]>;
  readonly sent: Sent[] = [];
  /** Per-function overrides: return a value, or { error } to refuse with the server's message. */
  readonly rpcs: Record<string, (body: Row) => unknown> = {};

  constructor(
    state: keyof typeof STATES | Migrations = "storage",
    readonly viewer: Handle | null = "pres"
  ) {
    this.m = typeof state === "string" ? STATES[state] : state;
    this.tables = makeTables(this.m);
  }

  /** Plants a signed-in session (unless signed out) and answers every call to the fake project. */
  async install(page: Page) {
    if (this.viewer) {
      const uid = id(this.viewer);
      await page.addInitScript((u) => {
        const s = {
          access_token: "e2e-access-token",
          refresh_token: "e2e-refresh-token",
          token_type: "bearer",
          expires_in: 3600 * 24,
          expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
          user: { id: u, aud: "authenticated", role: "authenticated", email: "officer@example.edu", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
        };
        try {
          localStorage.setItem("cr-portal-auth", JSON.stringify(s));
        } catch {}
      }, uid);
    }
    await page.route(`${SB}/**`, (route) => this.handle(route));
  }

  selects(table: string) {
    return this.sent.filter((s) => s.table === table && s.select !== undefined).map((s) => s.select!);
  }
  calls(fn: string) {
    return this.sent.filter((s) => s.fn === fn).map((s) => s.body ?? {});
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    let body: Row | null = null;
    try {
      body = req.postData() ? (JSON.parse(req.postData()!) as Row) : null;
    } catch {
      body = null;
    }
    // A wildcard doesn't cover Authorization, so echo what the browser asks to send.
    const asked = req.headers()["access-control-request-headers"] ?? "authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, range";
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": asked, "access-control-allow-methods": "GET, POST, PATCH, DELETE, HEAD, OPTIONS", "access-control-expose-headers": "content-range" };
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });

    const reply = (status: number, json: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, headers: { ...cors, "content-type": "application/json", ...headers }, body: method === "HEAD" ? "" : JSON.stringify(json) });

    if (url.pathname.startsWith("/auth/v1/")) {
      const uid = this.viewer ? id(this.viewer) : null;
      return reply(200, uid ? { id: uid, aud: "authenticated", role: "authenticated" } : {});
    }
    if (url.pathname.startsWith("/storage/v1/")) {
      this.sent.push({ method, path: url.pathname, query: url.searchParams, body });
      if (url.pathname.includes("/sign")) return reply(400, { message: "signed links are not used" });
      // A 1x1 PNG: what was on their screen.
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6X6L6kAAAAASUVORK5CYII=", "base64");
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "image/png" }, body: png });
    }

    const rest = url.pathname.replace(/^\/rest\/v1\//, "");
    if (rest.startsWith("rpc/")) {
      const fn = rest.slice(4);
      this.sent.push({ method, path: url.pathname, fn, query: url.searchParams, body });
      const out = this.rpc(fn, body ?? {});
      return reply(out?.status ?? 200, out?.json ?? null);
    }

    const table = rest;
    const select = url.searchParams.get("select") ?? "*";
    this.sent.push({ method, path: url.pathname, table, select, query: url.searchParams, body });
    const cols = select.split(",").map((c) => c.trim().split("(")[0].split(":")[0]);
    for (const n of NOT_YET) {
      if (n.table !== table || this.m[n.needs]) continue;
      if (!n.column) return reply(404, { code: "42P01", message: `relation "public.${table}" does not exist` });
      if (cols.includes(n.column)) return reply(400, { code: "42703", message: `column ${table}.${n.column} does not exist` });
    }
    if (this.m.storage) for (const c of DROPPED[table] ?? []) if (cols.includes(c)) return reply(400, { code: "42703", message: `column ${table}.${c} does not exist` });

    let list = [...(this.tables[table] ?? [])];
    for (const [k, v] of Array.from(url.searchParams.entries())) {
      if (["select", "order", "limit", "offset"].includes(k)) continue;
      if (v.startsWith("eq.")) list = list.filter((r) => String(r[k]) === v.slice(3));
      else if (v.startsWith("in.(")) {
        const set = v.slice(4, -1).split(",").map((x: string) => x.replace(/^"|"$/g, ""));
        list = list.filter((r) => set.includes(String(r[k])));
      }
    }
    // Like the real server, never more than MAX_ROWS in one answer, and no error to say so.
    const total = list.length;
    const from = Number(url.searchParams.get("offset") ?? 0);
    list = list.slice(from, from + Math.min(Number(url.searchParams.get("limit") ?? MAX_ROWS), MAX_ROWS));
    const shaped = cols.includes("*") ? list : list.map((r) => Object.fromEntries(cols.filter((c) => c in r).map((c) => [c, r[c]])));
    return reply(200, shaped, { "content-range": `${shaped.length ? `${from}-${from + shaped.length - 1}` : "*"}/${(req.headers()["prefer"] ?? "").includes("count=exact") ? total : "*"}` });
  }

  private rpc(fn: string, body: Row): Answer {
    const custom = this.rpcs[fn];
    if (custom) {
      const v = custom(body) as { error?: string } | unknown;
      if (v && typeof v === "object" && "error" in (v as Row)) return { status: 400, json: { code: "P0001", message: (v as { error: string }).error, details: null, hint: null } };
      return { json: v };
    }
    const me = this.viewer ? id(this.viewer) : null;
    const roles = Object.values(ROLES);
    const rankOf = (mid: string) => {
      const m = this.tables.members.find((x) => x.id === mid);
      const r = roles.find((x) => x.id === (m?.suspended ? m?.prior_role_id : m?.role_id));
      return r?.rank ?? 99999;
    };
    switch (fn) {
      case "officer_waiting_counts":
        return { json: { ...WAITING, ...(this.m.hardening ? { group_requests: 1 } : {}) } };
      case "poll_results":
        return { json: POLL_RESULTS.filter((r) => ((body.p_poll_ids as string[]) ?? []).includes(r.poll_id as string)) };
      case "space_members": {
        const ids = SPACES[body.p_space_id as string];
        return ids ? { json: ids } : { status: 400, json: { message: "You are not in this space" } };
      }
      case "get_role_invite_codes":
        return {
          json: [ROLES.member, ROLES.mod].map((r) => ({ role_id: r.id, code: `${r.name.slice(0, 2).toUpperCase()}CODE12`, expires_at: new Date(Date.now() + 5 * 3_600_000).toISOString(), ...(this.m.hardening ? { max_uses: r.id === ROLES.member.id ? 20 : null, uses: 3 } : {}) })),
        };
      case "can_act_on": {
        if (!me) return { json: false };
        const top = me === id("pres");
        return { json: top || rankOf(me) < rankOf(body.p_target as string) };
      }
      case "set_role_permissions": {
        const role = body.p_role_id as string;
        this.tables.role_permissions = [...this.tables.role_permissions.filter((g) => g.role_id !== role), ...((body.p_keys as string[]) ?? []).map((k) => ({ role_id: role, permission_key: k }))];
        if (this.m.hardening) {
          const who = PEOPLE[this.viewer ?? "pres"];
          this.tables.admin_audit.unshift({ id: `au-${Date.now()}`, chapter_id: "c-fixture", actor_id: who[0], actor_name: `${who[1]} ${who[2]}`, action: "role.powers", target_type: "role", target_id: role, target_name: roles.find((r) => r.id === role)?.name, details: {}, created_at: new Date().toISOString() });
        }
        return { json: null };
      }
      case "set_members_role":
      case "set_members_suspended":
        return { json: ((body.p_member_ids as string[]) ?? []).length };
      case "voucher_remind":
        return { json: body.p_member_id ? 1 : 2 };
      case "mark_security_reviewed": {
        const row = this.tables.security_events.find((s) => s.id === body.p_event_id);
        if (row) {
          row.reviewed_at = new Date().toISOString();
          row.reviewed_by = me;
        }
        return { json: null };
      }
      default:
        return { json: null };
    }
  }
}
