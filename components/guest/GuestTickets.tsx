"use client";

import { useEffect, useRef, useState } from "react";
import { EventFacts } from "./GuestBuy";

// A guest's tickets: joinchapterroom.com/t/<token>. The link in their email, and where the buy page
// lands after paying at the door. There is nothing to scan: the guest holds their phone out and the
// door staff press and hold "Hold to admit". The server marks the tickets used, and the page turns
// to "Admitted" with the time.
//
// What keeps it honest:
// - The token is long and random and only its hash is kept on the server, so the link can't be
//   guessed or read back out of the database.
// - Tickets are used up on the server, so a forwarded link works once: every other copy of the page
//   shows "Admitted" as soon as the first one is held.
// - A screenshot can't be held, and "Admitted" counts up from the moment it happened, so an old
//   check-in is obvious at a glance.
// - The button only shows around the event, so nobody uses their ticket up by accident days before.
//
// This is the shell: it shows sample states picked with ?sample=ready|partial|early|checked|refunded|not_found.

type Status = "loading" | "ready" | "early" | "refunded" | "not_found" | "unavailable";

const SAMPLE = {
  org: "Badger Design Club",
  title: "Winter Showcase",
  date: "Friday, December 4",
  time: "7:00 to 10:00 PM",
  place: "Memorial Union, Great Hall",
  city: "Madison, WI",
  name: "Jordan Lee",
  kind: "General admission",
  total: 2,
  opens: "Fri at 5:00 PM",
};

const HOLD_MS = 900;
const clock = (d: Date, seconds = false) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}) });
const ago = (ms: number) => (ms < 5000 ? "just now" : ms < 60000 ? `${Math.floor(ms / 1000)} seconds ago` : ms < 3600000 ? `${Math.floor(ms / 60000)} min ago` : "over an hour ago");
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export default function GuestTickets({ token }: { token: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [admitted, setAdmitted] = useState(0);
  const [admittedAt, setAdmittedAt] = useState<Date | null>(null);
  const [earlier, setEarlier] = useState<string | null>(null); // a check-in from before this visit
  const [count, setCount] = useState(SAMPLE.total);
  const [now, setNow] = useState<Date | null>(null);
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const pick = new URLSearchParams(window.location.search).get("sample") ?? "ready";
    if (pick === "checked") {
      setAdmitted(SAMPLE.total);
      setEarlier("7:12 PM");
      setStatus("ready");
      return;
    }
    if (pick === "partial") {
      setAdmitted(1);
      setEarlier("7:12 PM");
      setStatus("ready");
      return;
    }
    const known: Status[] = ["ready", "early", "refunded", "not_found"];
    setStatus(known.find((s) => s === pick) ?? "unavailable");
  }, [token]);

  // Keeps “how long ago” on the Admitted card current, so an old check-in reads as old.
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const total = SAMPLE.total;
  const left = total - admitted;
  const n = Math.min(count, left);

  const admit = () => {
    // Live: the server marks them used and answers with what's left; the page only repeats it.
    setHolding(false);
    setAdmitted((a) => Math.min(total, a + n));
    setAdmittedAt(new Date());
    setEarlier(null);
    setCount(total);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(40);
  };
  const press = () => {
    if (timer.current) clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(admit, HOLD_MS);
  };
  const release = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };

  const known = status === "ready" || status === "early" || status === "refunded";
  const note: Partial<Record<Status, { title: string; body: string }>> = {
    refunded: { title: "These tickets were refunded", body: `${SAMPLE.org} refunded this order, so it can’t be used at the door. The money goes back to the card you paid with.` },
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
          <img src="/kit/lockup-on-emerald.png" alt="Chapter Room" width={480} height={74} />
        </a>
      </header>

      <main className="cr-pay-in" data-state={status === "ready" || status === "early" ? "ready" : "other"}>
        <div className="cr-pay-head" data-on={known ? "" : undefined}>
          {known && (
            <>
              <p className="cr-pay-org">{SAMPLE.org}</p>
              <h1 className="cr-pay-title">
                <span>Your tickets</span> <span>{SAMPLE.title}</span>
              </h1>
            </>
          )}
        </div>

        {status === "ready" || status === "early" ? (
          // The ticket is one white card, like a paper ticket: first on a phone, at the right on a
          // computer, with the door rules under or beside it.
          <div className="cr-tix-wrap">
            <section className="cr-pay-card cr-tix cr-box" aria-label="Your tickets" aria-live="polite" data-done={left === 0 ? "" : undefined}>
              {/* The ticket itself: when and where, then whose it is. */}
              <EventFacts sale={SAMPLE} />
              <hr className="cr-tix-rule" />
              {left > 0 ? (
                <>
                  {/* Laid out like the other pages' done cards: a title, then one line. */}
                  <div className="cr-pay-state">
                    <h2>{SAMPLE.name}</h2>
                    <p>
                      {left} {left === 1 ? "ticket" : "tickets"} · {SAMPLE.kind}
                    </p>
                    {admitted > 0 && (
                      <p className="cr-tix-prev">
                        {people(admitted)} already in · {when}
                      </p>
                    )}
                  </div>

                  {status === "early" ? (
                    <p className="cr-tix-early">Check-in opens {SAMPLE.opens}. Bring this page with you.</p>
                  ) : (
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
                        data-holding={holding || undefined}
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
                      <p className="cr-tix-hint">For the door staff. Press and hold.</p>
                    </>
                  )}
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
                    {people(total)} · {SAMPLE.name}
                  </p>
                  <p className="cr-tix-at">{when}</p>
                </div>
              )}
            </section>

            <div className="cr-tix-about">
              <p>Show this page at the door and the door staff will let you in. Each ticket is good for one person, once.</p>
              <p>Keep the link to yourself. Whoever shows it first gets in.</p>
              <p className="cr-tix-sample">Preview with sample tickets. Nothing is checked in.</p>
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
