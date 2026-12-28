"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { PICK_SCHOOL } from "./MapPicker";

type Status = { state: "idle" | "sending" | "done" } | { state: "error"; message: string };

/** The cream "join the waiting room." card that sits on the bottom edge of the map. */
export default function WaitingRoom() {
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [filled, setFilled] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  // A school picked on the map lands here: fill it in, bring the card up, move on to Chapter.
  useEffect(() => {
    const onPick = (e: Event) => {
      const name = (e as CustomEvent<string>).detail;
      setSchool(name);
      setFilled(true);
      setStatus((s) => (s.state === "done" ? s : { state: "idle" }));
      card.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => card.current?.querySelector<HTMLInputElement>('input[name="chapter"]')?.focus({ preventScroll: true }), 450);
      window.setTimeout(() => setFilled(false), 1600);
    };
    window.addEventListener(PICK_SCHOOL, onPick);
    return () => window.removeEventListener(PICK_SCHOOL, onPick);
  }, []);
  const typed = school.trim();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus({ state: "sending" });
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: data.get("email"),
          phone: data.get("phone"),
          school: data.get("school"),
          chapter: data.get("chapter"),
          company: data.get("company"),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Something went wrong.");
      setStatus({ state: "done" });
    } catch (error) {
      setStatus({ state: "error", message: error instanceof Error ? error.message : "Something went wrong." });
    }
  }

  const sending = status.state === "sending";

  // A phone's Return key says "next" on the first three fields, so it goes to the next field there
  // instead of sending a half-filled form. On Phone it sends.
  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    const field = event.target;
    if (event.key !== "Enter" || event.nativeEvent.isComposing || !(field instanceof HTMLInputElement)) return;
    const fields = Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>("input[enterkeyhint=next]"));
    const at = fields.indexOf(field);
    if (at === -1) return;
    event.preventDefault();
    (fields[at + 1] ?? event.currentTarget.querySelector<HTMLInputElement>('input[name="phone"]'))?.focus();
  }

  return (
    <div id="join" ref={card} className="cr-cta" data-reveal>
      <div className="cr-head" style={{ gap: 10 }}>
        <h2>join the waiting room.</h2>
        <p className="cr-cta-lead">
          Any school, any student org. Tell us yours and we’ll let you know when your org can start.
        </p>
      </div>
      {status.state === "done" ? (
        <p role="status" className="cr-school-msg" data-hit="true">
          You’re in the waiting room{typed ? ` for ${typed}` : ""}.
        </p>
      ) : (
        <form className="cr-form" onSubmit={onSubmit} onKeyDown={onKeyDown} noValidate>
          <label className="cr-field">
            School
            <input
              name="school"
              type="text"
              placeholder="Type your school"
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="next"
              required
              disabled={sending}
              value={school}
              data-filled={filled}
              onChange={(e) => setSchool(e.target.value)}
            />
          </label>
          <label className="cr-field">
            Org
            <input name="chapter" type="text" placeholder="Your org or chapter" autoComplete="organization" autoCapitalize="words" enterKeyHint="next" required disabled={sending} />
          </label>
          <label className="cr-field">
            Email
            <input name="email" type="email" placeholder="you@example.com" autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" required disabled={sending} />
          </label>
          <label className="cr-field">
            Phone
            <input name="phone" type="tel" inputMode="tel" placeholder="(555) 555-0123" autoComplete="tel" enterKeyHint="send" required disabled={sending} />
          </label>
          {/* Honeypot: hidden from people, irresistible to bots. */}
          <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="cr-honeypot" />
          {status.state === "error" && (
            <p role="alert" className="cr-form-error">
              {status.message}
            </p>
          )}
          <button type="submit" className="cr-submit" disabled={sending}>
            {sending ? "Sending…" : "Get early access"}
          </button>
        </form>
      )}
    </div>
  );
}
