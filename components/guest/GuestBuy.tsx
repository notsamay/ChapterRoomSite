"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Fold } from "@/components/pay/PayLink";

// The public ticket page for guests: joinchapterroom.com/v/<link>. An officer turns on guest sales
// for a ticket or merch voucher and shares this link, or shows it as a QR code from the app at the
// door. Anyone can buy here with a card, no account and no app. Their tickets go to the email they
// give, as a private link (/t/<token>), and open on the spot too.
//
// Three steps, like any event page: the event (when, where, tickets), checkout, and done.
//
// This is the shell: it shows sample states picked with
// ?sample=ready|checkout|done|soldout|closed|not_found and never takes a payment. On the live site
// the price, fees, what's left and whether it's still on sale all come from the server.

type Status =
  | "loading"
  | "ready"
  | "checkout"
  | "done"
  | "soldout"
  | "closed"
  | "not_found"
  | "unavailable";

type Sale = {
  org: string;
  title: string;
  short: string;
  date: string;
  time: string;
  starts: string;
  place: string;
  city: string;
  about: string;
  kind: string;
  price_cents: number;
  per_order: number;
  left: number;
};

const SAMPLE: Sale = {
  org: "Badger Design Club",
  title: "Winter Showcase",
  short: "Fri, Dec 4",
  date: "Friday, December 4",
  time: "7:00 to 10:00 PM",
  starts: "7:00 PM",
  place: "Memorial Union, Great Hall",
  city: "Madison, WI",
  about:
    "A night of student design work, live music and food. Open to everyone; bring a friend.",
  kind: "General admission",
  price_cents: 1500,
  per_order: 4,
  left: 38,
};

const money = (cents: number) =>
  `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

// The buyer pays the fees, worked out the same way the app does (Stripe's 2.9% + 30¢ and the
// platform's 3%, grossed up so the org gets the full price). Shown here only; the server charges.
const withFees = (listed: number) =>
  Math.ceil((listed * (10000 + 300) + 30 * 10000) / (10000 - 290));

function Stepper({
  qty,
  max,
  onChange,
}: {
  qty: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="cr-guest-qty" role="group" aria-label="Number of tickets">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, qty - 1))}
        disabled={qty <= 1}
        aria-label="One fewer"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="M3.5 8h9"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <output aria-live="polite">{qty}</output>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, qty + 1))}
        disabled={qty >= max}
        aria-label="One more"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="M3.5 8h9M8 3.5v9"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

// When and where, as two plain lines with a small icon in front.
export function EventFacts({
  sale,
}: {
  sale: Pick<Sale, "date" | "time" | "place" | "city">;
}) {
  return (
    <ul className="cr-ev-facts">
      <li>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <rect
            x="3"
            y="4.5"
            width="14"
            height="12"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M3 8.5h14M7 3v3M13 3v3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <span>
          {sale.date} · {sale.time}
        </span>
      </li>
      <li>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path
            d="M10 17.5s-5.5-4.7-5.5-9.2a5.5 5.5 0 0 1 11 0c0 4.5-5.5 9.2-5.5 9.2Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle
            cx="10"
            cy="8.3"
            r="2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
        <span>
          {sale.place}, {sale.city}
        </span>
      </li>
    </ul>
  );
}

export default function GuestBuy({ slug }: { slug: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [sale] = useState<Sale>(SAMPLE);
  const [qty, setQty] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const pick =
      new URLSearchParams(window.location.search).get("sample") ?? "ready";
    const known: Status[] = [
      "ready",
      "checkout",
      "done",
      "soldout",
      "closed",
      "not_found",
    ];
    setStatus(known.find((s) => s === pick) ?? "unavailable");
  }, [slug]);

  const max = Math.min(sale.per_order, sale.left);
  const listed = sale.price_cents * qty;
  const total = withFees(listed);
  const sentTo = email.trim() || "jordan@example.com";

  const go = (s: Status) => {
    setStatus(s);
    window.scrollTo({ top: 0 });
  };
  const buy = (e: FormEvent) => {
    e.preventDefault();
    // Live: Turnstile check, then the server holds the tickets and returns Stripe's form; tickets are
    // only made once Stripe confirms the payment. The preview just shows what comes next.
    go("done");
  };

  const ended: Partial<Record<Status, { title: string; body: string }>> = {
    soldout: {
      title: "Sold out",
      body: `${sale.org} has sold every ticket for this one.`,
    },
    closed: {
      title: "Sales have closed",
      body: `Ask ${sale.org} if they’re selling any at the door.`,
    },
  };
  const lost: Partial<Record<Status, { title: string; body: string }>> = {
    not_found: {
      title: "We can’t find that link",
      body: "Check that you opened the whole link, or ask the organizers for a new one.",
    },
    unavailable: {
      title: "We couldn’t open this just now",
      body: "Nothing was charged. Try again in a minute.",
    },
  };

  const legal = (
    <div className="cr-pay-fine">
      <nav aria-label="Legal and help">
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/support">Help</a>
      </nav>
    </div>
  );

  const header = (
    <header className="cr-pay-top">
      <a className="cr-pay-logo" href="/" aria-label="Chapter Room">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/kit/lockup-on-emerald.png"
          alt="Chapter Room"
          width={480}
          height={74}
        />
      </a>
    </header>
  );

  // ── The event: its name on the green; when, where and the tickets in the white box. ──
  if (status === "ready" || status === "soldout" || status === "closed") {
    const end = ended[status];
    return (
      <div className="cr-site cr-pay cr-guest">
        {header}
        <main className="cr-pay-in" data-state="ready">
          <div className="cr-pay-head" data-on="">
            <p className="cr-pay-org">{sale.org}</p>
            <h1 className="cr-pay-title">
              <span>{sale.title}</span> <span>{sale.short}</span>
            </h1>
          </div>

          <section className="cr-box cr-pay-split" aria-label="Tickets">
            <div className="cr-pay-sum">
              <EventFacts sale={sale} />
              <p className="cr-ev-about">{sale.about}</p>
            </div>
            <div className="cr-pay-card">
              {end ? (
                <div className="cr-pay-state">
                  <h2>{end.title}</h2>
                  <p>{end.body}</p>
                </div>
              ) : (
                <>
                  <div className="cr-ev-type">
                    <span>
                      <b>{sale.kind}</b>
                      <small>
                        {money(sale.price_cents)}
                        {sale.left <= 50 ? ` · ${sale.left} left` : ""}
                      </small>
                    </span>
                    <Stepper qty={qty} max={max} onChange={setQty} />
                  </div>
                  <button
                    type="button"
                    className="cr-pay-btn"
                    onClick={() => go("checkout")}
                  >
                    Get {qty > 1 ? `${qty} tickets` : "ticket"} · {money(total)}
                  </button>
                  <p className="cr-ev-note">
                    Includes {money(total - listed)} in fees. Up to{" "}
                    {sale.per_order} per order.
                  </p>
                </>
              )}
              {legal}
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ── Checkout: what you're buying on the green, your details and the card in the white card. ──
  if (status === "checkout") {
    return (
      <div className="cr-site cr-pay cr-guest">
        {header}
        <main className="cr-pay-in" data-state="ready">
          <div className="cr-pay-head" data-on="">
            <button
              type="button"
              className="cr-guest-back"
              onClick={() => go("ready")}
            >
              <svg
                viewBox="0 0 16 16"
                width="14"
                height="14"
                aria-hidden="true"
              >
                <path
                  d="M10 3.5 5.5 8l4.5 4.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {sale.title}
            </button>
            <h1 className="cr-pay-title">
              <span>Checkout</span> <span>{sale.title}</span>
            </h1>
          </div>
          <form
            className="cr-pay-form cr-box cr-pay-split"
            data-fold=""
            data-open={open || undefined}
            onSubmit={buy}
          >
            <Fold
              label={`${sale.title} · ${qty > 1 ? `${qty} tickets` : "1 ticket"}`}
              amount={money(total)}
              open={open}
              onToggle={() => setOpen((o) => !o)}
            />
            <div className="cr-pay-sum">
              <dl className="cr-pay-lines">
                <div>
                  <dt>
                    {sale.kind} × {qty}
                  </dt>
                  <dd>{money(listed)}</dd>
                </div>
                <div>
                  <dt>Processing fees</dt>
                  <dd>{money(total - listed)}</dd>
                </div>
                <div className="cr-pay-total">
                  <dt>Total</dt>
                  <dd>{money(total)}</dd>
                </div>
              </dl>
            </div>

            <div className="cr-pay-card">
              <label className="cr-pay-email cr-guest-field">
                <span>Name</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="First and last"
                  autoComplete="name"
                  required
                  maxLength={80}
                />
              </label>
              <label className="cr-pay-email cr-guest-field">
                <span>Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Your tickets go here"
                  autoComplete="email"
                  inputMode="email"
                  required
                  maxLength={254}
                />
              </label>
              <div
                className="cr-pay-stripe cr-pay-mock"
                data-ready=""
                aria-hidden="true"
              >
                <span className="cr-pay-mock-label">Card number</span>
                <span className="cr-pay-mock-field">1234 1234 1234 1234</span>
                <div className="cr-pay-mock-row">
                  <span>
                    <span className="cr-pay-mock-label">Expiration</span>
                    <span className="cr-pay-mock-field">MM / YY</span>
                  </span>
                  <span>
                    <span className="cr-pay-mock-label">CVC</span>
                    <span className="cr-pay-mock-field">CVC</span>
                  </span>
                </div>
              </div>
              <button type="submit" className="cr-pay-btn">
                Pay {money(total)}
              </button>
              <div className="cr-pay-fine">
                <p>
                  <svg
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                    aria-hidden="true"
                  >
                    <path
                      d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <rect
                      x="3"
                      y="7"
                      width="10"
                      height="7.5"
                      rx="2"
                      fill="currentColor"
                    />
                  </svg>
                  Preview · Stripe’s card form loads here on the live site
                </p>
              </div>
            </div>
          </form>
        </main>
      </div>
    );
  }

  // ── Done, or a link that doesn't work. ──
  const miss = lost[status];
  return (
    <div className="cr-site cr-pay cr-guest">
      {header}
      <main className="cr-pay-in" data-state="other">
        <div
          className="cr-pay-head"
          data-on={status === "done" ? "" : undefined}
        >
          {status === "done" && (
            <>
              <p className="cr-pay-org">{sale.org}</p>
              <h1 className="cr-pay-title">
                <span>You’re in</span> <span>{sale.title}</span>
              </h1>
            </>
          )}
        </div>
        <section
          className="cr-pay-sheet cr-box"
          aria-live="polite"
          data-state={status}
        >
          {status === "loading" && (
            <div className="cr-pay-skel" aria-label="Loading">
              <i />
              <i />
              <i />
            </div>
          )}
          {status === "done" && (
            <div className="cr-pay-state">
              <h2>Your {qty > 1 ? "tickets are" : "ticket is"} ready</h2>
              <p>
                We emailed {qty > 1 ? "them" : "it"} to {sentTo}. At the door,
                open {qty > 1 ? "them" : "it"} and hold your phone out.
              </p>
              <EventFacts sale={sale} />
              <dl className="cr-pay-lines cr-pay-receipt">
                <div>
                  <dt>
                    {sale.kind} × {qty}
                  </dt>
                  <dd>{money(listed)}</dd>
                </div>
                <div>
                  <dt>Processing fees</dt>
                  <dd>{money(total - listed)}</dd>
                </div>
                <div className="cr-pay-total">
                  <dt>Total paid</dt>
                  <dd>{money(total)}</dd>
                </div>
              </dl>
              <a className="cr-pay-btn cr-pay-go" href="/t/sample">
                Open your tickets
              </a>
            </div>
          )}
          {miss && (
            <div className="cr-pay-state">
              <h2>{miss.title}</h2>
              <p>{miss.body}</p>
            </div>
          )}
          {status !== "loading" && legal}
        </section>
      </main>
    </div>
  );
}
