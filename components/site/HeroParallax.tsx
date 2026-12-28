"use client";

import { useEffect } from "react";

/**
 * The cover's two phones respond to you. They drift a little as the page scrolls, and while the
 * pointer is over them they turn gently towards it: the front one more than the one behind it,
 * so the pair has depth.
 * On a touch screen, pressing on the phones and moving sideways does the same, and they settle
 * back when you let go.
 *
 * This writes three CSS variables on their stage and the stylesheet does the rest: --sy (the
 * scroll, px) and --px, --py (where the pointer is over the phones, -1 to 1), plus data-tilt while
 * the phones are turned away from rest. It only listens
 * while the cover is on or near the screen, only animates while the phones are still moving, and
 * writes to the stage (two phones) instead of the whole cover. Off for reduced motion.
 */
export default function HeroParallax() {
  useEffect(() => {
    const hero = document.getElementById("top");
    const stage = hero?.querySelector<HTMLElement>(".cr-hero-stage");
    if (!hero || !stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Scroll.
    let scrollRaf = 0;
    const applyScroll = () => {
      scrollRaf = 0;
      stage.style.setProperty("--sy", `${Math.max(window.scrollY, 0).toFixed(1)}px`);
    };
    const onScroll = () => {
      if (!scrollRaf) scrollRaf = requestAnimationFrame(applyScroll);
    };

    // Pointer: the phones ease towards where the pointer is, and back to rest when it leaves.
    const target = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };
    let tiltRaf = 0;
    const step = () => {
      now.x += (target.x - now.x) * 0.1;
      now.y += (target.y - now.y) * 0.1;
      const settled = Math.abs(target.x - now.x) < 0.001 && Math.abs(target.y - now.y) < 0.001;
      if (settled) {
        now.x = target.x;
        now.y = target.y;
      }
      stage.style.setProperty("--px", now.x.toFixed(4));
      stage.style.setProperty("--py", now.y.toFixed(4));
      // Back at rest: the phones drop their 3D turn altogether (see data-tilt in site.css).
      if (settled && now.x === 0 && now.y === 0) stage.removeAttribute("data-tilt");
      tiltRaf = settled ? 0 : requestAnimationFrame(step);
    };
    const aim = (x: number, y: number) => {
      target.x = Math.max(-1, Math.min(1, x));
      target.y = Math.max(-1, Math.min(1, y));
      // data-tilt is on only while the phones are turned (or turning back). At rest they have no
      // transform, so the browser draws the renders straight onto the page instead of from a 3D
      // layer, which left them a little soft (and softer in Safari).
      if (target.x !== 0 || target.y !== 0) stage.setAttribute("data-tilt", "");
      if (!tiltRaf) tiltRaf = requestAnimationFrame(step);
    };
    const rest = () => aim(0, 0);
    // A mouse over the phones themselves; measured from the middle of the pair. Off the phones,
    // they settle back.
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!(e.target as Element | null)?.closest?.(".cr-hero-phone")) return rest();
      const r = stage.getBoundingClientRect();
      aim((e.clientX - (r.left + r.width / 2)) / (r.width / 2), (e.clientY - (r.top + r.height / 2)) / (r.height / 2));
    };
    // A finger on the phones: sideways turns them (the page still scrolls up and down).
    let touching = false;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      touching = true;
      onTouchMove(e);
    };
    const onTouchMove = (e: PointerEvent) => {
      if (!touching || e.pointerType === "mouse") return;
      const r = stage.getBoundingClientRect();
      aim(((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * 0.8, ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * 0.5);
    };
    const onUp = () => {
      if (!touching) return;
      touching = false;
      rest();
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === "mouse") rest();
    };

    let listening = false;
    const listen = (on: boolean) => {
      const m = on ? "addEventListener" : "removeEventListener";
      window[m]("scroll", onScroll, { passive: true } as AddEventListenerOptions);
      stage[m]("pointermove", onMove as EventListener);
      stage[m]("pointerleave", onLeave as EventListener);
      stage[m]("pointerdown", onDown as EventListener);
      stage[m]("pointermove", onTouchMove as EventListener);
      window[m]("pointerup", onUp);
      window[m]("pointercancel", onUp);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting === listening) return;
        listening = entry.isIntersecting;
        listen(listening);
        if (listening) onScroll();
        else rest();
      },
      // A little early, so the phones are already in step when the cover comes back into view.
      { rootMargin: "200px 0px" }
    );
    io.observe(hero);
    return () => {
      io.disconnect();
      listen(false);
      cancelAnimationFrame(scrollRaf);
      cancelAnimationFrame(tiltRaf);
    };
  }, []);
  return null;
}
