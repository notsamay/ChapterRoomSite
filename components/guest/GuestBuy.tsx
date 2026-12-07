"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Fold, loadStripeJs, stripeLook } from "@/components/pay/PayLink";

// The public ticket page for guests: joinchapterroom.com/v/<link>. An officer turns on guest sales
// for a ticket voucher and shares this link, or shows it as a QR code from the app at the door.
// Anyone can buy here with a card, no account and no app. Their tickets open on the spot as a
// private link (/t/<token>), and the same link is emailed to them.
//
// Three steps, like any event page: the event (when, where, tickets), checkout, and done.
//
// Live, everything comes from the guest-sales function: what's on sale, what it costs with fees,
// what's left, and the payment itself. The page does no money maths and holds no secret. With no
// Supabase settings (local preview, tests) it shows sample states picked with
// ?sample=ready|checkout|done|soldout|closed|not_found and never takes a payment.

const FN_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/guest-sales`
  : "";
const API_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

// One call to the guest-sales function. Shared with the ticket page.
export const guestLive = FN_URL !== "";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function guestApi(body: Record<string, unknown>): Promise<any> {
  const res = await fetch(FN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(API_KEY ? { apikey: API_KEY } : {}),
    },
    body: JSON.stringify(body),
  });
  return res.json();
}

// "Friday, December 4 · 7:00 PM", in the visitor's own time zone (they're going in person).
export function eventWhen(starts?: string | null, ends?: string | null) {
  if (!starts) return { when: "", short: "" };
  const s = new Date(starts);
  if (Number.isNaN(s.getTime())) return { when: "", short: "" };
  const clock = (d: Date) =>
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const e = ends ? new Date(ends) : null;
  const sameDay =
    e && e > s && e.toDateString() === s.toDateString() ? e : null;
  return {
    when: `${s.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} · ${clock(s)}${sameDay ? ` to ${clock(sameDay)}` : ""}`,
    short: s.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
  };
}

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
  when: string;
  where: string;
  about: string;
  kind: string;
  option_label: string;
  options: string[];
  price_cents: number;
  per_order: number;
  // How many are left, or null when the org set no limit.
  left: number | null;
  // totals[n-1] is what n tickets cost with fees.
  totals: number[];
  // Whether the tickets link is emailed as well as shown.
  emails: boolean;
  key: string;
};

// The buyer pays the fees, worked out the same way the app does (Stripe's 2.9% + 30¢ and the
// platform's 3%, grossed up so the org gets the full price). Used for the sample only: live, the
// totals come from the server.
const withFees = (listed: number) =>
  Math.ceil((listed * (10000 + 300) + 30 * 10000) / (10000 - 290));

const SAMPLE: Sale = {
  org: "Badger Design Club",
  title: "Winter Showcase",
  short: "Fri, Dec 4",
  when: "Friday, December 4 · 7:00 to 10:00 PM",
  where: "Memorial Union, Great Hall, Madison, WI",
  about:
    "A night of student design work, live music and food. Open to everyone; bring a friend.",
  kind: "General admission",
  option_label: "",
  options: [],
  price_cents: 1500,
  per_order: 4,
  left: 38,
  totals: [1, 2, 3, 4].map((n) => withFees(1500 * n)),
  emails: true,
  key: "",
};
const EMPTY: Sale = {
  ...SAMPLE,
  org: "",
  title: "",
  short: "",
  when: "",
  where: "",
  about: "",
  kind: "Ticket",
  totals: [],
  left: null,
  per_order: 1,
  price_cents: 0,
};

// What the server said about a sale, as the page shows it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toSale(d: any): Sale {
  const { when, short } = eventWhen(d.starts_at, d.ends_at);
  return {
    org: d.org ?? "",
    title: d.title ?? "",
    short,
    when,
    where: (d.location ?? "").trim(),
    about: (d.about ?? "").trim(),
    kind: "Ticket",
    option_label: d.option_label ?? "",
    options: Array.isArray(d.options) ? d.options : [],
    price_cents: d.price_cents ?? 0,
    per_order: d.per_order ?? 1,
    left: typeof d.left === "number" ? d.left : null,
    totals: Array.isArray(d.totals_cents) ? d.totals_cents : [],
    emails: d.emails === true,
    key: d.publishable_key ?? "",
  };
}

const money = (cents: number) =>
  `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StripeJs = any;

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

// When and where, as plain lines with a small icon in front. A voucher with no place shows the date only.
export function EventFacts({
  sale,
}: {
  sale: { when: string; where: string };
}) {
  if (!sale.when && !sale.where) return null;
  return (
    <ul className="cr-ev-facts">
      {sale.when && (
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
          <span>{sale.when}</span>
        </li>
      )}
      {sale.where && (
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
          <span>{sale.where}</span>
        </li>
      )}
    </ul>
  );
}

export default function GuestBuy({ slug }: { slug: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [sale, setSale] = useState<Sale>(guestLive ? EMPTY : SAMPLE);
  const [qty, setQty] = useState(1);
  const [option, setOption] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  // What was bought, once it's paid: the tickets link and the amounts for the receipt.
  const [paid, setPaid] = useState<{
    token: string;
    listed: number;
    total: number;
  } | null>(null);
  const mount = useRef<HTMLDivElement | null>(null);
  const stripe = useRef<StripeJs>(null);
  const elements = useRef<StripeJs>(null);
  // The checkout this browser has open, so paying again after a declined card reuses it instead
  // of holding a second set of seats.
  const order = useRef<{
    for: string;
    token: string;
    secret: string;
    listed: number;
    total: number;
  } | null>(null);
  const submitting = useRef(false);

  // Asks the server what's on sale. Returns the status it gave.
  const load = async (): Promise<Status> => {
    try {
      const d = await guestApi({ action: "open", slug });
      const known: Status[] = ["ready", "soldout", "closed", "not_found"];
      const next = known.find((s) => s === d?.status) ?? "unavailable";
      if (d?.title) setSale(toSale(d));
      setStatus(next);
      return next;
    } catch {
      setStatus("unavailable");
      return "unavailable";
    }
  };

  useEffect(() => {
    if (guestLive) {
      void load();
      return;
    }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const max = Math.max(
    1,
    Math.min(sale.per_order, sale.left ?? sale.per_order),
  );
  const count = Math.min(qty, max);
  const listed = paid ? paid.listed : sale.price_cents * count;
  const total = paid ? paid.total : (sale.totals[count - 1] ?? listed);
  const sentTo = email.trim() || "jordan@example.com";
  const what = option || sale.kind;
  const needsOption = sale.options.length > 0 && !option;

  // Stripe's card form, once checkout is on screen. No payment exists yet: the form is set up for
  // the amount, and the payment is made on the server only when Pay is pressed.
  useEffect(() => {
    if (!guestLive || status !== "checkout" || !sale.key || !mount.current)
      return;
    let live = true;
    setCardReady(false);
    loadStripeJs()
      .then(() => {
        if (!live || !mount.current) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stripe.current = (window as any).Stripe(sale.key);
        elements.current = stripe.current.elements({
          mode: "payment",
          amount: total,
          currency: "usd",
          paymentMethodTypes: ["card"],
          ...stripeLook,
        });
        const card = elements.current.create("payment", {
          fields: { billingDetails: { name: "never", email: "never" } },
        });
        card.on("ready", () => live && setCardReady(true));
        card.mount(mount.current);
      })
      .catch(
        () =>
          live &&
          setError(
            "We couldn’t load the payment form. Check your connection and reload.",
          ),
      );
    return () => {
      live = false;
      elements.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, sale.key, total]);

  const go = (s: Status) => {
    setError(null);
    setStatus(s);
    window.scrollTo({ top: 0 });
  };

  const buy = async (e: FormEvent) => {
    e.preventDefault();
    if (!guestLive) {
      // The preview just shows what comes next.
      go("done");
      return;
    }
    // A ref, not the `paying` state: two submits in the same frame (Enter and a click) both see
    // the state as false and would start two payments.
    if (!stripe.current || !elements.current || submitting.current) return;
    submitting.current = true;
    setPaying(true);
    setError(null);
    const fail = (message: string) => {
      setError(message);
      setPaying(false);
      submitting.current = false;
    };
    try {
      // Stripe checks the card fields first, so nothing is held for a form that isn't filled in.
      const { error: formError } = await elements.current.submit();
      if (formError)
        return fail(formError.message ?? "Check your card details.");

      const who = `${count}|${option}|${name.trim()}|${email.trim().toLowerCase()}`;
      if (!order.current || order.current.for !== who) {
        const replaced = order.current?.token ?? null;
        const d = await guestApi({
          action: "checkout",
          slug,
          quantity: count,
          name: name.trim(),
          email: email.trim(),
          ...(option ? { option } : {}),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(order.current ? { replace: order.current.token } : {}),
        });
        order.current = null;
        if (!d?.client_secret || !d?.token) {
          const code = d?.error ?? "";
          if (
            replaced &&
            (code === "already_paid" || code === "still_processing")
          ) {
            // The earlier checkout went through after all (the answer from Stripe was lost), or
            // is still settling. Nothing new was made: go to the tickets already bought.
            window.location.assign(`/t/${replaced}`);
            return;
          }
          if (code === "sold_out" || code === "too_many" || code === "closed") {
            // Someone got there first, or sales just closed: show what's true now.
            setPaying(false);
            submitting.current = false;
            const now = await load();
            if (now === "ready")
              setNotice("There aren’t that many left any more. Pick again.");
            window.scrollTo({ top: 0 });
            return;
          }
          return fail(
            code === "slow_down"
              ? "You have a few unfinished checkouts for this. Wait a few minutes, then try again."
              : code === "name_required" || code === "email_required"
                ? "Check your name and email, then try again."
                : "We couldn’t start the payment. Nothing was charged. Try again.",
          );
        }
        order.current = {
          for: who,
          token: d.token,
          secret: d.client_secret,
          listed: d.listed_cents,
          total: d.amount_cents,
        };
        // The server's total is the one that's charged; keep the card form in step with it.
        if (d.amount_cents !== total)
          elements.current.update({ amount: d.amount_cents });
      }

      const { error: payError, paymentIntent } = await stripe.current.confirmPayment({
        elements: elements.current,
        clientSecret: order.current.secret,
        // Cards finish right here. If the bank sends the buyer away to approve it, they come back
        // to their tickets.
        redirect: "if_required",
        confirmParams: {
          return_url: `${window.location.origin}/t/${order.current.token}`,
          payment_method_data: {
            billing_details: { name: name.trim(), email: email.trim() },
          },
        },
      });
      if (payError)
        return fail(
          payError.message ??
            "That didn’t go through. Try again or use another card.",
        );
      // Only a payment Stripe calls succeeded gets "Total paid". Anything else (still processing)
      // goes to the tickets page, which shows what the server knows and waits for it.
      if (paymentIntent?.status !== "succeeded") {
        window.location.assign(`/t/${order.current.token}`);
        return;
      }
      // Settle it and send the tickets email now, from here, instead of waiting for Stripe's
      // webhook: one more independent path to the email, which is the guest's only copy of the
      // link once this page is closed. The server sends it at most once whoever asks first.
      void guestApi({ action: "tickets", token: order.current.token, fresh: true }).catch(() => {});
      setPaid({
        token: order.current.token,
        listed: order.current.listed,
        total: order.current.total,
      });
      setPaying(false);
      submitting.current = false;
      go("done");
    } catch {
      fail(
        "We couldn’t reach the payment service. Nothing new was charged. Try again.",
      );
    }
  };

  const ended: Partial<Record<Status, { title: string; body: string }>> = {
    soldout: {
      title: "Sold out",
      body: `${sale.org || "The organizers"} sold every ticket for this one.`,
    },
    closed: {
      title: "Sales have closed",
      body: `Ask ${sale.org || "the organizers"} if they’re selling any at the door.`,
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
          src="/kit/lockup-on-ivory.png"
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
              {sale.about && <p className="cr-ev-about">{sale.about}</p>}
            </div>
            <div className="cr-pay-card">
              {end ? (
                <div className="cr-pay-state">
                  <h2>{end.title}</h2>
                  <p>{end.body}</p>
                </div>
              ) : (
                <>
                  {sale.options.length > 0 && (
                    <div
                      className="cr-guest-opts"
                      role="radiogroup"
                      aria-label={sale.option_label || "Choose one"}
                    >
                      {sale.options.map((o) => (
                        <button
                          key={o}
                          type="button"
                          role="radio"
                          aria-checked={option === o}
                          data-on={option === o || undefined}
                          onClick={() => setOption(o)}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="cr-ev-type">
                    <span>
                      <b>{what}</b>
                      <small>
                        {money(sale.price_cents)}
                        {sale.left !== null && sale.left <= 50
                          ? ` · ${sale.left} left`
                          : ""}
                      </small>
                    </span>
                    <Stepper
                      qty={count}
                      max={max}
                      onChange={(n) => {
                        setNotice(null);
                        setQty(n);
                      }}
                    />
                  </div>
                  {notice && (
                    <p className="cr-pay-error" role="status">
                      {notice}
                    </p>
                  )}
                  <button
                    type="button"
                    className="cr-pay-btn"
                    disabled={needsOption}
                    onClick={() => {
                      setNotice(null);
                      go("checkout");
                    }}
                  >
                    Get {count > 1 ? `${count} tickets` : "ticket"} ·{" "}
                    {money(total)}
                  </button>
                  <p className="cr-ev-note">
                    {needsOption
                      ? `Pick ${sale.option_label ? `a ${sale.option_label.toLowerCase()}` : "one"} first. `
                      : ""}
                    Includes {money(total - listed)} in fees.
                    {sale.per_order > 1
                      ? ` Up to ${sale.per_order} per order.`
                      : ""}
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
              label={`${sale.title} · ${count > 1 ? `${count} tickets` : "1 ticket"}`}
              amount={money(total)}
              open={open}
              onToggle={() => setOpen((o) => !o)}
            />
            <div className="cr-pay-sum">
              <dl className="cr-pay-lines">
                <div>
                  <dt>
                    {what} × {count}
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
              {guestLive ? (
                <div
                  className="cr-pay-stripe"
                  ref={mount}
                  data-ready={cardReady || undefined}
                />
              ) : (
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
              )}
              {error && (
                <p className="cr-pay-error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="cr-pay-btn"
                disabled={guestLive && (!cardReady || paying)}
                data-busy={paying || undefined}
              >
                {paying ? "Paying…" : `Pay ${money(total)}`}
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
                  {guestLive
                    ? "Secured by Stripe"
                    : "Preview · Stripe’s card form loads here on the live site"}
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
              <h2>Your {count > 1 ? "tickets are" : "ticket is"} ready</h2>
              <p>
                {sale.emails
                  ? `We emailed ${count > 1 ? "them" : "it"} to ${sentTo}.`
                  : `Open ${count > 1 ? "them" : "it"} now and keep that page: it’s your way in.`}{" "}
                At the door, open {count > 1 ? "them" : "it"} and hold your
                phone out.
              </p>
              <EventFacts sale={sale} />
              <dl className="cr-pay-lines cr-pay-receipt">
                <div>
                  <dt>
                    {what} × {count}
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
              <a
                className="cr-pay-btn cr-pay-go"
                href={`/t/${paid?.token ?? "sample"}`}
              >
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
