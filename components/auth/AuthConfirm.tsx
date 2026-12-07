"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { linkClient } from "@/lib/supabase";
import { authMessage, isExpiredLink } from "@/lib/auth-copy";

// Where every Chapter Room account email lands: joinchapterroom.com/auth/confirm.
//
//   ?token_hash=…&type=email|signup   confirm a new account
//   ?token_hash=…&type=recovery       set a new password
//   ?token_hash=…&type=email_change   confirm a new address
//
// The links come from the Supabase Auth email templates (supabase/templates in the app repo).
//
// Nothing is used up until the person presses the button. Campus mail (UW–Madison’s Microsoft 365,
// for one) opens every link in a new message to scan it, seconds after it arrives. A link that
// confirmed on opening was spent by the scanner, and the person’s own tap then failed as expired.
// The button is what makes these links survive that.
//
// It works on any device: the token in the link is checked by Supabase directly, so there is no
// “open it on the phone you signed up on”. On a phone, “Open Chapter Room” then goes back to the
// app, whose Check your email screen signs in by itself once the account is confirmed. Nothing
// secret goes into that app link.
//
// Older links (sent before the templates changed) arrive as #access_token=… or #error=… after
// Supabase has already checked them; those are handled too, and the tokens are wiped from the
// address bar. With no Supabase settings (local preview, tests) the page shows sample states picked
// with ?sample=confirm|confirmed|reset|reset_done|expired|reset_expired|sent.

const APP_LINK = "chapterroom://auth-callback";
const CONFIRM_TYPES = ["signup", "email", "invite", "magiclink", "email_change"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Kind = "confirm" | "recovery" | "email_change";
type Step = "loading" | "ready" | "confirmed" | "other_address" | "form" | "reset_done" | "expired" | "sent";

type Link = { tokenHash: string; type: string; error: string | null; accessToken: string | null; refreshToken: string | null };

function readLink(): Link {
  const q = new URLSearchParams(window.location.search);
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  return {
    tokenHash: q.get("token_hash") ?? "",
    type: q.get("type") ?? h.get("type") ?? "",
    error: h.get("error_code") ?? h.get("error") ?? q.get("error_code") ?? q.get("error"),
    accessToken: h.get("access_token"),
    refreshToken: h.get("refresh_token"),
  };
}

const kindOf = (type: string): Kind => (type === "recovery" ? "recovery" : type === "email_change" ? "email_change" : "confirm");

const SAMPLES: Record<string, { kind: Kind; step: Step }> = {
  confirm: { kind: "confirm", step: "ready" },
  confirmed: { kind: "confirm", step: "confirmed" },
  reset: { kind: "recovery", step: "form" },
  reset_done: { kind: "recovery", step: "reset_done" },
  expired: { kind: "confirm", step: "expired" },
  reset_expired: { kind: "recovery", step: "expired" },
  sent: { kind: "confirm", step: "sent" },
};

export default function AuthConfirm() {
  const sb = linkClient();
  const [kind, setKind] = useState<Kind>("confirm");
  const [step, setStep] = useState<Step>("loading");
  const [phone, setPhone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const link = useRef<Link | null>(null);
  // A recovery link is spent once it is checked; after that the session it gave is what sets the
  // password, so a refused password (too weak, the same as before) can be tried again.
  const verified = useRef(false);

  useEffect(() => {
    setPhone(/iPhone|iPad|iPod|Android/i.test(navigator.userAgent));
    if (!sb) {
      const pick = new URLSearchParams(window.location.search).get("sample") ?? "confirm";
      const s = SAMPLES[pick] ?? SAMPLES.confirm;
      setKind(s.kind);
      setStep(s.step);
      if (s.step === "sent") setSentTo("jordan@wisc.edu");
      return;
    }
    const l = readLink();
    link.current = l;
    const k = kindOf(l.type);
    setKind(k);
    if (l.error) {
      setStep("expired");
      return;
    }
    if (l.tokenHash && (k === "recovery" || CONFIRM_TYPES.includes(l.type))) {
      setStep(k === "recovery" ? "form" : "ready");
      return;
    }
    if (l.accessToken) {
      // An older link: Supabase checked it before redirecting here. Take the tokens out of the
      // address bar (and the history) before anything else.
      window.history.replaceState(null, "", window.location.pathname);
      if (k !== "recovery") {
        setStep("confirmed");
        return;
      }
      void sb.auth.setSession({ access_token: l.accessToken, refresh_token: l.refreshToken ?? "" }).then(({ error: e }) => {
        if (e) {
          setStep("expired");
          return;
        }
        verified.current = true;
        setStep("form");
      });
      return;
    }
    setStep("expired");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirm = async () => {
    if (!sb) {
      setStep("confirmed");
      return;
    }
    const l = link.current!;
    setBusy(true);
    setError(null);
    const { data, error: e } = await sb.auth.verifyOtp({ token_hash: l.tokenHash, type: l.type as EmailOtpType });
    setBusy(false);
    if (e) {
      if (isExpiredLink(e)) setStep("expired");
      else setError(authMessage(e));
      return;
    }
    // The session this made is not needed here; end it.
    if (data.session) await sb.auth.signOut({ scope: "local" }).catch(() => {});
    // Changing an address with both addresses confirming: the first link says so and makes no
    // session.
    setStep(kind === "email_change" && !data.session ? "other_address" : "confirmed");
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setFieldError("Use at least 8 characters.");
    if (password !== again) return setFieldError("Those passwords don’t match.");
    setFieldError(null);
    if (!sb) {
      setStep("reset_done");
      return;
    }
    setBusy(true);
    if (!verified.current) {
      const { error: ve } = await sb.auth.verifyOtp({ token_hash: link.current!.tokenHash, type: "recovery" });
      if (ve) {
        setBusy(false);
        if (isExpiredLink(ve)) setStep("expired");
        else setError(authMessage(ve));
        return;
      }
      verified.current = true;
    }
    const { error: ue } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (ue) {
      setError(authMessage(ue));
      return;
    }
    await sb.auth.signOut({ scope: "local" }).catch(() => {});
    setPassword("");
    setAgain("");
    setStep("reset_done");
  };

  const sendNew = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const to = email.trim();
    if (!EMAIL_RE.test(to)) return setError("Enter the email you signed up with.");
    if (!sb) {
      setSentTo(to);
      setStep("sent");
      return;
    }
    setBusy(true);
    const back = `${window.location.origin}/auth/confirm`;
    const { error: se } =
      kind === "recovery"
        ? await sb.auth.resetPasswordForEmail(to, { redirectTo: back })
        : await sb.auth.resend({ type: "signup", email: to, options: { emailRedirectTo: back } });
    setBusy(false);
    if (se) {
      setError(authMessage(se));
      return;
    }
    setSentTo(to);
    setStep("sent");
  };

  const openApp = phone ? (
    <a className="cr-pay-btn cr-pay-go" href={APP_LINK}>
      Open Chapter Room
    </a>
  ) : null;
  const officers = (
    <p className="cr-auth-alt">
      Officer? You can also <a href="/portal">sign in to the web portal</a> on a computer.
    </p>
  );

  const titles: Record<Step, string> = {
    loading: "",
    ready: "Confirm your email",
    confirmed: kind === "email_change" ? "Your new email is confirmed" : "You’re confirmed",
    other_address: "One more step",
    form: "Set a new password",
    reset_done: "Password updated",
    expired: "This link has expired",
    sent: "Check your email",
  };

  return (
    <div className="cr-site cr-pay cr-auth">
      <header className="cr-pay-top">
        <a className="cr-pay-logo" href="/" aria-label="Chapter Room">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kit/lockup-on-ivory.png" alt="Chapter Room" width={480} height={74} />
        </a>
      </header>
      <main className="cr-pay-in" data-state={step}>
        <div className="cr-pay-head">
          {step !== "loading" && (
            <>
              <p className="cr-pay-org">Your Chapter Room account</p>
              <h1 className="cr-pay-title">
                <span>{titles[step]}</span>
              </h1>
            </>
          )}
        </div>
        <section className="cr-pay-sheet cr-box" aria-live="polite" data-state={step}>
          {step === "loading" && (
            <div className="cr-pay-skel" aria-label="Loading">
              <i />
              <i />
              <i />
            </div>
          )}

          {step === "ready" && (
            <div className="cr-pay-state">
              <p>
                {kind === "email_change"
                  ? "Tap below to confirm this is your new email."
                  : "Tap below to confirm your email. Then go back to Chapter Room and log in."}
              </p>
              {error && (
                <p className="cr-pay-error" role="alert">
                  {error}
                </p>
              )}
              <button type="button" className="cr-pay-btn" onClick={confirm} disabled={busy} data-busy={busy ? "" : undefined}>
                {busy ? "Confirming…" : "Confirm my email"}
              </button>
            </div>
          )}

          {step === "confirmed" && (
            <div className="cr-pay-state">
              <p>
                {kind === "email_change"
                  ? "Use it to log in from now on."
                  : phone
                    ? "Go back to Chapter Room. If it’s still on the Check your email screen, it signs you in by itself. If not, log in with your email and password."
                    : "Open Chapter Room on your phone and log in with your email and password."}
              </p>
              {openApp}
              {!phone && officers}
            </div>
          )}

          {step === "other_address" && (
            <div className="cr-pay-state">
              <p>We sent a link to your other address too. Open that one to finish changing your email.</p>
            </div>
          )}

          {step === "form" && (
            <form className="cr-pay-form" onSubmit={save} noValidate>
              <p className="cr-pay-lead">Choose the password you’ll log in with from now on, in the app and on the web portal.</p>
              <label className="cr-pay-email">
                <span>New password</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldError(null);
                  }}
                  placeholder="At least 8 characters"
                  required
                  minLength={8}
                />
              </label>
              <label className="cr-pay-email">
                <span>Type it again</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={again}
                  onChange={(e) => {
                    setAgain(e.target.value);
                    setFieldError(null);
                  }}
                  required
                />
              </label>
              {(fieldError || error) && (
                <p className="cr-pay-error" role="alert">
                  {fieldError ?? error}
                </p>
              )}
              <button type="submit" className="cr-pay-btn" disabled={busy} data-busy={busy ? "" : undefined}>
                {busy ? "Saving…" : "Save password"}
              </button>
            </form>
          )}

          {step === "reset_done" && (
            <div className="cr-pay-state">
              <p>
                {phone
                  ? "Go back to Chapter Room and log in with your new password."
                  : "Log in with your new password in the Chapter Room app."}
              </p>
              {openApp}
              {!phone && officers}
            </div>
          )}

          {step === "expired" && (
            <form className="cr-pay-form" onSubmit={sendNew} noValidate>
              <div className="cr-pay-state">
                <p>
                  {kind === "recovery"
                    ? "Reset links work once, and only for a while. Enter your email and we’ll send a new one."
                    : kind === "email_change"
                      ? "Links work once, and only for a while. Change your email again in the app to get a new one."
                      : "Links work once, and only for a while. If you already confirmed your email, just log in. If not, we’ll send you a new link."}
                </p>
              </div>
              {kind !== "email_change" && (
                <>
                  <label className="cr-pay-email">
                    <span>Email</span>
                    <input
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@school.edu"
                      required
                    />
                  </label>
                  {error && (
                    <p className="cr-pay-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button type="submit" className="cr-pay-btn" disabled={busy} data-busy={busy ? "" : undefined}>
                    {busy ? "Sending…" : kind === "recovery" ? "Send a new reset link" : "Send a new link"}
                  </button>
                </>
              )}
            </form>
          )}

          {step === "sent" && (
            <div className="cr-pay-state">
              <p>
                {kind === "recovery"
                  ? `If ${sentTo} has an account, a new reset link is on its way.`
                  : `If ${sentTo} still needs confirming, a new link is on its way.`}{" "}
                It can take a minute, so check spam too.
              </p>
            </div>
          )}

          {step !== "loading" && (
            <div className="cr-pay-fine">
              <nav aria-label="Legal and help">
                <a href="/support">Help</a>
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
              </nav>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
