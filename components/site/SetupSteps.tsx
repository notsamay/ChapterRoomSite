"use client";

import type { CSSProperties } from "react";
import { useAutoTabs, useInView } from "./useAutoTabs";

// Night one, start to finish in 20 minutes, laid out like the numbered rows in the brand graphics.
// On a computer: the three steps as a list on the left (the one playing has a progress bar), and
// one green card on the right with the clock and the real onboarding screen for that step, cut to
// the part that matters with even room above and below. Something happens inside it, laid over the
// capture at the positions measured from it. Picking a step holds it.
// On a phone: the three steps one under the other, each with its own card. Nothing to swipe.
//
// The captures are 390 × 844 points, taken from the app at 3x on Dec 7 (the -1170 files, with -780
// copies for 2x; the older onb-*.webp captures came from an earlier layout, so the two sets never
// share a srcset). Each step shows the rows from `top` to `bottom` (measured so no step shows the
// fraternity row of the org types or the Admin label under the codes).
type Step = { when: string; title: string; line: string; file: string; alt: string; ms: number; top: number; bottom: number };
const STEPS: Step[] = [
  {
    when: "9:00 PM",
    title: "Start your org",
    line: "Pick what kind of org it is. Roles and groups are set up to match.",
    file: "onb-type",
    alt: "What kind of org is it? Professional, Club (picked) or Other, then Next",
    ms: 3400,
    top: 512,
    bottom: 808,
  },
  {
    when: "9:05 PM",
    title: "Send each role its code",
    line: "Every role gets its own invite code. Whoever joins with it lands in that role.",
    file: "onb-invite",
    alt: "Invite codes for Executive, Officer, Member and New Member",
    ms: 3800,
    top: 240,
    bottom: 525,
  },
  {
    when: "9:20 PM",
    title: "Everyone’s in",
    line: "Members type the code. Ten seconds and they’re in the right role.",
    file: "onb-join",
    alt: "Join with a code: eight boxes and Paste code",
    ms: 3800,
    top: 225,
    bottom: 440,
  },
];
const DURATIONS = STEPS.map((s) => s.ms);

// Points to percentages of the full capture.
const px = (x: number) => `${(x / 390) * 100}%`;
const py = (y: number) => `${(y / 844) * 100}%`;

// Step 2: each role's code appears where it says "Make code" (rows at 274, 346, 418 and 490 pt).
const CODES = [
  { y: 274, code: "EX4H9TNB", bg: "#194034" },
  { y: 346, code: "OF7K2QDM", bg: "#173e32" },
  { y: 418, code: "ME9P3XRA", bg: "#143c30" },
  { y: 490, code: "NM2T8WCE", bg: "#143b2f" },
];
// Step 3: a code types itself into the eight boxes (x from the capture, y 316–365 pt).
const BOXES = [35, 75.7, 116, 156.7, 197.3, 238, 278.7, 319.3];
const TYPED = "OF7K2QDM";

function Live({ step }: { step: number }) {
  if (step === 0)
    // The primary button breathes, as the next thing to tap.
    return <span className="cr-live-ring" style={{ left: px(16), top: py(738), width: px(358), height: py(56) }} />;
  if (step === 1)
    return (
      <>
        {CODES.map((c, i) => (
          <span
            key={c.code}
            className="cr-live-code"
            style={{ left: px(290), top: py(c.y - 10), width: px(86), height: py(20), background: c.bg, "--d": `${300 + i * 450}ms` } as CSSProperties}
          >
            {c.code}
          </span>
        ))}
      </>
    );
  return (
    <>
      {BOXES.map((x, i) => (
        <span
          key={x}
          className="cr-live-key"
          style={{ left: px(x), top: py(316), width: px(35.1), height: py(49), "--d": `${300 + i * 160}ms` } as CSSProperties}
        >
          {TYPED[i]}
        </span>
      ))}
    </>
  );
}

/** The part of one onboarding screen, with the whole capture inside it so the overlays keep the
 *  capture's own coordinates. `live` plays that step's motion. */
function Shot({ s, i, live, liveKey }: { s: Step; i: number; live: boolean; liveKey?: string }) {
  const h = s.bottom - s.top;
  return (
    <div className="cr-setup-shot" style={{ aspectRatio: `390 / ${h}` }}>
      <div className="cr-setup-capture" style={{ top: `${(-s.top / h) * 100}%`, height: `${(844 / h) * 100}%` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/kit/${s.file}-780.webp`}
          srcSet={`/kit/${s.file}-780.webp 780w, /kit/${s.file}-1170.webp 1170w`}
          sizes="(max-width: 760px) calc(100vw - 64px), 420px"
          alt={s.alt}
          width={780}
          height={1688}
          loading="lazy"
        />
        {live && (
          <span key={liveKey} className="cr-live" aria-hidden="true">
            <Live step={i} />
          </span>
        )}
      </div>
    </div>
  );
}

export default function SetupSteps() {
  const { ref, inView, visits } = useInView<HTMLDivElement>(0.3);
  const { current, stopped, pick } = useAutoTabs(DURATIONS, inView);
  const on = STEPS[current];

  return (
    // data-live: on while the steps are on screen. The stylesheet holds the button's ring still the
    // rest of the time, so nothing is drawn sixty times a second for a card nobody can see.
    <div ref={ref} className="cr-setup" data-reveal data-live={inView ? "" : undefined}>
      <ol className="cr-setup-steps">
        {STEPS.map((s, i) => (
          <li key={s.when} data-on={i === current} data-done={i < current}>
            <button type="button" className="cr-setup-step" onClick={() => pick(i)} aria-pressed={i === current}>
              <span className="cr-setup-num" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="cr-setup-time">{s.when}</span>
              <b>{s.title}</b>
              <span className="cr-setup-text">{s.line}</span>
              {i === current && !stopped && inView && (
                <span key={`${current}-${visits}`} className="cr-setup-bar" style={{ "--ms": `${s.ms}ms` } as CSSProperties} aria-hidden="true" />
              )}
            </button>
            {/* Phones: each step carries its own card. */}
            <div className="cr-setup-inline">
              <Shot s={s} i={i} live={false} />
            </div>
          </li>
        ))}
      </ol>

      {/* Computers: one card, the clock and the step that's playing. */}
      <div className="cr-setup-stage" aria-live="polite">
        <div className="cr-setup-clock">
          <span>Night one</span>
          <b>{on.when}</b>
        </div>
        {STEPS.map((s, i) => (
          <div key={s.when} className="cr-setup-slide" data-on={i === current} aria-hidden={i !== current}>
            <Shot s={s} i={i} live={i === current} liveKey={`${current}-${visits}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
