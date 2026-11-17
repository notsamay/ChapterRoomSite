"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

// The public pay page. It asks the app's `pay-link` function what this token pays, shows it, and
// takes the card with Stripe's own Payment Element, so card details go straight to Stripe and never
// touch this site. The amount, the fees and whether it can still be paid are all decided by the
// server, the same way they are in the app.
//
// With no Supabase settings (local builds and the end-to-end tests) there is no server to ask, so
// the page shows sample states picked with ?sample=ready|two|paid|closed|expired, never a real payment.

const FN_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/pay-link`
  : null;
const API_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

type Status =
  | "loading"
  | "ready"
  | "done"
  | "paid"
  | "processing"
  | "closed"
  | "busy"
  | "expired"
  | "cancelled"
  | "not_found"
  | "unavailable";

type Info = {
  status: Status;
  title?: string;
  org?: string;
  member?: string;
  detail?: string | null;
  quantity?: number;
  listed_cents?: number;
  amount_cents?: number;
  client_secret?: string;
  publishable_key?: string;
};

const SAMPLE: Info = {
  status: "ready",
  title: "Spring Retreat",
  org: "Badger Design Club",
  member: "Jordan B.",
  detail: "Payment 2 of 3",
  listed_cents: 6000,
  amount_cents: 6396,
};

// Two of a voucher that allows several, with a size picked.
const SAMPLE_TWO: Info = {
  status: "ready",
  title: "Club Hoodie",
  org: "Badger Design Club",
  member: "Jordan B.",
  detail: "L",
  quantity: 2,
  listed_cents: 9000,
  amount_cents: 9578,
};

const money = (cents: number) =>
  `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

// Stripe.js, loaded from Stripe (their rule: never self-hosted) the first time a payment is shown.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StripeJs = any;
let stripeScript: Promise<void> | null = null;
function loadStripeJs(): Promise<void> {
  if (!stripeScript) {
    stripeScript = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://js.stripe.com/v3/";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        stripeScript = null;
        reject(new Error("stripe.js failed to load"));
      };
      document.head.appendChild(s);
    });
  }
  return stripeScript;
}

// On a phone the order folds into one row with the total, as checkouts do; tapping it opens the
// details. On a computer the row is hidden and the details sit on the left.
export function Fold({
  label,
  amount,
  open,
  onToggle,
}: {
  label: string;
  amount: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="cr-fold"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span>{label}</span>
      <span>
        {amount}
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path
            d="M3.5 6l4.5 4.5L12.5 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </button>
  );
}

export default function PayLink({ token }: { token: string }) {
  const [info, setInfo] = useState<Info>({ status: "loading" });
  const [email, setEmail] = useState("");
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardReady, setCardReady] = useState(false);
  const [open, setOpen] = useState(false);
  const mount = useRef<HTMLDivElement>(null);
  const stripe = useRef<StripeJs>(null);
  const elements = useRef<StripeJs>(null);

  // Ask the server what this link pays.
  useEffect(() => {
    let live = true;
    if (!FN_URL) {
      const pick = new URLSearchParams(window.location.search).get("sample");
      const status = (
        ["ready", "paid", "closed", "expired", "done"] as Status[]
      ).find((s) => s === pick);
      if (pick === "two") setInfo(SAMPLE_TWO);
      else setInfo(status ? { ...SAMPLE, status } : { status: "unavailable" });
      return;
    }
    fetch(FN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(API_KEY ? { apikey: API_KEY } : {}),
      },
      body: JSON.stringify({ action: "open", token }),
    })
      .then((r) => r.json())
      .then(
        (d: Info) =>
          live &&
          setInfo(
            d && typeof d.status === "string" ? d : { status: "unavailable" },
          ),
      )
      .catch(() => live && setInfo({ status: "unavailable" }));
    return () => {
      live = false;
    };
  }, [token]);

  // Put Stripe's card form on the page once there is something to pay.
  useEffect(() => {
    if (
      info.status !== "ready" ||
      !info.client_secret ||
      !info.publishable_key ||
      !mount.current
    )
      return;
    let live = true;
    loadStripeJs()
      .then(() => {
        if (!live || !mount.current) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        stripe.current = (window as any).Stripe(info.publishable_key);
        elements.current = stripe.current.elements({
          clientSecret: info.client_secret,
          // Stripe's form in the site's clothes: Commissioner, deep green, the site's field shape.
          fonts: [
            {
              cssSrc:
                "https://fonts.googleapis.com/css2?family=Commissioner:wght@400;500;600&display=swap",
            },
          ],
          appearance: {
            theme: "stripe",
            variables: {
              colorPrimary: "#123a2e",
              colorText: "#123a2e",
              colorTextSecondary: "#273043",
              colorDanger: "#e0736b",
              colorBackground: "#ffffff",
              borderRadius: "12px",
              fontFamily: "Commissioner, -apple-system, system-ui, sans-serif",
              fontSizeBase: "16px",
              spacingUnit: "4px",
            },
            rules: {
              ".Input": {
                border: "1px solid rgba(18, 58, 46, 0.18)",
                boxShadow: "none",
                padding: "13px 14px",
              },
              ".Input:focus": {
                border: "1px solid #4e7a54",
                boxShadow: "0 0 0 3px rgba(78, 122, 84, 0.18)",
              },
              ".Label": {
                fontWeight: "600",
                fontSize: "14px",
                color: "#273043",
              },
              ".Tab": {
                border: "1px solid rgba(18, 58, 46, 0.18)",
                boxShadow: "none",
              },
              ".Tab--selected": {
                borderColor: "#123a2e",
                boxShadow: "0 0 0 1px #123a2e",
              },
            },
          },
        });
        const card = elements.current.create("payment");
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
    };
  }, [info.status, info.client_secret, info.publishable_key]);

  const pay = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe.current || !elements.current || paying) return;
    setPaying(true);
    setError(null);
    const { error: err, paymentIntent } = await stripe.current.confirmPayment({
      elements: elements.current,
      // Cards finish right here. A method that has to leave the page comes back to this same link,
      // which then reads as paid.
      redirect: "if_required",
      confirmParams: {
        return_url: window.location.href,
        ...(email.trim() ? { receipt_email: email.trim() } : {}),
      },
    });
    setPaying(false);
    if (err) {
      setError(
        err.message ?? "That didn’t go through. Try again or use another card.",
      );
      return;
    }
    if (paymentIntent?.status === "processing")
      setInfo((i) => ({ ...i, status: "processing" }));
    else setInfo((i) => ({ ...i, status: "done" }));
  };

  const who = info.member || "the member";
  const what = info.title || "this";
  const fee = (info.amount_cents ?? 0) - (info.listed_cents ?? 0);
  const qty = info.quantity ?? 1;
  const sample = !FN_URL;

  // Every state that isn't the form: a short title, a line of what to do next, and whether it's good news.
  const note: Partial<
    Record<Status, { title: string; body: string; good?: boolean }>
  > = {
    done: {
      title: "Payment received",
      body: `${who}’s ${what} is paid${email.trim() ? ". Your receipt is on its way" : ""}. They’ll see it in the app.`,
      good: true,
    },
    paid: {
      title: "Already paid",
      body: `${who}’s ${what} is settled. There’s nothing more to do.`,
      good: true,
    },
    processing: {
      title: "Payment processing",
      body: `Bank payments take a few business days. ${who} will see it in the app once it clears.`,
    },
    closed: {
      title: "This can’t be paid any more",
      body: `The deadline has passed or it was taken down. Ask ${who} to check the app.`,
    },
    busy: {
      title: "A payment is already under way",
      body: "If that isn’t you, try this link again in a few minutes.",
    },
    expired: {
      title: "This link has expired",
      body: "Ask whoever sent it to share a new one from the app.",
    },
    cancelled: {
      title: "This link no longer works",
      body: "Ask whoever sent it to share a new one from the app.",
    },
    not_found: {
      title: "We can’t find that link",
      body: "Check that you opened the whole link, or ask for a new one.",
    },
    unavailable: {
      title: "We couldn’t open this just now",
      body: "Nothing was charged. Try again in a minute.",
    },
  };
  const shown = note[info.status];

  const fine = (
    <div className="cr-pay-fine">
      <p>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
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
        {sample
          ? "Preview · Stripe’s card form loads here on the live site"
          : "Secured by Stripe"}
      </p>
      <nav aria-label="Legal and help">
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/support">Help</a>
      </nav>
    </div>
  );

  return (
    <div className="cr-site cr-pay">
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

      <main className="cr-pay-in" data-state={info.status}>
        {/* Who it's for, on the green; everything else in the one white box under it. */}
        <div className="cr-pay-head" data-on={info.member ? "" : undefined}>
          {info.org && <p className="cr-pay-org">{info.org}</p>}
          {info.member && (
            <h1 className="cr-pay-title">
              <span>Pay for</span> <span>{who}</span>
            </h1>
          )}
        </div>

        {info.status === "ready" ? (
          // Something to pay: what it covers, the order and the card form. On a phone all three sit in
          // the white box; on a computer the first two move to the left and the box holds the form.
          <form
            className="cr-pay-form cr-box cr-pay-split"
            data-fold=""
            data-open={open || undefined}
            onSubmit={pay}
            aria-live="polite"
          >
            <Fold
              label={qty > 1 ? `${qty} × ${what}` : what}
              amount={money(info.amount_cents ?? 0)}
              open={open}
              onToggle={() => setOpen((o) => !o)}
            />
            <p className="cr-pay-lead">
              {who} asked you to cover their{" "}
              {qty > 1 ? `${qty} × ${what}` : what}. It goes straight to{" "}
              {info.org || "their org"}, and they’ll see it paid in the app.
            </p>
            <div className="cr-pay-sum">
              <div className="cr-pay-item">
                <div>
                  <h2>{what}</h2>
                  {(info.detail || qty > 1) && (
                    <p>
                      {[
                        qty > 1
                          ? `${qty} × ${money(Math.round((info.listed_cents ?? 0) / qty))}`
                          : null,
                        info.detail,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                <span>{money(info.listed_cents ?? 0)}</span>
              </div>
              <dl className="cr-pay-lines">
                <div>
                  <dt>Processing fees</dt>
                  <dd>{money(fee)}</dd>
                </div>
                <div className="cr-pay-total">
                  <dt>Total</dt>
                  <dd>{money(info.amount_cents ?? 0)}</dd>
                </div>
              </dl>
            </div>

            <div className="cr-pay-card">
              {info.client_secret ? (
                <div
                  ref={mount}
                  className="cr-pay-stripe"
                  data-ready={cardReady || undefined}
                />
              ) : (
                // Local builds and the tests: the shape of Stripe's form, inert, so the page reads the
                // way it will live. Never a real field.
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

              <label className="cr-pay-email">
                <span>Email for a receipt</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Optional"
                  autoComplete="email"
                  inputMode="email"
                />
              </label>
              {error && (
                <p className="cr-pay-error" role="alert">
                  {error}
                </p>
              )}
              {/* In the preview the button shows as it will live, but is only a button, not a submit. */}
              <button
                type={sample ? "button" : "submit"}
                className="cr-pay-btn"
                disabled={!sample && (!cardReady || paying)}
                data-busy={paying || undefined}
              >
                {paying ? "Paying…" : `Pay ${money(info.amount_cents ?? 0)}`}
              </button>
              {fine}
            </div>
          </form>
        ) : (
          // Loading, or a finished or blocked link: one white card.
          <section
            className="cr-pay-sheet cr-box"
            aria-live="polite"
            data-state={info.status}
          >
            {info.status === "loading" && (
              <div className="cr-pay-skel" aria-label="Loading">
                <i />
                <i />
                <i />
              </div>
            )}
            {shown && (
              <div className="cr-pay-state" data-good={shown.good || undefined}>
                <h2>{shown.title}</h2>
                <p>{shown.body}</p>
                {/* Paid: what it covered, as a receipt, so the card reads as done rather than empty. */}
                {shown.good && (info.amount_cents ?? 0) > 0 && (
                  <dl className="cr-pay-lines cr-pay-receipt">
                    <div>
                      <dt>{qty > 1 ? `${qty} × ${what}` : what}</dt>
                      <dd>{money(info.listed_cents ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>Processing fees</dt>
                      <dd>{money(fee)}</dd>
                    </div>
                    <div className="cr-pay-total">
                      <dt>Total paid</dt>
                      <dd>{money(info.amount_cents ?? 0)}</dd>
                    </div>
                  </dl>
                )}
                {shown.good && (
                  <a className="cr-pay-btn cr-pay-go" href="/">
                    What’s Chapter Room?
                  </a>
                )}
              </div>
            )}
            {fine}
          </section>
        )}
      </main>
    </div>
  );
}
