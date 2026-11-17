import { readFileSync } from "fs";
import { join } from "path";
import type { Metadata } from "next";

// A preview of the email a guest gets after buying tickets, filled with sample values. The template
// itself is emails/guest-tickets.html; the server fills the same placeholders when it sends.
export const metadata: Metadata = {
  title: "Email preview: guest tickets",
  robots: { index: false, follow: false },
};

const SAMPLE: Record<string, string> = {
  site: "",
  org: "Badger Design Club",
  event_title: "Winter Showcase",
  event_when: "Fri, Dec 4 · 7:00 PM",
  event_where: "Memorial Union, Great Hall",
  buyer_name: "Jordan",
  quantity_line: "2 tickets",
  are_is: "are",
  them_it: "them",
  tickets_url: "/t/sample",
  line_label: "General admission × 2",
  line_amount: "$30.00",
  fees: "$2.14",
  total: "$32.14",
  card: "Visa •••• 4242",
  paid_on: "Nov 16, 2026",
  order_ref: "CR-48213",
  preheader: "2 tickets for Winter Showcase, Fri, Dec 4. Open the link at the door to get in.",
};

export default function GuestTicketsEmailPreview() {
  const html = readFileSync(join(process.cwd(), "emails/guest-tickets.html"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k: string) => SAMPLE[k] ?? "");
  return (
    <div style={{ minHeight: "100dvh", background: "#f6f2e9", padding: "24px 0" }}>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "0 16px", fontFamily: "Commissioner, system-ui, sans-serif", color: "#273043" }}>
        <p style={{ margin: "0 0 4px", fontSize: 13, color: "#4e7a54", fontWeight: 600 }}>Email preview · sample values</p>
        <p style={{ margin: 0, fontSize: 15 }}>
          <strong style={{ color: "#123a2e" }}>Chapter Room Tickets</strong> &lt;tickets@joinchapterroom.com&gt; · Reply-To: {SAMPLE.org}
        </p>
        <p style={{ margin: "2px 0 16px", fontSize: 15, color: "#123a2e", fontWeight: 600 }}>Your tickets for {SAMPLE.event_title}</p>
      </div>
      <iframe title="Guest tickets email" srcDoc={html} style={{ display: "block", width: "100%", height: 1080, border: 0 }} />
    </div>
  );
}
