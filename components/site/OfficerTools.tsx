"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

// Officer tools: six tiles, all one size, in rows. Each tile shows a still cropped to fit. On a
// computer, hovering a tile lifts the entire phone out of it: the phone grows from the tile's
// picture to the full height of the grid, over that tile's column, playing the full-screen
// recording (`clip`, 780 × 1688), while the other tiles ease back. Moving to another tile glides
// the phone across to it; moving off the tiles shrinks it back into the tile it came from. It all
// stays inside the grid: nothing covers the rest of the page. Phones and touch screens keep the
// stills.
const TILES = [
  { clip: "activities", poster: "ot-tile-upcoming", pos: "50% 0%", title: "What’s coming up", line: "Overdue first, then the week." },
  { clip: "excuse-swipe", poster: "ot-tile-excuses", pos: "50% 0%", title: "Swipe to approve", line: "Excuses, one swipe each. And Undo." },
  { clip: "attend", poster: "ot-attend", pos: "50% 0%", title: "Who showed up", line: "On time, late, excused or missed, for every event." },
  { clip: "fee-plan", poster: "ot-fee-plan", pos: "50% 0%", title: "Payment plans", line: "Members ask, an officer approves, they pay in parts." },
  { clip: "payouts", poster: "ot-payouts", pos: "50% 0%", title: "Payouts to your bank", line: "Straight to your org’s Stripe account." },
  { clip: "guest-sales", poster: "ot-guest-sales", pos: "50% 12%", title: "Tickets for guests", line: "A QR code to buy, and Hold to admit at the door." },
];

// How far the phone reaches past the top and bottom of the grid, so it reads as lifted out.
const OVER = 14;
// The phone frame's size, and how much of its width the screen takes (see Phone.tsx).
const FRAME_W = 700;
const FRAME_H = 1447;
const SCREEN_OF_FRAME = 1 - 2 * 0.0419;
// How long the phone takes to shrink away; matches the out transition in site.css.
const OUT_MS = 380;

export default function OfficerTools({ children }: { children?: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  const lift = useRef<HTMLDivElement>(null);
  const timer = useRef<number>(0);
  const shown = useRef<number | null>(null);
  const [canHover, setCanHover] = useState(false);
  // The tile the phone is showing (it stays set while the phone shrinks away).
  const [peek, setPeek] = useState<number | null>(null);
  const [on, setOn] = useState(false);
  // Recordings are put in place (only their first frames load) once the grid is nearly on screen,
  // so the phone never opens blank; each recording itself loads the first time it is shown.
  const [loaded, setLoaded] = useState(false);

  // Where the phone goes for tile `i`, measured from the grid: its size from the grid's height,
  // centred over the tile's column (kept inside the grid), and, for growing in and shrinking back,
  // the place and scale that make it sit small in the middle of the tile's picture.
  const place = (i: number) => {
    const g = grid.current;
    const el = lift.current;
    if (!g || !el) return;
    const gr = g.getBoundingClientRect();
    const tile = g.children[i] as HTMLElement;
    const tr = tile.getBoundingClientRect();
    const mr = (tile.querySelector(".cr-ot-media") as HTMLElement).getBoundingClientRect();
    const h = g.clientHeight + OVER * 2;
    // The 3D frame (Phone.tsx) is 700 × 1447; its screen is 91.6% of its width.
    const w = (h * FRAME_W) / FRAME_H;
    const x = Math.min(Math.max(tr.left - gr.left + tr.width / 2 - w / 2, 0), g.clientWidth - w);
    const s = (mr.height * 0.86) / h;
    const ox = mr.left - gr.left + mr.width / 2 - (w * s) / 2;
    const oy = mr.top - gr.top + mr.height / 2 - (h * s) / 2 + OVER;
    el.style.setProperty("--pw", `${w * SCREEN_OF_FRAME}px`);
    el.style.setProperty("--x", `${x}px`);
    el.style.setProperty("--ox", `${ox}px`);
    el.style.setProperty("--oy", `${oy}px`);
    el.style.setProperty("--os", `${s}`);
  };

  // Closing: after `wait` ms (a grace period, so crossing the gap between two tiles doesn't
  // flicker) the phone shrinks back into its tile, then the recording stops.
  const close = (wait = 140) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setOn(false);
      timer.current = window.setTimeout(() => {
        shown.current = null;
        setPeek(null);
      }, OUT_MS);
    }, wait);
  };
  const open = (i: number) => {
    if (!canHover) return;
    window.clearTimeout(timer.current);
    if (shown.current === null) {
      // Starting from nothing: put the phone small inside this tile first, with no transition,
      // so it grows out of the tile rather than from wherever it last was.
      const el = lift.current;
      if (el) {
        el.style.transition = "none";
        place(i);
        void el.offsetWidth;
        el.style.transition = "";
      }
    } else {
      // Already showing, or still shrinking away: glide from where it is.
      place(i);
    }
    shown.current = i;
    setLoaded(true);
    setPeek(i);
    setOn(true);
  };

  useEffect(() => {
    const hover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    setCanHover(hover);
    let io: IntersectionObserver | undefined;
    if (hover && grid.current) {
      io = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          setLoaded(true);
          io?.disconnect();
        },
        { rootMargin: "100% 0px" }
      );
      io.observe(grid.current);
    }
    const off = () => close(0);
    window.addEventListener("scroll", off, { passive: true });
    window.addEventListener("resize", off);
    return () => {
      window.removeEventListener("scroll", off);
      window.removeEventListener("resize", off);
      window.clearTimeout(timer.current);
      io?.disconnect();
    };
  }, []);

  // Only the recording on show plays; the rest wait, paused.
  useEffect(() => {
    lift.current?.querySelectorAll("video").forEach((v) => {
      if (on && Number(v.dataset.i) === peek) v.play().catch(() => {});
      else v.pause();
    });
  }, [on, peek, loaded]);

  return (
    <>
      {children}
      <div ref={grid} className="cr-ot cr-ot-grid" data-reveal data-peeking={on ? "" : undefined} onMouseLeave={() => close()}>
        {TILES.map((t, i) => (
          <figure key={t.clip} className="cr-ot-tile" data-peek={on && peek === i ? "" : undefined} onMouseEnter={() => open(i)} onMouseLeave={() => close()}>
            <div className="cr-ot-media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" src={`/kit/${t.poster}.webp`} alt={t.title} style={{ objectPosition: t.pos }} />
            </div>
            <figcaption>
              <b>{t.title}</b>
              <span>{t.line}</span>
            </figcaption>
          </figure>
        ))}
        {/* The phone sits inside the grid, over the tiles, and lets the pointer through, so the
            tile under it still decides what shows. */}
        {canHover && (
          <div ref={lift} className="cr-ot-lift" data-on={on ? "" : undefined} aria-hidden="true">
            <div className="cr-phone" style={{ "--w": "var(--pw)" } as CSSProperties}>
              <div className="cr-phone-screen">
                {loaded &&
                  TILES.map((t, i) => (
                    <video
                      key={t.clip}
                      data-i={i}
                      data-on={peek === i ? "" : undefined}
                      src={`/media/${t.clip}.mp4`}
                      poster={`/media/${t.clip}-poster.jpg`}
                      preload="none"
                      muted
                      loop
                      playsInline
                    />
                  ))}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="cr-phone-frame" src="/kit/phone/frame.webp" alt="" width={700} height={1447} decoding="async" />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
