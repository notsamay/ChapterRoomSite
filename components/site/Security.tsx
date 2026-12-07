"use client";

import Phone from "./Phone";
import Title from "./Title";
import { CLIPS } from "./media";
import { useAutoTabs, useInView } from "./useAutoTabs";

const LEVELS = [
  {
    title: "Off",
    line: "Nothing is logged. Screenshots and saving work like any other app. For the everyday group chat.",
    clip: CLIPS.groupChat,
    alt: "An everyday group chat with security Off",
    ms: 7600,
  },
  {
    title: "Medium",
    line: "Every screenshot is logged with a picture of the screen. A notice goes in the chat saying who took it, and officers see it in Needs attention. Saving photos is logged too.",
    clip: CLIPS.adminView,
    alt: "Admin view on Home: two chats each show a screenshot to review",
    ms: 9200,
  },
  {
    title: "Max",
    line: "Everything in Medium, plus the viewer’s own name tiled over every message and photo. Saving, sharing and copying are off for everyone, officers included, and notifications never show the words.",
    clip: CLIPS.maxChat,
    alt: "A Max security chat with the viewer’s name tiled across every message",
    ms: 10000,
  },
];
const DURATIONS = LEVELS.map((l) => l.ms);

export default function Security() {
  const { ref, inView, visits } = useInView<HTMLElement>();
  const { current, stopped, pick } = useAutoTabs(DURATIONS, inView);
  const level = LEVELS[current];

  return (
    <section ref={ref} id="security" className="cr-section cr-page cr-g-black cr-on-dark">
      <div className="cr-wrap cr-split">
        <div className="cr-split-l">
          <div className="cr-head" data-reveal>
            <Title eyebrow="Privacy / security levels" text="what’s said in the room / stays in the room." />
            <p className="cr-sub">
              Every chat, feed, album and poll has its own security level. Officers pick Off, Medium or Max, and
              everyone in the space sees the level at the top of it.
            </p>
          </div>
          <div role="tablist" aria-label="Security levels" className="cr-tabs cr-tabs-dark cr-tabs-scroll" data-reveal>
            {LEVELS.map((l, i) => {
              const on = i === current;
              return (
                <button key={l.title} type="button" role="tab" aria-selected={on} onClick={() => pick(i)} className="cr-tab">
                  <span className="cr-tab-title">{l.title}</span>
                  {on && (
                    <>
                      <span className="cr-tab-line">{l.line}</span>
                      <span
                        key={`${current}-${stopped}-${visits}`}
                        aria-hidden="true"
                        className="cr-tab-bar"
                        style={{
                          animationDuration: stopped ? "0s" : `${l.ms / 1000}s`,
                          animationPlayState: inView || stopped ? "running" : "paused",
                        }}
                      />
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {/* Phones: the levels sit in one row of short buttons, and the picked level's line reads under them.
              All three lines share one spot, so the page doesn't jump as the levels change. */}
          <div className="cr-sec-lines">
            {LEVELS.map((l, i) => (
              <p key={l.title} className="cr-sec-line" data-on={i === current} aria-hidden={i !== current}>
                {l.line}
              </p>
            ))}
          </div>
        </div>
        <div className="cr-sec-panel cr-split-r" data-reveal>
          <div className="cr-sec-glow" aria-hidden="true" />
          <div className="cr-sec-stage">
            <Phone key={`${current}-${visits}`} clip={level.clip} alt={level.alt} width={345} animate />
          </div>
        </div>
      </div>
    </section>
  );
}
