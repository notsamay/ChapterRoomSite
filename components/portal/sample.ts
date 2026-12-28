import {
  ADMIN,
  feeFor,
  newCode,
  owesFee,
  powerLine,
  sortPowers,
  type Activity,
  type AttendanceStatus,
  type Chapter,
  type Fee,
  type Feed,
  type Group,
  type InviteCode,
  type Member,
  type OrgEvent,
  type Payment,
  type Payout,
  type Poll,
  type Power,
  type PowerKey,
  type Role,
  type Rsvp,
  type SecurityEvent,
  type Server,
} from "./data";

// The sample org the portal shows when Supabase isn't configured. In a file of its own so the live
// portal never downloads it. Everything here is made up: a generic student org, nothing
// Greek-specific.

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
