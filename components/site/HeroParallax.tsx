"use client";

import { useEffect } from "react";

/**
 * The cover's two phones drift a little as the page scrolls. This writes one CSS variable on their
 * stage (--sy, the scroll in px) and the stylesheet does the rest.
 *
 * It only listens while the cover is on or near the screen, so the rest of the page scrolls with no
 * script running, and it writes to the stage (two phones) instead of the whole cover, so nothing
 * else has its styles worked out again on every frame. Off for reduced motion.
 */
export default function HeroParallax() {
  useEffect(() => {
    const hero = document.getElementById("top");
    const stage = hero?.querySelector<HTMLElement>(".cr-hero-stage");
    if (!hero || !stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      stage.style.setProperty("--sy", `${Math.max(window.scrollY, 0).toFixed(1)}px`);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    let listening = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting === listening) return;
        listening = entry.isIntersecting;
        if (listening) {
          window.addEventListener("scroll", onScroll, { passive: true });
          onScroll();
        } else {
          window.removeEventListener("scroll", onScroll);
        }
      },
      // A little early, so the phones are already in step when the cover comes back into view.
      { rootMargin: "200px 0px" }
    );
    io.observe(hero);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
