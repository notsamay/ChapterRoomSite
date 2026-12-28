import FontPreload from "./FontPreload";
import HeroParallax from "./HeroParallax";
import Title from "./Title";

/**
 * The cover, built like the best product sites: the words on the left (the two-tone headline, one
 * line under it, one button, a short note), and the product on the right,
 * filling the first screen: Activities from the 3D model in front, and a chat behind it turned the
 * other way (as in the brand graphics). Both are renders of the 3D model with real screens. Nothing
 * floats over them.
 */
export default function Hero() {
  return (
    <section id="top" className="cr-hero cr-cover cr-g-emerald">
      {/* Loading (Dec 7): the cover's two backgrounds are only found once the stylesheet has
          arrived, so they came in late on a phone. The grain is on the splash and every green and
          ivory ground; the faint CR is the largest thing on the first screen, so it is what the
          browser times as the page's main paint. React moves these into the head. */}
      <link rel="preload" as="image" href="/kit/ground/grain-emerald.webp" fetchPriority="high" />
      <link rel="preload" as="image" href="/kit/cr-mark-cream.webp" fetchPriority="high" />
      {/* The headline and the line under it: the largest words on the first screen. */}
      <FontPreload faces={["cabinet-900", "commissioner-500"]} />
      <div className="cr-hero-grid">
        <div className="cr-hero-copy">
          <Title as="h1" className="cr-hero-title" text="run your whole org / from one place." />
          <p className="cr-hero-lead">
            Chats, feeds, events with check-in, membership fees and albums, in one app. Built for clubs, teams, councils
            and chapters.
          </p>
          <div className="cr-hero-actions">
            <a href="#join" className="cr-btn">
              Join the waiting room
            </a>
            <a href="#features" className="cr-link">
              See how it works <span aria-hidden="true">→</span>
            </a>
          </div>
          <p className="cr-hero-note">Free for student orgs at any school. On iPhone and Android.</p>
        </div>

        <div className="cr-hero-stage" role="group" aria-label="Chapter Room on iPhone">
          {/* As in the brand graphics: Activities in front, turned one way; a chat behind it, turned
              the other way and shaded; both from the 3D model, with their reflections on the floor. */}
          <div className="cr-hero-phone" data-side="back">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/kit/phone/hero-back.webp" alt="A chat with a poll, replies and reactions" width={894} height={1857} decoding="async" />
          </div>
          <div className="cr-hero-phone" data-side="front">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/kit/phone/hero-front.webp"
              alt="Activities: what needs attention, what’s happening now, and the week ahead"
              width={894}
              height={1857}
              decoding="async"
            />
          </div>
        </div>
      </div>

      <HeroParallax />
    </section>
  );
}
