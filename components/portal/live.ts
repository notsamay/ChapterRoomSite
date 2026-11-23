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

export class PortalAccessError extends Error {}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Result = { data: unknown; error: { message: string } | null };

async function rows(q: PromiseLike<Result>, what: string): Promise<Row[]> {
  const { data, error } = await q;
  if (error) throw new Error(`Couldn't load ${what}: ${error.message}`);
  return (data as Row[] | null) ?? [];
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

/** Which migrations have run: 20261130 adds tickets.ach_processing_since, 20261202 adds admin_audit, 20261203 the create_events power. */
async function probe(sb: SupabaseClient, catalog: Row[]): Promise<Server> {
  // Plain GETs, not head requests: supabase-js reads a 404 with an empty body (which is all a HEAD
  // on a missing table gets back) as success, so a head probe would say a missing table exists.
  const [sweep, hardening] = await Promise.all([
    ok(sb.from("tickets").select("ach_processing_since").limit(1)),
    ok(sb.from("admin_audit").select("id").limit(1)),
  ]);
  const explicit = catalog.some((p) => p.key === CREATE_EVENTS);
  return { sweep: sweep || hardening, hardening, explicit };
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

export async function loadChapter(sb: SupabaseClient, userId: string): Promise<Chapter> {
  const { data: meRow, error: meErr } = await sb.from("members").select("id, chapter_id").eq("id", userId).maybeSingle();
  if (meErr) throw new Error(`Couldn't load your account: ${meErr.message}`);
  if (!meRow?.chapter_id) throw new PortalAccessError("Your account isn’t in an org yet. Join or start one in the app first.");
  const chapterId: string = meRow.chapter_id;

  // The powers catalog, as the app reads it, then what's live on the server.
  const catalogRows = await rows(sb.from("permissions").select("key, category, label"), "powers");
  const server = await probe(sb, catalogRows);
  const H = server.hardening;

  const [
    chapterRows,
    roleRows,
    grantRows,
    groupRows,
    memberRows,
    membershipRows,
    suspensionRows,
    eventRows,
    rsvpRows,
    privateRows,
    ticketRows,
    assigneeRows,
    planRows,
    securityRows,
    feedRows,
    chatRows,
    pollRows,
    waitingRaw,
    banRows,
    requestRows,
    auditRows,
  ] = await Promise.all([
    rows(sb.from("chapters").select(`id, name, school_id, created_by${H ? ", default_role_id" : ""}`).eq("id", chapterId), "your org"),
    rows(sb.from("roles").select("id, name, rank, is_probation").eq("chapter_id", chapterId).order("rank"), "roles"),
    rows(sb.from("role_permissions").select("role_id, permission_key"), "powers"),
    rows(sb.from("groups").select(`id, name, role_id${H ? ", join_policy" : ""}`).eq("chapter_id", chapterId).order("name"), "groups"),
    rows(sb.from("members").select("id, first_name, last_name, role_id, prior_role_id, suspended, created_at").eq("chapter_id", chapterId), "members"),
    rows(sb.from("group_memberships").select("group_id, member_id"), "group members"),
    rows(sb.from("member_suspensions").select("member_id, reason"), "suspensions"),
    rows(
      sb
        .from("events")
        .select(
          `id, title, location, mandatory, starts_at, audience_roles, audience_groups, space_chat_id, space_feed_id, check_in_radius_m, late_after_minutes, latitude, kind, tickets_enabled, ticket_price_cents, payment_plan, sales_close_at, sold_to, payment_required, created_by${H ? ", archived_at" : ""}`
        )
        .eq("chapter_id", chapterId)
        .order("starts_at"),
      "events"
    ),
    rows(sb.from("event_rsvps").select("id, event_id, member_id, status, attendance_status, checked_in_at, excuse_category, excuse_status, updated_at").eq("chapter_id", chapterId), "RSVPs"),
    rows(sb.from("event_rsvp_private").select("rsvp_id, excuse_note, review_note"), "excuse notes"),
    // Paid tickets, plus (once 20261130 has run) bank payments still clearing: those stay 'pending'.
    server.sweep
      ? rows(sb.from("tickets").select("id, event_id, buyer_member_id, status, amount_cents, paid_at, ach_processing_since").eq("chapter_id", chapterId).in("status", ["paid", "redeemed", "pending"]), "payments")
      : rows(sb.from("tickets").select("id, event_id, buyer_member_id, status, amount_cents, paid_at").eq("chapter_id", chapterId).in("status", ["paid", "redeemed"]), "payments"),
    rows(sb.from("voucher_assignees").select("event_id, member_id, status, last_reminded_at").eq("chapter_id", chapterId), "who owes"),
    rows(sb.from("plan_requests").select("event_id, member_id, status"), "payment plans"),
    rows(
      sb
        .from("security_events")
        .select("id, actor_id, event_type, security_level, device, captured_screen, occurred_at, reviewed_at, reviewed_by, capture_object_key")
        .eq("chapter_id", chapterId)
        .order("occurred_at", { ascending: false })
        .limit(500),
      "the security log"
    ),
    rows(sb.from("feeds").select("id, name, audience_roles, audience_groups, post_roles, post_groups, security_level").eq("chapter_id", chapterId).order("name"), "feeds"),
    maybe(sb.from("chats").select("id, name")),
    rows(
      sb
        .from("polls")
        .select("id, content, audience_roles, audience_groups, space_chat_id, space_feed_id, security_level, created_by, creator_name, voters, created_at, location")
        .eq("chapter_id", chapterId)
        .order("created_at", { ascending: false })
        .limit(300),
      "polls"
    ),
    sb.rpc("officer_waiting_counts").then(
      (r) => (r.error ? null : (r.data as Waiting | null)),
      () => null
    ),
    H ? maybe(sb.from("chapter_bans").select("member_id, reason, created_at").eq("chapter_id", chapterId)) : Promise.resolve(null),
    H ? maybe(sb.from("group_join_requests").select("id, group_id, member_id, status, requested_at").eq("status", "pending")) : Promise.resolve(null),
    H ? maybe(sb.from("admin_audit").select("id, actor_name, action, target_type, target_id, target_name, created_at").eq("chapter_id", chapterId).order("created_at", { ascending: false }).limit(200)) : Promise.resolve(null),
  ]);

  const chapterRow = chapterRows[0];
  if (!chapterRow) throw new PortalAccessError("Couldn’t find your org.");
  let school = "";
  if (chapterRow.school_id) {
    const { data } = await sb.from("schools").select("name").eq("id", chapterRow.school_id).maybeSingle();
    school = data?.name ?? "";
  }

  // The catalog, labelled as the app labels it (from the table), in the app's order.
  const powers: Power[] = sortPowers(
    catalogRows.map((p) => ({ key: String(p.key), label: String(p.label ?? p.key), category: String(p.category ?? "Other"), line: powerLine(String(p.key), server) }))
  );
  const catalog = new Set(powers.map((p) => p.key));

  // Roles and every grant each holds directly, whatever the key: set_role_permissions replaces the
  // whole list, so a power the portal didn't keep would be dropped on the next switch.
  const roles = roleRows.map((r) => ({ id: r.id as string, name: r.name as string, rank: r.rank as number, probation: Boolean(r.is_probation) }));
  const roleIds = new Set(roles.map((r) => r.id));
  const grants: Record<string, PowerKey[]> = {};
  for (const g of grantRows) {
    if (!roleIds.has(g.role_id) || !catalog.has(g.permission_key)) continue;
    (grants[g.role_id] ??= []).push(g.permission_key as PowerKey);
  }

  const groups = groupRows.map((g) => ({
    id: g.id as string,
    name: g.name as string,
    roleId: (g.role_id as string | null) ?? null,
    ...(H ? { joinPolicy: (["open", "approval", "closed"].includes(g.join_policy) ? g.join_policy : "open") as "open" | "approval" | "closed" } : {}),
  }));
  const groupIds = new Set(groups.map((g) => g.id));
  const groupsOf = new Map<string, string[]>();
  for (const gm of membershipRows) {
    if (!groupIds.has(gm.group_id)) continue;
    groupsOf.set(gm.member_id, [...(groupsOf.get(gm.member_id) ?? []), gm.group_id]);
  }
  const reasons = new Map<string, string>(suspensionRows.map((s) => [s.member_id, s.reason]));

  // Email lives in Supabase Auth, which the browser can't read for other people.
  const rankOf = (id: string) => roles.find((r) => r.id === id)?.rank ?? 1e9;
  const members: Member[] = memberRows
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
    .sort((a, b) => rankOf(a.roleId) - rankOf(b.roleId) || `${a.first} ${a.last}`.localeCompare(`${b.first} ${b.last}`));

  const me = members.find((m) => m.id === userId);
  if (!me) throw new PortalAccessError("Couldn’t find your member profile.");

  // Chats and feeds a poll or event was made in: their people, for the spaces you're in
  // (space_members). An id in audience_groups that isn't a group is a chat or feed too.
  const spaceIds = new Set<string>();
  const spacesOf = (r: Row) => {
    const out: string[] = [];
    const own = r.space_chat_id ?? r.space_feed_id;
    if (own) out.push(own);
    for (const g of (r.audience_groups as string[] | null) ?? []) if (!groupIds.has(g)) out.push(g);
    return out;
  };
  for (const r of [...eventRows, ...pollRows]) for (const s of spacesOf(r)) spaceIds.add(s);
  const spaceMembers = new Map<string, string[]>();
  await Promise.all(
    Array.from(spaceIds).map(async (id) => {
      try {
        const { data, error } = await sb.rpc("space_members", { p_space_id: id });
        if (!error && Array.isArray(data)) spaceMembers.set(id, data as string[]);
      } catch {}
    })
  );

  // A role list that covers every ordinary role reads as "everyone" in the portal.
  const ordinary = roles.filter((r) => !r.probation).map((r) => r.id);
  const asAudience = (ids: string[] | null) => {
    const list = (ids ?? []).filter((id) => roleIds.has(id));
    return ordinary.length > 0 && ordinary.every((id) => list.includes(id)) ? [] : list;
  };
  /** The app's audience rule: in the roles or groups, or the chat or feed's people; never suspended. */
  const reaches = (m: Member, r: Row) =>
    !m.suspended &&
    (((r.audience_roles as string[] | null) ?? []).includes(m.roleId) ||
      m.groups.some((g) => ((r.audience_groups as string[] | null) ?? []).includes(g)) ||
      spacesOf(r).some((s) => spaceMembers.get(s)?.includes(m.id)));

  // Events and their RSVPs. Anyone the event is for who had joined before it started gets a row
  // even without an RSVP, so officers can take their attendance (the app's roster).
  const notes = new Map<string, Row>(privateRows.map((p) => [p.rsvp_id, p]));
  const rsvpsBy = new Map<string, Row[]>();
  for (const r of rsvpRows) rsvpsBy.set(r.event_id, [...(rsvpsBy.get(r.event_id) ?? []), r]);

  const events: OrgEvent[] = eventRows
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
      for (const m of members) if (!has.has(m.id) && reaches(m, e) && (m.joinedAt ?? 0) < starts) rsvps.push({ memberId: m.id, status: null, attendance: null });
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

  // Vouchers: payment events (membership fees and merch) plus ticketed events, with what's been
  // paid. Who owes a required voucher is its voucher_assignees list; a guests-only one, no member.
  const paidBy = new Map<string, Payment[]>();
  const clearing = new Map<string, string[]>();
  for (const t of ticketRows) {
    if (t.status === "pending") {
      if (t.ach_processing_since) clearing.set(t.event_id, [...(clearing.get(t.event_id) ?? []), t.buyer_member_id]);
      continue;
    }
    const p: Payment = { memberId: t.buyer_member_id, cents: t.amount_cents ?? 0, at: ms(t.paid_at), method: t.ach_processing_since ? "bank" : "card" };
    paidBy.set(t.event_id, [...(paidBy.get(t.event_id) ?? []), p]);
  }
  const assigneesBy = new Map<string, NonNullable<Fee["assignees"]>>();
  for (const a of assigneeRows)
    assigneesBy.set(a.event_id, [...(assigneesBy.get(a.event_id) ?? []), { memberId: a.member_id, status: a.status === "excused" ? "excused" : "owed", remindedAt: a.last_reminded_at ? ms(a.last_reminded_at) : undefined }]);
  const plansBy = new Map<string, NonNullable<Fee["plans"]>>();
  for (const p of planRows)
    if (["pending", "approved", "denied"].includes(p.status)) plansBy.set(p.event_id, [...(plansBy.get(p.event_id) ?? []), { memberId: p.member_id, status: p.status }]);
  const fees: Fee[] = eventRows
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

  // The security log: every type the app logs. Reviewed means reviewed_at is set (20261201
  // dropped the old flag). The picture stays in storage until an entry is opened.
  const security: SecurityEvent[] = securityRows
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
    }));

  const level = (x: string): Feed["security"] => (x === "high" || x === "medium" ? x : "low");
  const feeds: Feed[] = feedRows.map((f) => ({
    id: f.id,
    name: f.name,
    viewRoles: (f.audience_roles ?? []).filter((id: string) => roleIds.has(id)),
    viewGroups: f.audience_groups ?? [],
    postRoles: (f.post_roles ?? []).filter((id: string) => roleIds.has(id)),
    postGroups: f.post_groups ?? [],
    security: level(f.security_level),
  }));

  // Polls, as the app lists them: the polls table (RLS shows the ones you may see), with counts
  // and names from poll_results, which holds back what the app holds back.
  const results = new Map<string, Row>();
  if (pollRows.length) {
    const { data, error } = await sb.rpc("poll_results", { p_poll_ids: pollRows.map((p) => p.id) });
    if (error) throw new Error(`Couldn't load poll results: ${error.message}`);
    for (const r of (data as Row[] | null) ?? []) results.set(r.poll_id, r);
  }
  const chatName = new Map<string, string>(((chatRows ?? []) as Row[]).map((c) => [c.id, c.name]));
  const feedName = new Map<string, string>(feedRows.map((f) => [f.id, f.name]));
  const polls: Poll[] = pollRows
    .map((p): Poll | null => {
      const content: Row = p.content ?? {};
      if (!content.question || !Array.isArray(content.options)) return null;
      const res = results.get(p.id);
      const anonymous = Boolean(content.anonymous);
      const byOption = new Map<string, Row>(((res?.options as Row[] | null) ?? []).map((o) => [String(o.id), o]));
      const closesAt = content.closesAt ? ms(content.closesAt) : null;
      const spaces = spacesOf(p);
      const audienceGroups = ((p.audience_groups as string[] | null) ?? []).filter((g) => groupIds.has(g));
      let eligible: string[] | null = null;
      if (spaces.length) {
        const ids = new Set<string>(spaces.flatMap((s) => spaceMembers.get(s) ?? []));
        for (const m of members) if (reaches(m, { ...p, audience_groups: audienceGroups })) ids.add(m.id);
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
        closed: closesAt !== null && closesAt < Date.now(),
      };
    })
    .filter((p): p is Poll => p !== null);

  const audit: AuditEntry[] | null = auditRows
    ? auditRows.map((a) => ({ id: a.id, actor: a.actor_name || "Someone", action: a.action, target: a.target_name || "", targetType: a.target_type || "", at: ms(a.created_at) }))
    : null;
  const bannedName = new Map<string, string>();
  for (const a of auditRows ?? []) if (a.action === "member.banned" && a.target_name) bannedName.set(a.target_id ?? "", a.target_name);
  const bans: Ban[] | null = banRows
    ? banRows.map((b) => ({ memberId: b.member_id, name: bannedName.get(b.member_id) ?? "A former member", reason: b.reason ?? "", at: ms(b.created_at) }))
    : null;
  const groupRequests: GroupRequest[] = (requestRows ?? []).filter((r) => groupIds.has(r.group_id)).map((r) => ({ id: r.id, groupId: r.group_id, memberId: r.member_id, at: ms(r.requested_at) }));

  const chapter: Chapter = {
    id: chapterId,
    name: chapterRow.name,
    school,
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
    codes: [],
    events,
    fees,
    payouts: null,
    security,
    activity: [],
    audit,
    waiting: waitingRaw && typeof waitingRaw === "object" ? waitingRaw : null,
    polls,
    feeds,
    live: true,
  };

  // Invite codes are for Admins; the function refuses anyone else, so only Admins ask.
  if (rolePowers(chapter, me.roleId).has(ADMIN) && !me.suspended) {
    const { data: codeRows } = await sb.rpc("get_role_invite_codes");
    chapter.codes = ((codeRows as Row[] | null) ?? []).map((c) => ({
      roleId: c.role_id as string,
      code: c.code as string,
      expiresAt: ms(c.expires_at),
      ...(c.max_uses !== undefined ? { maxUses: (c.max_uses as number | null) ?? null, uses: Number(c.uses ?? 0) } : {}),
    }));
  }
  return chapter;
}
