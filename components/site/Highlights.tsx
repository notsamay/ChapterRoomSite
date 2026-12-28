"use client";

import { useState } from "react";
import Pause from "./Pause";
import Title from "./Title";
import { Lifted, TilePhone } from "./Phone";
import { CLIPS } from "./media";

// How wide each lifted card shows (phone, tablet, laptop, computer), so a 2x or 3x screen picks the
// 3x cut (the -1290 files) when the 2x one would be stretched.
const FEE_PLAN_SIZES = "(max-width: 760px) calc(100vw - 76px), (max-width: 1100px) calc(48vw - 50px), (max-width: 1199px) calc(32vw - 45px), 339px";
const CARD_SIZES = "(max-width: 760px) calc(100vw - 76px), (max-width: 1100px) calc(50vw - 90px), (max-width: 1199px) calc(33.33vw - 85px), 315px";
const ATTENTION_SIZES = "(max-width: 760px) calc(100vw - 76px), (max-width: 1100px) calc(47vw - 49px), (max-width: 1199px) calc(33.33vw - 85px), 315px";

// The details, as a bento: one big tile beside smaller ones. A recording plays in the phone rising
// from a tile's bottom edge; a still is a real piece of a screen, cut with even room above and below
// and lifted off the tile, like the cards in the brand graphics. Then a strip of the smaller things. Everything shown is in the build that launches, on the demo org. The first
// public version is the one that launches, so nothing here is called new.

const SMALL: { title: string; line: string; icon: string }[] = [
  { title: "Up to 10 photos at once", line: "Picked together, sent as one grid, with a caption.", icon: "M3 5h14v10H3z M3 12l4-4 4 4 2-2 4 4" },
  { title: "See who’s typing", line: "In chats and feeds, by their nickname there.", icon: "M3 6h14v8H8l-4 3v-3H3z M7 10h.01 M10 10h.01 M13 10h.01" },
  { title: "Edit, and Undo", line: "Fix a message for 15 minutes. Bring a deleted one back.", icon: "M4 15l1-4 8-8 3 3-8 8-4 1z M11 5l3 3" },
  { title: "Drafts wait on Home", line: "Leave half a message, find it later as a draft.", icon: "M5 3h7l3 3v11H5z M12 3v3h3 M8 10h5 M8 13h3" },
  { title: "Link cards", line: "A link shows its page’s title and site.", icon: "M8 12l4-4 M7 9l-2 2a3 3 0 004 4l2-2 M13 11l2-2a3 3 0 00-4-4l-2 2" },
];

export default function Highlights() {
  const [playing, setPlaying] = useState(true);

  return (
    <section id="highlights" className="cr-band cr-g-emerald cr-highlights">
      <div className="cr-wrap">
        <div className="cr-band-head" data-reveal>
          <div className="cr-head">
            <Title eyebrow="Highlights / the details" text="the details, / already handled." />
          </div>
          <div className="cr-band-side">
            <p className="cr-sub">Tickets for guests, plans for membership fees, chats nobody can screenshot quietly, and the small things that save a minute.</p>
            <Pause playing={playing} onToggle={() => setPlaying((p) => !p)} />
          </div>
        </div>

        <div className="cr-bento cr-bento-highlights">
          <article className="cr-tile" data-area="guest" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>guest tickets.</span> <span className="cr-l2">no app needed.</span>
              </h3>
              <p>Guests scan a QR code or open a link, pay by card, and get their tickets by email. At the door, hold to admit.</p>
            </div>
            <TilePhone clip={CLIPS.guestSales} alt="Guest sales: the QR code, the guest list, and checking a guest in" playing={playing} />
          </article>

          <article className="cr-tile cr-tile-row" data-area="plan" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>payment plans,</span> <span className="cr-l2">approved by an officer.</span>
              </h3>
              <p>A member asks to split a membership fee, an officer approves it, and reminders come before each part.</p>
            </div>
            <Lifted src="/kit/ui/fee-plan.webp" hi="/kit/ui/fee-plan-1290.webp" sizes={FEE_PLAN_SIZES} alt="Fall membership fee: $300 left of $450, 1 of 3 paid, and the next two payments" w={860} h={822} />
          </article>

          <article className="cr-tile" data-area="pay" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>pay your way.</span>
              </h3>
              <p>Card, Apple Pay or bank account. Fees show before you pay, or send a link so someone else pays.</p>
            </div>
            <Lifted src="/kit/ui/fee-pay.webp" hi="/kit/ui/fee-pay-1290.webp" sizes={CARD_SIZES} alt="Pay $159.43. Includes $9.43 in fees, paid through Stripe. Pay the rest, or have someone else pay" w={860} h={432} />
          </article>

          <article className="cr-tile" data-area="points" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>points.</span>
              </h3>
              <p>For showing up, or ask for them. Officers approve, and old points can expire.</p>
            </div>
            <div className="cr-stack">
              <Lifted src="/kit/ui/points-request.webp" hi="/kit/ui/points-request-1290.webp" sizes={CARD_SIZES} alt="Tabling at the org fair: 1 request, 2 points, closes Friday" w={860} h={203} />
              <Lifted src="/kit/ui/points-going.webp" hi="/kit/ui/points-going-1290.webp" sizes={CARD_SIZES} alt="Recruitment Cookout: going, 2 points, at the society house" w={860} h={203} />
              <Lifted src="/kit/ui/points-attending.webp" hi="/kit/ui/points-attending-1290.webp" sizes={CARD_SIZES} alt="2 points for attending, earned when you’re marked present or late" w={860} h={168} />
            </div>
          </article>

          <article className="cr-tile cr-tile-night cr-tile-row" data-area="max" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>max security chats.</span> <span className="cr-l2">your name on every message.</span>
              </h3>
              <p>
                Screenshots are logged with a picture of the screen. Saving, sharing and copying are off for everyone, and
                notifications never show the words.
              </p>
              <a className="cr-tile-link" href="#security">
                How security levels work <span aria-hidden="true">→</span>
              </a>
            </div>
            <TilePhone clip={CLIPS.maxChat} alt="A Max security chat with the viewer’s name tiled across every message" playing={playing} />
          </article>

          <article className="cr-tile" data-area="attention" data-reveal>
            <div className="cr-tile-copy">
              <h3 className="cr-tile-title">
                <span>needs attention.</span>
              </h3>
              <p>One switch shows officers everything waiting: excuses, points requests, overdue fees and check-ins.</p>
            </div>
            <Lifted src="/kit/ui/needs-attention.webp" hi="/kit/ui/needs-attention-1290.webp" sizes={ATTENTION_SIZES} alt="Admin view: 9 need attention, an overdue membership fee, attendance for tonight, and tabling this week" w={860} h={841} />
          </article>
        </div>

        <ul className="cr-also" data-reveal aria-label="And the small things">
          {SMALL.map((a) => (
            <li key={a.title}>
              <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={a.icon} />
              </svg>
              <b>{a.title}</b>
              <span>{a.line}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
