// Sample data for the officer portal, shaped like the app's own models (lib/models in the Flutter
// app) so live mode (live.ts) fills the same shape from the app's Supabase tables:
//   permissions (the powers catalog: key, category, label) · roles (rank: lower = more authority,
//   is_probation) · role_permissions · members (role_id, prior_role_id, suspended) · groups
//   (role_id null = open to everyone) · events (kind 'event' or 'payment', i.e. a voucher) ·
//   event_rsvps · voucher_assignees (who owes a required voucher) · tickets (payments) · polls with
//   poll_results · security_events.
// Everything here is made up: a generic student org, nothing Greek-specific.

/** A key of the `permissions` catalog. The catalog is read from the database, so this is open. */
export type PowerKey = string;
export type Power = { key: PowerKey; label: string; category: string; line: string };

export const ADMIN = "dashboard_access";
export const PAYOUTS = "manage_payouts"; // 20261202
export const CREATE_EVENTS = "create_events"; // 20261203
/** Powers a role can't hold and still be handed out by invite code or be the default role. */
export const SENSITIVE = [ADMIN, "promote_members", "suspend_members", PAYOUTS];

/** Which of Liam's migrations have run, as the portal probed them (see live.ts). */
export type Server = {
  sweep: boolean; // 20261130: close_poll, tickets.ach_processing_since
  hardening: boolean; // 20261202: rank rule, bans, default role, archive, activity log, Payouts
  explicit: boolean; // 20261203: explicit powers, Create events split from Moderate
};

// The one line under each power: what it lets a role do (the app's kPowerDescriptions).
const LINES: Record<string, string> = {
  dashboard_access: "Every power, plus this portal’s roles, invite codes and payouts",
  promote_members: "Give members a role ranked below your own",
  suspend_members: "Suspend, reinstate or remove a member",
  manage_groups: "Make groups and choose who is in them",
  manage_events: "Review excuses and payment plans, see who has paid, send voucher reminders",
  redeem_tickets: "Check guests in and see the guest list",
  manage_content: "Make events and vouchers, take attendance, remove posts, review reports",
  create_feeds: "Start new feeds",
  manage_security: "See the security log and set each space’s security",
  manage_points: "Give or take points and answer requests",
  create_events: "Make events and vouchers, take attendance",
  manage_payouts: "Change the payout bank and payout details",
};
/** A power's line as the server's model stands (Moderate only moderates once 20261203 has run). */
export function powerLine(key: PowerKey, server: Server) {
  if (key === "manage_content" && server.explicit) return "Delete and pin posts, edit chats and feeds, read reports";
  if (key === ADMIN && server.hardening) return "Every power but Payouts, plus this portal’s roles and invite codes";
  return LINES[key] ?? "";
}

// The order the app lists powers in; keys the portal doesn't know yet go last, as they come.
const ORDER = [ADMIN, "promote_members", "suspend_members", "manage_groups", "manage_events", CREATE_EVENTS, "redeem_tickets", "manage_content", "create_feeds", "manage_security", "manage_points", PAYOUTS];
/** The catalog in the app's order, each category kept together so the grid can head it once. */
export function sortPowers(list: Power[]): Power[] {
  const at = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  const byKey = [...list].sort((a, b) => at(a.key) - at(b.key));
  const cats = Array.from(new Set(byKey.map((p) => p.category)));
  return byKey.sort((a, b) => cats.indexOf(a.category) - cats.indexOf(b.category) || at(a.key) - at(b.key));
}

export type Role = { id: string; name: string; rank: number; probation?: boolean };
export type Group = { id: string; name: string; roleId: string | null; joinPolicy?: "open" | "approval" | "closed" };
export type GroupRequest = { id: string; groupId: string; memberId: string; at: number };
export type Member = {
  id: string;
  first: string;
  last: string;
  email: string;
  roleId: string;
  priorRoleId?: string | null; // the role they held before a suspension
  groups: string[];
  suspended: boolean;
  suspendReason?: string;
  joined: string; // ISO date
  joinedAt?: number;
};
export type InviteCode = { roleId: string; code: string; expiresAt: number; maxUses?: number | null; uses?: number };
export type Ban = { memberId: string; name: string; reason: string; at: number };

export type AttendanceStatus = "present" | "late" | "excused" | "absent";
export type Rsvp = {
  id?: string; // the event_rsvps row; none yet for someone who hasn't answered
  memberId: string;
  status: "going" | "not_going" | null;
  attendance: AttendanceStatus | null;
  checkedInAt?: number;
  excuse?: { category: string; note: string; status: "pending" | "approved" | "rejected"; at: number; reviewNote?: string };
};
export type OrgEvent = {
  id: string;
  title: string;
  startsAt: number;
  location: string;
  mandatory: boolean;
  radiusM: number;
  lateAfterMin: number;
  audienceRoles: string[]; // empty = everyone
  audienceGroups?: string[];
  createdBy?: string | null;
  hasPlace?: boolean; // a check-in place a Max poll can use
  archived?: boolean;
  rsvps: Rsvp[];
};

export type Payment = { memberId: string; cents: number; at: number; method: "card" | "cash" | "bank" };
export type Fee = {
  id: string;
  title: string;
  cents: number;
  dueAt: number;
  audienceRoles: string[];
  plan: number; // installments; 1 = pay in full only
  membership: boolean; // required: a fixed list of members owes it (a membership fee)
  type: "membership" | "ticket" | "merch";
  soldTo?: "members" | "guests" | "both";
  // Who owes a required voucher (voucher_assignees): owed, or excused by an officer.
  assignees?: { memberId: string; status: "owed" | "excused"; remindedAt?: number }[];
  plans?: { memberId: string; status: "pending" | "approved" | "denied" }[]; // payment-plan asks
  processing?: string[]; // members whose bank payment is still clearing
  payments: Payment[];
  reminders?: Reminder[]; // pushes officers sent about it, newest first
  createdBy?: string | null;
  archived?: boolean;
};
export type Reminder = { at: number; memberIds: string[]; by: string };
export type Payout = { id: string; cents: number; at: number; status: "paid" | "in_transit" };

export type SecurityType =
  | "screenshot_taken"
  | "screenshot_attempted"
  | "recording_started"
  | "recording_stopped"
  | "recording_attempted"
  | "media_exported"
  | "media_export_blocked";
export type SecurityEvent = {
  id: string;
  memberId: string;
  type: SecurityType;
  level: "medium" | "high";
  where: string;
  device: string;
  at: number;
  reviewed: boolean;
  reviewedAt?: number | null;
  reviewedBy?: string | null;
  // What was on their screen at that moment: the app renders its own frame and keeps it (the
  // private security-captures bucket). Sample: a picture in /public. Live: the object's path, which
  // the drawer downloads with the officer's session when it opens (no shareable link).
  capture?: string | null;
  capturePath?: string | null;
};

export type Activity = { id: string; who: string; what: string; at: number };
/** One row of the server's activity log (admin_audit, 20261202). */
export type AuditEntry = { id: string; actor: string; action: string; target: string; targetType: string; at: number };
/** officer_waiting_counts(): each count needs its own power and is 0 otherwise. */
export type Waiting = Partial<Record<"excuses" | "plan_requests" | "points_requests" | "reports" | "screenshots" | "recordings" | "exports" | "group_requests", number>>;

// A feed, as the app stores it (feeds table): who can view and who can post, each a set of roles
// plus groups (unioned), and its security level. Read-only in the portal; changed in the app.
export type Feed = {
  id: string;
  name: string;
  viewRoles: string[];
  viewGroups: string[];
  postRoles: string[];
  postGroups: string[];
  security: "low" | "medium" | "high";
};

// A poll, as the app keeps it (polls, with results from poll_results): made on Activities for
// roles and groups, or inside a chat or feed for the people in it. Medium and Max polls hold the
// split back until they close (votes null, no names); anonymous polls never name anyone.
export type Poll = {
  id: string;
  question: string;
  where: string; // the chat or feed it was made in, or Activities
  options: { id: string; label: string; votes: number | null; voterIds: string[] }[];
  voters: number; // how many have voted
  audienceRoles: string[];
  audienceGroups: string[];
  eligible?: string[] | null; // who can vote, when the poll is for a chat or feed's people
  createdBy?: string | null;
  createdAt: number;
  closesAt: number | null;
  allowMultiple: boolean;
  anonymous: boolean;
  security: "low" | "medium" | "high";
  closed?: boolean;
};

export type Chapter = {
  id: string;
  name: string;
  school: string;
  meId: string;
  creatorId?: string | null; // chapters.created_by, the org's founder
  defaultRoleId?: string | null; // chapters.default_role_id (20261202)
  server: Server;
  powers: Power[]; // the catalog, from `permissions`
  roles: Role[];
  grants: Record<string, PowerKey[]>; // each role's own grants, every catalog key
  groups: Group[];
  groupRequests?: GroupRequest[];
  members: Member[];
  bans?: Ban[] | null; // null: not readable (needs Suspend and remove members, 20261202)
  codes: InviteCode[];
  events: OrgEvent[];
  fees: Fee[];
  payouts: { held: number; clearing: number; nextDepositAt: number; history: Payout[] } | null; // null: not read from Stripe yet
  security: SecurityEvent[];
  activity: Activity[];
  audit?: AuditEntry[] | null; // null: not readable
  waiting?: Waiting | null; // null: worked out in the browser (sample)
  polls: Poll[];
  feeds: Feed[];
  live?: boolean; // read from Supabase, not the sample
};

// ── Invite codes (the sample makes its own) ──────────────────────────────────────────────────────
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = (r: () => number, prefix: string) =>
  (prefix + Array.from({ length: 8 }, () => LETTERS[Math.floor(r() * LETTERS.length)]).join("")).slice(0, 8);

// ── Look-ups, worked out once per org ────────────────────────────────────────────────────────────
//
// The pages ask the same questions for every row they draw: who is this member, what do they owe,
// how often do they come. Answering each one by reading the whole org again made a big org slow (a
// keystroke in Members read every member for every fee, for every row). So each answer is worked out
// once and kept beside the object it came from. The store never changes an org it has handed out (it
// makes a new one), so a kept answer can't go stale, and it is dropped with its org.

type Lookup = {
  member: Map<string, Member>;
  role: Map<string, Role>;
  group: Map<string, Group>;
  top: Role | undefined;
  powers: Map<string, Set<PowerKey>>;
};
const lookups = new WeakMap<Chapter, Lookup>();
function lookup(c: Chapter): Lookup {
  let l = lookups.get(c);
  if (!l) {
    const min = Math.min(...c.roles.map((r) => r.rank));
    l = {
      member: new Map(c.members.map((m) => [m.id, m])),
      role: new Map(c.roles.map((r) => [r.id, r])),
      group: new Map(c.groups.map((g) => [g.id, g])),
      top: c.roles.find((r) => r.rank === min && !r.probation),
      powers: new Map(),
    };
    lookups.set(c, l);
  }
  return l;
}
export const memberOf = (c: Chapter, id: string | null | undefined) => (id ? lookup(c).member.get(id) : undefined);
export const roleOf = (c: Chapter, id: string | null | undefined) => (id ? lookup(c).role.get(id) : undefined);
export const groupOf = (c: Chapter, id: string | null | undefined) => (id ? lookup(c).group.get(id) : undefined);

// ── Powers, as the server's has_permission reads them ────────────────────────────────────────────

/** The chapter's top role: the lowest rank number (the server's min(rank)). */
export function topRole(c: Chapter): Role | undefined {
  return lookup(c).top;
}
export const isTop = (c: Chapter, roleId: string | null | undefined) => !!roleId && topRole(c)?.id === roleId;

/**
 * What a role holds (the app's powersOfRole, mirroring has_permission):
 * - the top role: everything, Payouts included;
 * - a Restricted (probation) role: nothing;
 * - otherwise its own grants, and before 20261203 every grant of the roles ranked below it, with
 *   Admin meaning every power in the catalog (but Payouts once 20261202 has run).
 * Before 20261203 "Create events and moderate" (manage_content) also makes events and takes
 * attendance, so it carries create_events here.
 */
export function rolePowers(c: Chapter, roleId: string): Set<PowerKey> {
  const kept = lookup(c).powers;
  let out = kept.get(roleId);
  if (!out) kept.set(roleId, (out = readPowers(c, roleId)));
  return out;
}
function readPowers(c: Chapter, roleId: string): Set<PowerKey> {
  const role = roleOf(c, roleId);
  if (!role || role.probation) return new Set();
  const keys = c.powers.map((p) => p.key);
  if (isTop(c, roleId)) return new Set([...keys, CREATE_EVENTS, PAYOUTS]);
  const out = new Set<PowerKey>(c.grants[roleId] ?? []);
  if (!c.server.explicit) {
    for (const other of c.roles) {
      if (other.probation || other.rank < role.rank) continue;
      // Payouts never flows up: has_permission reads it from the role's own grants only.
      for (const k of c.grants[other.id] ?? []) if (k !== PAYOUTS) out.add(k);
    }
    if (out.has("manage_content")) out.add(CREATE_EVENTS);
  }
  if (out.has(ADMIN)) {
    for (const k of keys) if (k !== PAYOUTS) out.add(k);
    out.add(CREATE_EVENTS);
    // Before 20261202 any Admin could change the payout bank.
    if (!c.server.hardening) out.add(PAYOUTS);
  }
  return out;
}
/** @deprecated name kept for older call sites: a role's powers. */
export const effectivePowers = rolePowers;

/** A member's powers: their role's, and none at all while suspended. */
export function memberPowers(c: Chapter, memberId: string): Set<PowerKey> {
  const m = memberOf(c, memberId);
  if (!m || m.suspended) return new Set();
  return rolePowers(c, m.roleId);
}
/** Does the signed-in member hold [key]? */
export const can = (c: Chapter, key: PowerKey) => memberPowers(c, c.meId).has(key);

/** Which parts of the portal the signed-in member's powers cover (Liam’s call, 22 Nov). */
export function sections(c: Chapter) {
  const p = memberPowers(c, c.meId);
  const admin = p.has(ADMIN);
  return {
    any: p.size > 0,
    events: p.has(CREATE_EVENTS) || p.has("manage_events"),
    vouchers: p.has("manage_events"),
    polls: true,
    security: p.has("manage_security"),
    members: p.has("promote_members") || p.has("suspend_members"),
    roles: admin,
    fees: admin, // membership-fee figures outside Vouchers, and payouts
  };
}

/** The lowest-ranked role at or below [roleId] that is given [key] directly, if not [roleId] itself (before 20261203). */
export function inheritedFrom(c: Chapter, roleId: string, key: PowerKey): Role | null {
  if (c.server.explicit || key === PAYOUTS) return null;
  const role = roleOf(c, roleId);
  if (!role) return null;
  const below = c.roles
    .filter((x) => !x.probation && x.id !== roleId && x.rank > role.rank && (c.grants[x.id] ?? []).includes(key))
    .sort((a, b) => b.rank - a.rank);
  return below[0] ?? null;
}

// ── The rank rule (can_act_on, 20261202; the app mirrors it everywhere) ──────────────────────────

const rankOf = (c: Chapter, roleId: string | null | undefined) => roleOf(c, roleId)?.rank;
/** The signed-in member's rank; undefined while suspended or restricted. */
export function myRank(c: Chapter) {
  const me = memberOf(c, c.meId);
  const role = roleOf(c, me?.roleId);
  return me && role && !me.suspended && !role.probation ? role.rank : undefined;
}
/** A member's rank for "who may act on whom": a suspended member keeps the rank they were suspended from. */
export function effectiveRank(c: Chapter, m: Member) {
  const role = roleOf(c, m.roleId);
  if ((m.suspended || role?.probation) && m.priorRoleId) return rankOf(c, m.priorRoleId) ?? role?.rank;
  return role?.rank;
}
/**
 * Why the signed-in member can't act on [m] (suspend, remove, change role), or null when they can.
 * Mirrors can_act_on: only members ranked strictly below you; the top role passes; nobody acts on
 * the top-role holder; with [founder], only the top role acts on the org's creator.
 */
export function actOnBlock(c: Chapter, m: Member, founder: boolean): string | null {
  if (m.id === c.meId) return "That’s you";
  const mine = myRank(c);
  if (mine === undefined) return "Your role can’t do this";
  if (isTop(c, m.roleId)) return "They hold the top role";
  if (isTop(c, memberOf(c, c.meId)?.roleId)) return null;
  if (founder && m.id === c.creatorId) return "Only the top role can suspend or remove the founder";
  const theirs = effectiveRank(c, m);
  if (theirs !== undefined && theirs <= mine) return "Ranked at or above you";
  return null;
}
/**
 * The roles the signed-in member may give [m] (the app's canAssignRole): needs Change roles; never
 * the top role (that's handed over on its own) or a Restricted role (that's Suspend); only roles
 * ranked below yours unless you hold the top role.
 */
export function assignableRoles(c: Chapter, m: Member | null): Role[] {
  if (!can(c, "promote_members")) return [];
  const mine = myRank(c);
  if (mine === undefined) return [];
  const top = isTop(c, memberOf(c, c.meId)?.roleId);
  if (m && m.suspended && !can(c, "suspend_members")) return [];
  return [...c.roles]
    .filter((r) => !r.probation && !isTop(c, r.id) && (top || r.rank > mine))
    .sort((a, b) => a.rank - b.rank);
}
/** May the signed-in member change [roleId]'s powers, name or code? Only roles ranked below theirs, unless top. */
export function canManageRole(c: Chapter, roleId: string) {
  if (!can(c, ADMIN)) return false;
  if (isTop(c, memberOf(c, c.meId)?.roleId)) return true;
  const mine = myRank(c);
  const theirs = rankOf(c, roleId);
  return mine !== undefined && theirs !== undefined && theirs > mine;
}
/** May the signed-in member archive this event or voucher (archive_event's rule)? */
export function canArchive(c: Chapter, createdBy: string | null | undefined, voucher: boolean) {
  if (!c.server.hardening) return false;
  if (can(c, "manage_content") && (!voucher || can(c, "manage_events"))) return true;
  return !!createdBy && createdBy === c.meId && can(c, CREATE_EVENTS);
}

// ── Derived values the pages share ───────────────────────────────────────────────────────────────

export const fullName = (m: Member) => `${m.first} ${m.last}`;
/** Names in order. One collator, kept: localeCompare looks its rules up on every comparison. */
const names = new Intl.Collator();
export const byName = (a: Member, b: Member) => names.compare(fullName(a), fullName(b));
export const initials = (s: string) =>
  s
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** What each member has paid towards a voucher, added up once. */
const paidTotals = new WeakMap<Payment[], Map<string, number>>();
export function paidTowards(f: Fee): Map<string, number> {
  let t = paidTotals.get(f.payments);
  if (!t) {
    t = new Map();
    for (const p of f.payments) t.set(p.memberId, (t.get(p.memberId) ?? 0) + p.cents);
    paidTotals.set(f.payments, t);
  }
  return t;
}

export function feeFor(f: Fee, memberId: string) {
  const paid = paidTowards(f).get(memberId) ?? 0;
  const left = Math.max(0, f.cents - paid);
  // A bank payment that's still clearing isn't unpaid (the app's isAchProcessing).
  const processing = left > 0 && (f.processing ?? []).includes(memberId);
  const overdue = left > 0 && !processing && f.dueAt < Date.now();
  const status: "paid" | "processing" | "partial" | "unpaid" | "overdue" =
    left === 0 ? "paid" : processing ? "processing" : overdue ? "overdue" : paid > 0 ? "partial" : "unpaid";
  return { paid, left, status };
}

/**
 * Who owes a voucher, the app's way: a required voucher is owed by its list of assignees still
 * marked owed; a guests-only voucher by no member; anything else is bought by whoever wants it.
 */
export function owesFee(c: Pick<Chapter, "members">, f: Fee): readonly Member[] {
  if (f.soldTo === "guests" || !f.membership || !f.assignees) return NO_ONE;
  let byList = owing.get(c.members);
  if (!byList) owing.set(c.members, (byList = new WeakMap()));
  let who = byList.get(f.assignees);
  if (!who) {
    const owed = new Set(f.assignees.filter((a) => a.status === "owed").map((a) => a.memberId));
    byList.set(f.assignees, (who = c.members.filter((m) => owed.has(m.id))));
  }
  return who;
}
const NO_ONE: readonly Member[] = [];
const owing = new WeakMap<Member[], WeakMap<NonNullable<Fee["assignees"]>, readonly Member[]>>();

export type FeeSummary = { owed: number; left: number; overdue: number };
/** Every member's membership fees, added up in one pass: how many they owe, what's left and what's overdue. */
export function feeSummaries(c: Chapter): Map<string, FeeSummary> {
  const out = new Map<string, FeeSummary>();
  for (const f of c.fees) {
    if (!f.membership) continue;
    for (const m of owesFee(c, f)) {
      let t = out.get(m.id);
      if (!t) out.set(m.id, (t = { owed: 0, left: 0, overdue: 0 }));
      const s = feeFor(f, m.id);
      t.owed += 1;
      t.left += s.left;
      if (s.status === "overdue") t.overdue += s.left;
    }
  }
  return out;
}
/** Members an officer let off a required voucher. */
export function excusedFrom(c: Pick<Chapter, "members">, f: Fee) {
  const ids = new Set((f.assignees ?? []).filter((a) => a.status === "excused").map((a) => a.memberId));
  return c.members.filter((m) => ids.has(m.id));
}

/** Attendance rate over past mandatory events the member was expected at: present + late, excused not counted against. */
export function attendanceRate(c: Chapter, memberId: string) {
  const now = Date.now();
  let kept = rates.get(c.events);
  // Worked out for everyone at once, and again when the next required event starts.
  if (!kept || now >= kept.until) {
    const tally = new Map<string, { expected: number; came: number }>();
    let until = Infinity;
    for (const e of c.events) {
      if (!e.mandatory) continue;
      if (e.startsAt > now) {
        until = Math.min(until, e.startsAt);
        continue;
      }
      const seen = new Set<string>();
      for (const rs of e.rsvps) {
        if (seen.has(rs.memberId)) continue;
        seen.add(rs.memberId);
        if (!rs.attendance || rs.attendance === "excused") continue;
        let t = tally.get(rs.memberId);
        if (!t) tally.set(rs.memberId, (t = { expected: 0, came: 0 }));
        t.expected += 1;
        if (rs.attendance === "present" || rs.attendance === "late") t.came += 1;
      }
    }
    rates.set(c.events, (kept = { until, tally }));
  }
  const t = kept.tally.get(memberId);
  return t?.expected ? Math.round((t.came / t.expected) * 100) : null;
}
const rates = new WeakMap<OrgEvent[], { until: number; tally: Map<string, { expected: number; came: number }> }>();

export type EventCounts = { came: number; going: number; waiting: number };
/** How many came, are going, and have an excuse waiting, counted once per event. */
export function countsOf(e: OrgEvent): EventCounts {
  let n = counted.get(e.rsvps);
  if (!n) {
    n = { came: 0, going: 0, waiting: 0 };
    for (const r of e.rsvps) {
      if (r.attendance === "present" || r.attendance === "late") n.came += 1;
      if (r.status === "going") n.going += 1;
      if (r.excuse?.status === "pending") n.waiting += 1;
    }
    counted.set(e.rsvps, n);
  }
  return n;
}
const counted = new WeakMap<Rsvp[], EventCounts>();

/** Who a feed reaches for [what] ("view" or "post"): anyone in one of its roles or groups (unioned), suspended members never. */
export function feedReach(c: Chapter, f: Feed, what: "view" | "post") {
  const roles = what === "view" ? f.viewRoles : f.postRoles;
  const groups = what === "view" ? f.viewGroups : f.postGroups;
  return c.members
    .filter((m) => !m.suspended)
    .map((m) => ({ m, byRole: roles.includes(m.roleId), viaGroups: m.groups.filter((g) => groups.includes(g)) }))
    .filter((x) => x.byRole || x.viaGroups.length > 0);
}

/** A role-and-group selection in words, like the app's own summary: "Everyone", "President, Vice President + Recruitment". */
export function scopeLabel(c: Chapter, roles: string[], groups: string[]) {
  const ordinary = c.roles.filter((r) => !r.probation);
  const all = ordinary.length > 0 && ordinary.every((r) => roles.includes(r.id));
  const roleNames = [...c.roles].sort((a, b) => a.rank - b.rank).filter((r) => roles.includes(r.id)).map((r) => r.name);
  const groupNames = c.groups.filter((g) => groups.includes(g.id)).map((g) => g.name);
  const parts = [all ? "Everyone" : roleNames.join(", "), groupNames.join(", ")].filter(Boolean);
  return parts.join(" + ") || "No one";
}

/** Every excuse a member has sent this term, across events. */
export function excusesBy(c: Chapter, memberId: string): { e: OrgEvent; excuse: NonNullable<Rsvp["excuse"]> }[] {
  let all = excuses.get(c.events);
  if (!all) {
    all = new Map();
    for (const e of c.events)
      for (const r of e.rsvps) {
        if (!r.excuse) continue;
        const list = all.get(r.memberId);
        if (list) list.push({ e, excuse: r.excuse });
        else all.set(r.memberId, [{ e, excuse: r.excuse }]);
      }
    excuses.set(c.events, all);
  }
  return all.get(memberId) ?? [];
}
const excuses = new WeakMap<OrgEvent[], Map<string, { e: OrgEvent; excuse: NonNullable<Rsvp["excuse"]> }[]>>();

// One formatter for each shape: making one is the slow part, and toLocaleString makes one per call.
const usd = (digits: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: 2 });
const USD_WHOLE = usd(0);
const USD_CENTS = usd(2);
export const money = (cents: number, exact = false) => (exact || cents % 100 ? USD_CENTS : USD_WHOLE).format(cents / 100);

// ── Polls ────────────────────────────────────────────────────────────────────────────────────────

/** Medium or Max before the close: the server sends no split and no names, only the head count. */
export const pollHeld = (p: Poll) => p.options.some((o) => o.votes === null);
/** Who can vote: the chat or feed's people when it was made in one, else its roles and groups. */
const voters = new WeakMap<Poll, { of: Member[]; who: Member[] }>();
export function pollEligible(c: Chapter, p: Poll): readonly Member[] {
  const had = voters.get(p);
  if (had && had.of === c.members) return had.who;
  const ids = p.eligible ? new Set(p.eligible) : null;
  const who = c.members.filter((m) => !m.suspended && (ids ? ids.has(m.id) : p.audienceRoles.includes(m.roleId) || (p.audienceGroups.length > 0 && m.groups.some((g) => p.audienceGroups.includes(g)))));
  voters.set(p, { of: c.members, who });
  return who;
}
/** May the signed-in member close [p]? Its maker, or Moderate (manage_content). */
export const canClosePoll = (c: Chapter, p: Poll) => p.createdBy === c.meId || can(c, "manage_content");
