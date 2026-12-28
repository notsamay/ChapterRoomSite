"use client";

import { useEffect, useState } from "react";

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#highlights", label: "Highlights" },
  { href: "#officers", label: "Officers" },
  { href: "#security", label: "Security" },
  { href: "#faq", label: "FAQ" },
];

// The phone menu has the same sections, then the button. (The web portal is for computers.)

/**
 * The floating dark-glass pill. On phones it shows the wordmark and a menu button.
 * `base` is "/" on other pages, so the links go back to the home page's sections.
 */
export default function Nav({ base = "" }: { base?: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  // The menu closes with Escape, a tap anywhere outside the nav, or once you scroll the page away
  // from it.
  useEffect(() => {
    if (!open) return;
    const y0 = window.scrollY;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onScroll = () => Math.abs(window.scrollY - y0) > 60 && setOpen(false);
    const onDown = (e: PointerEvent) => !(e.target as Element | null)?.closest?.(".cr-nav") && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  // Gets out of the way while you read. It hides once you've clearly scrolled down (48px in one
  // direction, so small nudges don't make it flicker), comes back after a short scroll up (16px),
  // is always there near the top of the page, and shows when the mouse goes to the top of the screen.
  const [hidden, setHidden] = useState(false);
  // The nav takes the colour of the section under it: emerald, ivory or black.
  const [ground, setGround] = useState<"emerald" | "ivory" | "black">("emerald");
  useEffect(() => {
    // The browser says when a section crosses the line through the middle of the nav bar (40px down);
    // the nav used to measure every section itself on every frame of a scroll.
    const PROBE = 40;
    let io: IntersectionObserver | undefined;
    const watch = () => {
      io?.disconnect();
      const under = new Set<Element>();
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) under.add(e.target);
            else under.delete(e.target);
          }
          // Two at once only as one hands over to the next: the lower one is coming in under the nav.
          const el = Array.from(under).pop();
          if (el && (el.tagName === "FOOTER" || el.classList.contains("cr-g-black"))) setGround("black");
          else if (el?.classList.contains("cr-g-ivory")) setGround("ivory");
          else setGround("emerald");
        },
        { rootMargin: `-${PROBE}px 0px -${Math.max(0, window.innerHeight - PROBE - 1)}px 0px` }
      );
      document.querySelectorAll("main > section, footer").forEach((s) => io!.observe(s));
    };
    watch();
    window.addEventListener("resize", watch);
    return () => {
      window.removeEventListener("resize", watch);
      io?.disconnect();
    };
  }, []);
  useEffect(() => {
    let last = window.scrollY;
    let run = 0; // distance moved in the current direction
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        const dy = y - last;
        last = y;
        if (y < 120) {
          run = 0;
          setHidden(false);
          return;
        }
        if (!dy) return;
        run = Math.sign(dy) === Math.sign(run) ? run + dy : dy;
        if (run > 48) setHidden(true);
        else if (run < -16) setHidden(false);
      });
    };
    const onMove = (e: MouseEvent) => {
      if (e.clientY < 72) setHidden(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <header className={`cr-nav${hidden && !open ? " is-hidden" : ""}`} data-ground={ground}>
      <div className="cr-nav-bar">
        <a href={`${base}#top`} className="cr-brand" aria-label="Chapter Room home">
          {/* The castle and wordmark lockup, as at the top of every brand graphic. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="cr-brand-on-dark">
            <img className="cr-lockup" src="/kit/lockup-on-emerald.png" alt="chapter room" width={480} height={74} />
          </span>
          {/* The same lockup for light grounds; the two cross-fade as the nav changes colour.
              Low priority: it only shows once the nav is over an ivory section, so it shouldn't
              compete with the first screen (or be preloaded ahead of it). */}
          <span className="cr-brand-on-light" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="cr-lockup-light" src="/kit/lockup-on-ivory.png" alt="" width={480} height={74} fetchPriority="low" />
          </span>
        </a>
        <nav aria-label="Main" className="cr-nav-links">
          {LINKS.map((l) => (
            <a key={l.href} href={base + l.href}>
              {l.label}
            </a>
          ))}
          <a href="/portal" className="cr-nav-portal">
            Web portal
          </a>
          <a href={`${base}#join`} className="cr-nav-cta">
            Join the waiting room
          </a>
          <button
            type="button"
            className="cr-burger"
            aria-label={open ? "Close menu" : "Menu"}
            aria-expanded={open}
            aria-controls="cr-menu"
            onClick={() => setOpen((o) => !o)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
            </svg>
          </button>
        </nav>
      </div>
      {open && (
        <div id="cr-menu" className="cr-nav-menu">
          {LINKS.map((l) => (
            <a key={l.href} href={base + l.href} onClick={close}>
              {l.label}
            </a>
          ))}
          <a href={`${base}#join`} onClick={close} className="cr-menu-cta">
            Join the waiting room
          </a>
        </div>
      )}
    </header>
  );
}
