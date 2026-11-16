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
  { clip: "upcoming", poster: "ot-tile-upcoming", pos: "50% 0%", title: "What’s coming up", line: "Overdue first, then the week." },
  { clip: "excuses", poster: "ot-tile-excuses", pos: "50% 0%", title: "Swipe to approve", line: "Excuses, one swipe each. And Undo." },
  { clip: "attend", poster: "ot-attend", pos: "50% 0%", title: "Who showed up", line: "On time, late, excused or missed, for every event." },
  { clip: "paid", poster: "ot-tile-paid", pos: "50% 0%", title: "See who has paid", line: "Every voucher has its own list." },
  { clip: "payouts", poster: "ot-payouts", pos: "50% 0%", title: "Payouts to your bank", line: "Straight to your org’s Stripe account." },
  { clip: "merch", poster: "ot-merch", pos: "50% 40%", title: "Sell merch and tickets", line: "Members pay in the app." },
];

// How far the phone reaches past the top and bottom of the grid, so it reads as lifted out.
const OVER = 14;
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
    const w = ((h - 14) * 600) / 1298 + 14;
    const x = Math.min(Math.max(tr.left - gr.left + tr.width / 2 - w / 2, 0), g.clientWidth - w);
    const s = (mr.height * 0.86) / h;
    const ox = mr.left - gr.left + mr.width / 2 - (w * s) / 2;
    const oy = mr.top - gr.top + mr.height / 2 - (h * s) / 2 + OVER;
    el.style.setProperty("--pw", `${w - 14}px`);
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
              <span className="cr-phone-btn" data-side="l" data-b="action" />
              <span className="cr-phone-btn" data-side="l" data-b="up" />
              <span className="cr-phone-btn" data-side="l" data-b="down" />
              <span className="cr-phone-btn" data-side="r" data-b="side" />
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
                <span className="cr-phone-island" />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
