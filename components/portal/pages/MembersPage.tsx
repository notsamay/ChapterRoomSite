"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import { actOnBlock, assignableRoles, attendanceRate, byName, can, excusesBy, feeFor, feeSummaries, fullName, groupOf, isTop, memberOf, money, owesFee, roleOf, sections, topRole, type Chapter, type Group, type Member } from "../data";
import { usePortal } from "../store";
import { ago, Avatar, Badge, Button, Check, Drawer, Empty, Gate, Icon, Modal, PageHead, SearchBox, downloadCsv, plural, useStaged, useSteady, when } from "../ui";

// Members: the whole roster in one table. Search and filter, sort by any column, select any number
// of rows, then change their role, add them to a group, suspend them (with a reason) or remove them.
// Click a row for that member's record: role, groups, attendance, excuses and payments, each linking
// to the page where it can be changed. The filters and the open member live in the address
// (?role= ?group= ?status= ?q= ?m=), so any page can link straight to a member or a filtered list.
//
// Each action needs its own power (Change roles, Manage groups, Suspend and remove members) and
// follows the server's rank rule (can_act_on): you act only on members ranked below you, never on
// the top-role holder, and only the top role acts on the org's founder. Bulk actions leave out
// whoever the rule spares, say so first, and report the count the function returns. Membership-fee
// figures need Admin.

type Status = "all" | "active" | "suspended" | "overdue" | "low";
type SortKey = "name" | "role" | "attendance" | "fees" | "joined";
const LOW = 70; // attendance under this shows red, and is what "Low attendance" filters on

const NO_FEES = { owed: 0, left: 0, overdue: 0 };

export default function MembersPage() {
  const { chapter } = usePortal();
  return (
    <Gate allowed={sections(chapter).members} title="Members" needs="Change roles, or Suspend and remove members">
      <MembersInner />
    </Gate>
  );
}

type RowProps = {
  m: Member;
  tone: number;
  you: boolean;
  on: boolean;
  role: string;
  groups: Group[];
  rate: number | null;
  fees: boolean;
  owed: number;
  left: number;
  overdue: number;
  onOpen: (id: string) => void;
  onToggle: (id: string, on: boolean) => void;
};
/** One member. Drawn again only when something in it changes, not on every keystroke or tick. */
const MemberRow = memo(function MemberRow({ m, tone, you, on, role, groups, rate, fees, owed, left, overdue, onOpen, onToggle }: RowProps) {
  const inGroups = m.groups.map((id) => groups.find((g) => g.id === id)?.name ?? "");
  return (
    <tr data-on={on} onClick={() => onOpen(m.id)}>
      <td className="pt-col-check" onClick={(e) => e.stopPropagation()}>
        <Check checked={on} onChange={(v) => onToggle(m.id, v)} label={`Select ${fullName(m)}`} />
      </td>
      <td>
        <span className="pt-person">
          <Avatar name={fullName(m)} size={32} tone={tone} />
          <span>
            <b>
              {fullName(m)}
              {you && <span className="pt-you">You</span>}
            </b>
            {m.email && <small>{m.email}</small>}
          </span>
        </span>
      </td>
      <td>{m.suspended ? <Badge tone="bad">Suspended</Badge> : <Badge tone="dark">{role}</Badge>}</td>
      <td className="pt-hide-s">
        <span className="pt-chips" title={inGroups.join(", ")}>
          {inGroups.slice(0, 2).map((name, k) => (
            <span key={m.groups[k]} className="pt-chip">
              {name}
            </span>
          ))}
          {inGroups.length > 2 && <span className="pt-chip pt-chip-more">+{inGroups.length - 2}</span>}
        </span>
      </td>
      <td>
        {rate === null ? (
          <span className="pt-muted" title="No required events yet">
            —
          </span>
        ) : (
          <span className="pt-rate" data-low={rate < LOW}>
            <span className="pt-meter" aria-hidden="true">
              <span style={{ width: `${rate}%` }} />
            </span>
            {rate}%
          </span>
        )}
      </td>
      {fees && (
        <td>
          {owed === 0 ? (
            <span className="pt-muted" title="No membership fee applies to them">
              —
            </span>
          ) : overdue ? (
            <Badge tone="bad">{money(overdue)} overdue</Badge>
          ) : left ? (
            <Badge tone="warn">{money(left)} left</Badge>
          ) : (
            <Badge tone="good">Paid</Badge>
          )}
        </td>
      )}
      <td className="pt-hide-s pt-hide-m pt-muted pt-nowrap">{when(new Date(m.joined).getTime(), { month: "short", year: "numeric" })}</td>
    </tr>
  );
});

/** Who a bulk action can act on, and who it leaves out with why (the app's _actable). */
function actable(c: Chapter, ids: string[], founder: boolean, also?: (m: Member) => string | null) {
  const ok: string[] = [];
  const out: { m: Member; why: string }[] = [];
  for (const id of ids) {
    const m = memberOf(c, id);
    if (!m) continue;
    const why = actOnBlock(c, m, founder) ?? also?.(m) ?? null;
    if (why) out.push({ m, why });
    else ok.push(id);
  }
  return { ok, out };
}
function LeftOut({ c, out }: { c: Chapter; out: { m: Member; why: string }[] }) {
  if (!out.length) return null;
  return (
    <p className="pt-names">
      {out.length} will be skipped:{" "}
      {out
        .slice(0, 8)
        .map(({ m, why }) => (m.id === c.meId ? "you" : `${fullName(m)} (${why.charAt(0).toLowerCase()}${why.slice(1)})`))
        .join(", ")}
      {out.length > 8 ? ` and ${out.length - 8} more` : ""}.
    </p>
  );
}

function MembersInner() {
  const p = usePortal();
  const c = p.chapter;
  const see = sections(c);
  const canRole = can(c, "promote_members");
  const canGroups = can(c, "manage_groups");
  const canSuspend = can(c, "suspend_members");
  const router = useRouter();
  const qs = useSearchParams();
  const [q, setQ] = useState(qs.get("q") ?? "");
  const [role, setRole] = useState(qs.get("role") ?? "all");
  const [group, setGroup] = useState(qs.get("group") ?? "all");
  const [status, setStatus] = useState<Status>((qs.get("status") as Status) ?? "all");
  // ?sort=joined (from Home's "new members") shows the newest first.
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>(qs.get("sort") === "joined" ? { key: "joined", dir: -1 } : { key: "role", dir: 1 });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<null | "suspend" | "reinstate" | "remove">(null);
  const [reason, setReason] = useState("");
  const [alsoBan, setAlsoBan] = useState(false);
  const [askIds, setAskIds] = useState<string[]>([]);
  const [move, setMove] = useState<string | null>(null); // role picked in the bulk bar, waiting for a yes

  // The open member is ?m=<id>, so Back closes the panel and other pages can link here.
  const open = qs.get("m");
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(qs.toString());
    if (id) next.set("m", id);
    else next.delete("m");
    const s = next.toString();
    router.replace(s ? `/portal/members?${s}` : "/portal/members", { scroll: false });
  };

  const rank = (id: string) => roleOf(c, id)?.rank ?? 99999;
  const roleName = (id: string) => roleOf(c, id)?.name ?? "";
  const groupName = (id: string) => groupOf(c, id)?.name ?? "";
  const fees = useMemo(() => feeSummaries(c), [c]);
  const feeOf = (id: string) => fees.get(id) ?? NO_FEES;
  // The box shows each letter at once; the list follows as soon as it can.
  const find = useDeferredValue(q);

  const rows = useMemo(() => {
    const needle = find.trim().toLowerCase();
    const by: Record<SortKey, (a: Member, b: Member) => number> = {
      name: byName,
      role: (a, b) => rank(a.roleId) - rank(b.roleId),
      // Members with no required events yet sort last either way.
      attendance: (a, b) => (attendanceRate(c, a.id) ?? 999 * sort.dir) - (attendanceRate(c, b.id) ?? 999 * sort.dir),
      fees: (a, b) => feeOf(a.id).overdue - feeOf(b.id).overdue || feeOf(a.id).left - feeOf(b.id).left,
      joined: (a, b) => a.joined.localeCompare(b.joined),
    };
    return c.members
      .filter((m) => !needle || fullName(m).toLowerCase().includes(needle) || m.email.includes(needle))
      .filter((m) => role === "all" || m.roleId === role)
      .filter((m) => group === "all" || m.groups.includes(group))
      .filter((m) => {
        if (status === "active") return !m.suspended;
        if (status === "suspended") return m.suspended;
        if (status === "overdue") return see.fees && feeOf(m.id).overdue > 0;
        if (status === "low") return (attendanceRate(c, m.id) ?? 100) < LOW;
        return true;
      })
      .sort((a, b) => by[sort.key](a, b) * sort.dir || byName(a, b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, find, role, group, status, sort]);
  const shown = useStaged(rows, 18);

  const selected = rows.filter((m) => sel.has(m.id)).map((m) => m.id);
  const allOn = rows.length > 0 && selected.length === rows.length;
  const toggle = useSteady((id: string, on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    })
  );
  const openMember = useSteady((id: string) => setOpen(id));
  const clear = () => setSel(new Set());
  const anySuspended = selected.some((id) => memberOf(c, id)?.suspended);
  const filtered = q.trim() !== "" || role !== "all" || group !== "all" || status !== "all";

  const exportCsv = () =>
    downloadCsv(`${c.name} members.csv`, [
      ["First name", "Last name", "Email", "Role", "Groups", "Status", "Attendance %", ...(see.fees ? ["Membership fees left"] : []), "Joined"],
      ...rows.map((m) => [
        m.first,
        m.last,
        m.email,
        roleName(m.roleId),
        m.groups.map(groupName).join("; "),
        m.suspended ? "Suspended" : "Active",
        attendanceRate(c, m.id) ?? "",
        ...(see.fees ? [(feeOf(m.id).left / 100).toFixed(2)] : []),
        m.joined,
      ]),
    ]);

  const startAsk = (kind: "suspend" | "reinstate" | "remove", ids: string[]) => {
    setAskIds(ids);
    setReason("");
    setAlsoBan(false);
    setAsk(kind);
  };
  const member = memberOf(c, open);
  const ranked = [...c.roles].sort((a, b) => a.rank - b.rank);

  // What a bulk move does, in words, before it happens: who moves from where, and which role-only
  // groups they leave on the way (role-only groups follow the role).
  const moveSummary = (() => {
    if (!move) return null;
    const notThere = selected.filter((id) => memberOf(c, id)?.roleId !== move);
    const { ok, out } = actable(c, notThere, false, (m) => (m.suspended && !canSuspend ? "Suspended" : null));
    const people = ok.map((id) => memberOf(c, id)!);
    const from = Array.from(new Set(people.map((m) => roleName(m.roleId))));
    const leaving = Array.from(
      new Set(people.flatMap((m) => m.groups.filter((g) => { const grp = groupOf(c, g); return grp?.roleId && grp.roleId !== move; })))
    ).map(groupName);
    return { people, from, leaving, out, already: selected.length - notThere.length };
  })();
  // Suspend, reinstate and remove spare you, the top-role holder, anyone ranked at or above you and
  // (unless you hold the top role) the founder.
  const askPlan = ask ? actable(c, askIds, true) : null;
  const assignable = assignableRoles(c, null);

  const sortHead = (key: SortKey, label: string, className?: string) => (
    <th className={className} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      <button type="button" className="pt-sort" data-on={sort.key === key} onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }))}>
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );

  return (
    <div className="pt-page">
      <PageHead
        title="Members"
        sub={`${plural(c.members.filter((m) => !m.suspended).length, "active member")}${c.members.some((m) => m.suspended) ? `, ${c.members.filter((m) => m.suspended).length} suspended` : ""}. Click anyone for their attendance${see.fees ? " and payments" : ""}, or tick rows to change many at once.`}
      >
        <Button icon="download" onClick={exportCsv}>
          Export CSV
        </Button>
        {see.roles && (
          <Link href="/portal/roles?tab=codes" className="pt-btn" data-kind="primary">
            <Icon name="plus" size={18} /> Invite
          </Link>
        )}
      </PageHead>

      <div className="pt-toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Search by name or email" label="Search members" />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role">
          <option value="all">All roles</option>
          {ranked.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group">
          <option value="all">All groups</option>
          {c.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Status">
          <option value="all">Everyone</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          {see.fees && <option value="overdue">Overdue on fees</option>}
          <option value="low">Attendance under {LOW}%</option>
        </select>
        <span className="pt-muted">
          {rows.length === c.members.length ? `${rows.length} members` : `${rows.length} of ${c.members.length} shown`}
        </span>
        {filtered && (
          <Button
            kind="ghost"
            onClick={() => {
              setQ("");
              setRole("all");
              setGroup("all");
              setStatus("all");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {selected.length > 0 && (
        <div className="pt-bulk" role="region" aria-label="Selected members">
          <b>{selected.length} selected</b>
          {canRole && assignable.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) setMove(e.target.value);
              }}
              aria-label="Change role"
            >
              <option value="">Change role…</option>
              {assignable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {canGroups && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) p.addMembersToGroup(selected, e.target.value);
              }}
              aria-label="Add to group"
            >
              <option value="">Add to group…</option>
              {c.groups
                .filter((g) => !g.roleId)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          )}
          {canSuspend &&
            (anySuspended ? (
              <Button onClick={() => startAsk("reinstate", selected)}>Reinstate</Button>
            ) : (
              <Button kind="danger" onClick={() => startAsk("suspend", selected)}>
                Suspend
              </Button>
            ))}
          {canSuspend && (
            <Button kind="danger" onClick={() => startAsk("remove", selected)}>
              Remove
            </Button>
          )}
          <Button kind="ghost" onClick={clear}>
            Clear
          </Button>
        </div>
      )}

      <div className="pt-table-wrap">
        <table className="pt-table">
          <thead>
            <tr>
              <th className="pt-col-check">
                <Check
                  checked={allOn}
                  indeterminate={selected.length > 0 && !allOn}
                  onChange={(v) => setSel(v ? new Set(rows.map((m) => m.id)) : new Set())}
                  label="Select all shown"
                />
              </th>
              {sortHead("name", "Name")}
              {sortHead("role", "Role")}
              <th className="pt-hide-s">Groups</th>
              {sortHead("attendance", "Attendance")}
              {see.fees && sortHead("fees", "Membership fees")}
              {sortHead("joined", "Joined", "pt-hide-s pt-hide-m")}
            </tr>
          </thead>
          <tbody>
            {shown.map((m, i) => {
              const fee = feeOf(m.id);
              return (
                <MemberRow
                  key={m.id}
                  m={m}
                  tone={i % 4}
                  you={m.id === c.meId}
                  on={sel.has(m.id)}
                  role={roleName(m.roleId)}
                  groups={c.groups}
                  rate={attendanceRate(c, m.id)}
                  fees={see.fees}
                  owed={fee.owed}
                  left={fee.left}
                  overdue={fee.overdue}
                  onOpen={openMember}
                  onToggle={toggle}
                />
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>No one matches those filters.</Empty>}
      </div>

      <Drawer
        open={!!member}
        onClose={() => setOpen(null)}
        title={member ? fullName(member) : ""}
        sub={member ? `${member.suspended ? "Suspended" : roleName(member.roleId)} · joined ${when(new Date(member.joined).getTime(), { month: "long", year: "numeric" })}` : ""}
      >
        {member && <MemberDetail m={member} onAsk={(k) => startAsk(k, [member.id])} />}
      </Drawer>

      {c.server.hardening && canSuspend && c.bans && (
        <section className="pt-card" aria-label="Banned">
          <h2 className="pt-card-title">Banned</h2>
          {c.bans.length ? (
            <ul className="pt-mini">
              {[...c.bans]
                .sort((x, y) => y.at - x.at)
                .map((b) => (
                  <li key={b.memberId}>
                    <span className="pt-person">
                      <Avatar name={b.name} size={28} />
                      <span>
                        {b.name}
                        <small>
                          Banned {ago(b.at)}
                          {b.reason ? ` · ${b.reason}` : ""}
                        </small>
                      </span>
                    </span>
                    <Button kind="ghost" onClick={() => p.unban(b.memberId)}>
                      Unban
                    </Button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="pt-muted">No one is banned. Remove someone with “Also ban” and no code lets them back in until they’re unbanned.</p>
          )}
        </section>
      )}

      <Modal
        open={!!moveSummary}
        onClose={() => setMove(null)}
        title={moveSummary ? `Move ${moveSummary.people.length === 1 ? fullName(moveSummary.people[0]) : `${moveSummary.people.length} members`} to ${roleName(move!)}?` : ""}
        actions={
          <>
            <Button kind="ghost" onClick={() => setMove(null)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              disabled={!moveSummary?.people.length}
              onClick={() => {
                if (move && moveSummary) p.setMembersRole(moveSummary.people.map((m) => m.id), move, moveSummary.out.length);
                setMove(null);
                clear();
              }}
            >
              Move {moveSummary?.people.length ?? 0}
            </Button>
          </>
        }
      >
        {moveSummary && (
          <>
            <p>
              {moveSummary.people.length
                ? `From ${moveSummary.from.join(", ")}. They get what ${roleName(move!)} can do and see straight away.`
                : moveSummary.already === selected.length
                  ? `Everyone selected is already ${roleName(move!)}.`
                  : "No one selected can be moved by you."}
            </p>
            {moveSummary.leaving.length > 0 && <p>They leave {moveSummary.leaving.join(", ")}, which only {moveSummary.leaving.length === 1 ? "its role" : "their roles"} can be in.</p>}
            {moveSummary.already > 0 && moveSummary.people.length > 0 && <p>{plural(moveSummary.already, "person is", "people are")} already {roleName(move!)} and stay as they are.</p>}
            <LeftOut c={c} out={moveSummary.out} />
          </>
        )}
      </Modal>

      <Modal
        open={ask === "suspend"}
        onClose={() => setAsk(null)}
        title={askPlan?.ok.length === 1 ? `Suspend ${fullName(c.members.find((m) => m.id === askPlan.ok[0])!)}?` : `Suspend ${askPlan?.ok.length ?? 0} members?`}
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsk(null)}>
              Cancel
            </Button>
            <Button
              kind="danger"
              disabled={!reason.trim() || !askPlan?.ok.length}
              onClick={() => {
                if (askPlan) p.suspendMembers(askPlan.ok, reason.trim(), askPlan.out.length);
                setAsk(null);
                clear();
              }}
            >
              Suspend {askPlan && askPlan.ok.length > 1 ? askPlan.ok.length : ""}
            </Button>
          </>
        }
      >
        <p>They keep their account but can’t post, send messages or RSVP until you reinstate them. The reason is saved with the suspension.</p>
        {askPlan && <LeftOut c={c} out={askPlan.out} />}
        <label className="pt-field">
          <span>Reason</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Missed three mandatory events without an excuse" />
        </label>
      </Modal>

      <Modal
        open={ask === "reinstate"}
        onClose={() => setAsk(null)}
        title={`Reinstate ${askPlan?.ok.length === 1 ? fullName(c.members.find((m) => m.id === askPlan.ok[0])!) : `${askPlan?.ok.length ?? 0} members`}?`}
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsk(null)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              disabled={!askPlan?.ok.length}
              onClick={() => {
                if (askPlan) p.reinstateMembers(askPlan.ok, askPlan.out.length);
                setAsk(null);
                clear();
              }}
            >
              Reinstate
            </Button>
          </>
        }
      >
        <p>They get back the role they had before, and can post, send messages and RSVP again.</p>
        {askPlan && <LeftOut c={c} out={askPlan.out} />}
      </Modal>

      <Modal
        open={ask === "remove"}
        onClose={() => setAsk(null)}
        title={askPlan?.ok.length === 1 ? `Remove ${fullName(c.members.find((m) => m.id === askPlan.ok[0])!)}?` : `Remove ${askPlan?.ok.length ?? 0} members?`}
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsk(null)}>
              Cancel
            </Button>
            <Button
              kind="danger"
              disabled={!askPlan?.ok.length}
              onClick={() => {
                if (askPlan) p.removeMembers(askPlan.ok, c.server.hardening && alsoBan ? { reason: reason.trim() } : null);
                setAsk(null);
                setOpen(null);
                clear();
              }}
            >
              {alsoBan ? "Remove and ban" : "Remove"}
            </Button>
          </>
        }
      >
        <p>
          They leave every chat, feed, album and group in the org at once.{" "}
          {alsoBan ? "No code lets them back in until an officer unbans them." : "To come back they’ll need a new invite code."}
        </p>
        {askPlan && <LeftOut c={c} out={askPlan.out} />}
        {c.server.hardening && (
          <>
            <label className="pt-check-row">
              <Check checked={alsoBan} onChange={setAlsoBan} label="Also ban" />
              <span>Also ban</span>
            </label>
            {alsoBan && (
              <label className="pt-field">
                <span>Reason, for the record (optional)</span>
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
              </label>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}

function MemberDetail({ m, onAsk }: { m: Member; onAsk: (k: "suspend" | "reinstate" | "remove") => void }) {
  const p = usePortal();
  const c = p.chapter;
  const see = sections(c);
  const me = m.id === c.meId;
  // The rank rule, worked out here as the app does, and (once 20261202 has run) asked of the
  // server too with can_act_on for the one member open.
  const [server, setServer] = useState<{ id: string; ok: boolean | null } | null>(null);
  const { canActOn } = p;
  useEffect(() => {
    let gone = false;
    if (me) return;
    void canActOn(m.id).then((ok) => !gone && setServer({ id: m.id, ok }));
    return () => {
      gone = true;
    };
  }, [m.id, me, canActOn]);
  const serverNo = server?.id === m.id && server.ok === false ? "Ranked at or above you" : null;
  const roleBlock = me ? "You can’t change your own role" : (actOnBlock(c, m, false) ?? serverNo);
  const suspendBlock = actOnBlock(c, m, true) ?? serverNo;
  const options = assignableRoles(c, m);
  const roleWhy = !can(c, "promote_members")
    ? "Changing roles needs Change roles"
    : roleBlock
      ? roleBlock
      : m.suspended
        ? "Reinstate them to change their role"
        : !options.length
          ? "No role you can give"
          : null;
  const top = topRole(c);
  const iAmTop = isTop(c, c.members.find((x) => x.id === c.meId)?.roleId);
  const [handing, setHanding] = useState(false);
  const now = Date.now();
  const past = c.events.filter((e) => e.startsAt < now && e.rsvps.some((r) => r.memberId === m.id)).sort((a, b) => b.startsAt - a.startsAt);
  const ahead = c.events.filter((e) => e.startsAt >= now && e.rsvps.some((r) => r.memberId === m.id)).sort((a, b) => a.startsAt - b.startsAt);
  const STATUS: Record<string, [string, "good" | "warn" | "bad" | "neutral"]> = {
    present: ["On time", "good"],
    late: ["Late", "warn"],
    excused: ["Excused", "neutral"],
    absent: ["Missed", "bad"],
  };
  const fees = c.fees.filter((f) => f.membership && owesFee(c, f).some((x) => x.id === m.id));
  const bought = c.fees.filter((f) => !f.membership && f.payments.some((x) => x.memberId === m.id));
  const rate = attendanceRate(c, m.id);
  const excuses = excusesBy(c, m.id);
  const name = encodeURIComponent(fullName(m));

  return (
    <div className="pt-detail">
      {m.suspended && m.suspendReason && (
        <div className="pt-note" data-tone="bad">
          <b>Suspended.</b> {m.suspendReason}
        </div>
      )}
      {m.email && <section className="pt-contact">
        <a href={`mailto:${m.email}`} className="pt-name-link">
          {m.email}
        </a>
        <button
          type="button"
          className="pt-add"
          onClick={() => {
            navigator.clipboard?.writeText(m.email).catch(() => {});
            p.toast("Email copied");
          }}
        >
          <Icon name="copy" size={16} /> Copy
        </button>
      </section>}
      <section>
        <h3>Role</h3>
        <select value={m.roleId} onChange={(e) => e.target.value !== m.roleId && p.setMembersRole([m.id], e.target.value)} disabled={!!roleWhy} aria-label="Role" title={roleWhy ?? undefined}>
          {!options.some((r) => r.id === m.roleId) && <option value={m.roleId}>{c.roles.find((r) => r.id === m.roleId)?.name ?? "No role"}</option>}
          {options.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {roleWhy && <small className="pt-muted pt-hint">{roleWhy}.</small>}
        {iAmTop && top && !me && !m.suspended && (
          <>
            <button type="button" className="pt-add" onClick={() => setHanding(true)}>
              Hand over {top.name}
            </button>
            <Modal
              open={handing}
              onClose={() => setHanding(false)}
              title={`Hand ${top.name} to ${fullName(m)}?`}
              actions={
                <>
                  <Button kind="ghost" onClick={() => setHanding(false)}>
                    Cancel
                  </Button>
                  <Button
                    kind="danger"
                    onClick={() => {
                      p.handOverTop(m.id);
                      setHanding(false);
                    }}
                  >
                    Hand it over
                  </Button>
                </>
              }
            >
              <p>Only one person holds the top role. They get it now, and you move to the role ranked just below it.</p>
            </Modal>
          </>
        )}
      </section>
      <section>
        <h3>Groups</h3>
        <div className="pt-chips pt-chips-pick">
          {c.groups.map((g) => {
            const inIt = m.groups.includes(g.id);
            const locked = !can(c, "manage_groups") || (!!g.roleId && g.roleId !== m.roleId);
            return (
              <button
                key={g.id}
                type="button"
                className="pt-chip"
                aria-pressed={inIt}
                disabled={locked}
                title={!can(c, "manage_groups") ? "Changing groups needs Manage groups" : locked ? `${c.roles.find((r) => r.id === g.roleId)?.name} only` : undefined}
                onClick={() => (inIt ? p.removeMembersFromGroup([m.id], g.id) : p.addMembersToGroup([m.id], g.id))}
              >
                {inIt && <Icon name="check" size={14} />}
                {g.name}
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h3>
          Attendance{" "}
          {rate !== null && (
            <span className="pt-muted">
              · {rate}% at required events · {excuses.length ? plural(excuses.length, "excuse") : "no excuses"} this term
            </span>
          )}
        </h3>
        {ahead.length > 0 && (
          <ul className="pt-mini">
            {ahead.map((e) => {
              const rs = e.rsvps.find((r) => r.memberId === m.id)!;
              const ex = rs.excuse;
              return (
                <li key={e.id}>
                  <Link href={`/portal/events?event=${e.id}&q=${name}`} className="pt-mini-link">
                    {e.title}
                    <small>
                      {when(e.startsAt, { weekday: "short", month: "short", day: "numeric" })} · coming up{e.mandatory ? " · required" : ""}
                    </small>
                  </Link>
                  {ex ? (
                    ex.status === "pending" ? (
                      <Link href={`/portal/events?tab=excuses&event=${e.id}`} className="pt-btn" data-kind="plain">
                        Review excuse
                      </Link>
                    ) : (
                      <Badge tone={ex.status === "approved" ? "neutral" : "bad"}>{ex.status === "approved" ? "Excused" : "Excuse denied"}</Badge>
                    )
                  ) : rs.status === "going" ? (
                    <Badge tone="good">Going</Badge>
                  ) : rs.status === "not_going" ? (
                    <Badge>Not going</Badge>
                  ) : (
                    <span className="pt-muted">No reply</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {past.length ? (
          <ul className="pt-mini">
            {past.map((e) => {
              const rs = e.rsvps.find((r) => r.memberId === m.id)!;
              const [label, tone] = STATUS[rs.attendance ?? ""] ?? ["Not marked", "neutral"];
              return (
                <li key={e.id}>
                  <Link href={`/portal/events?event=${e.id}&q=${name}`} className="pt-mini-link" title="Open the attendance sheet to change this">
                    {e.title}
                    <small>{when(e.startsAt, { weekday: "short", month: "short", day: "numeric" })}</small>
                  </Link>
                  <Badge tone={tone}>{label}</Badge>
                </li>
              );
            })}
          </ul>
        ) : (
          ahead.length === 0 && <p className="pt-muted">No events yet.</p>
        )}
      </section>
      {see.fees && (
      <section>
        <h3>Payments</h3>
        {fees.length || bought.length ? (
          <ul className="pt-mini">
            {fees.map((f) => {
              const s = feeFor(f, m.id);
              const last = f.assignees?.find((a) => a.memberId === m.id)?.remindedAt ?? (f.reminders ?? []).find((r) => r.memberIds.includes(m.id))?.at;
              return (
                <li key={f.id}>
                  <Link href={`/portal/vouchers?v=${f.id}`} className="pt-mini-link">
                    {f.title}
                    <small>
                      {money(s.paid)} of {money(f.cents)} paid · due {when(f.dueAt)}
                      {s.status !== "paid" && last ? ` · reminded ${ago(last)}` : ""}
                    </small>
                  </Link>
                  <span className="pt-row-actions">
                    {s.status === "paid" ? (
                      <Badge tone="good">Paid</Badge>
                    ) : s.status === "processing" ? (
                      <Badge>Processing</Badge>
                    ) : s.status === "overdue" ? (
                      <Badge tone="bad">{money(s.left)} overdue</Badge>
                    ) : (
                      <Badge tone="warn">{money(s.left)} left</Badge>
                    )}
                    {s.status !== "paid" && s.status !== "processing" && !m.suspended && can(c, "manage_events") && (
                      <Button kind="ghost" icon="bell" title={`Remind ${m.first} about ${f.title}`} onClick={() => p.remind(f.id, [m.id])} />
                    )}
                  </span>
                </li>
              );
            })}
            {bought.map((f) => {
              const paid = f.payments.filter((x) => x.memberId === m.id);
              return (
                <li key={f.id}>
                  <Link href={`/portal/vouchers?v=${f.id}`} className="pt-mini-link">
                    {f.title}
                    <small>
                      Bought {when(paid[paid.length - 1].at)} by {paid[paid.length - 1].method}
                    </small>
                  </Link>
                  <Badge tone="good">{money(paid.reduce((s, x) => s + x.cents, 0))}</Badge>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="pt-muted">Nothing owed or bought.</p>
        )}
      </section>
      )}
      {!me && can(c, "suspend_members") && (
        <section className="pt-detail-actions">
          {m.suspended ? (
            <Button disabled={!!suspendBlock} title={suspendBlock ?? undefined} onClick={() => onAsk("reinstate")}>
              Reinstate
            </Button>
          ) : (
            <Button kind="danger" disabled={!!suspendBlock} title={suspendBlock ?? undefined} onClick={() => onAsk("suspend")}>
              Suspend
            </Button>
          )}
          <Button kind="danger" disabled={!!suspendBlock} title={suspendBlock ?? undefined} onClick={() => onAsk("remove")}>
            Remove from org
          </Button>
          {suspendBlock && <small className="pt-muted pt-hint">{suspendBlock}.</small>}
        </section>
      )}
    </div>
  );
}
