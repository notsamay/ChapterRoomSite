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

/** The sample's catalog: the 10 keys the app has before 20261202, with the app's labels (20261124). */
const SAMPLE_SERVER: Server = { sweep: true, hardening: false, explicit: false };
export const POWERS: Power[] = sortPowers(
  (
    [
      [ADMIN, "Administration", "Admin"],
      ["promote_members", "Members", "Change roles"],
      ["suspend_members", "Members", "Suspend and remove members"],
      ["manage_groups", "Administration", "Manage groups"],
      ["manage_events", "Events", "Manage excuses and payments"],
      ["redeem_tickets", "Events", "Scan tickets at the door"],
      ["manage_content", "Moderation", "Create events and moderate"],
      ["create_feeds", "Feeds", "Create feeds"],
      ["manage_security", "Security", "Manage security"],
      ["manage_points", "Points", "Give points"],
    ] as const
  ).map(([key, category, label]) => ({ key, category, label, line: powerLine(key, SAMPLE_SERVER) }))
);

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

// ── A small seeded random, so the sample is the same on every load ──────────────────────────────
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRSTS = ["Maya", "Marcus", "Priya", "Tyler", "Sam", "Chris", "Olivia", "Jack", "Ava", "Ben", "Sofia", "Drew", "Evan", "Ryan", "Nora", "Noah", "Leah", "Owen", "Grace", "Luke", "Zoe", "Max", "Ella", "Nate", "Ivy", "Cole", "Ruby", "Jonah", "Mia", "Eli"];
const LASTS = ["Walsh", "Lee", "Patel", "Nguyen", "Whitaker", "Donovan", "Hart", "Reyes", "Novak", "Grant", "Shah", "Kim", "Brooks", "Rivera", "Blake", "Ortiz", "Chen", "Foster", "Hughes", "Morales"];
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newCode = (r: () => number, prefix: string) =>
  (prefix + Array.from({ length: 8 }, () => LETTERS[Math.floor(r() * LETTERS.length)]).join("")).slice(0, 8);

const DAY = 86_400_000;
const at = (base: number, days: number, hour = 19, min = 0) => {
  const d = new Date(base + days * DAY);
  d.setHours(hour, min, 0, 0);
  return d.getTime();
};

const EXCUSES = [
  { category: "Class", note: "Lab runs until 7:30 on Tuesdays." },
  { category: "Work", note: "Closing shift at the library." },
  { category: "Sick", note: "Fever since this morning, staying in." },
  { category: "Travel", note: "Flying home for a family wedding." },
  { category: "Class", note: "Midterm review session that night." },
  { category: "Other", note: "Interview with an internship in the city." },
];

export function makeChapter(opts: { id: string; name: string; school: string; seed: number; size: number }): Chapter {
  const r = rng(opts.seed);
  const now = Date.now();
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  const roles: Role[] = [
    { id: "pres", name: "President", rank: 1000 },
    { id: "vp", name: "Vice President", rank: 2000 },
    { id: "treas", name: "Treasurer", rank: 3000 },
    { id: "events", name: "Events Chair", rank: 4000 },
    { id: "member", name: "Member", rank: 5000 },
    { id: "new", name: "New Member", rank: 6000 },
    { id: "susp", name: "Suspended", rank: 9000, probation: true },
  ];
  const grants: Record<string, PowerKey[]> = {
    member: ["create_feeds"],
    events: ["manage_events", "redeem_tickets"],
    treas: [ADMIN, "manage_content", "manage_points"],
    vp: ["promote_members", "suspend_members", "manage_groups", "manage_security"],
  };
  const groups: Group[] = [
    { id: "g-rec", name: "Recruitment", roleId: null },
    { id: "g-social", name: "Social Committee", roleId: null },
    { id: "g-phil", name: "Philanthropy", roleId: null },
    { id: "g-im", name: "Intramurals", roleId: null },
    { id: "g-27", name: "Class of 2027", roleId: null },
    // Open, not tied to a role: it holds officers from four different roles, and a role-only group
    // can only ever hold its one role.
    { id: "g-exec", name: "Exec Board", roleId: null },
    { id: "g-nmc", name: "New Member Class", roleId: "new" },
    { id: "g-staff", name: "Event Staff", roleId: "events" },
  ];

  // Officers first, then members and new members; one suspended.
  const officers: [string, string, string][] = [
    ["Ethan", "Brooks", "pres"],
    ["Jordan", "Blake", "vp"],
    ["Tyler", "Nguyen", "treas"],
    ["Priya", "Shah", "events"],
  ];
  const members: Member[] = [];
  const used = new Set<string>();
  const add = (first: string, last: string, roleId: string, i: number) => {
    const id = `m${i}`;
    used.add(first + last);
    const officer = ["pres", "vp", "treas", "events"].includes(roleId);
    const joinedDays = roleId === "new" ? 20 + Math.floor(r() * 40) : officer ? 400 + Math.floor(r() * 400) : 120 + Math.floor(r() * 600);
    members.push({
      id,
      first,
      last,
      email: `${first}.${last}`.toLowerCase() + "@school.edu",
      roleId,
      priorRoleId: roleId === "susp" ? "member" : null,
      groups: [],
      suspended: roleId === "susp",
      suspendReason: roleId === "susp" ? "Missed three mandatory events without an excuse." : undefined,
      joined: new Date(now - joinedDays * DAY).toISOString().slice(0, 10),
      joinedAt: now - joinedDays * DAY,
    });
  };
  officers.forEach(([f, l, role], i) => add(f, l, role, i));
  let i = officers.length;
  while (members.length < opts.size) {
    const f = pick(FIRSTS);
    const l = pick(LASTS);
    if (used.has(f + l)) continue;
    const role = members.length === opts.size - 1 ? "susp" : members.length > opts.size * 0.78 ? "new" : "member";
    add(f, l, role, i++);
  }
  // Groups: role-only groups follow the role; open groups are a random spread.
  for (const m of members) {
    if (m.roleId === "pres" || m.roleId === "vp" || m.roleId === "treas" || m.roleId === "events") m.groups.push("g-exec");
    if (m.roleId === "new") m.groups.push("g-nmc");
    if (m.roleId === "events") m.groups.push("g-staff");
    if (r() < 0.3) m.groups.push("g-rec");
    if (r() < 0.25) m.groups.push("g-social");
    if (r() < 0.35) m.groups.push("g-phil");
    if (r() < 0.2) m.groups.push("g-im");
    if (r() < 0.3) m.groups.push("g-27");
  }

  // No codes for roles that hold Admin, Change roles or Suspend and remove members.
  const codes: InviteCode[] = ["events", "member", "new"].map((roleId, k) => ({
    roleId,
    code: newCode(r, roleId.slice(0, 2).toUpperCase()),
    expiresAt: now + (3 + k * 4.3) * 3_600_000,
  }));

  // Events: four past (attendance taken) and four ahead (RSVPs, some excuses waiting).
  const ev = (id: string, title: string, days: number, hour: number, location: string, mandatory: boolean, audienceRoles: string[] = []): OrgEvent => ({
    id,
    title,
    startsAt: at(now, days, hour),
    location,
    mandatory,
    radiusM: mandatory ? 100 : 150,
    lateAfterMin: 10,
    audienceRoles,
    audienceGroups: [],
    createdBy: "m3",
    hasPlace: true,
    rsvps: [],
  });
  const events: OrgEvent[] = [
    ev("e1", "General Meeting", -22, 19, "Memorial Union, Room 3", true),
    ev("e2", "Philanthropy 5K", -15, 9, "Picnic Point", false),
    ev("e3", "General Meeting", -8, 19, "Memorial Union, Room 3", true),
    ev("e4", "Officer Meeting", -3, 18, "Union South, 2nd floor", true, ["pres", "vp", "treas", "events"]),
    ev("e5", "General Meeting", 2, 19, "Memorial Union, Room 3", true),
    ev("e6", "Formal", 9, 20, "The Edgewater", false),
    ev("e7", "Service Day", 13, 10, "Second Harvest Foodbank", true),
    ev("e8", "General Meeting", 16, 19, "Memorial Union, Room 3", true),
  ];
  // Who an event is for, the app's way: in its roles, not suspended, and in the org before it started.
  const inAudience = (e: OrgEvent, m: Member) =>
    !m.suspended && (e.audienceRoles.length === 0 || e.audienceRoles.includes(m.roleId)) && (m.joinedAt ?? 0) < e.startsAt;
  for (const e of events) {
    const past = e.startsAt < now;
    for (const m of members) {
      if (!inAudience(e, m)) continue;
      const x = r();
      if (past) {
        // You (the officer looking at this) were at everything.
        if (m.id === members[0].id) {
          e.rsvps.push({ memberId: m.id, status: "going", attendance: "present", checkedInAt: e.startsAt - 6 * 60_000 });
          continue;
        }
        let attendance: AttendanceStatus = x < 0.72 ? "present" : x < 0.82 ? "late" : x < 0.91 ? "excused" : "absent";
        if (!e.mandatory && attendance === "excused") attendance = "absent";
        const rs: Rsvp = { memberId: m.id, status: attendance === "excused" || attendance === "absent" ? "not_going" : "going", attendance };
        if (attendance === "present" || attendance === "late")
          rs.checkedInAt = e.startsAt + (attendance === "late" ? 12 + Math.floor(r() * 25) : -Math.floor(r() * 14)) * 60_000;
        if (attendance === "excused") {
          const ex = pick(EXCUSES);
          rs.excuse = { ...ex, status: "approved", at: e.startsAt - 2 * DAY };
        }
        e.rsvps.push(rs);
      } else {
        const status = x < 0.62 ? "going" : x < 0.72 ? "not_going" : null;
        const rs: Rsvp = { memberId: m.id, status, attendance: null };
        if (status === "not_going" && e.mandatory) {
          const ex = pick(EXCUSES);
          rs.excuse = { ...ex, status: r() < 0.7 ? "pending" : "approved", at: now - Math.floor(r() * 3) * DAY - Math.floor(r() * 20) * 3_600_000 };
        }
        e.rsvps.push(rs);
      }
    }
  }

  // Vouchers: two required membership fees (a list of who owes each, one rate for members and
  // officers, another for new members), plus a ticket and some merch anyone can buy.
  const everyoneButNew = ["pres", "vp", "treas", "events", "member"];
  const fees: Fee[] = [
    { id: "f1", title: "Spring membership fee", cents: 20000, dueAt: at(now, -6, 23, 59), audienceRoles: everyoneButNew, plan: 2, membership: true, type: "membership", soldTo: "members", payments: [], plans: [] },
    { id: "f2", title: "New member fee", cents: 15000, dueAt: at(now, 12, 23, 59), audienceRoles: ["new"], plan: 3, membership: true, type: "membership", soldTo: "members", payments: [], plans: [] },
    { id: "f3", title: "Formal ticket", cents: 4500, dueAt: at(now, 8, 23, 59), audienceRoles: [], plan: 1, membership: false, type: "ticket", soldTo: "both", payments: [] },
    { id: "f4", title: "Org hoodie", cents: 4500, dueAt: at(now, 20, 23, 59), audienceRoles: [], plan: 1, membership: false, type: "merch", soldTo: "members", payments: [] },
  ];
  for (const f of fees) {
    if (f.membership) {
      f.assignees = members.filter((m) => !m.suspended && f.audienceRoles.includes(m.roleId)).map((m) => ({ memberId: m.id, status: "owed" as const }));
      // One member was let off the spring fee.
      if (f.id === "f1" && f.assignees.length > 8) f.assignees[8].status = "excused";
    }
    for (const m of members) {
      if (m.suspended) continue;
      if (f.membership && !f.assignees?.some((a) => a.memberId === m.id && a.status === "owed")) continue;
      const x = r();
      const method: Payment["method"] = r() < 0.12 ? "cash" : r() < 0.2 ? "bank" : "card";
      if (f.membership) {
        if (x < 0.62) f.payments.push({ memberId: m.id, cents: f.cents, at: f.dueAt - Math.floor(r() * 20) * DAY, method });
        else if (x < 0.82 && f.plan > 1) {
          f.payments.push({ memberId: m.id, cents: Math.round(f.cents / f.plan), at: f.dueAt - Math.floor(r() * 25) * DAY, method });
          f.plans!.push({ memberId: m.id, status: "approved" });
        }
      } else if (x < (f.id === "f3" ? 0.55 : 0.3)) {
        f.payments.push({ memberId: m.id, cents: f.cents, at: now - Math.floor(r() * 10) * DAY, method });
      }
    }
  }
  // A bank payment still clearing, and a payment plan waiting for an answer.
  {
    const spring = fees[0];
    const unpaid = (spring.assignees ?? []).filter((a) => a.status === "owed" && !spring.payments.some((p) => p.memberId === a.memberId)).map((a) => a.memberId);
    if (unpaid[0]) spring.processing = [unpaid[0]];
    if (unpaid[1]) spring.plans!.push({ memberId: unpaid[1], status: "pending" });
  }

  // The treasurer already nudged everyone overdue on the spring fee once.
  {
    const spring = fees[0];
    const late = owesFee({ members }, spring).filter((m) => feeFor(spring, m.id).status === "overdue");
    spring.reminders = [{ at: now - 3 * DAY - 4 * 3_600_000, memberIds: late.map((m) => m.id), by: "Tyler Nguyen" }];
  }

  const history: Payout[] = [0, 7, 14, 21, 28].map((d, k) => ({
    id: `p${k}`,
    cents: 60000 + Math.floor(r() * 180000),
    at: at(now, -d - 2, 9),
    status: k === 0 ? "in_transit" : "paid",
  }));

  const byName = (first: string) => members.find((m) => m.first === first)?.id ?? members[5].id;
  const security: SecurityEvent[] = [
    { id: "s1", memberId: members[9].id, type: "screenshot_taken", level: "medium", where: "Announcements", device: "iPhone 15", at: now - 3 * 3_600_000, reviewed: false, capture: "/portal/captures/s1.webp" },
    { id: "s2", memberId: members[17].id, type: "recording_started", level: "high", where: "Exec Board chat", device: "iPhone 13", at: now - 26 * 3_600_000, reviewed: false, capture: "/portal/captures/s2.webp" },
    { id: "s6", memberId: members[12].id, type: "media_exported", level: "medium", where: "Fall Retreat album", device: "Pixel 8", at: now - 30 * 3_600_000, reviewed: false, capture: null },
    { id: "s3", memberId: members[23].id, type: "screenshot_taken", level: "medium", where: "Fall Retreat album", device: "Pixel 8", at: now - 2 * DAY, reviewed: true, reviewedAt: now - 2 * DAY + 3_600_000, reviewedBy: members[1].id, capture: "/portal/captures/s3.webp" },
    { id: "s4", memberId: members[31].id, type: "screenshot_attempted", level: "high", where: "Exec Board chat", device: "Pixel 7", at: now - 4 * DAY, reviewed: true, reviewedAt: now - 4 * DAY + 7_200_000, reviewedBy: members[1].id, capture: null },
    { id: "s5", memberId: byName("Tyler"), type: "screenshot_taken", level: "medium", where: "Fall Retreat album", device: "iPhone 16 Pro", at: now - 6 * DAY, reviewed: true, reviewedAt: now - 5 * DAY, reviewedBy: members[0].id, capture: "/portal/captures/s5.webp" },
  ];

  const activity: Activity[] = [
    { id: "a1", who: "Priya Shah", what: "approved 3 excuses for the General Meeting", at: now - 5 * 3_600_000 },
    { id: "a2", who: "Tyler Nguyen", what: "recorded a $200 cash payment from Owen Hart", at: now - 27 * 3_600_000 },
    { id: "a3", who: "Jordan Blake", what: "moved 4 members from New Member to Member", at: now - 2 * DAY },
    { id: "a4", who: "Ethan Brooks", what: "rotated the Member invite code", at: now - 3 * DAY },
  ];

  // Polls: two open (one Medium, which holds its results until it closes), two closed (one
  // anonymous). Votes spread over whoever can vote; the results then follow poll_results' rules.
  const voters = (roles: string[]) => members.filter((m) => !m.suspended && (roles.length === 0 || roles.includes(m.roleId)));
  const ordinary = roles.filter((x) => !x.probation).map((x) => x.id);
  const poll = (
    id: string,
    question: string,
    where: string,
    labels: string[],
    weights: number[],
    turnout: number,
    o: Partial<Poll> & { daysAgo: number; closesIn: number | null }
  ): Poll => {
    const audience = o.audienceRoles ?? ordinary;
    const options = labels.map((label, k) => ({ id: `${id}-o${k}`, label, votes: 0 as number | null, voterIds: [] as string[] }));
    let n = 0;
    for (const m of voters(audience)) {
      if (r() > turnout) continue;
      let x = r() * weights.reduce((a, b) => a + b, 0);
      const k = weights.findIndex((w) => (x -= w) < 0);
      options[Math.max(0, k)].voterIds.push(m.id);
      n += 1;
    }
    const closed = o.closesIn !== null && o.closesIn < 0;
    const security = o.security ?? "low";
    for (const op of options) {
      op.votes = op.voterIds.length;
      if (security !== "low" && !closed) {
        op.votes = null;
        op.voterIds = [];
      } else if (o.anonymous) op.voterIds = [];
    }
    return {
      id,
      question,
      where,
      options,
      voters: n,
      audienceRoles: audience,
      audienceGroups: [],
      createdBy: members[2].id,
      createdAt: now - o.daysAgo * DAY,
      closesAt: o.closesIn === null ? null : now + o.closesIn * DAY,
      allowMultiple: o.allowMultiple ?? false,
      anonymous: o.anonymous ?? false,
      security,
      closed,
    };
  };
  const polls: Poll[] = [
    poll("p1", "Where should formal be?", "Activities", ["The Edgewater", "Monona Terrace", "Union South"], [5, 3, 1.5], 0.7, { daysAgo: 2, closesIn: 3, security: "medium" }),
    poll("p2", "Spring retreat weekend", "Whole org chat", ["Mar 6–8", "Mar 27–29", "Apr 10–12"], [2, 4, 3], 0.55, { daysAgo: 1, closesIn: 6, allowMultiple: true }),
    poll("p3", "Approve the spring budget?", "Officer feed", ["Approve", "Approve with changes", "Reject"], [5, 2, 0.5], 0.95, { daysAgo: 9, closesIn: -4, audienceRoles: ["pres", "vp", "treas", "events"], anonymous: true }),
    poll("p4", "Hoodie colour", "Whole org chat", ["Emerald", "Black", "Cream"], [6, 3, 2], 0.6, { daysAgo: 16, closesIn: -10 }),
  ];

  // Feeds: who can view and who can post, by role and group, as each feed's details set them in the app.
  const everyone = roles.filter((x) => !x.probation).map((x) => x.id);
  const officerRoles = ["pres", "vp", "treas", "events"];
  const feeds: Feed[] = [
    { id: "fd1", name: "Announcements", viewRoles: everyone, viewGroups: [], postRoles: officerRoles, postGroups: [], security: "medium" },
    { id: "fd2", name: "Officer feed", viewRoles: officerRoles, viewGroups: [], postRoles: officerRoles, postGroups: [], security: "high" },
    { id: "fd3", name: "Philanthropy", viewRoles: everyone, viewGroups: [], postRoles: officerRoles, postGroups: ["g-phil"], security: "low" },
    { id: "fd4", name: "Social", viewRoles: everyone, viewGroups: [], postRoles: ["pres", "vp"], postGroups: ["g-social"], security: "low" },
    { id: "fd5", name: "New member updates", viewRoles: ["pres", "vp", "new"], viewGroups: ["g-rec"], postRoles: ["pres", "vp"], postGroups: ["g-rec"], security: "medium" },
  ];

  return {
    polls,
    feeds,
    id: opts.id,
    name: opts.name,
    school: opts.school,
    meId: members[0].id,
    creatorId: members[0].id,
    defaultRoleId: "new",
    server: SAMPLE_SERVER,
    powers: POWERS,
    roles,
    grants,
    groups,
    members,
    codes,
    events,
    fees,
    payouts: { held: 418000, clearing: 120000, nextDepositAt: at(now, 2, 9), history },
    security,
    activity,
    audit: null,
    waiting: null,
  };
}

// ── Powers, as the server's has_permission reads them ────────────────────────────────────────────

/** The chapter's top role: the lowest rank number (the server's min(rank)). */
export function topRole(c: Chapter): Role | undefined {
  const min = Math.min(...c.roles.map((r) => r.rank));
  return c.roles.find((r) => r.rank === min && !r.probation);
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
  const role = c.roles.find((x) => x.id === roleId);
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
  const m = c.members.find((x) => x.id === memberId);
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
  const role = c.roles.find((x) => x.id === roleId);
  if (!role) return null;
  const below = c.roles
    .filter((x) => !x.probation && x.id !== roleId && x.rank > role.rank && (c.grants[x.id] ?? []).includes(key))
    .sort((a, b) => b.rank - a.rank);
  return below[0] ?? null;
}

// ── The rank rule (can_act_on, 20261202; the app mirrors it everywhere) ──────────────────────────

const rankOf = (c: Chapter, roleId: string | null | undefined) => (roleId ? c.roles.find((r) => r.id === roleId)?.rank : undefined);
/** The signed-in member's rank; undefined while suspended or restricted. */
export function myRank(c: Chapter) {
  const me = c.members.find((m) => m.id === c.meId);
  const role = me && c.roles.find((r) => r.id === me.roleId);
  return me && role && !me.suspended && !role.probation ? role.rank : undefined;
}
/** A member's rank for "who may act on whom": a suspended member keeps the rank they were suspended from. */
export function effectiveRank(c: Chapter, m: Member) {
  const role = c.roles.find((r) => r.id === m.roleId);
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
  if (isTop(c, c.members.find((x) => x.id === c.meId)?.roleId)) return null;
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
  const top = isTop(c, c.members.find((x) => x.id === c.meId)?.roleId);
  if (m && m.suspended && !can(c, "suspend_members")) return [];
  return [...c.roles]
    .filter((r) => !r.probation && !isTop(c, r.id) && (top || r.rank > mine))
    .sort((a, b) => a.rank - b.rank);
}
/** May the signed-in member change [roleId]'s powers, name or code? Only roles ranked below theirs, unless top. */
export function canManageRole(c: Chapter, roleId: string) {
  if (!can(c, ADMIN)) return false;
  const me = c.members.find((x) => x.id === c.meId);
  if (isTop(c, me?.roleId)) return true;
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
export const initials = (s: string) =>
  s
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export function feeFor(f: Fee, memberId: string) {
  const paid = f.payments.filter((p) => p.memberId === memberId).reduce((s, p) => s + p.cents, 0);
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
export function owesFee(c: Pick<Chapter, "members">, f: Fee) {
  if (f.soldTo === "guests" || !f.membership) return [];
  const owed = new Set((f.assignees ?? []).filter((a) => a.status === "owed").map((a) => a.memberId));
  return c.members.filter((m) => owed.has(m.id));
}
/** Members an officer let off a required voucher. */
export function excusedFrom(c: Pick<Chapter, "members">, f: Fee) {
  const ids = new Set((f.assignees ?? []).filter((a) => a.status === "excused").map((a) => a.memberId));
  return c.members.filter((m) => ids.has(m.id));
}

/** Attendance rate over past mandatory events the member was expected at: present + late, excused not counted against. */
export function attendanceRate(c: Chapter, memberId: string) {
  const now = Date.now();
  let expected = 0;
  let came = 0;
  for (const e of c.events) {
    if (e.startsAt > now || !e.mandatory) continue;
    const rs = e.rsvps.find((x) => x.memberId === memberId);
    if (!rs || !rs.attendance || rs.attendance === "excused") continue;
    expected += 1;
    if (rs.attendance === "present" || rs.attendance === "late") came += 1;
  }
  return expected ? Math.round((came / expected) * 100) : null;
}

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
export const excusesBy = (c: Chapter, memberId: string) =>
  c.events.flatMap((e) => e.rsvps.filter((r) => r.memberId === memberId && r.excuse).map((r) => ({ e, excuse: r.excuse! })));

export const money = (cents: number, exact = false) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: exact || cents % 100 ? 2 : 0, maximumFractionDigits: 2 });

// ── Polls ────────────────────────────────────────────────────────────────────────────────────────

/** Medium or Max before the close: the server sends no split and no names, only the head count. */
export const pollHeld = (p: Poll) => p.options.some((o) => o.votes === null);
/** Who can vote: the chat or feed's people when it was made in one, else its roles and groups. */
export function pollEligible(c: Chapter, p: Poll) {
  if (p.eligible) {
    const ids = new Set(p.eligible);
    return c.members.filter((m) => !m.suspended && ids.has(m.id));
  }
  return c.members.filter((m) => !m.suspended && (p.audienceRoles.includes(m.roleId) || m.groups.some((g) => p.audienceGroups.includes(g))));
}
/** May the signed-in member close [p]? Its maker, or Moderate (manage_content). */
export const canClosePoll = (c: Chapter, p: Poll) => p.createdBy === c.meId || can(c, "manage_content");
