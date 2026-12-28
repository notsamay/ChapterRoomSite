// Real recordings of the app, made in its demo harness. The newer ones (groupChat, eventCheckin,
// activities, createEvent, feePlan, guestSales, adminView, maxChat, excuseSwipe) are from the current
// build, on the demo org Lakeshore Debate Society, and are the ones the home page uses. The older
// clips show an earlier demo chapter (its real name, "dues" and Greek-life words on screen), so keep
// them off the page. Every clip lives in /public/media with a poster frame of the same name.

export type Clip = { src: string; poster: string };

// The clips the home page shows were encoded again (Dec 7) from the original recordings, at their
// full 860 × 1864 (430 × 932 points at 2x; feed and albums at 780, from their higher-quality
// masters), with WebP posters from the first frame. The older JPEG posters stay for the rest.
const clip = (name: string, poster: "jpg" | "webp" = "jpg"): Clip => ({ src: `/media/${name}.mp4`, poster: `/media/${name}-poster.${poster}` });

export const CLIPS = {
  tour: clip("tour"),
  chat: clip("chat"),
  cross: clip("cross"),
  albums: clip("albums", "webp"),
  checkin: clip("checkin"),
  vouchers: clip("vouchers"),
  poll: clip("poll"),
  feed: clip("feed", "webp"),
  secOff: clip("sec-off"),
  secMedium: clip("sec-medium"),
  secMax: clip("sec-max"),
  rules: clip("rules"),
  geo: clip("geo"),
  attend: clip("attend"),
  pay: clip("pay"),
  duesPlan: clip("dues-plan"),
  merch: clip("merch"),
  payouts: clip("payouts"),
  setupStart: clip("setup-start"),
  setupCodes: clip("setup-codes"),
  setupJoin: clip("setup-join"),
  tileAdmin: clip("tile-admin"),
  tileUpcoming: clip("tile-upcoming"),
  tileExcuses: clip("tile-excuses"),
  tilePowers: clip("tile-powers"),
  tileReports: clip("tile-reports"),
  tilePaid: clip("tile-paid"),
  eventCheckin: clip("event-checkin", "webp"),
  activities: clip("activities", "webp"),
  feePlan: clip("fee-plan", "webp"),
  guestSales: clip("guest-sales", "webp"),
  maxChat: clip("max-chat", "webp"),
  excuseSwipe: clip("excuse-swipe", "webp"),
  groupChat: clip("group-chat", "webp"),
  createEvent: clip("create-event"),
  adminView: clip("admin-view", "webp"),
} satisfies Record<string, Clip>;

export const STILLS = {
  screenshotLog: "/media/still-screenshot-log.jpg",
  recordingBlur: "/media/still-recording-blur.jpg",
  mentionRush: "/media/mention-rush.jpg",
  appIcon: "/media/app-icon.png",
};
