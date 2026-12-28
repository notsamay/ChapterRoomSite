"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { byName, can, canArchive, excusedFrom, feeFor, fullName, memberOf, money, owesFee, paidTowards, roleOf, sections, type Chapter, type Fee, type Payment } from "../data";
import { usePortal } from "../store";
import { ago, Avatar, Badge, Button, Empty, Gate, Icon, MemberLink, Modal, PageHead, SearchBox, downloadCsv, plural, relDay, useStaged, when } from "../ui";

// Vouchers, as the app calls everything members pay for: membership fees (each with its own rate
// and who pays it, so new members can pay a different amount), tickets and merch. The page lists
// every voucher; click one for who has paid, a cash payment, or a reminder to whoever hasn't (with
// when the last reminder went out, so no one gets nudged twice in a day). Payouts to the org's bank
// sit under the list.
//
// Who owes a voucher follows the app (ticket_service.dart): a required voucher is owed by its
// voucher_assignees still marked owed (excused ones show as excused); a guests-only voucher by no
// member; anything else is bought by whoever wants it. A bank payment still clearing shows as
// Processing, never as unpaid. The page needs Manage excuses and payments; payouts need Admin.
// Reminders go through voucher_remind; cash and new vouchers stay in the app.

type Show = "all" | "unpaid" | "overdue" | "paid";
type Kind = "all" | Fee["type"];
const KIND: Record<Fee["type"], string> = { membership: "Membership fee", ticket: "Ticket", merch: "Merch" };
const METHOD: Record<Payment["method"], string> = { card: "card", cash: "cash", bank: "bank transfer" };
/** A member's last payment toward a voucher, in words: "Oct 28 by card". */
function lastPaid(f: Fee, memberId: string) {
  const mine = f.payments.filter((x) => x.memberId === memberId).sort((a, b) => b.at - a.at);
  if (!mine.length) return "";
  return `${mine.length > 1 ? `${mine.length} payments, last ` : ""}${when(mine[0].at)} by ${METHOD[mine[0].method]}`;
}

/** Who a voucher is for, in words: "Everyone", "Everyone but New Member", or the roles by name. */
function audienceLabel(c: Chapter, ids: string[]) {
  if (!ids.length) return "Anyone can buy";
  const all = c.roles.filter((r) => !r.probation);
  const missing = all.filter((r) => !ids.includes(r.id));
  if (!missing.length) return "Everyone";
  if (missing.length <= 2 && ids.length > 2) return `Everyone but ${missing.map((r) => r.name).join(" and ")}`;
  return ids.map((id) => roleOf(c, id)?.name).join(", ");
}

function totals(c: Chapter, f: Fee) {
  const people = owesFee(c, f);
  const collected = f.payments.reduce((s, p) => s + p.cents, 0);
  if (!people.length) return { people: 0, paid: paidTowards(f).size, overdue: 0, collected, owed: 0 };
  let paid = 0;
  let overdue = 0;
  let owed = 0;
  for (const m of people) {
    const s = feeFor(f, m.id);
    if (s.status === "paid") paid += 1;
    if (s.status === "overdue") overdue += 1;
    owed += s.left;
  }
  return { people: people.length, paid, overdue, collected, owed };
}

export default function VouchersPage() {
  const { chapter } = usePortal();
  return (
    <Gate allowed={sections(chapter).vouchers} title="Vouchers" needs="Manage excuses and payments">
      <VouchersInner />
    </Gate>
  );
}

/** The last reminder a voucher's list got: from voucher_assignees.last_reminded_at, or the sample's log. */
function lastReminder(f: Fee): { at: number; count: number; by?: string } | null {
  const times = (f.assignees ?? []).map((a) => a.remindedAt ?? 0).filter(Boolean);
  if (times.length) {
    const at = Math.max(...times);
    return { at, count: (f.assignees ?? []).filter((a) => a.remindedAt && at - a.remindedAt < 60_000).length };
  }
  const r = f.reminders?.[0];
  return r ? { at: r.at, count: r.memberIds.length, by: r.by } : null;
}

function VouchersInner() {
  const p = usePortal();
  const c = p.chapter;
  const [archivedView, setArchivedView] = useState(false);
  // The open voucher lives in the address (?v=<id>), so Back and the sidebar both return to the list.
  const router = useRouter();
  const open = useSearchParams().get("v");
  const [show, setShow] = useState<Show>("all");
  const [kind, setKind] = useState<Kind>("all");
  const [making, setMaking] = useState(false);

  // ?show=overdue (from Home) opens the first membership fee with someone overdue.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("show") === "overdue") {
      setShow("overdue");
      const f = c.fees.find((x) => x.membership && totals(c, x).overdue > 0);
      if (f) router.replace(`/portal/vouchers?v=${f.id}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = (id: string | null, keepShow = false) => {
    if (!id || !keepShow) setShow("all");
    router.push(id ? `/portal/vouchers?v=${id}` : "/portal/vouchers");
  };

  const fee = open ? c.fees.find((f) => f.id === open) : null;
  if (fee) return <Detail fee={fee} show={show} setShow={setShow} onBack={() => go(null)} />;

  let due = 0;
  let collected = 0;
  const overdueMembers = new Set<string>();
  for (const f of c.fees.filter((x) => x.membership))
    for (const m of owesFee(c, f)) {
      const s = feeFor(f, m.id);
      due += f.cents;
      collected += s.paid;
      if (s.status === "overdue") overdueMembers.add(m.id);
    }
  const current = c.fees.filter((f) => !!f.archived === archivedView);
  const archivedCount = c.fees.filter((f) => f.archived).length;
  const rows = current.filter((f) => kind === "all" || f.type === kind);

  const ledger = () =>
    downloadCsv(`${c.name} ledger.csv`, [
      ["Date", "Member", "Voucher", "Amount", "Method"],
      ...c.fees
        .flatMap((f) => f.payments.map((pay) => ({ f, pay })))
        .sort((a, b) => b.pay.at - a.pay.at)
        .map(({ f, pay }) => {
          const m = memberOf(c, pay.memberId);
          return [new Date(pay.at).toISOString().slice(0, 10), m ? fullName(m) : "Former member", f.title, (pay.cents / 100).toFixed(2), pay.method];
        }),
    ]);

  return (
    <div className="pt-page">
      <PageHead title="Vouchers" sub="Membership fees, tickets and merch. Click one to see who’s paid.">
        <Button icon="download" onClick={ledger}>
          Ledger CSV
        </Button>
        <Button kind="primary" icon="plus" onClick={() => setMaking(true)}>
          New voucher
        </Button>
      </PageHead>

      <section className="pt-stats" aria-label="Membership fee totals">
        <div className="pt-stat">
          <span className="pt-stat-label">Membership fees collected</span>
          <b className="pt-stat-num">{money(collected)}</b>
          <span className="pt-meter" aria-hidden="true">
            <span style={{ width: `${Math.round((collected / Math.max(1, due)) * 100)}%` }} />
          </span>
        </div>
        <div className="pt-stat">
          <span className="pt-stat-label">Still owed</span>
          <b className="pt-stat-num">{money(due - collected)}</b>
          <span className="pt-stat-line">on membership fees</span>
        </div>
        {(() => {
          // Opens the membership fee with the most people overdue, filtered to them.
          const worst = c.fees.filter((x) => x.membership).sort((a, b) => totals(c, b).overdue - totals(c, a).overdue)[0];
          const inner = (
            <>
              <span className="pt-stat-label">Overdue</span>
              <b className="pt-stat-num">{overdueMembers.size}</b>
              <span className="pt-stat-line">{overdueMembers.size ? "members past a due date. See who" : "No one is past a due date"}</span>
            </>
          );
          return overdueMembers.size && worst ? (
            <button
              type="button"
              className="pt-stat pt-stat-btn"
              data-tone="bad"
              onClick={() => {
                setShow("overdue");
                go(worst.id, true);
              }}
            >
              {inner}
            </button>
          ) : (
            <div className="pt-stat">{inner}</div>
          );
        })()}
        {c.payouts && (
          <div className="pt-stat">
            <span className="pt-stat-label">Next deposit</span>
            <b className="pt-stat-num">{money(c.payouts.held - c.payouts.clearing)}</b>
            <span className="pt-stat-line">to your bank {when(c.payouts.nextDepositAt, { weekday: "short", month: "short", day: "numeric" })}</span>
          </div>
        )}
      </section>

      <div className="pt-toolbar">
        <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Kind">
          {(["all", "membership", "ticket", "merch"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>
              {k === "all" ? "All" : k === "membership" ? "Membership fees" : k === "ticket" ? "Tickets" : "Merch"}{" "}
              <span className="pt-muted">{k === "all" ? current.length : current.filter((f) => f.type === k).length}</span>
            </button>
          ))}
        </span>
        {(archivedCount > 0 || archivedView) && (
          <Button kind="ghost" onClick={() => setArchivedView((v) => !v)}>
            {archivedView ? "Back to current vouchers" : `Archived (${archivedCount})`}
          </Button>
        )}
      </div>

      <div className="pt-table-wrap">
        <table className="pt-table pt-table-click">
          <thead>
            <tr>
              <th>Voucher</th>
              <th>Price</th>
              <th className="pt-hide-s">For</th>
              <th className="pt-hide-s">Due</th>
              <th>Paid</th>
              <th className="pt-hide-s">Collected</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => {
              const t = totals(c, f);
              return (
                <tr key={f.id} onClick={() => go(f.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(f.id)}>
                  <td>
                    <span className="pt-voucher">
                      <span className="pt-voucher-icon">
                        <Icon name={f.type === "membership" ? "fees" : f.type === "ticket" ? "events" : "cash"} />
                      </span>
                      <span>
                        <b>{f.title}</b>
                        <small>
                          {KIND[f.type]}
                          {f.plan > 1 ? ` · up to ${f.plan} payments` : ""}
                        </small>
                      </span>
                    </span>
                  </td>
                  <td>{money(f.cents)}</td>
                  <td className="pt-hide-s pt-wrap">{f.soldTo === "guests" ? "Guests only" : f.membership ? plural(owesFee(c, f).length, "member owes", "members owe") : audienceLabel(c, f.audienceRoles)}</td>
                  <td className="pt-hide-s">
                    {when(f.dueAt, { month: "short", day: "numeric" })}
                    <small className="pt-cell-sub">{relDay(f.dueAt)}</small>
                  </td>
                  <td>
                    {t.people ? (
                      <span className="pt-rate">
                        <span className="pt-meter" aria-hidden="true">
                          <span style={{ width: `${(t.paid / t.people) * 100}%` }} />
                        </span>
                        {t.paid} of {t.people}
                      </span>
                    ) : (
                      <span className="pt-muted">{t.paid} bought</span>
                    )}
                  </td>
                  <td className="pt-hide-s">{money(t.collected)}</td>
                  <td className="pt-right">
                    {t.overdue ? <Badge tone="bad">{t.overdue} overdue</Badge> : f.dueAt < Date.now() ? <Badge>Closed</Badge> : <Badge tone="good">Open</Badge>}
                    <Icon name="right" size={18} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty>{c.fees.length ? "No vouchers of this kind." : "No vouchers yet. Make one for a membership fee, a ticket or merch, and members pay for it in the app."}</Empty>}
      </div>

      {sections(c).fees && c.payouts && ((payouts) => (
      <section className="pt-card">
        <h2 className="pt-card-title">Payouts</h2>
        <div className="pt-payout-top">
          <span>
            <small>Held by Stripe</small>
            <b>{money(payouts.held)}</b>
          </span>
          <span>
            <small>Still clearing</small>
            <b>{money(payouts.clearing)}</b>
          </span>
          <span>
            <small>Next deposit</small>
            <b>{when(payouts.nextDepositAt, { weekday: "long", month: "short", day: "numeric" })}</b>
          </span>
        </div>
        <ul className="pt-mini">
          {payouts.history.map((x) => (
            <li key={x.id}>
              <span>
                {money(x.cents, true)}
                <small>{when(x.at, { month: "short", day: "numeric", year: "numeric" })}</small>
              </span>
              {x.status === "paid" ? <Badge tone="good">In your bank</Badge> : <Badge tone="warn">On its way</Badge>}
            </li>
          ))}
        </ul>
      </section>
      ))(c.payouts)}

      <NewVoucher open={making} onClose={() => setMaking(false)} />
    </div>
  );
}

function Detail({ fee, show, setShow, onBack }: { fee: Fee; show: Show; setShow: (s: Show) => void; onBack: () => void }) {
  const p = usePortal();
  const c = p.chapter;
  const people = owesFee(c, fee);
  const excused = excusedFrom(c, fee);
  const t = totals(c, fee);
  const [cash, setCash] = useState<{ m: string; amount: string } | null>(null);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const last = lastReminder(fee);
  // voucher_remind: Manage excuses and payments, and only a required voucher has a list to remind.
  const canRemind = can(c, "manage_events") && fee.membership;
  const plans = useMemo(() => new Map([...(fee.plans ?? [])].reverse().map((x) => [x.memberId, x.status])), [fee.plans]);
  const planOf = (id: string) => plans.get(id);
  const PLAN = { pending: "Payment plan waiting", approved: "On a payment plan", denied: "Payment plan denied" } as const;

  const exportCsv = () =>
    downloadCsv(`${fee.title}.csv`, [
      ["Member", "Paid", "Left", "Status"],
      ...(people.length ? people : c.members.filter((m) => paidTowards(fee).has(m.id))).map((m) => {
        const s = feeFor(fee, m.id);
        return [fullName(m), (s.paid / 100).toFixed(2), (s.left / 100).toFixed(2), people.length ? s.status : "bought"];
      }),
      ...excused.map((m) => [fullName(m), "0.00", "0.00", "excused"]),
    ]);

  const owing = (st: ReturnType<typeof feeFor>["status"]) => st !== "paid" && st !== "processing";
  const inShow = (st: ReturnType<typeof feeFor>["status"], sh: Show) => sh === "all" || (sh === "paid" ? st === "paid" : sh === "overdue" ? st === "overdue" : owing(st));
  const needle = useDeferredValue(q).trim().toLowerCase();
  const rows = people
    .map((m) => ({ m, s: feeFor(fee, m.id) }))
    .filter(({ s }) => inShow(s.status, show))
    .filter(({ m }) => !needle || fullName(m).toLowerCase().includes(needle))
    .sort((a, b) => b.s.left - a.s.left || byName(a.m, b.m));
  const shown = useStaged(rows, 14);
  const counts = { all: people.length, unpaid: 0, overdue: 0, paid: 0 };
  for (const m of people) {
    const st = feeFor(fee, m.id).status;
    if (st === "paid") counts.paid += 1;
    else if (owing(st)) counts.unpaid += 1;
    if (st === "overdue") counts.overdue += 1;
  }
  // Remind follows the filter: "Overdue" reminds the overdue, anything else everyone not paid.
  const target = people.filter((m) => { const st = feeFor(fee, m.id).status; return show === "overdue" ? st === "overdue" : owing(st); }).map((m) => m.id);
  const nudgedAt = useMemo(() => new Map([...(fee.assignees ?? [])].reverse().map((a) => [a.memberId, a.remindedAt])), [fee.assignees]);
  const remindedSoon = (id: string) => {
    const at = nudgedAt.get(id) ?? fee.reminders?.find((r) => r.memberIds.includes(id))?.at;
    return at ?? null;
  };
  const stillOwing = target.filter((id) => remindedSoon(id)).length;
  const buyers = c.members
    .map((m) => ({ m, paid: paidTowards(fee).get(m.id) ?? 0 }))
    .filter((x) => x.paid > 0);

  return (
    <div className="pt-page">
      <button type="button" className="pt-backlink" onClick={onBack}>
        <Icon name="back" size={18} /> All vouchers
      </button>
      <PageHead
        title={fee.title}
        sub={
          <>
            {KIND[fee.type]} · {money(fee.cents)} · {fee.soldTo === "guests" ? "Guests only" : fee.membership ? `${plural(people.length, "member owes", "members owe")} it` : audienceLabel(c, fee.audienceRoles)} ·{" "}
            {fee.membership ? "due" : "sales close"} {when(fee.dueAt, { weekday: "short", month: "long", day: "numeric" })} ({relDay(fee.dueAt)})
            {fee.plan > 1 ? ` · up to ${fee.plan} payments` : ""}
            {fee.archived ? " · Archived" : ""}
            {last && (
              <>
                <br />
                Last reminder {ago(last.at)}
                {last.by ? ` from ${last.by}` : ""}, to {plural(last.count, "member")}
              </>
            )}
          </>
        }
      >
        <Button icon="download" onClick={exportCsv}>
          Export
        </Button>
        {canArchive(c, fee.createdBy, fee.type !== "ticket") && (
          <Button kind="ghost" onClick={() => p.archiveEvent(fee.id, !fee.archived)}>
            {fee.archived ? "Unarchive" : "Archive"}
          </Button>
        )}
        {canRemind && people.length > 0 && show !== "paid" && (
          <Button kind="primary" icon="bell" disabled={!target.length} onClick={() => setAsking(true)}>
            Remind {target.length} {show === "overdue" ? "overdue" : "not paid"}
          </Button>
        )}
      </PageHead>

      <section className="pt-stats" aria-label="This voucher">
        <div className="pt-stat">
          <span className="pt-stat-label">Collected</span>
          <b className="pt-stat-num">{money(t.collected)}</b>
        </div>
        <div className="pt-stat">
          <span className="pt-stat-label">{people.length ? "Paid in full" : "Bought"}</span>
          <b className="pt-stat-num">{people.length ? `${t.paid} of ${t.people}` : t.paid}</b>
        </div>
        {people.length > 0 && (
          <>
            <div className="pt-stat">
              <span className="pt-stat-label">Still owed</span>
              <b className="pt-stat-num">{money(t.owed)}</b>
            </div>
            <div className="pt-stat" data-tone={t.overdue ? "bad" : undefined}>
              <span className="pt-stat-label">Overdue</span>
              <b className="pt-stat-num">{t.overdue}</b>
            </div>
          </>
        )}
      </section>

      {people.length || excused.length ? (
        <>
          <div className="pt-toolbar">
            <SearchBox value={q} onChange={setQ} placeholder="Find a member" label="Find a member" />
            <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Show">
              {(["all", "unpaid", "overdue", "paid"] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={show === s} onClick={() => setShow(s)}>
                  {s === "all" ? "Everyone" : s === "unpaid" ? "Not paid" : s === "overdue" ? "Overdue" : "Paid"} <span className="pt-muted">{counts[s]}</span>
                </button>
              ))}
            </span>
          </div>
          <div className="pt-table-wrap">
            <table className="pt-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Paid</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map(({ m, s }) => {
                  const nudged = owing(s.status) ? remindedSoon(m.id) : null;
                  const plan = planOf(m.id);
                  return (
                    <tr key={m.id}>
                      <td>
                        <span className="pt-person">
                          <Avatar name={fullName(m)} size={34} />
                          <MemberLink id={m.id}>
                            <b>{fullName(m)}</b>
                          </MemberLink>
                        </span>
                      </td>
                      <td>
                        {money(s.paid)} <span className="pt-muted">of {money(fee.cents)}</span>
                        {s.paid > 0 && <small className="pt-cell-sub">{lastPaid(fee, m.id)}</small>}
                      </td>
                      <td>
                        {s.status === "paid" ? (
                          <Badge tone="good">Paid</Badge>
                        ) : s.status === "processing" ? (
                          <Badge>Processing</Badge>
                        ) : s.status === "overdue" ? (
                          <Badge tone="bad">{money(s.left)} overdue</Badge>
                        ) : s.status === "partial" ? (
                          <Badge tone="warn">{money(s.left)} left on plan</Badge>
                        ) : (
                          <Badge>Not paid</Badge>
                        )}
                        {s.status === "processing" && <small className="pt-cell-sub">Bank payment clearing</small>}
                        {plan && s.status !== "paid" && <small className="pt-cell-sub">{PLAN[plan]}</small>}
                        {nudged && <small className="pt-cell-sub">Reminded {ago(nudged)}</small>}
                      </td>
                      <td className="pt-right pt-row-actions">
                        {owing(s.status) && (
                          <>
                            {canRemind && (
                              <Button kind="ghost" icon="bell" onClick={() => p.remind(fee.id, [m.id])} title={`Remind ${m.first}`}>
                                <span className="pt-hide-s">Remind</span>
                              </Button>
                            )}
                            {!p.live && (
                              <Button kind="ghost" icon="cash" onClick={() => setCash({ m: m.id, amount: (s.left / 100).toFixed(2) })} title="Record a cash payment">
                                <span className="pt-hide-s">Cash</span>
                              </Button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {show === "all" &&
                  excused
                    .filter((m) => !needle || fullName(m).toLowerCase().includes(needle))
                    .map((m) => (
                      <tr key={m.id}>
                        <td>
                          <span className="pt-person">
                            <Avatar name={fullName(m)} size={34} />
                            <MemberLink id={m.id}>
                              <b>{fullName(m)}</b>
                            </MemberLink>
                          </span>
                        </td>
                        <td className="pt-muted">—</td>
                        <td>
                          <Badge>Excused</Badge>
                        </td>
                        <td />
                      </tr>
                    ))}
              </tbody>
            </table>
            {rows.length === 0 && (show !== "all" || !excused.length) && (
              <Empty>{needle ? `No one called “${q.trim()}” owes this.` : show === "overdue" ? "No one is overdue on this." : show === "unpaid" ? "Everyone has paid this in full." : "No one here."}</Empty>
            )}
          </div>
          {p.live && <p className="pt-muted pt-lead">Cash payments are recorded in the app.</p>}
        </>
      ) : (
        <div className="pt-table-wrap">
          {fee.soldTo === "guests" && <p className="pt-muted pt-lead">Sold to guests only, so no member owes it. Guest orders are in the app.</p>}
          <table className="pt-table">
            <thead>
              <tr>
                <th>Bought by</th>
                <th>Paid</th>
                <th className="pt-hide-s">When</th>
              </tr>
            </thead>
            <tbody>
              {buyers.map(({ m, paid }) => (
                <tr key={m.id}>
                  <td>
                    <span className="pt-person">
                      <Avatar name={fullName(m)} size={34} />
                      <MemberLink id={m.id}>
                        <b>{fullName(m)}</b>
                      </MemberLink>
                    </span>
                  </td>
                  <td>{money(paid)}</td>
                  <td className="pt-hide-s pt-muted">{lastPaid(fee, m.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {buyers.length === 0 && <Empty>No member has bought this yet.</Empty>}
        </div>
      )}

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title={`Remind ${plural(target.length, show === "overdue" ? "overdue member" : "member who hasn’t paid", show === "overdue" ? "overdue members" : "members who haven’t paid")}?`}
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              icon="bell"
              onClick={() => {
                // Everyone who owes: one call with no member. Just the overdue: one call each.
                p.remind(fee.id, show === "overdue" ? target : p.live ? null : target);
                setAsking(false);
              }}
            >
              Send {target.length}
            </Button>
          </>
        }
      >
        <p>Each gets a push notification about {fee.title} that opens it in the app, where they can pay what’s left. Anyone reminded in the last day, or on an approved payment plan, is skipped.</p>
        {stillOwing > 0 && <div className="pt-note">{plural(stillOwing, "of them was", "of them were")} reminded before.</div>}
        <p className="pt-names">
          {target
            .map((id) => {
              const m = memberOf(c, id);
              return m ? fullName(m) : "";
            })
            .sort((a, b) => a.localeCompare(b))
            .slice(0, 12)
            .join(", ")}
          {target.length > 12 ? ` and ${target.length - 12} more` : ""}
        </p>
      </Modal>

      <Modal
        open={!!cash}
        onClose={() => setCash(null)}
        title={cash ? `Record cash from ${fullName(c.members.find((m) => m.id === cash.m)!)}` : ""}
        actions={
          <>
            <Button kind="ghost" onClick={() => setCash(null)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              disabled={!cash || !(Number(cash.amount) > 0)}
              onClick={() => {
                if (cash) p.recordCash(fee.id, cash.m, Math.round(Number(cash.amount) * 100));
                setCash(null);
              }}
            >
              Record payment
            </Button>
          </>
        }
      >
        <p>For money handed to an officer. It counts toward {fee.title} straight away and shows in the ledger as cash.</p>
        <label className="pt-field">
          <span>Amount ($)</span>
          <input inputMode="decimal" value={cash?.amount ?? ""} onChange={(e) => cash && setCash({ ...cash, amount: e.target.value.replace(/[^\d.]/g, "") })} />
        </label>
      </Modal>
    </div>
  );
}

function NewVoucher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = usePortal();
  const c = p.chapter;
  const ranked = [...c.roles].filter((r) => !r.probation).sort((a, b) => a.rank - b.rank);
  const [type, setType] = useState<Fee["type"]>("membership");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [roles, setRoles] = useState<string[]>(ranked.map((r) => r.id));
  const [due, setDue] = useState(() => new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10));
  const [plan, setPlan] = useState(1);
  const membership = type === "membership";
  const ok = title.trim() && Number(amount) > 0 && (!membership || roles.length > 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New voucher"
      actions={
        <>
          <Button kind="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            kind="primary"
            disabled={!ok}
            onClick={() => {
              p.createFee({
                title: title.trim(),
                cents: Math.round(Number(amount) * 100),
                dueAt: new Date(`${due}T23:59:00`).getTime(),
                audienceRoles: membership ? roles : [],
                plan: membership ? plan : 1,
                membership,
                type,
              });
              setTitle("");
              setAmount("");
              onClose();
            }}
          >
            Make voucher
          </Button>
        </>
      }
    >
      <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Kind">
        {(["membership", "ticket", "merch"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={type === k} onClick={() => setType(k)}>
            {KIND[k]}
          </button>
        ))}
      </span>
      <label className="pt-field">
        <span>Name</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={membership ? "Fall membership fee" : type === "ticket" ? "Formal ticket" : "Org hoodie"} />
      </label>
      <div className="pt-field-row">
        <label className="pt-field">
          <span>Price ($)</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="200" />
        </label>
        <label className="pt-field">
          <span>{membership ? "Due" : "Sales close"}</span>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
        {membership && (
          <label className="pt-field">
            <span>Payments</span>
            <select value={plan} onChange={(e) => setPlan(Number(e.target.value))}>
              <option value={1}>In full</option>
              <option value={2}>Up to 2</option>
              <option value={3}>Up to 3</option>
              <option value={4}>Up to 4</option>
            </select>
          </label>
        )}
      </div>
      {membership ? (
        <fieldset className="pt-field">
          <span>Who pays this rate</span>
          <div className="pt-chips pt-chips-pick">
            {ranked.map((r) => {
              const on = roles.includes(r.id);
              return (
                <button key={r.id} type="button" className="pt-chip" aria-pressed={on} onClick={() => setRoles((x) => (on ? x.filter((y) => y !== r.id) : [...x, r.id]))}>
                  {on && <Icon name="check" size={14} />}
                  {r.name}
                </button>
              );
            })}
          </div>
          <small className="pt-muted">Make a second membership fee for a different rate, like a lower one for new members.</small>
        </fieldset>
      ) : (
        <p>Anyone in the org can buy it in the app, until sales close.</p>
      )}
    </Modal>
  );
}
