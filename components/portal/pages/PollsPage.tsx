"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { can, canClosePoll, fullName, memberOf, pollEligible, pollHeld, type Poll } from "../data";
import { usePortal } from "../store";
import { ago, Avatar, Badge, Button, Empty, Icon, MemberLink, Modal, PageHead, downloadCsv, relDay, useStaged, when } from "../ui";

// Polls, as the app keeps them (the polls table, with poll_results): made on Activities for roles
// and groups, or inside a chat or feed for the people in it, one or several answers, a closing
// time and a security level. Off shows results as they come; Medium and Max hold the split and the
// names back until the poll closes (officers included), so the page shows only how many voted; an
// anonymous poll never names anyone. The page lists every poll you can see, open ones first; click
// one for its results and, where names are shown, who voted for what and who hasn't voted yet.

const CLOSES = [
  { label: "24 hours", days: 1 },
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
  { label: "Never", days: null },
];
const LEVEL: Record<Poll["security"], string> = { low: "Off", medium: "Medium", high: "Max" };

const isOpen = (poll: Poll) => !poll.closed && (poll.closesAt === null || poll.closesAt > Date.now());
/** Open polls first, closing soonest; then closed ones, newest first. */
const order = (a: Poll, b: Poll) => {
  const oa = isOpen(a);
  const ob = isOpen(b);
  if (oa !== ob) return oa ? -1 : 1;
  if (oa) return (a.closesAt ?? Infinity) - (b.closesAt ?? Infinity);
  return (b.closesAt ?? b.createdAt) - (a.closesAt ?? a.createdAt);
};
/** The settings a poll was made with, in words. */
const settings = (poll: Poll) => [poll.allowMultiple ? "Several answers" : "One answer", poll.anonymous ? "Anonymous" : "Names shown", `Security ${LEVEL[poll.security]}`].join(" · ");
/** Names are known only for a poll that isn't anonymous and isn't holding its results back. */
const named = (poll: Poll) => !poll.anonymous && !pollHeld(poll);

export default function PollsPage() {
  const { chapter: c } = usePortal();
  // The open poll lives in the address (?p=<id>), so Back and the sidebar both return to the list.
  const router = useRouter();
  const open = useSearchParams().get("p");
  const [making, setMaking] = useState(false);
  const go = (id: string | null) => router.push(id ? `/portal/polls?p=${id}` : "/portal/polls");

  const shown = useStaged(useMemo(() => [...c.polls].sort(order), [c.polls]), 14);
  const poll = open ? c.polls.find((x) => x.id === open) : null;
  if (poll) return <Detail poll={poll} onBack={() => go(null)} />;

  return (
    <div className="pt-page">
      <PageHead title="Polls" sub="Every poll you can see, open ones first. Click one for the results and, when names are shown, who hasn’t voted.">
        <Button kind="primary" icon="plus" onClick={() => setMaking(true)}>
          New poll
        </Button>
      </PageHead>
      <div className="pt-table-wrap">
        <table className="pt-table pt-table-click">
          <thead>
            <tr>
              <th>Poll</th>
              <th>Voted</th>
              <th className="pt-hide-s">Top answer</th>
              <th className="pt-hide-s">Closes</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const who = pollEligible(c, p);
              const n = p.voters;
              const held = pollHeld(p);
              const top = [...p.options].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))[0];
              const live = isOpen(p);
              return (
                <tr key={p.id} onClick={() => go(p.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && go(p.id)}>
                  <td>
                    <span className="pt-voucher">
                      <span className="pt-voucher-icon">
                        <Icon name="poll" />
                      </span>
                      <span>
                        <b>{p.question}</b>
                        <small>
                          {p.where}
                          {p.anonymous ? " · Anonymous" : ""}
                          {p.security !== "low" ? ` · ${LEVEL[p.security]}` : ""}
                        </small>
                      </span>
                    </span>
                  </td>
                  <td>
                    {who.length ? (
                      <span className="pt-rate">
                        <span className="pt-meter" aria-hidden="true">
                          <span style={{ width: `${Math.min(100, (n / Math.max(1, who.length)) * 100)}%` }} />
                        </span>
                        {n} of {who.length}
                      </span>
                    ) : (
                      <span>{n} voted</span>
                    )}
                  </td>
                  <td className="pt-hide-s">{held ? <span className="pt-muted">Results show when it closes</span> : top && top.votes ? top.label : <span className="pt-muted">No votes yet</span>}</td>
                  <td className="pt-hide-s">
                    {p.closesAt === null ? (
                      <span className="pt-muted">Stays open</span>
                    ) : (
                      <>
                        {when(p.closesAt, { weekday: "short", month: "short", day: "numeric" })}
                        <small className="pt-cell-sub">{live ? `closes ${relDay(p.closesAt)}` : `closed ${relDay(p.closesAt)}`}</small>
                      </>
                    )}
                  </td>
                  <td className="pt-right">
                    {live ? <Badge tone="good">Open</Badge> : <Badge>Closed</Badge>}
                    <Icon name="right" size={18} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {c.polls.length === 0 && <Empty>No polls yet. Post one here or in any chat or feed in the app.</Empty>}
      </div>
      <NewPoll open={making} onClose={() => setMaking(false)} />
    </div>
  );
}

function Detail({ poll, onBack }: { poll: Poll; onBack: () => void }) {
  const p = usePortal();
  const c = p.chapter;
  const who = pollEligible(c, poll);
  const held = pollHeld(poll);
  const names = named(poll);
  const did = new Set(names ? poll.options.flatMap((o) => o.voterIds) : []);
  const notYet = names ? who.filter((m) => !did.has(m.id)) : [];
  const total = Math.max(1, poll.options.reduce((s, o) => s + (o.votes ?? 0), 0));
  const live = isOpen(poll);
  const name = (id: string) => {
    const m = memberOf(c, id);
    return m ? fullName(m) : "Former member";
  };
  const max = Math.max(...poll.options.map((o) => o.votes ?? 0));
  const [side, setSide] = useState<"not" | "did">("not");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [asking, setAsking] = useState<null | "close" | "remind">(null);
  const votedList = who.filter((m) => did.has(m.id));
  const list = side === "not" ? notYet : votedList;
  const choiceOf = (id: string) => poll.options.filter((o) => o.voterIds.includes(id)).map((o) => o.label).join(", ");
  // close_poll: its maker, or Moderate. Live, it exists once 20261130 has run.
  const closable = live && canClosePoll(c, poll) && (!p.live || c.server.sweep);
  const countLine = who.length ? `${poll.voters} of ${who.length} voted` : `${poll.voters} voted`;

  // Never a Who column for an anonymous poll, and no counts at all while the results are held.
  const exportCsv = () =>
    downloadCsv(`${poll.question}.csv`, [
      ["Option", "Votes", ...(names ? ["Who"] : [])],
      ...poll.options.map((o) => [o.label, o.votes ?? "", ...(names ? [o.voterIds.map(name).join("; ")] : [])]),
    ]);

  return (
    <div className="pt-page">
      <button type="button" className="pt-backlink" onClick={onBack}>
        <Icon name="back" size={18} /> All polls
      </button>
      <PageHead
        title={poll.question}
        sub={
          <>
            {poll.where} · posted {ago(poll.createdAt)} ·{" "}
            {poll.closesAt === null ? "stays open until closed" : `${live ? "closes" : "closed"} ${when(poll.closesAt, { weekday: "short", month: "short", day: "numeric" })} (${relDay(poll.closesAt)})`}
            <br />
            {settings(poll)}
          </>
        }
      >
        {!held && (
          <Button icon="download" onClick={exportCsv}>
            Export
          </Button>
        )}
        {closable && (
          <Button kind="plain" onClick={() => setAsking("close")}>
            Close poll
          </Button>
        )}
      </PageHead>

      <div className="pt-split">
        <section className="pt-card">
          <h2 className="pt-card-title">Results</h2>
          <p className="pt-muted pt-poll-note">
            {countLine}
            {held ? " · Results show when it closes" : poll.anonymous ? " · anonymous, so officers see counts, not names" : ""}
          </p>
          <ul className="pt-results">
            {poll.options.map((o) => {
              const pct = Math.round(((o.votes ?? 0) / total) * 100);
              return (
                <li key={o.id} data-top={!held && o.votes === max && max > 0}>
                  <div className="pt-result-top">
                    <b>{o.label}</b>
                    {!held && (
                      <span>
                        {o.votes ?? 0} · {pct}%
                      </span>
                    )}
                  </div>
                  {!held && (
                    <span className="pt-meter" aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  )}
                  {names && o.voterIds.length > 0 && (
                    <p className="pt-voters">
                      {(expanded.has(o.id) ? o.voterIds : o.voterIds.slice(0, 6)).map((id, k, arr) => (
                        <span key={id}>
                          <MemberLink id={id}>{name(id)}</MemberLink>
                          {k < arr.length - 1 ? ", " : ""}
                        </span>
                      ))}
                      {o.voterIds.length > 6 && (
                        <button
                          type="button"
                          className="pt-add pt-inline"
                          onClick={() =>
                            setExpanded((x) => {
                              const n = new Set(x);
                              if (n.has(o.id)) n.delete(o.id);
                              else n.add(o.id);
                              return n;
                            })
                          }
                        >
                          {expanded.has(o.id) ? "Show fewer" : `and ${o.voterIds.length - 6} more`}
                        </button>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <aside className="pt-card pt-preview">
          {names ? (
            <>
              <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Show">
                <button type="button" role="radio" aria-checked={side === "not"} onClick={() => setSide("not")}>
                  Haven’t voted <span className="pt-muted">{notYet.length}</span>
                </button>
                <button type="button" role="radio" aria-checked={side === "did"} onClick={() => setSide("did")}>
                  Voted <span className="pt-muted">{votedList.length}</span>
                </button>
              </span>
              <p className="pt-muted">{side === "not" ? `${notYet.length} of ${who.length} who can vote` : `${votedList.length} of ${who.length}, with what they picked`}</p>
              {side === "not" && live && notYet.length > 0 && !p.live && (
                <Button icon="bell" onClick={() => (notYet.length === 1 ? p.remindPoll(poll.id, [notYet[0].id]) : setAsking("remind"))}>
                  Remind {notYet.length}
                </Button>
              )}
              <ul className="pt-mini">
                {list.map((m) => (
                  <li key={m.id}>
                    <span className="pt-person">
                      <Avatar name={fullName(m)} size={28} />
                      <span>
                        <MemberLink id={m.id}>{fullName(m)}</MemberLink>
                        {side === "did" && <small>{choiceOf(m.id)}</small>}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {list.length === 0 && <p className="pt-muted">{side === "not" ? "Everyone who can vote has voted." : "No votes yet."}</p>}
            </>
          ) : (
            <>
              <h2 className="pt-card-title">Who voted</h2>
              <p className="pt-muted">
                {countLine}. {poll.anonymous ? "Anonymous: no one sees who voted or what they picked." : "Names show when it closes, as they do in the app."}
              </p>
            </>
          )}
        </aside>
      </div>

      <Modal
        open={asking === "close"}
        onClose={() => setAsking(null)}
        title="Close this poll?"
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                p.closePoll(poll.id);
                setAsking(null);
              }}
            >
              Close poll
            </Button>
          </>
        }
      >
        <p>
          No one can vote after this{held ? ", and everyone sees the results" : ""}. {countLine}.
        </p>
      </Modal>
      <Modal
        open={asking === "remind"}
        onClose={() => setAsking(null)}
        title={`Remind ${notYet.length} to vote?`}
        actions={
          <>
            <Button kind="ghost" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              kind="primary"
              icon="bell"
              onClick={() => {
                p.remindPoll(poll.id, notYet.map((m) => m.id));
                setAsking(null);
              }}
            >
              Send {notYet.length}
            </Button>
          </>
        }
      >
        <p>Each gets a push notification that opens “{poll.question}” in {poll.where}.</p>
        <p className="pt-names">
          {notYet
            .slice(0, 12)
            .map((m) => fullName(m))
            .join(", ")}
          {notYet.length > 12 ? ` and ${notYet.length - 12} more` : ""}
        </p>
      </Modal>
    </div>
  );
}

/** New poll, as create_poll takes it: for roles, with Off, Medium or Max security. */
function NewPoll({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = usePortal();
  const c = p.chapter;
  const ranked = [...c.roles].filter((r) => !r.probation).sort((a, b) => a.rank - b.rank);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [roles, setRoles] = useState<string[]>(ranked.map((r) => r.id));
  const [closes, setCloses] = useState(1);
  const [multiple, setMultiple] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [security, setSecurity] = useState<Poll["security"]>("low");
  const places = c.events.filter((e) => e.hasPlace && !e.archived && e.startsAt > Date.now() - 86_400_000);
  const [place, setPlace] = useState("");
  const [radius, setRadius] = useState("150");
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const dupes = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  // Medium and Max show results when the poll closes, so they need a closing time.
  const held = security !== "low";
  const neverIdx = CLOSES.findIndex((x) => x.days === null);
  const closesIdx = held && closes === neverIdx ? 0 : closes;
  // Max: only with Manage security, and only where people vote in person (an event's check-in place).
  const maxOk = can(c, "manage_security");
  const radiusM = Number(radius);
  const placeOk = security !== "high" || (!!place && Number.isInteger(radiusM) && radiusM >= 25 && radiusM <= 1000);
  const ok = question.trim() && filled.length >= 2 && !dupes && roles.length > 0 && placeOk;

  const choice = (label: string, value: boolean, set: (v: boolean) => void, a: string, b: string) => (
    <div className="pt-field">
      <span>{label}</span>
      <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label={label}>
        <button type="button" role="radio" aria-checked={!value} onClick={() => set(false)}>
          {a}
        </button>
        <button type="button" role="radio" aria-checked={value} onClick={() => set(true)}>
          {b}
        </button>
      </span>
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New poll"
      actions={
        <>
          <Button kind="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            kind="primary"
            disabled={!ok}
            onClick={() => {
              const days = CLOSES[closesIdx].days;
              p.createPoll({
                question: question.trim(),
                labels: filled,
                audienceRoles: roles,
                closesAt: days === null ? null : Date.now() + days * 86_400_000,
                allowMultiple: multiple,
                anonymous,
                security,
                placeEventId: security === "high" ? place : null,
                radiusM: security === "high" ? radiusM : null,
              });
              setQuestion("");
              setOptions(["", ""]);
              onClose();
            }}
          >
            Post poll
          </Button>
        </>
      }
    >
      <label className="pt-field">
        <span>Question</span>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Where should formal be?" />
      </label>
      <div className="pt-field">
        <span>Options</span>
        {options.map((o, i) => (
          <div key={i} className="pt-option">
            <input value={o} onChange={(e) => setOptions((x) => x.map((y, k) => (k === i ? e.target.value : y)))} placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1}`} />
            {options.length > 2 && (
              <button type="button" className="pt-x" onClick={() => setOptions((x) => x.filter((_, k) => k !== i))} aria-label={`Remove option ${i + 1}`}>
                <Icon name="x" size={16} />
              </button>
            )}
          </div>
        ))}
        {options.length < 6 && (
          <button type="button" className="pt-add" onClick={() => setOptions((x) => [...x, ""])}>
            <Icon name="plus" size={16} /> Add an option
          </button>
        )}
        {dupes && <small className="pt-muted">Two options are the same.</small>}
      </div>
      <fieldset className="pt-field">
        <span>Who can vote</span>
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
      </fieldset>
      <div className="pt-field">
        <span>Security</span>
        <span className="pt-seg pt-seg-tabs" role="radiogroup" aria-label="Security">
          {(["low", "medium", ...(maxOk ? (["high"] as const) : [])] as Poll["security"][]).map((lv) => (
            <button key={lv} type="button" role="radio" aria-checked={security === lv} onClick={() => setSecurity(lv)}>
              {LEVEL[lv]}
            </button>
          ))}
        </span>
        <small className="pt-muted">
          {security === "low"
            ? "Results show as votes come in."
            : security === "medium"
              ? "No one sees the results or who voted until it closes."
              : "Results wait for the close, and people vote only at the place you pick."}
        </small>
      </div>
      {security === "high" && (
        <div className="pt-field-row">
          <label className="pt-field">
            <span>Vote at</span>
            <select value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">{places.length ? "Pick an event’s check-in place" : "No event has a check-in place"}</option>
              {places.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}, {when(e.startsAt, { month: "short", day: "numeric" })}
                </option>
              ))}
            </select>
          </label>
          <label className="pt-field">
            <span>Radius (m)</span>
            <input inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value.replace(/[^\d]/g, ""))} aria-label="Radius in metres" />
          </label>
        </div>
      )}
      {security === "high" && !(radiusM >= 25 && radiusM <= 1000) && <small className="pt-muted">Pick a radius from 25 to 1,000 m.</small>}
      <label className="pt-field">
        <span>Closes</span>
        <select value={closesIdx} onChange={(e) => setCloses(Number(e.target.value))}>
          {CLOSES.map((x, i) => (
            <option key={x.label} value={i} disabled={held && x.days === null}>
              {x.label === "Never" ? "Stays open" : `In ${x.label}`}
            </option>
          ))}
        </select>
      </label>
      {choice("Answers", multiple, setMultiple, "One answer", "Multiple answers")}
      {choice("Votes", anonymous, setAnonymous, "Named", "Anonymous")}
      {roles.length === 0 && <small className="pt-muted">Pick who can vote.</small>}
    </Modal>
  );
}

