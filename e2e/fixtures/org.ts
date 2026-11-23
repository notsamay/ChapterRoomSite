// A small made-up org for the simulated-live portal tests (portal-live.spec.ts): the rows the
// fake Supabase in backend.ts serves, per table and per function, shaped like the app's tables.
// Nothing here is real data.

export type Row = Record<string, unknown>;
/** Which of Liam's migrations the fake database has run. */
export type Migrations = { sweep: boolean; storage: boolean; hardening: boolean; explicit: boolean };
export const STATES: Record<string, Migrations> = {
  before: { sweep: false, storage: false, hardening: false, explicit: false },
  sweep: { sweep: true, storage: false, hardening: false, explicit: false },
  storage: { sweep: true, storage: true, hardening: false, explicit: false },
  hardening: { sweep: true, storage: true, hardening: true, explicit: false },
  explicit: { sweep: true, storage: true, hardening: true, explicit: true },
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (t: number) => new Date(t).toISOString();

export const CHAPTER = "c-fixture";
export const ROLES = {
  pres: { id: "r-pres", name: "President", rank: 1000 },
  vp: { id: "r-vp", name: "Vice President", rank: 2000 },
  exec: { id: "r-exec", name: "Executive", rank: 2500 },
  officer: { id: "r-officer", name: "Officer", rank: 3000 },
  mod: { id: "r-mod", name: "Moderator", rank: 3500 },
  member: { id: "r-member", name: "Member", rank: 4000 },
  restricted: { id: "r-restricted", name: "Restricted", rank: 9000, probation: true },
};
/** Fixture members by handle: [id, first, last, role]. Ann is the org's founder. */
export const PEOPLE = {
  pres: ["m-pres", "Paula", "President", "pres"],
  vp: ["m-vp", "Victor", "Vice", "vp"],
  exec: ["m-exec", "Erin", "Exec", "exec"],
  officer: ["m-off", "Oscar", "Officer", "officer"],
  mod: ["m-mod", "Mona", "Mod", "mod"],
  ann: ["m-a", "Ann", "Founder", "member"],
  ben: ["m-b", "Ben", "Member", "member"],
  cal: ["m-c", "Cal", "Member", "member"],
  pat: ["m-plain", "Pat", "Plain", "member"],
  late: ["m-late", "Lia", "Late", "member"],
  sam: ["m-susp", "Sam", "Suspended", "restricted"],
} as const;
export type Handle = keyof typeof PEOPLE;
export const id = (h: Handle) => PEOPLE[h][0];

export function makeTables(m: Migrations, now = Date.now()): Record<string, Row[]> {
  const past = now - 2 * DAY;
  const ahead = now + 3 * DAY;
  // Before 20261203 a role holds every grant of the roles below it, so lower roles carry the
  // basics; after it, 20261203's backfill gave each role that union of its own.
  const own: Record<string, string[]> = {
    "r-vp": ["dashboard_access"],
    "r-exec": ["dashboard_access"],
    "r-officer": ["promote_members", "redeem_tickets", "manage_points"],
    "r-mod": ["manage_content", ...(m.explicit ? ["create_events"] : [])],
  };
  if (m.explicit) own["r-officer"] = [...own["r-officer"], "manage_content", "create_events"];

  const catalog: Row[] = [
    { key: "dashboard_access", category: "Administration", label: "Admin" },
    { key: "promote_members", category: "Members", label: "Change roles" },
    { key: "suspend_members", category: "Members", label: "Suspend and remove members" },
    { key: "manage_groups", category: "Administration", label: "Manage groups" },
    { key: "manage_events", category: "Events", label: "Manage excuses and payments" },
    { key: "redeem_tickets", category: "Events", label: "Scan tickets at the door" },
    { key: "manage_content", category: "Moderation", label: m.explicit ? "Moderate" : "Create events and moderate" },
    { key: "create_feeds", category: "Feeds", label: "Create feeds" },
    { key: "manage_security", category: "Security", label: "Manage security" },
    { key: "manage_points", category: "Points", label: "Give points" },
    ...(m.hardening ? [{ key: "manage_payouts", category: "Money", label: "Payouts" }] : []),
    ...(m.explicit ? [{ key: "create_events", category: "Events", label: "Create events" }] : []),
  ];

  const members = Object.values(PEOPLE).map(([mid, first, last, role]) => ({
    id: mid,
    chapter_id: CHAPTER,
    first_name: first,
    last_name: last,
    role_id: ROLES[role].id,
    prior_role_id: role === "restricted" ? ROLES.member.id : null,
    suspended: role === "restricted",
    // Lia joined after the past event started, so she isn't on its roster.
    created_at: iso(mid === "m-late" ? past + HOUR : now - 200 * DAY),
  }));

  const event = (eid: string, title: string, starts: number, extra: Row = {}): Row => ({
    id: eid,
    chapter_id: CHAPTER,
    title,
    location: "Engineering Hall 101",
    mandatory: true,
    starts_at: iso(starts),
    audience_roles: [ROLES.member.id],
    audience_groups: [],
    space_chat_id: null,
    space_feed_id: null,
    check_in_radius_m: 100,
    late_after_minutes: 10,
    latitude: 43.07,
    kind: "event",
    tickets_enabled: false,
    ticket_price_cents: null,
    payment_plan: null,
    sales_close_at: null,
    sold_to: "members",
    payment_required: false,
    created_by: "m-mod",
    ...(m.hardening ? { archived_at: null } : {}),
    ...extra,
  });

  return {
    permissions: catalog,
    chapters: [{ id: CHAPTER, name: "Fixture Robotics Club", school_id: null, created_by: "m-a", ...(m.hardening ? { default_role_id: ROLES.member.id } : {}) }],
    roles: Object.values(ROLES).map((r) => ({ id: r.id, chapter_id: CHAPTER, name: r.name, rank: r.rank, is_probation: Boolean((r as { probation?: boolean }).probation) })),
    role_permissions: Object.entries(own).flatMap(([role_id, keys]) => keys.map((permission_key) => ({ role_id, permission_key }))),
    groups: [{ id: "g-build", chapter_id: CHAPTER, name: "Build Team", role_id: null, ...(m.hardening ? { join_policy: "approval" } : {}) }],
    group_memberships: [{ group_id: "g-build", member_id: "m-b" }],
    members,
    member_suspensions: [{ member_id: "m-susp", reason: "Missed three required meetings." }],
    events: [
      // Made in the committee chat: its people are on the roster too.
      event("e-past", "Build Night", past, { space_chat_id: "chat-1", audience_groups: ["chat-1"] }),
      event("e-next", "General Meeting", ahead),
      event("v-req", "Spring membership fee", now - 5 * DAY, { kind: "payment", payment_required: true, ticket_price_cents: 10000, sales_close_at: iso(now - DAY), mandatory: false }),
      event("v-guests", "Gala guest ticket", now + 9 * DAY, { kind: "payment", sold_to: "guests", ticket_price_cents: 2500, sales_close_at: iso(now - DAY), mandatory: false }),
    ],
    event_rsvps: [
      { id: "rs-1", event_id: "e-past", chapter_id: CHAPTER, member_id: "m-a", status: "going", attendance_status: "present", checked_in_at: iso(past - 60_000), excuse_category: null, excuse_status: null, updated_at: iso(past) },
      { id: "rs-2", event_id: "e-next", chapter_id: CHAPTER, member_id: "m-b", status: "not_going", attendance_status: null, checked_in_at: null, excuse_category: "Class", excuse_status: "pending", updated_at: iso(now - HOUR) },
      { id: "rs-3", event_id: "e-next", chapter_id: CHAPTER, member_id: "m-vp", status: "not_going", attendance_status: null, checked_in_at: null, excuse_category: "Work", excuse_status: "pending", updated_at: iso(now - 2 * HOUR) },
    ],
    event_rsvp_private: [
      { rsvp_id: "rs-2", excuse_note: "Lab until 8.", review_note: null },
      { rsvp_id: "rs-3", excuse_note: "Closing shift.", review_note: null },
    ],
    tickets: [
      { id: "t-1", event_id: "v-req", chapter_id: CHAPTER, buyer_member_id: "m-a", status: "paid", amount_cents: 10000, paid_at: iso(now - 3 * DAY), ...(m.sweep ? { ach_processing_since: null } : {}) },
      // Ben's bank payment is still clearing (20261130): it stays pending until it clears.
      ...(m.sweep ? [{ id: "t-2", event_id: "v-req", chapter_id: CHAPTER, buyer_member_id: "m-b", status: "pending", amount_cents: 10000, paid_at: null, ach_processing_since: iso(now - DAY) }] : []),
    ],
    voucher_assignees: [
      { event_id: "v-req", chapter_id: CHAPTER, member_id: "m-a", status: "owed", last_reminded_at: null },
      { event_id: "v-req", chapter_id: CHAPTER, member_id: "m-b", status: "owed", last_reminded_at: null },
      { event_id: "v-req", chapter_id: CHAPTER, member_id: "m-plain", status: "owed", last_reminded_at: null },
      { event_id: "v-req", chapter_id: CHAPTER, member_id: "m-c", status: "excused", last_reminded_at: null },
    ],
    plan_requests: [],
    security_events: [
      { id: "sec-1", chapter_id: CHAPTER, actor_id: "m-c", event_type: "media_exported", security_level: "medium", device: "Pixel 8", captured_screen: "Build photos", occurred_at: iso(now - HOUR), reviewed_at: null, reviewed_by: null, capture_object_key: `${CHAPTER}/sec-1.png` },
      { id: "sec-2", chapter_id: CHAPTER, actor_id: "m-b", event_type: "screenshot_taken", security_level: "high", device: "iPhone 15", captured_screen: "Officer chat", occurred_at: iso(now - DAY), reviewed_at: iso(now - 20 * HOUR), reviewed_by: "m-vp", capture_object_key: null },
    ],
    feeds: [{ id: "feed-1", chapter_id: CHAPTER, name: "Announcements", audience_roles: Object.values(ROLES).filter((r) => !("probation" in r)).map((r) => r.id), audience_groups: [], post_roles: [ROLES.pres.id], post_groups: [], security_level: "medium" }],
    chats: [{ id: "chat-1", name: "Committee chat" }],
    polls: [
      { id: "poll-med", chapter_id: CHAPTER, content: { question: "Pick the retreat date", options: [{ id: "a", label: "March 6" }, { id: "b", label: "March 27" }], closesAt: iso(now + 2 * DAY), allowMultiple: false }, audience_roles: Object.values(ROLES).filter((r) => !("probation" in r)).map((r) => r.id), audience_groups: [], space_chat_id: null, space_feed_id: null, security_level: "medium", created_by: "m-vp", creator_name: "Victor Vice", voters: 3, created_at: iso(now - DAY), location: null },
      { id: "poll-anon", chapter_id: CHAPTER, content: { question: "Approve the budget?", options: [{ id: "y", label: "Yes" }, { id: "n", label: "No" }], closesAt: iso(now - DAY), anonymous: true }, audience_roles: [ROLES.member.id], audience_groups: [], space_chat_id: null, space_feed_id: null, security_level: "low", created_by: "m-vp", creator_name: "Victor Vice", voters: 3, created_at: iso(now - 4 * DAY), location: null },
      { id: "poll-new", chapter_id: CHAPTER, content: { question: "Pizza or tacos?", options: [{ id: "p", label: "Pizza" }, { id: "t", label: "Tacos" }], closesAt: null }, audience_roles: [], audience_groups: ["chat-1"], space_chat_id: "chat-1", space_feed_id: null, security_level: "low", created_by: "m-mod", creator_name: "Mona Mod", voters: 1, created_at: iso(now - HOUR), location: null },
    ],
    // Tables 20261202 adds; the fake says they don't exist until it has run.
    admin_audit: m.hardening ? [{ id: "au-1", chapter_id: CHAPTER, actor_id: "m-pres", actor_name: "Paula President", action: "member.suspended", target_type: "member", target_id: "m-susp", target_name: "Sam Suspended", details: {}, created_at: iso(now - 3 * DAY) }] : [],
    chapter_bans: m.hardening ? [{ chapter_id: CHAPTER, member_id: "m-gone", reason: "Harassment", created_at: iso(now - 6 * DAY) }] : [],
    group_join_requests: m.hardening ? [{ id: "gr-1", group_id: "g-build", member_id: "m-c", status: "pending", requested_at: iso(now - HOUR) }] : [],
  };
}

/** poll_results as the server answers it: Medium before the close gets no split and no names; anonymous never names anyone. */
export const POLL_RESULTS: Row[] = [
  { poll_id: "poll-med", voters: 3, options: [{ id: "a", votes: null, voterIds: [] }, { id: "b", votes: null, voterIds: [] }], mine: [] },
  { poll_id: "poll-anon", voters: 3, options: [{ id: "y", votes: 2, voterIds: [] }, { id: "n", votes: 1, voterIds: [] }], mine: [] },
  { poll_id: "poll-new", voters: 1, options: [{ id: "p", votes: 1, voterIds: ["m-a"] }, { id: "t", votes: 0, voterIds: [] }], mine: [] },
];
export const SPACES: Record<string, string[]> = { "chat-1": ["m-off", "m-late", "m-a"] };
export const WAITING = { excuses: 2, plan_requests: 3, points_requests: 0, reports: 0, screenshots: 4, recordings: 1, exports: 2 };

// Columns 20261201 removed: selecting any of them now fails the whole query.
export const DROPPED: Record<string, string[]> = {
  security_events: ["reviewed", "archived"],
  messages: ["is_deleted", "deleted_at", "deleted_by", "edited_at"],
  posts: ["edited_at"],
  members: ["alias"],
  chapters: ["aliases_enabled"],
  event_rsvps: ["attended"],
  points_awards: ["period_id"],
};
/** Columns and tables that exist only once a migration has run. */
export const NOT_YET: { table: string; column?: string; needs: keyof Migrations }[] = [
  { table: "tickets", column: "ach_processing_since", needs: "sweep" },
  { table: "chapters", column: "default_role_id", needs: "hardening" },
  { table: "groups", column: "join_policy", needs: "hardening" },
  { table: "events", column: "archived_at", needs: "hardening" },
  { table: "admin_audit", needs: "hardening" },
  { table: "chapter_bans", needs: "hardening" },
  { table: "group_join_requests", needs: "hardening" },
];
