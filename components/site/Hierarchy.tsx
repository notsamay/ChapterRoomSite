"use client";

import type { CSSProperties, ReactNode } from "react";
import Title from "./Title";
import { useAutoTabs, useInView } from "./useAutoTabs";

// Roles and powers, as the app does it: roles are ranked, and each one has exactly the powers
// switched on for it; nothing is inherited from the roles below. Officers act only on people ranked
// below them. Who sees a chat or feed is set on the chat or feed, by role and group. Groups never
// grant powers.
//
// The two phones are real captures of the app's Roles and powers pages (a generic sample org, light
// theme, 390 × 844 points): the list on the left, and the picked role's own page on the right. The
// ring on the list sits on the role's row at the positions measured from the capture. (New Member's
// page isn't shown: its capture says "brother", from before the app's wording was made general.)
const ROLES: { id: string; name: string; file: string; y: number }[] = [
  { id: "rush", name: "Events Chair", file: "role-events-chair", y: 493 },
  { id: "treas", name: "Treasurer", file: "role-treasurer", y: 417 },
  { id: "vp", name: "Vice President", file: "role-vp", y: 341 },
  { id: "active", name: "Member", file: "role-member", y: 569 },
  { id: "pres", name: "President", file: "role-president", y: 265 },
];
const ROW_H = 76;
const DURATIONS = ROLES.map(() => 3000);

const GROUPS: { name: string; only?: string }[] = [
  { name: "Recruitment" },
  { name: "Social Committee" },
  { name: "Philanthropy" },
  { name: "Intramurals" },
  { name: "Class of 2027" },
  { name: "Exec Board", only: "President only" },
  { name: "New Member Class", only: "New Member only" },
];

const py = (y: number) => `${(y / 844) * 100}%`;

// Each capture comes at 780 and 560 wide. The phones are about 130–155px wide on a phone and 220–
// 260px on a computer, so phones take the 560 (still more pixels than their screens show) and
// computers the 780.
const shotSet = (file: string) => `/kit/${file}-560.webp 560w, /kit/${file}.webp 780w`;
const SHOT_SIZES = "(max-width: 760px) 160px, 300px";

function Frame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="cr-rp-frame" role="img" aria-label={label}>
      <div className="cr-rp-glass">
        {children}
      </div>
    </div>
  );
}

export default function Hierarchy() {
  const { ref, inView } = useInView<HTMLDivElement>(0.3);
  const { current, pick } = useAutoTabs(DURATIONS, inView);
  const on = ROLES[current];

  return (
    <section id="hierarchy" className="cr-hier cr-page cr-g-emerald cr-on-dark">
      <div className="cr-hier-in cr-split">
        <div className="cr-split-l">
          <div className="cr-head" data-reveal>
            <Title eyebrow="Your structure / roles and powers" text="roles decide / who can do what." />
            <p className="cr-sub">
              Rank your roles, then switch on exactly what each one can do. Officers can only change people ranked
              below them, and nobody approves their own request.
            </p>
          </div>
          <div className="cr-hier-notes" data-reveal>
            <p>
              <b>Every chat and feed picks its own audience.</b> Choose the roles and groups that can see it, and the ones
              that can post.
            </p>
            <p>
              <b>Groups never grant powers.</b> A group is open, ask to join, or for certain roles only. Type @ and its
              name to reach everyone in it.
            </p>
            <ul className="cr-chips cr-hier-chips">
              {GROUPS.map((g) => (
                <li key={g.name}>
                  {g.name}
                  {g.only && <em>{g.only}</em>}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div ref={ref} className="cr-rp cr-split-r" data-reveal>
          {/* The list: hover or tap a role to open it on the right. */}
          <div className="cr-rp-col">
            <Frame label="Roles and powers: President, Vice President, Treasurer, Events Chair, Member and New Member, highest first, each with its powers">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="cr-rp-shot" src="/kit/roles-powers.webp" srcSet={shotSet("roles-powers")} sizes={SHOT_SIZES} alt="" width={780} height={1688} loading="lazy" />
              {/* The picked row stays clear; the rest of the list fades back a little. */}
              <span className="cr-rp-ring" style={{ top: py(on.y + 4), height: py(ROW_H - 8) }} aria-hidden="true" />
              <div className="cr-rp-rows" role="tablist" aria-label="Roles">
                {ROLES.map((r, i) => (
                  <button
                    key={r.id}
                    type="button"
                    role="tab"
                    aria-selected={i === current}
                    aria-label={r.name}
                    style={{ top: py(r.y), height: py(ROW_H) }}
                    onMouseEnter={() => pick(i)}
                    onFocus={() => pick(i)}
                    onClick={() => pick(i)}
                  />
                ))}
              </div>
            </Frame>
          </div>

          {/* The picked role's own page. */}
          <div className="cr-rp-col" data-second>
            <Frame label={`${on.name}: the powers this role has`}>
              {ROLES.map((r, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={r.id}
                  className="cr-rp-shot"
                  data-on={i === current}
                  src={`/kit/${r.file}.webp`}
                  srcSet={shotSet(r.file)}
                  sizes={SHOT_SIZES}
                  alt=""
                  width={780}
                  height={1688}
                  loading="lazy"
                  style={{ "--k": i } as CSSProperties}
                />
              ))}
            </Frame>
          </div>
        </div>
      </div>
    </section>
  );
}
