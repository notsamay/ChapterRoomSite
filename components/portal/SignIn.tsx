"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { authMessage, isEmailNotConfirmed } from "@/lib/auth-copy";

// Members sign in with the same email and password they use in the app. The portal then reads
// their own org; what they can see and change is what their role's powers allow in the app.

function Frame({ title, line, children }: { title: string; line: string; children?: React.ReactNode }) {
  return (
    <div className="pt-auth">
      <div className="pt-auth-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pt-logo-light" src="/kit/lockup-on-ivory.png" alt="Chapter Room" height={24} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="pt-logo-dark" src="/kit/lockup-on-emerald.png" alt="" aria-hidden="true" height={24} />
        <h1>{title}</h1>
        <p>{line}</p>
        {children}
      </div>
    </div>
  );
}

// Where the links in account emails land (components/auth/AuthConfirm.tsx).
const linkBack = () => `${window.location.origin}/auth/confirm`;

export function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The last sign-in was refused because the address isn't confirmed yet: offer the link again.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [mode, setMode] = useState<"signin" | "forgot" | "sent">("signin");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setUnconfirmed(false);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    // On success the provider hears the new session and loads the org.
    if (!error) return;
    setUnconfirmed(isEmailNotConfirmed(error));
    setError(authMessage(error));
  };

  const resend = async () => {
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setError(null);
    const { error } = await sb.auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: linkBack() } });
    setBusy(false);
    if (error) {
      setError(authMessage(error));
      return;
    }
    setUnconfirmed(false);
    setNotice(`Sent. Open the link we emailed to ${email.trim()}, then sign in here.`);
  };

  const sendReset = async (e: FormEvent) => {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setError(null);
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: linkBack() });
    setBusy(false);
    if (error) {
      setError(authMessage(error));
      return;
    }
    setMode("sent");
  };

  const back = () => {
    setMode("signin");
    setError(null);
    setNotice(null);
  };

  if (mode === "sent") {
    return (
      <Frame title="Check your email" line={`If ${email.trim()} has an account, a reset link is on its way. Open it, choose a new password, then sign in here.`}>
        <button type="button" className="pt-btn" data-kind="plain" onClick={back}>
          Back to sign in
        </button>
      </Frame>
    );
  }

  if (mode === "forgot") {
    return (
      <Frame title="Reset your password" line="We’ll email you a link to choose a new one. It works for the app too.">
        <form className="pt-auth-form" onSubmit={sendReset}>
          <label className="pt-field">
            <span className="pt-stat-label">Email</span>
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {error && (
            <p className="pt-auth-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="pt-btn" data-kind="primary" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
        <button type="button" className="pt-auth-link" onClick={back}>
          Back to sign in
        </button>
      </Frame>
    );
  }

  return (
    <Frame title="Officer portal" line="Sign in with your Chapter Room app account.">
      <form className="pt-auth-form" onSubmit={submit}>
        <label className="pt-field">
          <span className="pt-stat-label">Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="pt-field">
          <span className="pt-stat-label">Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && (
          <p className="pt-auth-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="pt-auth-note" role="status">
            {notice}
          </p>
        )}
        {unconfirmed && (
          <button type="button" className="pt-btn" data-kind="plain" onClick={resend} disabled={busy}>
            Send the link again
          </button>
        )}
        <button type="submit" className="pt-btn" data-kind="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <button
        type="button"
        className="pt-auth-link"
        onClick={() => {
          setMode("forgot");
          setError(null);
          setNotice(null);
        }}
      >
        Forgot password?
      </button>
      <a href="/" className="pt-back">
        ← joinchapterroom.com
      </a>
    </Frame>
  );
}

export function AccessNote({ title = "Can’t open the portal", message, onSignOut }: { title?: string; message: string; onSignOut: () => void }) {
  return (
    <Frame title={title} line={message}>
      <button type="button" className="pt-btn" data-kind="plain" onClick={onSignOut}>
        Sign out
      </button>
    </Frame>
  );
}
