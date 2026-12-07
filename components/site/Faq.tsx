import Title from "./Title";

// The questions people ask before they sign up, answered the same way as the support page
// (app/support/page.tsx). Plain <details>, so they open with a tap, a click or the keyboard.
const QUESTIONS: [string, string][] = [
  [
    "Is it free?",
    "The app is free for every student org: no subscription and no price per member. When someone pays a membership fee or buys a ticket, Stripe’s processing fee and a small Chapter Room service fee are added to the price, and the total shows before they pay.",
  ],
  ["When can my org use it?", "Spring 2027, at any school. Join the waiting room and we’ll tell you when your org can start."],
  [
    "Is it only for Greek life?",
    "No. Roles, groups and powers work for any student org: clubs, teams, student government, honor societies and Greek chapters. Pick your org’s type and they’re set up to match.",
  ],
  ["Is it on Android?", "Yes, on iPhone and Android. Officers can also use the web portal from any computer."],
  ["Where does the money go?", "Straight to your org’s own Stripe account, then your org’s bank. Officers see what’s held, what’s clearing and when the next deposit lands."],
];

export default function Faq() {
  return (
    <section id="faq" className="cr-band cr-g-emerald cr-faq-band">
      <div className="cr-wrap cr-faq-grid">
        <div className="cr-head" data-reveal>
          <Title eyebrow="Questions / answered" text="before you / sign up." />
          <p className="cr-sub">
            More on the <a href="/support">support page</a>.
          </p>
        </div>
        <div className="cr-qa-list" data-reveal>
          {QUESTIONS.map(([q, a]) => (
            <details key={q} className="cr-qa-item">
              <summary>
                <span>{q}</span>
                <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                  <path d="M3 9h12M9 3v12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
