"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EventFacts, eventWhen, guestApi, guestLive } from "./GuestBuy";

// A guest's tickets: joinchapterroom.com/t/<token>. The link in their email, and where the buy page
// lands after paying at the door. There is nothing to scan: the guest holds their phone out and the
// door staff press and hold "Hold to admit". The server marks the tickets used, and the page turns
// to a check mark with the time.
//
// What keeps it honest:
// - The token is long and only its hash is kept on the server, so the link can't be guessed or read
//   back out of the database.
// - Tickets are used up on the server, so a forwarded link works once: every other copy of the page
//   shows them as used within a few seconds of the first one being held.
// - A screenshot can't be held, and the check counts up from the moment it happened, so an old
//   check-in is obvious at a glance.
// - An officer can see every check-in in the app, and undo one made by mistake.
//
// Live, the page only repeats what the guest-sales function says. With no Supabase settings (local
// preview, tests) it shows sample states picked with ?sample=ready|partial|checked|pending|refunded|not_found.

type Status = "loading" | "ready" | "pending" | "refunded" | "not_found" | "unavailable";

type Order = {
  org: string;
  title: string;
  when: string;
  where: string;
  name: string;
  kind: string;
  total: number;
};

const SAMPLE: Order = {
  org: "Badger Design Club",
  title: "Winter Showcase",
  when: "Friday, December 4 · 7:00 to 10:00 PM",
  where: "Memorial Union, Great Hall, Madison, WI",
  name: "Jordan Lee",
  kind: "General admission",
  total: 2,
};

const HOLD_MS = 900;
// How often an open ticket asks the server whether another copy of the link has been used.
const REFRESH_MS = 5000;
const clock = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const ago = (ms: number) => (ms < 5000 ? "just now" : ms < 60000 ? `${Math.floor(ms / 1000)} seconds ago` : ms < 3600000 ? `${Math.floor(ms / 60000)} min ago` : "over an hour ago");
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export default function GuestTickets({ token }: { token: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [order, setOrder] = useState<Order>(guestLive ? { ...SAMPLE, org: "", title: "", when: "", where: "", name: "", kind: "Ticket", total: 0 } : SAMPLE);
  const [admitted, setAdmitted] = useState(0);
  const [admittedAt, setAdmittedAt] = useState<Date | null>(null);
  // The voucher's four-digit door code. The door screen in the app shows the same four, so the
  // person on the door can tell this page from a copy of it. Only sent for a paid order.
  const [doorCode, setDoorCode] = useState<string | null>(guestLive ? null : "4821");
  const [earlier, setEarlier] = useState<string | null>(null); // sample only: a check-in from before this visit
  const [count, setCount] = useState(10);
  const [now, setNow] = useState<Date | null>(null);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tries = useRef(0);

  // Puts the server's answer on the page. Used for the first load, every refresh and each check-in.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const show = useCallback((d: any) => {
    const next = (["ready", "pending", "refunded", "not_found"] as Status[]).find((s) => s === d?.status) ?? "unavailable";
    if (next === "ready" || next === "pending" || next === "refunded") {
      const { when } = eventWhen(d.starts_at, d.ends_at);
      setOrder({ org: d.org ?? "", title: d.title ?? "", when, where: (d.location ?? "").trim(), name: d.name ?? "", kind: d.option || "Ticket", total: d.quantity ?? 0 });
      setAdmitted(d.admitted ?? 0);
      setDoorCode(typeof d.door_code === "string" ? d.door_code : null);
      setAdmittedAt(d.last_admitted_at ? new Date(d.last_admitted_at) : null);
    }
    setStatus(next);
    return next;
  }, []);

  useEffect(() => {
    if (!guestLive) {
      const pick = new URLSearchParams(window.location.search).get("sample") ?? "ready";
      if (pick === "checked" || pick === "partial") {
        setAdmitted(pick === "checked" ? SAMPLE.total : 1);
        setEarlier("7:12 PM");
        setStatus("ready");
        return;
      }
      const known: Status[] = ["ready", "pending", "refunded", "not_found"];
      setStatus(known.find((s) => s === pick) ?? "unavailable");
      return;
    }
    let live = true;
    guestApi({ action: "tickets", token, fresh: true })
      .then((d) => live && show(d))
      .catch(() => live && setStatus("unavailable"));
    return () => {
      live = false;
    };
  }, [token, show]);

  // While the ticket is open and unused, keep it in step with the server, so a second copy of the
  // link goes to the check mark soon after the first is used. A payment still landing is checked
  // more often, and given up on after a couple of minutes.
  const total = order.total;
  const left = total - admitted;
  useEffect(() => {
    if (!guestLive) return;
    const waiting = status === "pending";
    if (!(waiting || (status === "ready" && left > 0))) return;
    const t = setInterval(
      () => {
        if (document.hidden || busy) return;
        if (waiting && ++tries.current > 40) return clearInterval(t);
        guestApi({ action: "tickets", token })
          .then(show)
          .catch(() => {});
      },
      waiting ? 3000 : REFRESH_MS,
    );
    return () => clearInterval(t);
  }, [status, left, busy, token, show]);

  // Keeps “how long ago” under the check current, so an old check-in reads as old.
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const n = Math.max(1, Math.min(count, left));

  const admit = async () => {
    setHolding(false);
    setProblem(null);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(40);
    if (!guestLive) {
      setAdmitted((a) => Math.min(total, a + n));
      setAdmittedAt(new Date());
      setEarlier(null);
      setCount(10);
      return;
    }
    // The server marks them used and answers with what's left; the page only repeats it.
    setBusy(true);
    try {
      const d = await guestApi({ action: "admit", token, count: n });
      const next = show(d);
      if (next === "unavailable") setProblem("That didn’t go through. Hold again.");
      else if (d?.refused) setProblem("Some of these were already let in. This is what’s left.");
      setCount(10);
    } catch {
      setProblem("No connection, so nobody was let in. Hold again.");
    }
    setBusy(false);
  };
  const press = () => {
    if (busy) return;
    if (timer.current) clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(admit, HOLD_MS);
  };
  const release = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };

  const known = status === "ready" || status === "pending" || status === "refunded";
  const note: Partial<Record<Status, { title: string; body: string }>> = {
    pending: { title: "Waiting for your payment", body: "These tickets aren’t paid for yet. If you just paid, stay here: this page turns into your tickets in a moment. If you didn’t finish paying, go back and try again." },
    refunded: { title: "These tickets were refunded", body: `${order.org || "The organizers"} refunded this order, so it can’t be used at the door. The money goes back to the card you paid with.` },
    not_found: { title: "We can’t find these tickets", body: "Check that you opened the whole link from your email. If it still doesn’t work, ask the organizers to resend it." },
    unavailable: { title: "We couldn’t open this just now", body: "Your tickets are safe. Try again in a minute." },
  };
  const shown = note[status];
  const when = earlier ? earlier : admittedAt && now ? `${clock(admittedAt)} · ${ago(now.getTime() - admittedAt.getTime())}` : "";

  return (
    <div className="cr-site cr-pay cr-guest">
      <header className="cr-pay-top">
        <a className="cr-pay-logo" href="/" aria-label="Chapter Room">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kit/lockup-on-ivory.png" alt="Chapter Room" width={480} height={74} />
        </a>
      </header>

      <main className="cr-pay-in" data-state={status === "ready" ? "ready" : "other"}>
        <div className="cr-pay-head" data-on={known ? "" : undefined}>
          {known && (
            <>
              {order.org && <p className="cr-pay-org">{order.org}</p>}
              <h1 className="cr-pay-title">
                <span>Your {total === 1 ? "ticket" : "tickets"}</span> <span>{order.title}</span>
              </h1>
            </>
          )}
        </div>

        {status === "ready" ? (
          // The ticket is one white card, like a paper ticket: first on a phone, at the right on a
          // computer, with the door rules under or beside it.
          <div className="cr-tix-wrap">
            <section className="cr-pay-card cr-tix cr-box" aria-label="Your tickets" aria-live="polite" data-done={left === 0 ? "" : undefined}>
              {/* The ticket itself: when and where, then whose it is. */}
              <EventFacts sale={order} />
              {(order.when || order.where) && <hr className="cr-tix-rule" />}
              {left > 0 ? (
                <>
                  {/* Laid out like the other pages' done cards: a title, then one line. */}
                  <div className="cr-pay-state">
                    <h2>{order.name}</h2>
                    <p>
                      {left} {left === 1 ? "ticket" : "tickets"}
                      {order.kind !== "Ticket" ? ` · ${order.kind}` : ""}
                    </p>
                    {admitted > 0 && (
                      <p className="cr-tix-prev">
                        {people(admitted)} already in · {when}
                      </p>
                    )}
                    {doorCode && <p className="cr-tix-prev">Door code {doorCode}</p>}
                  </div>

                    <>
                      {left > 1 && (
                        <div className="cr-tix-count">
                          <span>Letting in now</span>
                          <div className="cr-guest-qty" role="group" aria-label="How many to let in">
                            <button type="button" onClick={() => setCount(Math.max(1, n - 1))} disabled={n <= 1} aria-label="One fewer">
                              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                                <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                              </svg>
                            </button>
                            <output>{n}</output>
                            <button type="button" onClick={() => setCount(Math.min(left, n + 1))} disabled={n >= left} aria-label="One more">
                              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                                <path d="M3.5 8h9M8 3.5v9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        className="cr-tix-hold"
                        data-holding={holding || busy || undefined}
                        aria-busy={busy || undefined}
                        onPointerDown={press}
                        onPointerUp={release}
                        onPointerLeave={release}
                        onPointerCancel={release}
                        onContextMenu={(e) => e.preventDefault()}
                        onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && press()}
                        onKeyUp={release}
                      >
                        <i aria-hidden="true" />
                        <span>Hold to admit {n}</span>
                      </button>
                      {problem ? (
                        <p className="cr-tix-hint cr-tix-problem" role="alert">
                          {problem}
                        </p>
                      ) : (
                        <p className="cr-tix-hint">For the door staff. Press and hold.</p>
                      )}
                    </>
                </>
              ) : (
                // Let in: one big check the door can read from across the room.
                <div className="cr-tix-in">
                  <span className="cr-tix-check" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="48" height="48">
                      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <h2 className="cr-sr">Admitted</h2>
                  <p>
                    {people(total)} · {order.name}
                  </p>
                  <p className="cr-tix-at">{when}</p>
                </div>
              )}
            </section>

            <div className="cr-tix-about">
              <p>Show this page at the door and the door staff will let you in. Each ticket is good for one person, once.</p>
              <p>Keep the link to yourself. Whoever shows it first gets in.</p>
              {!guestLive && <p className="cr-tix-sample">Preview with sample tickets. Nothing is checked in.</p>}
            </div>
          </div>
        ) : (
          <section className="cr-pay-sheet cr-box" aria-live="polite" data-state={status}>
            {status === "loading" && (
              <div className="cr-pay-skel" aria-label="Loading">
                <i />
                <i />
                <i />
              </div>
            )}
            {shown && (
              <div className="cr-pay-state">
                <h2>{shown.title}</h2>
                <p>{shown.body}</p>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
