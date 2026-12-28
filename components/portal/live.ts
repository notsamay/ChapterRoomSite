import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADMIN,
  CREATE_EVENTS,
  powerLine,
  rolePowers,
  sortPowers,
  type AttendanceStatus,
  type AuditEntry,
  type Ban,
  type Chapter,
  type Fee,
  type Feed,
  type GroupRequest,
  type Member,
  type OrgEvent,
  type Payment,
  type Poll,
  type Power,
  type PowerKey,
  type Rsvp,
  type SecurityEvent,
  type SecurityType,
  type Server,
  type Waiting,
} from "./data";

// Reads the signed-in member's org from the app's Supabase tables into the portal's Chapter
// shape. Everything is read as that member, so row-level security decides what comes back,
// exactly as it does in the app.
//
// Liam runs his migrations when he's ready, so the portal works before, between and after each:
// it probes once per load and only selects a column, or calls a function, once the migration that
// adds it has run. It never selects a column 20261201 removed.
//
// A full read is three trips: who you are and what's live, then every table at once, then what
// depends on those (poll results, the people in a chat, invite codes). After a change only the
// tables it can touch are read again (OrgReader.read(["rsvps", ...])), and the org is put together
// from the rows already here.

export class PortalAccessError extends Error {}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Result = { data: unknown; error: { message: string } | null };

async function rows(q: PromiseLike<Result>, what: string): Promise<Row[]> {
  const { data, error } = await q;
  if (error) throw new Error(`Couldn't load ${what}: ${error.message}`);
  return (data as Row[] | null) ?? [];
}

// The server sends at most this many rows per answer (Supabase's default), and cuts the rest off
// without an error: a big org's RSVPs, payments and fee lists run past it.
const PAGE = 1000;
type Paged = PromiseLike<Result & { count?: number | null }>;
/** Every row of a read that can run past one answer. [page] must keep a fixed order, so no row is skipped or read twice. */
async function every(page: (from: number, to: number) => Paged, what: string): Promise<Row[]> {
  const read = async (from: number) => {
    const { data, error, count } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`Couldn't load ${what}: ${error.message}`);
    return { rows: (data as Row[] | null) ?? [], total: count ?? null };
  };
  const first = await read(0);
  const step = first.rows.length;
  if (!step || first.total === null || first.total <= step) return first.rows;
  const starts = Array.from({ length: Math.ceil((first.total - step) / step) }, (_, k) => step * (k + 1));
  const rest = await Promise.all(starts.map(read));
  // A server that answers with fewer rows than asked has more behind each page; [step] is what it
  // really sends, so the pages meet and only the overlap has to go.
  return [first.rows, ...rest.map((r) => r.rows.slice(0, step))].flat();
}
/** For reads a member may not be allowed, or a table a migration hasn't added yet: none instead of failing. */
async function maybe(q: PromiseLike<Result>): Promise<Row[] | null> {
  try {
    const { data, error } = await q;
    return error ? null : ((data as Row[] | null) ?? []);
  } catch {
    return null;
  }
}
async function ok(q: PromiseLike<Result>) {
  try {
    return !(await q).error;
  } catch {
    return false;
  }
}

/** Which migrations have run: 20261130 adds tickets.ach_processing_since, 20261202 adds admin_audit. (20261203 adds the create_events power: read from the catalog.) */
async function probe(sb: SupabaseClient): Promise<Omit<Server, "explicit">> {
  // Plain GETs, not head requests: supabase-js reads a 404 with an empty body (which is all a HEAD
  // on a missing table gets back) as success, so a head probe would say a missing table exists.
  const [sweep, hardening] = await Promise.all([
    ok(sb.from("tickets").select("ach_processing_since").limit(1)),
    ok(sb.from("admin_audit").select("id").limit(1)),
  ]);
  return { sweep: sweep || hardening, hardening };
}

// A capture's object key is a path in the private security-captures bucket, or an old full URL.
const BUCKET = "security-captures";
function capturePath(key: unknown) {
  const k = String(key ?? "");
  const at = k.indexOf(`/${BUCKET}/`);
  if (at >= 0) return decodeURIComponent(k.slice(at + BUCKET.length + 2).split("?")[0]);
  return k.includes("/") && !k.startsWith("http") ? k : "";
}

/** The captured frame, fetched with the officer's session (no shareable link), as a blob: URL to revoke later. */
export async function captureBlobUrl(sb: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await sb.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  return URL.createObjectURL(data);
}

const SEC_TYPES = new Set<SecurityType>(["screenshot_taken", "screenshot_attempted", "recording_started", "recording_stopped", "recording_attempted", "media_exported", "media_export_blocked"]);

// ── Reading the org ──────────────────────────────────────────────────────────────────────────────

/** One table (or function) the org is put together from. */
export type Part =
  | "org"
  | "roles"
  | "grants"
  | "groups"
  | "members"
  | "memberships"
  | "suspensions"
  | "events"
  | "rsvps"
  | "notes"
  | "tickets"
  | "assignees"
  | "plans"
  | "security"
  | "feeds"
  | "chats"
  | "polls"
  | "waiting"
  | "bans"
  | "requests"
  | "audit"
  // These wait for the ones above.
  | "school"
  | "spaces"
  | "results"
  | "codes";
type Raw = { [K in Exclude<Part, "waiting" | "bans" | "requests" | "audit" | "chats" | "school" | "spaces" | "results" | "codes">]: Row[] } & {
  waiting: Waiting | null;
  bans: Row[] | null;
  requests: Row[] | null;
  audit: Row[] | null;
  chats: Row[] | null;
  school: string;
  spaces: Record<string, string[]>;
  results: Row[];
  codes: Row[];
};

function reads(sb: SupabaseClient, chapterId: string, server: Server): { [K in keyof Omit<Raw, "school" | "spaces" | "results" | "codes">]: () => Promise<Raw[K]> } {
  const H = server.hardening;
  const total = { count: "exact" as const };
  return {
    org: () => rows(sb.from("chapters").select(`id, name, school_id, created_by${H ? ", default_role_id" : ""}`).eq("id", chapterId), "your org"),
    roles: () => rows(sb.from("roles").select("id, name, rank, is_probation").eq("chapter_id", chapterId).order("rank"), "roles"),
    grants: () => rows(sb.from("role_permissions").select("role_id, permission_key"), "powers"),
    groups: () => rows(sb.from("groups").select(`id, name, role_id${H ? ", join_policy" : ""}`).eq("chapter_id", chapterId).order("name"), "groups"),
    members: () => every((a, b) => sb.from("members").select("id, first_name, last_name, role_id, prior_role_id, suspended, created_at", total).eq("chapter_id", chapterId).order("id").range(a, b), "members"),
    memberships: () => every((a, b) => sb.from("group_memberships").select("group_id, member_id", total).order("group_id").order("member_id").range(a, b), "group members"),
    suspensions: () => rows(sb.from("member_suspensions").select("member_id, reason"), "suspensions"),
    events: () =>
      every((a, b) =>
        sb
          .from("events")
          .select(
            `id, title, location, mandatory, starts_at, audience_roles, audience_groups, space_chat_id, space_feed_id, check_in_radius_m, late_after_minutes, latitude, kind, tickets_enabled, ticket_price_cents, payment_plan, sales_close_at, sold_to, payment_required, created_by${H ? ", archived_at" : ""}`,
            total
          )
          .eq("chapter_id", chapterId)
          .order("starts_at")
          .order("id")
          .range(a, b),
        "events"
      ),
    rsvps: () => every((a, b) => sb.from("event_rsvps").select("id, event_id, member_id, status, attendance_status, checked_in_at, excuse_category, excuse_status, updated_at", total).eq("chapter_id", chapterId).order("id").range(a, b), "RSVPs"),
    notes: () => every((a, b) => sb.from("event_rsvp_private").select("rsvp_id, excuse_note, review_note", total).order("rsvp_id").range(a, b), "excuse notes"),
    // Paid tickets, plus (once 20261130 has run) bank payments still clearing: those stay 'pending'.
    tickets: () =>
      server.sweep
        ? every((a, b) => sb.from("tickets").select("id, event_id, buyer_member_id, status, amount_cents, paid_at, ach_processing_since", total).eq("chapter_id", chapterId).in("status", ["paid", "redeemed", "pending"]).order("id").range(a, b), "payments")
        : every((a, b) => sb.from("tickets").select("id, event_id, buyer_member_id, status, amount_cents, paid_at", total).eq("chapter_id", chapterId).in("status", ["paid", "redeemed"]).order("id").range(a, b), "payments"),
    assignees: () => every((a, b) => sb.from("voucher_assignees").select("event_id, member_id, status, last_reminded_at", total).eq("chapter_id", chapterId).order("event_id").order("member_id").range(a, b), "who owes"),
    plans: () => every((a, b) => sb.from("plan_requests").select("event_id, member_id, status", total).order("event_id").order("member_id").range(a, b), "payment plans"),
    security: () =>
      rows(
        sb
          .from("security_events")
          .select("id, actor_id, event_type, security_level, device, captured_screen, occurred_at, reviewed_at, reviewed_by, capture_object_key")
          .eq("chapter_id", chapterId)
          .order("occurred_at", { ascending: false })
          .limit(500),
        "the security log"
      ),
    feeds: () => rows(sb.from("feeds").select("id, name, audience_roles, audience_groups, post_roles, post_groups, security_level").eq("chapter_id", chapterId).order("name"), "feeds"),
    chats: () => maybe(sb.from("chats").select("id, name")),
    polls: () =>
      rows(
        sb
          .from("polls")
          .select("id, content, audience_roles, audience_groups, space_chat_id, space_feed_id, security_level, created_by, creator_name, voters, created_at, location")
          .eq("chapter_id", chapterId)
          .order("created_at", { ascending: false })
          .limit(300),
        "polls"
      ),
    waiting: async () => {
      try {
        const r = await sb.rpc("officer_waiting_counts");
        return r.error ? null : (r.data as Waiting | null);
      } catch {
        return null;
      }
    },
    bans: async () => (H ? maybe(sb.from("chapter_bans").select("member_id, reason, created_at").eq("chapter_id", chapterId)) : null),
    requests: async () => (H ? maybe(sb.from("group_join_requests").select("id, group_id, member_id, status, requested_at").eq("status", "pending")) : null),
    audit: async () => (H ? maybe(sb.from("admin_audit").select("id, actor_name, action, target_type, target_id, target_name, created_at").eq("chapter_id", chapterId).order("created_at", { ascending: false }).limit(200)) : null),
  };
}

/** The chats and feeds a poll or event was made in, or is for: an id in audience_groups that isn't a group is one too. */
function spacesOf(r: Row, groupIds: Set<string>) {
  const out: string[] = [];
  const own = r.space_chat_id ?? r.space_feed_id;
  if (own) out.push(own);
  for (const g of (r.audience_groups as string[] | null) ?? []) if (!groupIds.has(g)) out.push(g);
  return out;
}

const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

/** The list, with each item that says the same as before kept as the same object, so its row isn't drawn again. */
function settled<T>(key: (x: T) => string, inside?: (old: T, now: T) => T) {
  return (old: T[], now: T[]): T[] => {
    const before = new Map(old.map((x) => [key(x), x]));
    const out = now.map((x) => {
      const was = before.get(key(x));
      if (!was) return x;
      return JSON.stringify(was) === JSON.stringify(x) ? was : inside ? inside(was, x) : x;
    });
    return out.length === old.length && out.every((x, k) => x === old[k]) ? old : out;
  };
}
const byId = <T extends { id: string }>(x: T) => x.id;
const sameRsvps = settled<Rsvp>((r) => r.memberId);

/** Reads one member's org, and keeps the rows so a change only has to read what it touched. */
export class OrgReader {
  private base: { chapterId: string; catalog: Row[]; server: Server } | null = null;
  private raw: Raw | null = null;
  private built = new Map<string, { from: unknown[]; value: unknown }>();
  constructor(
    private sb: SupabaseClient,
    readonly userId: string
  ) {}

  /** The whole org, or (once it has been read) just [parts] again. */
  async read(parts?: readonly Part[]): Promise<Chapter> {
    if (!parts || !this.raw || !this.base) return this.readAll();
    return this.readParts(parts);
  }

  private async readAll() {
    const { sb, userId } = this;
    const [me, catalog, probed] = await Promise.all([
      sb.from("members").select("id, chapter_id").eq("id", userId).maybeSingle(),
      // The powers catalog, as the app reads it, and what's live on the server.
      rows(sb.from("permissions").select("key, category, label"), "powers").then(
        (value) => ({ value, error: null }),
        (error: Error) => ({ value: [] as Row[], error })
      ),
      probe(sb),
    ]);
    if (me.error) throw new Error(`Couldn't load your account: ${me.error.message}`);
    if (!me.data?.chapter_id) throw new PortalAccessError("Your account isn’t in an org yet. Join or start one in the app first.");
    if (catalog.error) throw catalog.error;
    this.base = {
      chapterId: me.data.chapter_id as string,
      catalog: this.keep(this.base?.catalog, catalog.value),
      server: this.keep(this.base?.server, { ...probed, explicit: catalog.value.some((p) => p.key === CREATE_EVENTS) }),
    };
    return this.readParts(null);
  }

  private async readParts(parts: readonly Part[] | null) {
    const { sb } = this;
    const { chapterId, server } = this.base!;
    const get = reads(sb, chapterId, server);
    const want = (parts ?? (Object.keys(get) as Part[])).filter((k): k is keyof typeof get => k in get);
    const old = this.raw;
    const next = { ...(old ?? {}) } as Raw;
    const put = <K extends keyof Raw>(k: K, v: Raw[K]) => {
      next[k] = this.keep(old?.[k], v);
    };
    await Promise.all(want.map(async (k) => put(k, (await get[k]()) as never)));
    if (!next.org[0]) throw new PortalAccessError("Couldn’t find your org.");

    // What depends on the rows above, together.
    const all = !parts;
    const has = (k: Part) => all || parts!.includes(k);
    const groupIds = new Set<string>(next.groups.map((g) => g.id));
    const later: Promise<void>[] = [];
    if (all || (has("org") && next.org[0].school_id !== old?.org[0]?.school_id)) {
      later.push(
        (async () => {
          const id = next.org[0].school_id;
          put("school", id ? ((await sb.from("schools").select("name").eq("id", id).maybeSingle()).data?.name ?? "") : "");
        })()
      );
    }
    if (all || has("spaces") || has("events") || has("polls") || has("groups")) {
      // Chats and feeds a poll or event was made in: their people, for the spaces you're in
      // (space_members). A partial read only asks for the ones not known yet.
      const ids = new Set<string>();
      for (const r of [...next.events, ...next.polls]) for (const x of spacesOf(r, groupIds)) ids.add(x);
      const known = all || has("spaces") ? {} : (old?.spaces ?? {});
      later.push(
        Promise.all(
          Array.from(ids).map(async (id): Promise<[string, string[]] | null> => {
            if (known[id]) return [id, known[id]];
            try {
              const { data, error } = await sb.rpc("space_members", { p_space_id: id });
              return !error && Array.isArray(data) ? [id, data as string[]] : null;
            } catch {
              return null;
            }
          })
        ).then((list) => put("spaces", Object.fromEntries(list.filter((x): x is [string, string[]] => x !== null))))
      );
    }
    if (all || has("polls") || has("results")) {
      later.push(
        (async () => {
          if (!next.polls.length) return put("results", []);
          const { data, error } = await sb.rpc("poll_results", { p_poll_ids: next.polls.map((p) => p.id) });
          if (error) throw new Error(`Couldn't load poll results: ${error.message}`);
          put("results", (data as Row[] | null) ?? []);
        })()
      );
    }
    if (all || has("codes")) {
      later.push(
        (async () => {
          // Invite codes are for Admins; the function refuses anyone else, so only Admins ask.
          const me = next.members.find((m) => m.id === this.userId);
          const { roles, powers, grants } = this.powers(next);
          const admin = !!me && !me.suspended && rolePowers({ roles, powers, grants, server, members: [], groups: [] } as unknown as Chapter, me.role_id).has(ADMIN);
          put("codes", admin ? (((await sb.rpc("get_role_invite_codes")).data as Row[] | null) ?? []) : []);
        })()
      );
    }
    await Promise.all(later);
    this.raw = next;
    return this.build(next);
  }

  /** The rows we had, if the new ones say the same: what's made from them then stays as it is, and so does the page. */
  private keep<T>(old: T | undefined, now: T): T {
    return old !== undefined && JSON.stringify(old) === JSON.stringify(now) ? old : now;
  }
  /** [make] again only if something it's made from changed; [settle] then keeps the parts that came out the same. */
  private from<T>(name: string, from: unknown[], make: () => T, settle?: (old: T, now: T) => T): T {
    const had = this.built.get(name);
    if (had && had.from.length === from.length && had.from.every((x, k) => x === from[k])) return had.value as T;
    const made = make();
    const value = had && settle ? settle(had.value as T, made) : made;
    this.built.set(name, { from, value });
    return value;
  }

  /** Roles, the catalog and what each role is given. */
  private powers(raw: Raw) {
    const { catalog: catalogRows, server } = this.base!;
    // The catalog, labelled as the app labels it (from the table), in the app's order.
    const powers = this.from("powers", [catalogRows, server], (): Power[] =>
      sortPowers(catalogRows.map((p) => ({ key: String(p.key), label: String(p.label ?? p.key), category: String(p.category ?? "Other"), line: powerLine(String(p.key), server) })))
    );
    const roles = this.from("roles", [raw.roles], () => raw.roles.map((r) => ({ id: r.id as string, name: r.name as string, rank: r.rank as number, probation: Boolean(r.is_probation) })));
    // Every grant each role holds directly, whatever the key: set_role_permissions replaces the
    // whole list, so a power the portal didn't keep would be dropped on the next switch.
    const grants = this.from("grants", [raw.grants, roles, powers], () => {
      const roleIds = new Set(roles.map((r) => r.id));
      const catalog = new Set(powers.map((p) => p.key));
      const out: Record<string, PowerKey[]> = {};
      for (const g of raw.grants) if (roleIds.has(g.role_id) && catalog.has(g.permission_key)) (out[g.role_id] ??= []).push(g.permission_key as PowerKey);
      return out;
    });
    return { powers, roles, grants };
  }

  /** The rows, as the portal's Chapter. */
  private build(raw: Raw): Chapter {
    const { userId } = this;
    const { chapterId, server } = this.base!;
    const H = server.hardening;
    const chapterRow = raw.org[0];
    const { powers, roles, grants } = this.powers(raw);

    const groups = this.from("groups", [raw.groups], () =>
      raw.groups.map((g) => ({
        id: g.id as string,
        name: g.name as string,
        roleId: (g.role_id as string | null) ?? null,
        ...(H ? { joinPolicy: (["open", "approval", "closed"].includes(g.join_policy) ? g.join_policy : "open") as "open" | "approval" | "closed" } : {}),
      }))
    );
    const groupIds = this.from("groupIds", [groups], () => new Set(groups.map((g) => g.id)));

    // Email lives in Supabase Auth, which the browser can't read for other people.
    const members = this.from("members", [raw.members, raw.memberships, raw.suspensions, roles, groupIds], (): Member[] => {
      const groupsOf = new Map<string, string[]>();
      for (const gm of raw.memberships) if (groupIds.has(gm.group_id)) push(groupsOf, gm.member_id as string, gm.group_id as string);
      const reasons = new Map<string, string>(raw.suspensions.map((s) => [s.member_id, s.reason]));
      const rank = new Map(roles.map((r) => [r.id, r.rank]));
      const rankOf = (id: string) => rank.get(id) ?? 1e9;
      const byName = new Intl.Collator();
      return raw.members
        .map((m) => ({
          id: m.id as string,
          first: (m.first_name as string) || "",
          last: (m.last_name as string) || "",
          email: "",
          roleId: m.role_id as string,
          priorRoleId: (m.prior_role_id as string | null) ?? null,
          groups: groupsOf.get(m.id) ?? [],
          suspended: Boolean(m.suspended),
          suspendReason: reasons.get(m.id) || undefined,
          joined: String(m.created_at ?? "").slice(0, 10),
          joinedAt: ms(m.created_at),
        }))
        .sort((a, b) => rankOf(a.roleId) - rankOf(b.roleId) || byName.compare(`${a.first} ${a.last}`, `${b.first} ${b.last}`));
    }, settled<Member>(byId));
    const me = members.find((m) => m.id === userId);
    if (!me) throw new PortalAccessError("Couldn’t find your member profile.");

    const inSpace = this.from("spaces", [raw.spaces], () => new Map(Object.entries(raw.spaces).map(([id, ids]) => [id, new Set(ids)])));
    // A role list that covers every ordinary role reads as "everyone" in the portal.
    const ordinary = roles.filter((r) => !r.probation).map((r) => r.id);
    const roleIds = new Set(roles.map((r) => r.id));
    const asAudience = (ids: string[] | null) => {
      const list = (ids ?? []).filter((id) => roleIds.has(id));
      return ordinary.length > 0 && ordinary.every((id) => list.includes(id)) ? [] : list;
    };
    /** The app's audience rule: in the roles or groups, or the chat or feed's people; never suspended. */
    const audience = (r: Row, ownGroups?: string[]) => {
      const inRoles = new Set((r.audience_roles as string[] | null) ?? []);
      const inGroups = new Set(ownGroups ?? (r.audience_groups as string[] | null) ?? []);
      const spaces = spacesOf(ownGroups ? { ...r, audience_groups: ownGroups } : r, groupIds).map((s) => inSpace.get(s));
      return (m: Member) => !m.suspended && (inRoles.has(m.roleId) || m.groups.some((g) => inGroups.has(g)) || spaces.some((s) => s?.has(m.id)));
    };

    // Events and their RSVPs. Anyone the event is for who had joined before it started gets a row
    // even without an RSVP, so officers can take their attendance (the app's roster).
    const events = this.from("events", [raw.events, raw.rsvps, raw.notes, members, roles, groupIds, inSpace], (): OrgEvent[] => {
      const notes = new Map<string, Row>(raw.notes.map((p) => [p.rsvp_id, p]));
      const rsvpsBy = new Map<string, Row[]>();
      for (const r of raw.rsvps) push(rsvpsBy, r.event_id as string, r);
      return raw.events
        .filter((e) => (e.kind ?? "event") === "event")
        .map((e) => {
          const rsvps: Rsvp[] = (rsvpsBy.get(e.id) ?? []).map((r) => {
            const note = notes.get(r.id);
            const rs: Rsvp = {
              id: r.id,
              memberId: r.member_id,
              status: r.status === "going" || r.status === "not_going" ? r.status : null,
              attendance: (["present", "late", "excused", "absent"].includes(r.attendance_status) ? r.attendance_status : null) as AttendanceStatus | null,
              checkedInAt: r.checked_in_at ? ms(r.checked_in_at) : undefined,
            };
            if (r.excuse_status)
              rs.excuse = {
                category: r.excuse_category ?? "Other",
                note: note?.excuse_note ?? "",
                status: r.excuse_status,
                at: ms(r.updated_at),
                reviewNote: note?.review_note ?? undefined,
              };
            return rs;
          });
          const starts = ms(e.starts_at);
          const has = new Set(rsvps.map((r) => r.memberId));
          const reaches = audience(e);
          for (const m of members) if (!has.has(m.id) && (m.joinedAt ?? 0) < starts && reaches(m)) rsvps.push({ memberId: m.id, status: null, attendance: null });
          return {
            id: e.id,
            title: e.title,
            startsAt: starts,
            location: e.location ?? "",
            mandatory: Boolean(e.mandatory),
            radiusM: e.check_in_radius_m ?? 100,
            lateAfterMin: e.late_after_minutes ?? 10,
            audienceRoles: asAudience(e.audience_roles),
            audienceGroups: ((e.audience_groups as string[] | null) ?? []).filter((g) => groupIds.has(g)),
            createdBy: e.created_by ?? null,
            hasPlace: e.latitude !== null && e.latitude !== undefined,
            archived: Boolean(e.archived_at),
            rsvps,
          };
        });
    }, settled<OrgEvent>(byId, (was, now) => ({ ...now, rsvps: sameRsvps(was.rsvps, now.rsvps) })));

    // Vouchers: payment events (membership fees and merch) plus ticketed events, with what's been
    // paid. Who owes a required voucher is its voucher_assignees list; a guests-only one, no member.
    const fees = this.from("fees", [raw.events, raw.tickets, raw.assignees, raw.plans, roles], (): Fee[] => {
      const paidBy = new Map<string, Payment[]>();
      const clearing = new Map<string, string[]>();
      for (const t of raw.tickets) {
        if (t.status === "pending") {
          if (t.ach_processing_since) push(clearing, t.event_id as string, t.buyer_member_id as string);
          continue;
        }
        push(paidBy, t.event_id as string, { memberId: t.buyer_member_id, cents: t.amount_cents ?? 0, at: ms(t.paid_at), method: t.ach_processing_since ? "bank" : "card" } as Payment);
      }
      const assigneesBy = new Map<string, NonNullable<Fee["assignees"]>>();
      for (const a of raw.assignees)
        push(assigneesBy, a.event_id as string, { memberId: a.member_id as string, status: a.status === "excused" ? ("excused" as const) : ("owed" as const), remindedAt: a.last_reminded_at ? ms(a.last_reminded_at) : undefined });
      const plansBy = new Map<string, NonNullable<Fee["plans"]>>();
      for (const p of raw.plans) if (["pending", "approved", "denied"].includes(p.status)) push(plansBy, p.event_id as string, { memberId: p.member_id, status: p.status });
      return raw.events
        .filter((e) => e.kind === "payment" || e.tickets_enabled)
        .map((e) => {
          const installments: Row[] = e.payment_plan?.installments ?? [];
          const required = Boolean(e.payment_required);
          const soldTo: Fee["soldTo"] = e.sold_to === "guests" || e.sold_to === "both" ? e.sold_to : "members";
          // The kind comes from the voucher's own columns: an event's tickets, a required payment
          // (a membership fee), or something to buy.
          const type: Fee["type"] = e.kind !== "payment" ? "ticket" : required ? "membership" : "merch";
          const lastInstallment = installments.length ? ms(installments[installments.length - 1].due_at) : 0;
          return {
            id: e.id,
            title: e.title,
            cents: e.ticket_price_cents ?? 0,
            dueAt: e.kind === "payment" ? ms(e.sales_close_at) || lastInstallment || ms(e.starts_at) : ms(e.starts_at),
            audienceRoles: asAudience(e.audience_roles),
            plan: Math.max(1, installments.length),
            membership: required && soldTo !== "guests",
            type,
            soldTo,
            assignees: required ? (assigneesBy.get(e.id) ?? []) : undefined,
            plans: plansBy.get(e.id) ?? [],
            processing: clearing.get(e.id) ?? [],
            payments: paidBy.get(e.id) ?? [],
            createdBy: e.created_by ?? null,
            archived: Boolean(e.archived_at),
          };
        })
        .sort((a, b) => b.dueAt - a.dueAt);
    }, settled<Fee>(byId));

    // The security log: every type the app logs. Reviewed means reviewed_at is set (20261201
    // dropped the old flag). The picture stays in storage until an entry is opened.
    const security = this.from("security", [raw.security], (): SecurityEvent[] =>
      raw.security
        .filter((s) => SEC_TYPES.has(s.event_type))
        .map((s) => ({
          id: s.id,
          memberId: s.actor_id,
          type: s.event_type as SecurityType,
          level: s.security_level === "high" ? "high" : "medium",
          where: s.captured_screen ?? "",
          device: s.device ?? "",
          at: ms(s.occurred_at),
          reviewed: s.reviewed_at != null,
          reviewedAt: s.reviewed_at ? ms(s.reviewed_at) : null,
          reviewedBy: s.reviewed_by ?? null,
          capture: null,
          capturePath: capturePath(s.capture_object_key) || null,
        })),
      settled<SecurityEvent>(byId)
    );

    const level = (x: string): Feed["security"] => (x === "high" || x === "medium" ? x : "low");
    const feeds = this.from("feeds", [raw.feeds, roles], (): Feed[] =>
      raw.feeds.map((f) => ({
        id: f.id,
        name: f.name,
        viewRoles: (f.audience_roles ?? []).filter((id: string) => roleIds.has(id)),
        viewGroups: f.audience_groups ?? [],
        postRoles: (f.post_roles ?? []).filter((id: string) => roleIds.has(id)),
        postGroups: f.post_groups ?? [],
        security: level(f.security_level),
      }))
    );

    // Polls, as the app lists them: the polls table (RLS shows the ones you may see), with counts
    // and names from poll_results, which holds back what the app holds back.
    const now = Date.now();
    const closed = raw.polls.reduce((n, p) => n + (p.content?.closesAt && ms(p.content.closesAt) < now ? 1 : 0), 0);
    const polls = this.from("polls", [raw.polls, raw.results, raw.chats, raw.feeds, members, roles, groupIds, inSpace, closed], (): Poll[] => {
      const results = new Map<string, Row>(raw.results.map((r) => [r.poll_id, r]));
      const chatName = new Map<string, string>((raw.chats ?? []).map((c) => [c.id, c.name]));
      const feedName = new Map<string, string>(raw.feeds.map((f) => [f.id, f.name]));
      return raw.polls
        .map((p): Poll | null => {
          const content: Row = p.content ?? {};
          if (!content.question || !Array.isArray(content.options)) return null;
          const res = results.get(p.id);
          const anonymous = Boolean(content.anonymous);
          const byOption = new Map<string, Row>(((res?.options as Row[] | null) ?? []).map((o) => [String(o.id), o]));
          const closesAt = content.closesAt ? ms(content.closesAt) : null;
          const spaces = spacesOf(p, groupIds);
          const audienceGroups = ((p.audience_groups as string[] | null) ?? []).filter((g) => groupIds.has(g));
          let eligible: string[] | null = null;
          if (spaces.length) {
            const ids = new Set<string>(spaces.flatMap((s) => Array.from(inSpace.get(s) ?? [])));
            const reaches = audience(p, audienceGroups);
            for (const m of members) if (reaches(m)) ids.add(m.id);
            eligible = Array.from(ids);
          }
          return {
            id: p.id,
            question: String(content.question),
            where: p.space_chat_id ? (chatName.get(p.space_chat_id) ?? "A chat") : p.space_feed_id ? (feedName.get(p.space_feed_id) ?? "A feed") : "Activities",
            options: (content.options as Row[]).map((o, k) => {
              const id = String(o.id ?? k);
              const r = byOption.get(id);
              const votes = r ? (r.votes === null || r.votes === undefined ? null : Number(r.votes)) : res ? 0 : null;
              return { id, label: String(o.label ?? ""), votes, voterIds: anonymous || !r || !Array.isArray(r.voterIds) ? [] : (r.voterIds as string[]) };
            }),
            voters: Number(res?.voters ?? p.voters ?? 0),
            audienceRoles: ((p.audience_roles as string[] | null) ?? []).filter((id) => roleIds.has(id)),
            audienceGroups,
            eligible,
            createdBy: p.created_by ?? null,
            createdAt: ms(p.created_at),
            closesAt,
            allowMultiple: Boolean(content.allowMultiple),
            anonymous,
            security: p.security_level === "high" || p.security_level === "medium" ? p.security_level : "low",
            closed: closesAt !== null && closesAt < now,
          };
        })
        .filter((p): p is Poll => p !== null);
    }, settled<Poll>(byId));

    const audit = this.from("audit", [raw.audit], (): AuditEntry[] | null =>
      raw.audit ? raw.audit.map((a) => ({ id: a.id, actor: a.actor_name || "Someone", action: a.action, target: a.target_name || "", targetType: a.target_type || "", at: ms(a.created_at) })) : null
    );
    const bans = this.from("bans", [raw.bans, raw.audit], (): Ban[] | null => {
      const bannedName = new Map<string, string>();
      for (const a of raw.audit ?? []) if (a.action === "member.banned" && a.target_name) bannedName.set(a.target_id ?? "", a.target_name);
      return raw.bans ? raw.bans.map((b) => ({ memberId: b.member_id, name: bannedName.get(b.member_id) ?? "A former member", reason: b.reason ?? "", at: ms(b.created_at) })) : null;
    });
    const groupRequests = this.from("requests", [raw.requests, groupIds], (): GroupRequest[] =>
      (raw.requests ?? []).filter((r) => groupIds.has(r.group_id)).map((r) => ({ id: r.id, groupId: r.group_id, memberId: r.member_id, at: ms(r.requested_at) }))
    );
    const codes = this.from("codes", [raw.codes], () =>
      raw.codes.map((c) => ({
        roleId: c.role_id as string,
        code: c.code as string,
        expiresAt: ms(c.expires_at),
        ...(c.max_uses !== undefined ? { maxUses: (c.max_uses as number | null) ?? null, uses: Number(c.uses ?? 0) } : {}),
      }))
    );

    return {
      id: chapterId,
      name: chapterRow.name,
      school: raw.school,
      meId: me.id,
      creatorId: chapterRow.created_by ?? null,
      defaultRoleId: H ? (chapterRow.default_role_id ?? null) : null,
      server,
      powers,
      roles,
      grants,
      groups,
      groupRequests,
      members,
      bans,
      codes,
      events,
      fees,
      payouts: null,
      security,
      activity: [],
      audit,
      waiting: raw.waiting && typeof raw.waiting === "object" ? raw.waiting : null,
      polls,
      feeds,
      live: true,
    };
  }
}
