import type { Metadata, Viewport } from "next";
import DocShell from "@/components/DocShell";

// Notched phones: the page runs under the notch and the home indicator, and site.css keeps the
// words clear of them (the "mobile" block). Merged with the root layout's viewport.
export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Support",
  description: "Get help with Chapter Room: contact support, delete your account, make a privacy request, and answers to common questions.",
  alternates: { canonical: "/support" },
};

const EMAIL = "support@joinchapterroom.com";

const FAQ: { group: string; items: [string, string][] }[] = [
  {
    group: "General",
    items: [
      ["When does it launch?", "Spring 2027, on iPhone and Android, for student orgs at any school. Join the waiting room and we’ll tell you when your org can start."],
      ["Is it only for Greek life?", "No. Roles, groups and powers work for any student org: clubs, teams, student government, honor societies and Greek chapters."],
    ],
  },
  {
    group: "Membership fees and money",
    items: [
      ["Where does membership fee money go?", "Straight to your org’s own Stripe account, then your org’s bank. Your org always gets the price its officers set."],
      ["Can members pay in parts?", "Yes. A member asks for a payment plan, an officer approves it, and the member pays each part when it’s due. Members can also send a link so a parent or anyone else pays for them."],
      ["What does it cost to pay?", "The app is free. When you pay, Stripe’s processing fee and a small Chapter Room service fee are added to the price, and the total is shown before you pay. You can pay by card, Apple Pay or bank account."],
    ],
  },
  {
    group: "Privacy and security",
    items: [
      [
        "Can someone screenshot our chats?",
        "In Medium and Max spaces, a screenshot is logged with a picture of the screen, a notice goes in the chat, and officers see it (on Android, from Android 14). On iPhone, screen recordings blur and get logged too. Max tiles the viewer’s name over every message and photo, turns off saving, sharing and copying for everyone, and on Android blocks screenshots outright.",
      ],
      [
        "Is my location tracked?",
        "Never in the background. The app reads your location when you tap Check in for an event or vote in a poll set to Max, to confirm you’re there. If you’ve already allowed it, the app also uses it to show how far away you are, and officers can use it when they pick an event’s address. For a check-in, the location is kept with your attendance, and officers who manage excuses and payments can see it, along with the time, how accurate the reading was and the device. For a Max poll it isn’t kept. Spoofed locations are rejected.",
      ],
    ],
  },
  {
    group: "For officers",
    items: [
      ["How do members join?", "Each role has its own invite code, and it changes every day. Whoever joins with it lands in that role."],
      ["Can we set it up ourselves?", "Yes. Tap Start a chapter, pick your roles and groups, and send each role its code. It takes about 20 minutes."],
    ],
  },
];

export default function SupportPage() {
  return (
    <DocShell path="/support" eyebrow="Chapter Room / help" title="support." lead="Questions, a problem in the app, or a request about your data. Here’s how to reach us.">
      <div className="cr-support">
        <div className="cr-support-cards">
          <section className="cr-card cr-card-cream">
            <h2>email us.</h2>
            <p>Write to us about anything: a bug, your org’s setup, payments or your account.</p>
            <a className="cr-card-btn" href={`mailto:${EMAIL}`}>
              {EMAIL}
            </a>
          </section>
          <section className="cr-card">
            <h2>delete your account.</h2>
            <p>
              You can delete your account yourself, from inside the app, under Profile › Privacy and safety. You don’t have to email anyone.
            </p>
            <a className="cr-card-link" href="/privacy#7-how-long-we-keep-information">
              What deleting removes
            </a>
          </section>
          <section className="cr-card">
            <h2>privacy requests.</h2>
            <p>
              To access, correct, delete or get a copy of your information, email us with the subject line “Privacy
              request”.
            </p>
            <a className="cr-card-link" href={`mailto:${EMAIL}?subject=Privacy%20request`}>
              Send a privacy request
            </a>
          </section>
        </div>

        <div className="cr-faq">
          <h2 className="cr-h2">common questions.</h2>
          {FAQ.map((g) => (
            <section key={g.group} className="cr-faq-group">
              <h3>{g.group}</h3>
              {g.items.map(([q, a]) => (
                <details key={q}>
                  <summary>
                    <span>{q}</span>
                    <i aria-hidden="true" />
                  </summary>
                  <p>{a}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      </div>
    </DocShell>
  );
}
