import Showcase, { type ShowcaseTab } from "./Showcase";
import { CLIPS } from "./media";

const FEATURES: ShowcaseTab[] = [
  {
    title: "Messages",
    short: "Chats",
    line: "A chat for the whole org, one for every committee, and chats with other orgs on campus. Replies, reactions, polls and photos.",
    caption: "A chat for the whole org, one for every committee, and chats with other orgs on campus.",
    clip: CLIPS.groupChat,
    alt: "A group chat with a poll and replies, then the attach menu: photos, a poll, an event or a voucher",
    ms: 7600,
  },
  {
    title: "Feeds",
    line: "Announcements from a few, read by everyone. Replies on, reactions only or broadcast only.",
    caption: "Announcements from a few, read by everyone.",
    clip: CLIPS.feed,
    alt: "Posting to Announcements as reactions come in",
    ms: 6500,
  },
  {
    title: "Albums",
    line: "Photos from every event, for members only.",
    clip: CLIPS.albums,
    alt: "Opening the Fall Retreat album",
    ms: 5933,
  },
  {
    title: "Events",
    line: "RSVP, then check in when you’re actually there. Spoofed locations get rejected.",
    caption: "RSVP, then check in when you’re actually there. Spoofed locations get rejected.",
    clip: CLIPS.eventCheckin,
    alt: "Opening Founders Day Dinner and checking in",
    ms: 6600,
  },
  {
    title: "Membership fees",
    short: "Fees",
    line: "Set a fee for the whole org or one role. Members pay by card, Apple Pay or bank account, in full or in parts.",
    caption: "Members pay by card, Apple Pay or bank account, in full or in parts.",
    clip: CLIPS.feePlan,
    alt: "Paying payment 2 of 3 of the Fall membership fee",
    ms: 6900,
  },
  {
    title: "Activities",
    line: "Events, membership fees, merch and polls in one list, with what needs you at the top.",
    caption: "Events, membership fees, merch and polls in one list, with what needs you at the top.",
    clip: CLIPS.activities,
    alt: "Activities: what needs attention, what’s happening now, and the week ahead, then opening an event",
    ms: 11300,
  },
];

const EVENTS: ShowcaseTab[] = [
  { title: "The officer sets the rules", line: "Name, time, place and who it’s for. Then required or not, the check-in radius, and when late starts.", clip: CLIPS.createEvent, alt: "Making an event: its name, when, where, who can see it, then the officer settings", ms: 15000 },
  { title: "Check in when you get there", line: "Check-in opens near the start. Inside the radius, one tap and you’re counted.", clip: CLIPS.eventCheckin, alt: "Opening Founders Day Dinner and checking in at Memorial Union", ms: 6600 },
  { title: "Attendance fills itself", line: "On time, late or excused, with the time and device for each.", clip: CLIPS.attend, alt: "The attendance roster with check-in times", ms: 6300 },
];

const MONEY: ShowcaseTab[] = [
  { title: "Pay in full or in parts", line: "Ask for a payment plan, an officer approves it, and you pay each part when it’s due. Or have someone else pay.", clip: CLIPS.feePlan, alt: "Paying payment 2 of 3 of the Fall membership fee", ms: 6900 },
  { title: "Guest tickets", line: "Guests buy from a link or a QR code, with no app. Let them in at the door.", clip: CLIPS.guestSales, alt: "Guest sales: the QR code, the guest list, and checking a guest in", ms: 12700 },
  { title: "Payouts to your org", line: "Officers see what is held, what is clearing, and when the next deposit lands.", clip: CLIPS.payouts, alt: "The Payouts screen: $4,180 held by Stripe and the next deposit", ms: 6933 },
];

export function Features() {
  return (
    <Showcase
      id="features"
      eyebrow="Inside the app / real recordings"
      title="everything your org / runs on."
      subtitle="Recorded in the app on a sample org. Pick one, or let it play."
      tabs={FEATURES}
      phoneGrid
      flip
    />
  );
}

export function Events() {
  return (
    <Showcase
      id="events"
      eyebrow="Activities / events and check-in"
      title="show up. / you’re checked in."
      subtitle="Officers set a radius and a window. Members check in when they’re actually there, and spoofed locations get rejected."
      tabs={EVENTS}
      flip
      hideOnPhone
      ground="ivory"
    />
  );
}

export function Money() {
  return (
    <Showcase
      id="money"
      eyebrow="Activities / vouchers"
      title="membership fees, / without the chase."
      subtitle="Members pay by card, Apple Pay or bank account, in full or on a plan. Payments run through Stripe, every fee shows before anyone pays, and the money goes to your org’s own account."
      tabs={MONEY}
      flip
      hideOnPhone
      ground="emerald"
    />
  );
}

/** Chats and feeds: its own layout, in Talk.tsx. Desktop only. */
export { default as ChatsAndFeeds } from "./Talk";
