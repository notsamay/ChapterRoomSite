"use client";

import { useState } from "react";
import PortalTour from "./PortalTour";
import { PORTAL_SHOTS } from "./portal-shots";
import Title from "./Title";
import { TilePhone } from "./Phone";
import Pause from "./Pause";
import { CLIPS } from "./media";

// Officers, on a phone and on a laptop: the web portal as the big tile (its pages step through, with
// the tabs under it), and four tiles from the app beside and under it, each with the phone rising
// from its bottom edge and a recording playing in it while it's on screen. Nothing needs a hover.

const SHOTS = [
  PORTAL_SHOTS.home,
  PORTAL_SHOTS.events,
  { ...PORTAL_SHOTS.vouchers, label: "Fees" },
  PORTAL_SHOTS.security,
];

export default function Officers() {
  const [playing, setPlaying] = useState(true);

  return (
    <section id="officers" className="cr-band cr-g-ivory cr-officers">
      <div className="cr-wrap">
        <div className="cr-band-head" data-reveal>
          <div className="cr-head">
            <Title eyebrow="For officers / phone and laptop" text="officer tools, / built in." />
          </div>
          <div className="cr-band-side">
            <p className="cr-sub">Once everyone’s in, this is what officers stop doing by hand.</p>
            <Pause playing={playing} onToggle={() => setPlaying((p) => !p)} />
          </div>
        </div>

        <div className="cr-bento cr-bento-officers">
          <article id="portal" className="cr-tile cr-tile-portal" data-area="portal" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>the web portal.</span> <span className="cr-l2">same powers, bigger screen.</span>
              </h3>
              <p>Events, attendance, membership fees, roles and the security log, from a laptop.</p>
            </div>
            <PortalTour shots={SHOTS}>
              <a href="/portal" className="cr-tile-link cr-only-desk">
                Open the web portal <span aria-hidden="true">→</span>
              </a>
              <span className="cr-only-phone cr-pt-note">Open it on a computer.</span>
            </PortalTour>
          </article>

          <article className="cr-tile" data-area="excuses" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>swipe to approve.</span>
              </h3>
              <p>Excuses, one swipe each, or all at once. And Undo.</p>
            </div>
            <TilePhone clip={CLIPS.excuseSwipe} alt="Excuses: swiping to approve one, then Excuse approved with Undo" playing={playing} />
          </article>

          <article className="cr-tile" data-area="attend" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>who showed up.</span>
              </h3>
              <p>On time, late, excused or missed, with the time and the device.</p>
            </div>
            <TilePhone clip={CLIPS.attend} alt="The attendance roster with check-in times" playing={playing} />
          </article>

          <article className="cr-tile cr-tile-row" data-area="payouts" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>payouts to your bank.</span>
              </h3>
              <p>Straight to your org’s own Stripe account. See what’s held, what’s clearing and the next deposit.</p>
            </div>
            <TilePhone clip={CLIPS.payouts} alt="Payouts: held by Stripe, still clearing, and the next deposit" playing={playing} />
          </article>

          <article className="cr-tile cr-tile-row" data-area="upcoming" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>what’s coming up.</span>
              </h3>
              <p>Overdue first, then the week. Add one event or all of them to your phone’s calendar.</p>
            </div>
            <TilePhone clip={CLIPS.activities} alt="Activities: what needs attention, what’s happening now and the week ahead" playing={playing} />
          </article>
        </div>
      </div>
    </section>
  );
}
