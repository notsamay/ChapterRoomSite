"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAutoTabs, useInView } from "./useAutoTabs";

// The officer web portal in a plain browser window: real captures of its pages (the sample org,
// light theme, 1920 × 1247), stepping from one to the next while the window is on screen. Picking a
// tab stops the stepping, as the other tabbed graphics on the site do.

import type { PortalShot } from "./portal-shots";

export default function PortalTour({
  shots,
  children,
  step = 3800,
}: {
  shots: PortalShot[];
  children?: ReactNode;
  step?: number;
}) {
  const { ref, inView } = useInView<HTMLDivElement>(0.3);
  const { current, pick } = useAutoTabs(
    shots.map(() => step),
    inView,
  );
  const on = shots[current];
  // The first page loads with the page; the others wait until the window has been on screen once.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (inView) setSeen(true);
  }, [inView]);

  return (
    <div ref={ref} className="cr-pt">
      <div
        className="cr-pt-window"
        role="img"
        aria-label={`The web portal, ${on.label}. ${on.alt}`}
      >
        <div className="cr-pt-bar" aria-hidden="true">
          <i />
          <i />
          <i />
          <span className="cr-pt-url">joinchapterroom.com/portal</span>
        </div>
        <div className="cr-pt-screen">
          {shots.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={s.id}
              src={i === 0 || seen ? `/kit/portal/${s.id}.webp` : undefined}
              // Phones show the window about 300–360px wide: they get a 1280px copy, drawn from fewer
              // pixels and so sharper than the browser shrinking the 2000px one; computers keep 2000.
              srcSet={i === 0 || seen ? `/kit/portal/${s.id}-1280.webp 1280w, /kit/portal/${s.id}.webp 2000w` : undefined}
              sizes="(max-width: 760px) calc(100vw - 76px), (max-width: 1100px) calc(100vw - 104px), 705px"
              alt=""
              width={2000}
              height={1299}
              loading="lazy"
              data-on={i === current}
            />
          ))}
        </div>
      </div>
      <div className="cr-pt-foot">
        <div className="cr-pt-tabs" role="tablist" aria-label="Portal pages">
          {shots.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === current}
              onClick={() => pick(i)}
            >
              {s.label}
            </button>
          ))}
        </div>
        {children && <div className="cr-pt-actions">{children}</div>}
      </div>
    </div>
  );
}
