"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { fullName, groupOf, memberOf, money, newCode, roleOf, sections, topRole, type AttendanceStatus, type Chapter, type Fee, type Poll, type PowerKey } from "./data";
import { captureBlobUrl, OrgReader, PortalAccessError, type Part } from "./live";
import { AccessNote, SignIn } from "./SignIn";

// The portal's data. With Supabase configured (NEXT_PUBLIC_SUPABASE_URL and _PUBLISHABLE_KEY), a
// member signs in with their app account and sees their own org, as far as their powers reach;
// each change is made by the app's own database function (set_members_role,
// set_members_suspended, review_excuse, ...) and what it touched read back. A function that says no
// puts the real state back and says why. Without Supabase configured, the portal runs on sample data
// held in the browser.

// Actions that have no database function behind them; in the live portal they point to the app.
const IN_APP_ONLY = "Not in the web portal yet. Do this in the app for now.";

// A toast can carry one action, for an Undo where the change can be put back with the same action.
type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; tone?: "ok" | "bad"; action?: ToastAction };

/**
 * Runs [work] for every item, a few at a time: one after another, 100 log entries took 100 round
 * trips. The first refusal starts no more, waits for those already sent, and is thrown.
 */
async function each<T, R>(items: T[], work: (item: T) => Promise<R>, atOnce = 6): Promise<R[]> {
  const out: R[] = new Array(items.length);
  const refused: unknown[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(atOnce, items.length) }, async () => {
      while (next < items.length && !refused.length) {
        const k = next++;
        try {
          out[k] = await work(items[k]);
        } catch (e) {
          refused.push(e);
        }
      }
    })
  );
  if (refused.length) throw refused[0];
  return out;
}

/** How old a read can be before coming back to the tab reads the org again. */
const FRESH_MS = 2 * 60_000;

/** What the New poll form sends (create_poll in live mode). */
export type NewPollInput = {
  question: string;
  labels: string[];
  audienceRoles: string[];
  closesAt: number | null;
  allowMultiple: boolean;
  anonymous: boolean;
  security: Poll["security"];
  placeEventId: string | null;
  radiusM: number | null;
};

type Store = {
  live: boolean;
  signOut: () => void;
  chapter: Chapter;
  chapters: { id: string; name: string; school: string }[];
  switchChapter: (id: string) => void;
  toast: (text: string, tone?: Toast["tone"], action?: ToastAction) => void;
  // Members
  setMembersRole: (ids: string[], roleId: string, leftOut?: number) => void; // set_members_role
  handOverTop: (memberId: string) => void; // set_member_role, the top role only
  addMembersToGroup: (ids: string[], groupId: string) => void; // admin_add_group_members
  removeMembersFromGroup: (ids: string[], groupId: string) => void; // remove_group_member
  suspendMembers: (ids: string[], reason: string, leftOut?: number) => void; // set_members_suspended(true)
  reinstateMembers: (ids: string[], leftOut?: number) => void; // set_members_suspended(false)
  removeMembers: (ids: string[], ban?: { reason: string } | null) => void; // remove_member
  unban: (memberId: string) => void; // unban_member
  canActOn: (memberId: string) => Promise<boolean | null>; // can_act_on, once 20261202 has run
  // Roles and groups
  togglePower: (roleId: string, key: PowerKey) => void; // set_role_permissions
  setDefaultRole: (roleId: string) => void; // set_default_role
  createGroup: (name: string, roleId: string | null) => void; // create_group
  deleteGroup: (groupId: string) => void; // delete_group
  setJoinPolicy: (groupId: string, policy: "open" | "approval" | "closed") => void; // set_group_join_policy
  reviewGroupRequest: (requestId: string, approve: boolean) => void; // review_group_join_request
  rotateCode: (roleId: string, maxUses?: number | null) => void; // set_role_invite_code
  // Events and attendance
  setAttendance: (eventId: string, memberId: string, status: AttendanceStatus) => void; // set_attendance_status
  reviewExcuse: (eventId: string, memberIds: string | string[], approve: boolean, note?: string) => void; // review_excuse, once per member
  archiveEvent: (eventId: string, archive: boolean) => void; // archive_event / unarchive_event (events and vouchers)
  // Vouchers
  recordCash: (feeId: string, memberId: string, cents: number) => void; // in the app only
  remind: (feeId: string, memberIds: string[] | null) => void; // voucher_remind
  createFee: (fee: Omit<Fee, "id" | "payments">) => void; // in the app only
  // Security
  markReviewed: (ids: string[]) => void; // mark_security_reviewed
  loadCapture: (path: string) => Promise<string | null>; // the frame, with the session, as a blob: URL
  // Polls
  createPoll: (poll: NewPollInput) => void; // create_poll
  closePoll: (pollId: string) => void; // close_poll
  remindPoll: (pollId: string, memberIds: string[]) => void; // sample only: no function behind it
};

const Ctx = createContext<Store | null>(null);
// The toasts have their own context: only the frame shows them, so one coming or going doesn't draw
// the whole page again.
const ToastCtx = createContext<{ toasts: Toast[]; dismiss: (id: number) => void }>({ toasts: [], dismiss: () => {} });
export const useToasts = () => useContext(ToastCtx);

export function usePortal() {
  const s = useContext(Ctx);
  if (!s) throw new Error("usePortal outside PortalProvider");
  return s;
}

// One org: a member has one chapter in the app today.
const SAMPLES = [{ id: "c1", name: "Lakeshore Debate Society", school: "UW–Madison", seed: 7, size: 62 }];

type Phase = { kind: "loading" } | { kind: "signed-out" } | { kind: "denied"; title?: string; message: string } | { kind: "ready" };

export function PortalProvider({ children }: { children: ReactNode }) {
  // Built in the browser after the first render: the sample uses today's date, and the live org
  // needs the member's session, so neither can come from the server.
  const sb = supabase();
  const live = sb !== null;
  const [data, setData] = useState<Record<string, Chapter> | null>(null);
  const [current, setCurrent] = useState(SAMPLES[0].id);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const seq = useRef(0);
  // Power switches go one at a time: set_role_permissions replaces a role's whole list, so each
  // one is composed from the grants as they are after the one before.
  const powerQueue = useRef<Promise<unknown>>(Promise.resolve());
  const reader = useRef<OrgReader | null>(null);
  // Reads go one at a time. What's asked for while one is under way is read together after it, so
  // a caller always gets a read that started after it asked. [writes] counts changes on their way
  // to the server: a read that ends meanwhile isn't shown, because it may not have the change yet
  // (each change ends with a read of its own, which will).
  const line = useRef<{ now: Promise<void> | null; next: Promise<void> | null; want: Set<Part> | "all"; writes: number; at: number }>({ now: null, next: null, want: new Set(), writes: 0, at: 0 });
  // undefined until the first session check, so a visitor with no session still gets the sign-in
  // screen (null === null would otherwise skip it and leave the page loading forever).
  const userId = useRef<string | null | undefined>(undefined);

  // Reads the member's org, or only [parts] of it again; keeps this session's activity list.
  const readNow = useCallback(async (want: Set<Part> | "all") => {
    const id = userId.current;
    if (!sb || !id) return;
    if (reader.current?.userId !== id) reader.current = new OrgReader(sb, id);
    const from = reader.current;
    try {
      const c = await from.read(want === "all" ? undefined : Array.from(want));
      if (userId.current !== id) return; // signed out, or someone else signed in, while it was read
      if (want === "all") line.current.at = Date.now();
      // Anyone holding an officer power gets in, and sees what their powers cover.
      if (!sections(c).any) {
        setData(null);
        setPhase({
          kind: "denied",
          title: "Ask an officer",
          message: "You can’t open the portal yet: your role has no officer powers. Ask an officer in your org to give your role one in the app.",
        });
        return;
      }
      if (line.current.writes > 0) return;
      setData((d) => ({ [c.id]: { ...c, activity: d?.[c.id]?.activity ?? [] } }));
      setCurrent(c.id);
      setPhase((p) => (p.kind === "ready" ? p : { kind: "ready" }));
    } catch (e) {
      if (userId.current !== id) return;
      reader.current = null;
      setData(null);
      setPhase({ kind: "denied", message: e instanceof PortalAccessError ? e.message : e instanceof Error ? e.message : "Couldn’t load your org." });
    }
  }, [sb]);
  const reload = useCallback(
    (parts?: readonly Part[]): Promise<void> => {
      const q = line.current;
      if (!parts || q.want === "all") q.want = "all";
      else for (const x of parts) q.want.add(x);
      q.next ??= (async () => {
        await q.now;
        const want = q.want;
        q.want = new Set();
        q.next = null;
        q.now = readNow(want);
        await q.now;
      })();
      return q.next;
    },
    [readNow]
  );

  useEffect(() => {
    if (!sb) {
      // The sample org is only downloaded where it's shown.
      let gone = false;
      void import("./sample").then(({ makeChapter }) => {
        if (gone) return;
        setData(Object.fromEntries(SAMPLES.map((s) => [s.id, makeChapter(s)])));
        setPhase({ kind: "ready" });
      });
      return () => {
        gone = true;
      };
    }
    const use = (session: Session | null) => {
      const id = session?.user.id ?? null;
      if (id === userId.current) return;
      userId.current = id;
      if (!id) {
        reader.current = null;
        setData(null);
        setPhase({ kind: "signed-out" });
        return;
      }
      setPhase({ kind: "loading" });
      void reload();
    };
    sb.auth.getSession().then(({ data: { session } }) => use(session));
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => use(session));
    // Back on this tab after a while: see what others changed meanwhile.
    const back = () => {
      if (document.visibilityState === "visible" && userId.current && line.current.at && Date.now() - line.current.at > FRESH_MS) void reload();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", back);
    };
  }, [sb, reload]);

  const signOut = useCallback(() => {
    void sb?.auth.signOut();
  }, [sb]);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, tone?: Toast["tone"], action?: ToastAction) => {
      const id = ++seq.current;
      // Only the newest Undo is offered: an older one could put back the wrong thing.
      setToasts((t) => [...t.map((x) => (action ? { ...x, action: undefined } : x)), { id, text, tone, action }]);
      window.setTimeout(() => dismiss(id), action ? 6500 : 3200);
    },
    [dismiss]
  );

  // Live: makes the change in Supabase, then reads back [parts], the tables it can touch (the whole
  // org without them). On a refusal, says why (the server's own words); the read puts back what's
  // really there.
  const sync = useCallback(
    <T,>(work: () => Promise<T>, then?: (v: T) => void, parts?: readonly Part[]) => {
      if (!sb) return;
      line.current.writes += 1;
      work()
        .then((v) => then?.(v))
        .catch((e: { message?: string }) => toast(e?.message || "That didn’t go through.", "bad"))
        .finally(() => {
          line.current.writes -= 1;
          void reload(parts);
        });
    },
    [sb, reload, toast]
  );
  const rpc = useCallback(
    async <T = unknown,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
      const { data: out, error } = await sb!.rpc(fn, args);
      if (error) throw error;
      return out as T;
    },
    [sb]
  );

  // Every change goes through here: copy the current chapter, change it, log who did what. Only the
  // lists named in [touches] are copied (a big org's RSVPs run to thousands), so [fn] may change
  // those in place and must replace anything else it changes. What isn't copied stays the same
  // object, and what the pages worked out from it still holds.
  const change = useCallback(
    (touches: readonly (keyof Chapter)[], fn: (c: Chapter) => void, log?: string) => {
      setData((d) => {
        if (!d) return d;
        const c: Chapter = { ...d[current], activity: [...d[current].activity] };
        for (const k of touches) Object.assign(c, { [k]: structuredClone(c[k]) });
        fn(c);
        if (log) {
          const me = c.members.find((m) => m.id === c.meId);
          c.activity.unshift({ id: `a${Date.now()}`, who: me ? fullName(me) : "You", what: log, at: Date.now() });
        }
        return { ...d, [current]: c };
      });
    },
    [current]
  );

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    const chapter = data[current];
    const H = chapter.server.hardening;
    const nameOf = (id: string) => {
      const m = memberOf(chapter, id);
      return m ? fullName(m) : "a member";
    };
    const count = (ids: string[]) => (ids.length === 1 ? nameOf(ids[0]) : `${ids.length} members`);
    const roleName = (id: string) => roleOf(chapter, id)?.name ?? "a role";
    const groupName = (id: string) => groupOf(chapter, id)?.name ?? "a group";
    const markLabel = (s: AttendanceStatus) => (s === "present" ? "on time" : s === "absent" ? "missed" : s);
    const eventTitle = (id: string) => chapter.events.find((e) => e.id === id)?.title ?? chapter.fees.find((f) => f.id === id)?.title ?? "an event";
    /** "3 moved to Member, 1 skipped": what really happened, from the count the function returns. */
    const outcome = (done: number, asked: number, leftOut: number, what: string) => {
      const skipped = Math.max(0, asked - done) + leftOut;
      return `${done} ${what}${skipped ? `, ${skipped} skipped` : ""}`;
    };
    const single = (ids: string[], done: number, what: string) => (ids.length === 1 && done === 1 ? `${nameOf(ids[0])} ${what}` : null);

    // set_attendance_status; the toast's Undo calls it again with the mark it had before.
    const mark = (eventId: string, memberId: string, status: AttendanceStatus, undoable: boolean) => {
      const before = chapter.events.find((e) => e.id === eventId)?.rsvps.find((r) => r.memberId === memberId)?.attendance ?? null;
      change([], (c) => {
        c.events = c.events.map((e) => (e.id === eventId ? { ...e, rsvps: e.rsvps.map((r) => (r.memberId === memberId ? { ...r, attendance: status } : r)) } : e));
      }, `marked ${nameOf(memberId)} ${markLabel(status)} at ${eventTitle(eventId)}`);
      sync(() => rpc("set_attendance_status", { p_event_id: eventId, p_member_id: memberId, p_status: status }), undefined, ["rsvps", "notes", "waiting"]);
      toast(
        `${nameOf(memberId)} marked ${markLabel(status)}`,
        status === "absent" ? "bad" : undefined,
        undoable && before ? { label: "Undo", run: () => mark(eventId, memberId, before, false) } : undefined
      );
    };
    // set_role_permissions(p_role_id, p_keys, p_is_probation) with the role's FULL own list, plus
    // or minus the one key; Undo flips the same switch back. Live, the list is read fresh first,
    // because the function replaces the whole list.
    const flip = (roleId: string, key: PowerKey, undoable: boolean) => {
      const had = (chapter.grants[roleId] ?? []).includes(key);
      const label = chapter.powers.find((x) => x.key === key)?.label ?? "A power";
      const probation = chapter.roles.find((r) => r.id === roleId)?.probation ?? false;
      change(["grants"], (c) => {
        const own = new Set(c.grants[roleId] ?? []);
        if (own.has(key)) own.delete(key);
        else own.add(key);
        c.grants[roleId] = Array.from(own);
      }, `${had ? "took" : "gave"} ${label} ${had ? "from" : "to"} ${roleName(roleId)}`);
      if (sb) {
        line.current.writes += 1;
        powerQueue.current = powerQueue.current.then(async () => {
          try {
            const { data: fresh, error } = await sb.from("role_permissions").select("permission_key").eq("role_id", roleId);
            if (error) throw error;
            const own = new Set(((fresh as { permission_key: string }[] | null) ?? []).map((g) => g.permission_key));
            if (had) own.delete(key);
            else own.add(key);
            await rpc("set_role_permissions", { p_role_id: roleId, p_keys: Array.from(own), p_is_probation: probation });
          } catch (e) {
            toast((e as { message?: string })?.message || "That didn’t go through.", "bad");
          } finally {
            // Read back before the next switch: on a refusal this puts the real state back (shown
            // once the switches flipped after this one are through too).
            line.current.writes -= 1;
            await reload(["grants", "groups", "memberships", "codes", "waiting", "audit"]);
          }
        });
      }
      toast(`${label} ${had ? "off" : "on"} for ${roleName(roleId)}`, had ? "bad" : undefined, undoable ? { label: "Undo", run: () => flip(roleId, key, false) } : undefined);
    };
    // An action with no database function: in the live portal, nothing changes and the member is
    // pointed to the app.
    const inAppOnly = () => {
      if (!live) return false;
      toast(IN_APP_ONLY, "bad");
      return true;
    };

    return {
      live,
      signOut,
      chapter,
      chapters: SAMPLES.map(({ id, name, school }) => ({ id, name, school })),
      switchChapter: setCurrent,
      toast,
      setMembersRole: (ids, roleId, leftOut = 0) => {
        if (!ids.length) return;
        const apply = (moved: string[]) =>
          change(["members"], (c) => {
            for (const m of c.members)
              if (moved.includes(m.id)) {
                m.roleId = roleId;
                // Role-only groups follow the role.
                m.groups = m.groups.filter((g) => {
                  const grp = c.groups.find((x) => x.id === g);
                  return !grp?.roleId || grp.roleId === roleId;
                });
              }
          }, `moved ${count(moved)} to ${roleName(roleId)}`);
        const say = (n: number) => toast(single(ids, n, `moved to ${roleName(roleId)}`) ?? outcome(n, ids.length, leftOut, `moved to ${roleName(roleId)}`), n ? undefined : "bad");
        // The toast waits for the function's answer: it returns how many it moved.
        if (sb) sync(() => rpc<number>("set_members_role", { p_member_ids: ids, p_role_id: roleId }), (n) => say(Number(n ?? 0)), PEOPLE);
        else {
          apply(ids);
          say(ids.length);
        }
      },
      handOverTop: (memberId) => {
        const top = topRole(chapter);
        if (!top) return;
        if (sb) sync(() => rpc("set_member_role", { p_member_id: memberId, p_role_id: top.id }), () => toast(`${nameOf(memberId)} now holds ${top.name}`));
        else {
          const second = [...chapter.roles].filter((r) => !r.probation && r.id !== top.id).sort((a, b) => a.rank - b.rank)[0];
          change(["members"], (c) => {
            for (const m of c.members) {
              if (m.id === memberId) m.roleId = top.id;
              else if (m.id === c.meId && second) m.roleId = second.id;
            }
          }, `handed ${top.name} to ${nameOf(memberId)}`);
          toast(`${nameOf(memberId)} now holds ${top.name}`);
        }
      },
      addMembersToGroup: (ids, groupId) => {
        change(["members"], (c) => {
          for (const m of c.members) if (ids.includes(m.id) && !m.groups.includes(groupId)) m.groups.push(groupId);
        }, `added ${count(ids)} to ${groupName(groupId)}`);
        sync(() => rpc("admin_add_group_members", { p_group_id: groupId, p_member_ids: ids }), undefined, IN_GROUPS);
        toast(`Added to ${groupName(groupId)}`);
      },
      removeMembersFromGroup: (ids, groupId) => {
        change(["members"], (c) => {
          for (const m of c.members) if (ids.includes(m.id)) m.groups = m.groups.filter((g) => g !== groupId);
        }, `took ${count(ids)} out of ${groupName(groupId)}`);
        sync(() => each(ids, (id) => rpc("remove_group_member", { p_group_id: groupId, p_member_id: id })), undefined, IN_GROUPS);
        toast(`Removed from ${groupName(groupId)}`);
      },
      suspendMembers: (ids, reason, leftOut = 0) => {
        if (!ids.length) return;
        const say = (n: number) => toast(single(ids, n, "suspended") ?? outcome(n, ids.length, leftOut, "suspended"), "bad");
        if (sb) sync(() => rpc<number>("set_members_suspended", { p_member_ids: ids, p_suspended: true, p_reason: reason }), (n) => say(Number(n ?? 0)), PEOPLE);
        else {
          change(["members"], (c) => {
            for (const m of c.members)
              if (ids.includes(m.id)) {
                m.suspended = true;
                m.suspendReason = reason;
                m.priorRoleId = m.roleId;
                const restricted = c.roles.find((r) => r.probation);
                if (restricted) m.roleId = restricted.id;
              }
          }, `suspended ${count(ids)}: “${reason}”`);
          say(ids.length);
        }
      },
      reinstateMembers: (ids, leftOut = 0) => {
        if (!ids.length) return;
        const say = (n: number) => toast(single(ids, n, "reinstated") ?? outcome(n, ids.length, leftOut, "reinstated"));
        if (sb) sync(() => rpc<number>("set_members_suspended", { p_member_ids: ids, p_suspended: false, p_reason: null }), (n) => say(Number(n ?? 0)), PEOPLE);
        else {
          change(["members"], (c) => {
            for (const m of c.members)
              if (ids.includes(m.id)) {
                m.suspended = false;
                m.suspendReason = undefined;
                if (c.roles.find((r) => r.id === m.roleId)?.probation) m.roleId = m.priorRoleId ?? "member";
                m.priorRoleId = null;
              }
          }, `reinstated ${count(ids)}`);
          say(ids.length);
        }
      },
      // remove_member, one at a time; on a refusal, says how many went through before it.
      removeMembers: (ids, ban) => {
        if (!ids.length) return;
        const label = count(ids);
        const verb = ban ? "removed and banned" : "removed";
        if (sb) {
          let done = 0;
          sync(async () => {
            try {
              for (const id of ids) {
                // The ban arguments exist once 20261202 has run; before that the function takes only the member.
                await rpc("remove_member", H ? { p_member_id: id, p_ban: Boolean(ban), p_reason: ban?.reason || null } : { p_member_id: id });
                done += 1;
              }
            } catch (e) {
              const msg = (e as { message?: string })?.message || "That didn’t go through.";
              throw { message: done ? `${done} ${verb}, then: ${msg}` : msg };
            }
          }, () => toast(ids.length === 1 ? `${label} ${verb}` : `${done} ${verb}`, "bad"));
        } else {
          change(["bans"], (c) => {
            if (ban) for (const id of ids) (c.bans ??= []).push({ memberId: id, name: nameOf(id), reason: ban.reason, at: Date.now() });
            c.members = c.members.filter((m) => !ids.includes(m.id));
          }, `${verb} ${label}`);
          toast(`${label} ${verb}`, "bad");
        }
      },
      unban: (memberId) => {
        const name = chapter.bans?.find((b) => b.memberId === memberId)?.name ?? "They";
        change([], (c) => {
          c.bans = (c.bans ?? []).filter((b) => b.memberId !== memberId);
        }, `unbanned ${name}`);
        sync(() => rpc("unban_member", { p_member_id: memberId }), undefined, ["bans", "audit"]);
        toast(`${name} can join again with a code`);
      },
      canActOn: async (memberId) => {
        if (!sb || !H) return null;
        try {
          return Boolean(await rpc<boolean>("can_act_on", { p_target: memberId }));
        } catch {
          return null;
        }
      },
      togglePower: (roleId, key) => flip(roleId, key, true),
      setDefaultRole: (roleId) => {
        change([], (c) => {
          c.defaultRoleId = roleId;
        }, `made ${roleName(roleId)} the role new members join as`);
        sync(() => rpc("set_default_role", { p_role_id: roleId }), undefined, ["org", "audit"]);
        toast(`New members join as ${roleName(roleId)}`);
      },
      createGroup: (name, roleId) => {
        change(["groups"], (c) => {
          c.groups.push({ id: `g${Date.now()}`, name, roleId });
        }, `made the group ${name}`);
        sync(() => rpc("create_group", { p_name: name, p_role_id: roleId }), undefined, ["groups", "memberships", "audit"]);
        toast(`${name} made`);
      },
      deleteGroup: (groupId) => {
        const name = groupName(groupId);
        change(["members"], (c) => {
          c.groups = c.groups.filter((g) => g.id !== groupId);
          for (const m of c.members) m.groups = m.groups.filter((g) => g !== groupId);
        }, `deleted the group ${name}`);
        sync(() => rpc("delete_group", { p_group_id: groupId }));
        toast(`${name} deleted`, "bad");
      },
      setJoinPolicy: (groupId, policy) => {
        change(["groups"], (c) => {
          const g = c.groups.find((x) => x.id === groupId);
          if (g) g.joinPolicy = policy;
        }, `set who can join ${groupName(groupId)}`);
        sync(() => rpc("set_group_join_policy", { p_group_id: groupId, p_policy: policy }), undefined, ["groups", "requests", "waiting", "audit"]);
        toast(`${groupName(groupId)}: ${policy === "open" ? "anyone can join" : policy === "approval" ? "joining needs an officer’s yes" : "closed to new members"}`);
      },
      reviewGroupRequest: (requestId, approve) => {
        const req = chapter.groupRequests?.find((r) => r.id === requestId);
        change(["members"], (c) => {
          c.groupRequests = (c.groupRequests ?? []).filter((r) => r.id !== requestId);
          if (approve && req) c.members.find((m) => m.id === req.memberId)?.groups.push(req.groupId);
        });
        sync(() => rpc("review_group_join_request", { p_request_id: requestId, p_approve: approve }), undefined, IN_GROUPS);
        toast(req ? `${nameOf(req.memberId)} ${approve ? "added to" : "not added to"} ${groupName(req.groupId)}` : approve ? "Approved" : "Denied", approve ? undefined : "bad");
      },
      rotateCode: (roleId, maxUses) => {
        change(["codes"], (c) => {
          const code = c.codes.find((x) => x.roleId === roleId);
          const r = Math.random;
          if (code) {
            code.code = newCode(r, roleId.slice(0, 2).toUpperCase());
            code.expiresAt = Date.now() + 24 * 3_600_000;
            if (H) {
              code.maxUses = maxUses ?? null;
              code.uses = 0;
            }
          }
        }, `rotated the ${roleName(roleId)} invite code`);
        // p_max_uses exists once 20261202 has run.
        sync(() => rpc("set_role_invite_code", H ? { p_role_id: roleId, p_max_uses: maxUses ?? null } : { p_role_id: roleId }), undefined, ["codes", "audit"]);
        toast(`New ${roleName(roleId)} code. The old one stops working now.`);
      },
      setAttendance: (eventId, memberId, status) => mark(eventId, memberId, status, true),
      reviewExcuse: (eventId, memberIds, approve, note) => {
        // Never your own: the server refuses it, so the portal never sends it.
        const ids = (Array.isArray(memberIds) ? memberIds : [memberIds]).filter((id) => id !== chapter.meId);
        if (!ids.length) return;
        const rsvpIds = (chapter.events.find((e) => e.id === eventId)?.rsvps ?? []).filter((r) => ids.includes(r.memberId) && r.excuse && r.id).map((r) => r.id!);
        sync(() => each(rsvpIds, (id) => rpc("review_excuse", { p_rsvp_id: id, p_decision: approve ? "approved" : "rejected", p_note: note ?? null })), undefined, ["rsvps", "notes", "waiting", "audit"]);
        change(
          [],
          (c) => {
            c.events = c.events.map((e) =>
              e.id === eventId
                ? { ...e, rsvps: e.rsvps.map((r) => (ids.includes(r.memberId) && r.excuse ? { ...r, excuse: { ...r.excuse, status: approve ? ("approved" as const) : ("rejected" as const), reviewNote: note } } : r)) }
                : e
            );
          },
          ids.length === 1
            ? `${approve ? "approved" : "denied"} ${nameOf(ids[0])}’s excuse for ${eventTitle(eventId)}`
            : `${approve ? "approved" : "denied"} ${ids.length} excuses for ${eventTitle(eventId)}`
        );
        toast(
          ids.length === 1 ? `${nameOf(ids[0])}’s excuse ${approve ? "approved" : "denied"}` : `${ids.length} excuses ${approve ? "approved" : "denied"}`,
          approve ? "ok" : "bad"
        );
      },
      archiveEvent: (eventId, archive) => {
        const title = eventTitle(eventId);
        change([], (c) => {
          c.events = c.events.map((e) => (e.id === eventId ? { ...e, archived: archive } : e));
          c.fees = c.fees.map((f) => (f.id === eventId ? { ...f, archived: archive } : f));
        }, `${archive ? "archived" : "unarchived"} ${title}`);
        sync(() => rpc(archive ? "archive_event" : "unarchive_event", { p_event_id: eventId }), undefined, ["events", "audit"]);
        toast(`${title} ${archive ? "archived" : "back from the archive"}`);
      },
      recordCash: (feeId, memberId, cents) => {
        // There's no database function for cash: it stays in the app.
        if (inAppOnly()) return;
        change(["fees"], (c) => {
          const f = c.fees.find((x) => x.id === feeId);
          f?.payments.push({ memberId, cents, at: Date.now(), method: "cash" });
        }, `recorded a ${money(cents)} cash payment from ${nameOf(memberId)}`);
        toast(`${money(cents)} from ${nameOf(memberId)} recorded`);
      },
      // voucher_remind(p_event_id, p_member_id): once per member, or with no member for everyone who
      // owes. It returns how many it reminded (it skips anyone reminded in the last day).
      remind: (feeId, memberIds) => {
        const f = chapter.fees.find((x) => x.id === feeId);
        const say = (n: number) => toast(n ? `Reminder sent to ${n === 1 && memberIds?.length === 1 ? nameOf(memberIds[0]) : plural(n)}` : "No one to remind: they were all reminded in the last day", n ? undefined : "bad");
        if (sb)
          sync(
            async () => {
              if (memberIds === null) return Number((await rpc<number>("voucher_remind", { p_event_id: feeId, p_member_id: null })) ?? 0);
              const sent = await each(memberIds, async (id) => Number((await rpc<number>("voucher_remind", { p_event_id: feeId, p_member_id: id })) ?? 0));
              return sent.reduce((a, b) => a + b, 0);
            },
            (n) => say(n),
            ["assignees"]
          );
        else {
          const ids = memberIds ?? [];
          change(["fees"], (c) => {
            // Kept with the voucher so the next officer can see who was nudged, and when.
            const fee = c.fees.find((x) => x.id === feeId);
            const me = c.members.find((m) => m.id === c.meId);
            if (fee) {
              fee.reminders = [{ at: Date.now(), memberIds: ids, by: me ? fullName(me) : "You" }, ...(fee.reminders ?? [])];
              for (const a of fee.assignees ?? []) if (ids.includes(a.memberId)) a.remindedAt = Date.now();
            }
          }, `reminded ${count(ids)} about ${f?.title ?? "a voucher"}`);
          say(ids.length);
        }
      },
      createFee: (fee) => {
        if (inAppOnly()) return;
        change(["fees"], (c) => {
          c.fees.unshift({ ...fee, id: `f${Date.now()}`, payments: [] });
        }, `made ${fee.title} (${money(fee.cents)})`);
        toast(`${fee.title} is live in the app`);
      },
      createPoll: (input) => {
        const content = {
          question: input.question,
          options: input.labels.map((label) => ({ id: Math.random().toString(36).slice(2, 10), label })),
          closesAt: input.closesAt === null ? null : new Date(input.closesAt).toISOString(),
          allowMultiple: input.allowMultiple,
          anonymous: input.anonymous,
        };
        if (sb) {
          sync(
            () =>
              rpc("create_poll", {
                p_content: content,
                p_audience_roles: input.audienceRoles,
                p_audience_groups: [],
                p_security_level: input.security,
                p_place_event_id: input.security === "high" ? input.placeEventId : null,
                p_radius_m: input.security === "high" ? input.radiusM : null,
              }),
            () => toast("Poll posted"),
            ["polls"]
          );
          return;
        }
        change(["polls"], (c) => {
          const id = `p${Date.now()}`;
          const held = input.security !== "low";
          c.polls.unshift({
            id,
            question: input.question,
            where: "Activities",
            options: content.options.map((o) => ({ ...o, votes: held ? null : 0, voterIds: [] })),
            voters: 0,
            audienceRoles: input.audienceRoles,
            audienceGroups: [],
            createdBy: c.meId,
            createdAt: Date.now(),
            closesAt: input.closesAt,
            allowMultiple: input.allowMultiple,
            anonymous: input.anonymous,
            security: input.security,
          });
        }, `posted the poll “${input.question}”`);
        toast("Poll posted");
      },
      closePoll: (pollId) => {
        const q = chapter.polls.find((x) => x.id === pollId)?.question ?? "a poll";
        if (sb) {
          sync(() => rpc("close_poll", { p_poll_id: pollId }), () => toast("Poll closed"), ["polls"]);
          return;
        }
        change(["polls"], (c) => {
          const poll = c.polls.find((x) => x.id === pollId);
          if (poll) {
            poll.closed = true;
            poll.closesAt = Date.now();
          }
        }, `closed the poll “${q}”`);
        toast("Poll closed");
      },
      remindPoll: (pollId, memberIds) => {
        // No database function and nothing like it in the app: the button only shows on the sample.
        if (inAppOnly()) return;
        const q = chapter.polls.find((x) => x.id === pollId)?.question ?? "a poll";
        change([], () => {}, `reminded ${count(memberIds)} to vote on “${q}”`);
        toast(`Reminder sent to ${count(memberIds)}`);
      },
      markReviewed: (ids) => {
        const done = new Set(ids);
        const at = Date.now();
        change([], (c) => {
          c.security = c.security.map((s) => (done.has(s.id) ? { ...s, reviewed: true, reviewedAt: at, reviewedBy: c.meId } : s));
        });
        // The read-back brings the real reviewed_by and reviewed_at.
        sync(() => each(ids, (id) => rpc("mark_security_reviewed", { p_event_id: id })), undefined, ["security", "waiting", "audit"]);
        toast(ids.length === 1 ? "Marked reviewed" : `${ids.length} marked reviewed`);
      },
      loadCapture: async (path) => (sb ? captureBlobUrl(sb, path) : null),
    };
  }, [data, current, toast, change, live, signOut, sync, rpc, reload, sb]);
  const shown = useMemo(() => ({ toasts, dismiss }), [toasts, dismiss]);

  if (phase.kind === "signed-out") return <SignIn />;
  if (phase.kind === "denied") return <AccessNote title={phase.title} message={phase.message} onSignOut={signOut} />;
  if (!store || phase.kind === "loading") return <div className="pt-boot" aria-busy="true" />;
  return (
    <Ctx.Provider value={store}>
      <ToastCtx.Provider value={shown}>{children}</ToastCtx.Provider>
    </Ctx.Provider>
  );
}

// What a change can touch, so only that is read back.
const PEOPLE: readonly Part[] = ["members", "memberships", "suspensions", "codes", "waiting", "audit"];
const IN_GROUPS: readonly Part[] = ["memberships", "requests", "waiting", "audit"];

const plural = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;
