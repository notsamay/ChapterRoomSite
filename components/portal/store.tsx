"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { fullName, makeChapter, money, newCode, sections, topRole, type AttendanceStatus, type Chapter, type Fee, type Poll, type PowerKey } from "./data";
import { captureBlobUrl, loadChapter, PortalAccessError } from "./live";
import { AccessNote, SignIn } from "./SignIn";

// The portal's data. With Supabase configured (NEXT_PUBLIC_SUPABASE_URL and _PUBLISHABLE_KEY), a
// member signs in with their app account and sees their own org, as far as their powers reach;
// each change is made by the app's own database function (set_members_role,
// set_members_suspended, review_excuse, ...) and the org read back. A function that says no puts
// the real state back and says why. Without Supabase configured, the portal runs on sample data
// held in the browser.

// Actions that have no database function behind them; in the live portal they point to the app.
const IN_APP_ONLY = "Not in the web portal yet. Do this in the app for now.";

// A toast can carry one action, for an Undo where the change can be put back with the same action.
type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; tone?: "ok" | "bad"; action?: ToastAction };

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
  toasts: Toast[];
  toast: (text: string, tone?: Toast["tone"], action?: ToastAction) => void;
  dismiss: (id: number) => void;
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
  // undefined until the first session check, so a visitor with no session still gets the sign-in
  // screen (null === null would otherwise skip it and leave the page loading forever).
  const userId = useRef<string | null | undefined>(undefined);

  // Reads the member's org; keeps this session's activity list across reads.
  const reload = useCallback(async () => {
    if (!sb || !userId.current) return;
    try {
      const c = await loadChapter(sb, userId.current);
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
      setData((d) => ({ [c.id]: { ...c, activity: d?.[c.id]?.activity ?? [] } }));
      setCurrent(c.id);
      setPhase({ kind: "ready" });
    } catch (e) {
      setData(null);
      setPhase({ kind: "denied", message: e instanceof PortalAccessError ? e.message : e instanceof Error ? e.message : "Couldn’t load your org." });
    }
  }, [sb]);

  useEffect(() => {
    if (!sb) {
      setData(Object.fromEntries(SAMPLES.map((s) => [s.id, makeChapter(s)])));
      setPhase({ kind: "ready" });
      return;
    }
    const use = (session: Session | null) => {
      const id = session?.user.id ?? null;
      if (id === userId.current) return;
      userId.current = id;
      if (!id) {
        setData(null);
        setPhase({ kind: "signed-out" });
        return;
      }
      setPhase({ kind: "loading" });
      void reload();
    };
    sb.auth.getSession().then(({ data: { session } }) => use(session));
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => use(session));
    return () => sub.subscription.unsubscribe();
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

  // Live: makes the change in Supabase, then reads the org back. On a refusal, says why (the
  // server's own words); the read puts back what's really there.
  const sync = useCallback(
    <T,>(work: () => Promise<T>, then?: (v: T) => void) => {
      if (!sb) return;
      work()
        .then((v) => then?.(v))
        .catch((e: { message?: string }) => toast(e?.message || "That didn’t go through.", "bad"))
        .finally(() => void reload());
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

  // Every change goes through here: copy the current chapter, change it, log who did what.
  const change = useCallback(
    (fn: (c: Chapter) => void, log?: string) => {
      setData((d) => {
        if (!d) return d;
        const c: Chapter = structuredClone(d[current]);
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
      const m = chapter.members.find((x) => x.id === id);
      return m ? fullName(m) : "a member";
    };
    const count = (ids: string[]) => (ids.length === 1 ? nameOf(ids[0]) : `${ids.length} members`);
    const roleName = (id: string) => chapter.roles.find((r) => r.id === id)?.name ?? "a role";
    const groupName = (id: string) => chapter.groups.find((g) => g.id === id)?.name ?? "a group";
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
      change((c) => {
        const e = c.events.find((x) => x.id === eventId);
        const rs = e?.rsvps.find((x) => x.memberId === memberId);
        if (rs) rs.attendance = status;
      }, `marked ${nameOf(memberId)} ${markLabel(status)} at ${eventTitle(eventId)}`);
      sync(() => rpc("set_attendance_status", { p_event_id: eventId, p_member_id: memberId, p_status: status }));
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
      change((c) => {
        const own = new Set(c.grants[roleId] ?? []);
        if (own.has(key)) own.delete(key);
        else own.add(key);
        c.grants[roleId] = Array.from(own);
      }, `${had ? "took" : "gave"} ${label} ${had ? "from" : "to"} ${roleName(roleId)}`);
      if (sb) {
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
            // Read back before the next switch: on a refusal this puts the real state back.
            await reload();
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
      toasts,
      toast,
      dismiss,
      setMembersRole: (ids, roleId, leftOut = 0) => {
        if (!ids.length) return;
        const apply = (moved: string[]) =>
          change((c) => {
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
        if (sb) sync(() => rpc<number>("set_members_role", { p_member_ids: ids, p_role_id: roleId }), (n) => say(Number(n ?? 0)));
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
          change((c) => {
            for (const m of c.members) {
              if (m.id === memberId) m.roleId = top.id;
              else if (m.id === c.meId && second) m.roleId = second.id;
            }
          }, `handed ${top.name} to ${nameOf(memberId)}`);
          toast(`${nameOf(memberId)} now holds ${top.name}`);
        }
      },
      addMembersToGroup: (ids, groupId) => {
        change((c) => {
          for (const m of c.members) if (ids.includes(m.id) && !m.groups.includes(groupId)) m.groups.push(groupId);
        }, `added ${count(ids)} to ${groupName(groupId)}`);
        sync(() => rpc("admin_add_group_members", { p_group_id: groupId, p_member_ids: ids }));
        toast(`Added to ${groupName(groupId)}`);
      },
      removeMembersFromGroup: (ids, groupId) => {
        change((c) => {
          for (const m of c.members) if (ids.includes(m.id)) m.groups = m.groups.filter((g) => g !== groupId);
        }, `took ${count(ids)} out of ${groupName(groupId)}`);
        sync(async () => {
          for (const id of ids) await rpc("remove_group_member", { p_group_id: groupId, p_member_id: id });
        });
        toast(`Removed from ${groupName(groupId)}`);
      },
      suspendMembers: (ids, reason, leftOut = 0) => {
        if (!ids.length) return;
        const say = (n: number) => toast(single(ids, n, "suspended") ?? outcome(n, ids.length, leftOut, "suspended"), "bad");
        if (sb) sync(() => rpc<number>("set_members_suspended", { p_member_ids: ids, p_suspended: true, p_reason: reason }), (n) => say(Number(n ?? 0)));
        else {
          change((c) => {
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
        if (sb) sync(() => rpc<number>("set_members_suspended", { p_member_ids: ids, p_suspended: false, p_reason: null }), (n) => say(Number(n ?? 0)));
        else {
          change((c) => {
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
          change((c) => {
            if (ban) for (const id of ids) (c.bans ??= []).push({ memberId: id, name: nameOf(id), reason: ban.reason, at: Date.now() });
            c.members = c.members.filter((m) => !ids.includes(m.id));
          }, `${verb} ${label}`);
          toast(`${label} ${verb}`, "bad");
        }
      },
      unban: (memberId) => {
        const name = chapter.bans?.find((b) => b.memberId === memberId)?.name ?? "They";
        change((c) => {
          c.bans = (c.bans ?? []).filter((b) => b.memberId !== memberId);
        }, `unbanned ${name}`);
        sync(() => rpc("unban_member", { p_member_id: memberId }));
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
        change((c) => {
          c.defaultRoleId = roleId;
        }, `made ${roleName(roleId)} the role new members join as`);
        sync(() => rpc("set_default_role", { p_role_id: roleId }));
        toast(`New members join as ${roleName(roleId)}`);
      },
      createGroup: (name, roleId) => {
        change((c) => {
          c.groups.push({ id: `g${Date.now()}`, name, roleId });
        }, `made the group ${name}`);
        sync(() => rpc("create_group", { p_name: name, p_role_id: roleId }));
        toast(`${name} made`);
      },
      deleteGroup: (groupId) => {
        const name = groupName(groupId);
        change((c) => {
          c.groups = c.groups.filter((g) => g.id !== groupId);
          for (const m of c.members) m.groups = m.groups.filter((g) => g !== groupId);
        }, `deleted the group ${name}`);
        sync(() => rpc("delete_group", { p_group_id: groupId }));
        toast(`${name} deleted`, "bad");
      },
      setJoinPolicy: (groupId, policy) => {
        change((c) => {
          const g = c.groups.find((x) => x.id === groupId);
          if (g) g.joinPolicy = policy;
        }, `set who can join ${groupName(groupId)}`);
        sync(() => rpc("set_group_join_policy", { p_group_id: groupId, p_policy: policy }));
        toast(`${groupName(groupId)}: ${policy === "open" ? "anyone can join" : policy === "approval" ? "joining needs an officer’s yes" : "closed to new members"}`);
      },
      reviewGroupRequest: (requestId, approve) => {
        const req = chapter.groupRequests?.find((r) => r.id === requestId);
        change((c) => {
          c.groupRequests = (c.groupRequests ?? []).filter((r) => r.id !== requestId);
          if (approve && req) c.members.find((m) => m.id === req.memberId)?.groups.push(req.groupId);
        });
        sync(() => rpc("review_group_join_request", { p_request_id: requestId, p_approve: approve }));
        toast(req ? `${nameOf(req.memberId)} ${approve ? "added to" : "not added to"} ${groupName(req.groupId)}` : approve ? "Approved" : "Denied", approve ? undefined : "bad");
      },
      rotateCode: (roleId, maxUses) => {
        change((c) => {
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
        sync(() => rpc("set_role_invite_code", H ? { p_role_id: roleId, p_max_uses: maxUses ?? null } : { p_role_id: roleId }));
        toast(`New ${roleName(roleId)} code. The old one stops working now.`);
      },
      setAttendance: (eventId, memberId, status) => mark(eventId, memberId, status, true),
      reviewExcuse: (eventId, memberIds, approve, note) => {
        // Never your own: the server refuses it, so the portal never sends it.
        const ids = (Array.isArray(memberIds) ? memberIds : [memberIds]).filter((id) => id !== chapter.meId);
        if (!ids.length) return;
        const rsvpIds = (chapter.events.find((e) => e.id === eventId)?.rsvps ?? []).filter((r) => ids.includes(r.memberId) && r.excuse && r.id).map((r) => r.id!);
        sync(async () => {
          for (const id of rsvpIds) await rpc("review_excuse", { p_rsvp_id: id, p_decision: approve ? "approved" : "rejected", p_note: note ?? null });
        });
        change(
          (c) => {
            const e = c.events.find((x) => x.id === eventId);
            for (const rs of e?.rsvps ?? []) {
              if (!ids.includes(rs.memberId) || !rs.excuse) continue;
              rs.excuse.status = approve ? "approved" : "rejected";
              rs.excuse.reviewNote = note;
            }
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
        change((c) => {
          const e = c.events.find((x) => x.id === eventId);
          if (e) e.archived = archive;
          const f = c.fees.find((x) => x.id === eventId);
          if (f) f.archived = archive;
        }, `${archive ? "archived" : "unarchived"} ${title}`);
        sync(() => rpc(archive ? "archive_event" : "unarchive_event", { p_event_id: eventId }));
        toast(`${title} ${archive ? "archived" : "back from the archive"}`);
      },
      recordCash: (feeId, memberId, cents) => {
        // There's no database function for cash: it stays in the app.
        if (inAppOnly()) return;
        change((c) => {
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
              let n = 0;
              for (const id of memberIds) n += Number((await rpc<number>("voucher_remind", { p_event_id: feeId, p_member_id: id })) ?? 0);
              return n;
            },
            (n) => say(n)
          );
        else {
          const ids = memberIds ?? [];
          change((c) => {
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
        change((c) => {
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
            () => toast("Poll posted")
          );
          return;
        }
        change((c) => {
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
          sync(() => rpc("close_poll", { p_poll_id: pollId }), () => toast("Poll closed"));
          return;
        }
        change((c) => {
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
        change(() => {}, `reminded ${count(memberIds)} to vote on “${q}”`);
        toast(`Reminder sent to ${count(memberIds)}`);
      },
      markReviewed: (ids) => {
        change((c) => {
          for (const s of c.security)
            if (ids.includes(s.id)) {
              s.reviewed = true;
              s.reviewedAt = Date.now();
              s.reviewedBy = c.meId;
            }
        });
        // The read-back brings the real reviewed_by and reviewed_at.
        sync(async () => {
          for (const id of ids) await rpc("mark_security_reviewed", { p_event_id: id });
        });
        toast(ids.length === 1 ? "Marked reviewed" : `${ids.length} marked reviewed`);
      },
      loadCapture: async (path) => (sb ? captureBlobUrl(sb, path) : null),
    };
  }, [data, current, toasts, toast, dismiss, change, live, signOut, sync, rpc, sb]);

  if (phase.kind === "signed-out") return <SignIn />;
  if (phase.kind === "denied") return <AccessNote title={phase.title} message={phase.message} onSignOut={signOut} />;
  if (!store || phase.kind === "loading") return <div className="pt-boot" aria-busy="true" />;
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

const plural = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;
