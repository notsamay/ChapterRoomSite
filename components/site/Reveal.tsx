"use client";

import { useEffect } from "react";

/** The page is at rest once it hasn't scrolled for this long. */
const REST_MS = 400;
/** A fade is over by now: 0.6s, plus the longest stagger. */
const FADE_MS = 1000;

/**
 * Fades sections up as they come onto the screen. Marks the page with `.cr-js` first, so
 * anything tagged `data-reveal` stays visible if this never runs.
 *
 * A fade starts as its first edge comes in, so nothing is still blank by the time you look at it.
 * When it's over, the element gives up its own layer (`.is-done`), but only once the page has
 * stopped scrolling: that makes the browser redraw the section, which mustn't land mid-scroll.
 */
export default function Reveal() {
  useEffect(() => {
    const root = document.querySelector(".cr-site");
    if (!root) return;
    root.classList.add("cr-js");
    const over: { el: Element; at: number }[] = [];
    let timer = 0;
    const tidy = () => {
      const now = performance.now();
      while (over.length && over[0].at <= now) over.shift()!.el.classList.add("is-done");
      if (over.length) wait();
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(tidy, REST_MS);
    };
    const onScroll = () => {
      if (over.length) wait();
    };
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("is-in");
          io.unobserve(e.target);
          over.push({ el: e.target, at: performance.now() + FADE_MS });
          wait();
        }),
      { threshold: 0 }
    );
    root.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return null;
}
