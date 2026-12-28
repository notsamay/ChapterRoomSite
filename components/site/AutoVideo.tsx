"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import type { Clip } from "./media";

// useLayoutEffect warns during server rendering; on the server there's nothing to measure anyway.
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Within this far of the screen, a recording loads its poster and video. */
const NEAR = 1000;

/** The page is still once it hasn't scrolled for this long. */
const STILL_MS = 120;
let scrolledAt = -Infinity;
if (typeof window !== "undefined") window.addEventListener("scroll", () => (scrolledAt = performance.now()), { passive: true });

/**
 * Runs [fn] as soon as the page is still, straight away if it already is. Returns a way to call it off.
 * Starting a recording means starting a video decoder, which drops frames if it happens mid-scroll;
 * until then the poster shows, which is the recording's own first frame.
 */
function whenStill(fn: () => void) {
  let timer = 0;
  const check = () => {
    const left = scrolledAt + STILL_MS - performance.now();
    if (left <= 0) fn();
    else timer = window.setTimeout(check, left);
  };
  check();
  return () => window.clearTimeout(timer);
}

/**
 * A muted, looping recording that only plays while it is on screen.
 * With `restartKey`, it starts again from the top whenever the key changes
 * (used by the showcase tabs and the timeline).
 *
 * Nothing loads until the recording is near the screen (`eager` loads it straight away, for the
 * hero). Recordings in sections a phone hides never load at all, and the ones further down the page
 * wait until you scroll towards them. The poster shows first; the video only plays on screen, and
 * starts once the page is still.
 */
export default function AutoVideo({
  clip,
  alt,
  className,
  loop = true,
  playing = true,
  restartKey,
  eager = false,
  style,
}: {
  clip: Clip;
  alt: string;
  className?: string;
  loop?: boolean;
  playing?: boolean;
  restartKey?: number | string;
  eager?: boolean;
  /** For a recording shown as a window onto part of the screen (object-position). */
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const visible = useRef(false);
  const [near, setNear] = useState(eager);

  // Already near the screen when it mounts (a tab switch remounts it): load before the first paint,
  // so the screen never flashes empty.
  useIsoLayoutEffect(() => {
    if (near) return;
    const video = ref.current;
    if (!video) return;
    const r = video.getBoundingClientRect();
    if (r.width > 0 && r.bottom > -NEAR && r.top < window.innerHeight + NEAR) setNear(true);
  }, []);

  useEffect(() => {
    if (near) return;
    const video = ref.current;
    if (!video) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: `${NEAR}px 0px` }
    );
    io.observe(video);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !near) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    let off = () => {};
    const io = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        off();
        if (entry.isIntersecting && playing) off = whenStill(() => void video.play().catch(() => {}));
        else video.pause();
      }
      // No margin: a recording plays only while some of it is on screen. (It used to start 200px
      // early, so the first one was already playing under the cover where nobody could see it.)
    );
    io.observe(video);
    return () => {
      off();
      io.disconnect();
    };
  }, [playing, near]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !near) return;
    if (!playing) {
      video.pause();
      try {
        video.currentTime = 0;
      } catch {}
      return;
    }
    try {
      video.currentTime = 0;
    } catch {}
    if (visible.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) video.play().catch(() => {});
  }, [restartKey, playing, near]);

  return (
    <video
      ref={ref}
      src={near ? clip.src : undefined}
      poster={near ? clip.poster : undefined}
      muted
      loop={loop}
      playsInline
      preload={near ? "metadata" : "none"}
      aria-label={alt}
      className={className}
      style={style}
    />
  );
}
