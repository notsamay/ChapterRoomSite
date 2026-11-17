import type { Metadata } from "next";
import GuestTickets from "@/components/guest/GuestTickets";
import "../../pay/pay.css";
import "../../guest.css";

// A guest's tickets: joinchapterroom.com/t/<token>, the link in their confirmation email.
export const metadata: Metadata = {
  title: "Your tickets",
  description: "Your Chapter Room tickets.",
  // Private: the address is the ticket, so it must never be indexed or sent on to another site.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function GuestTicketsPage({ params }: { params: { token: string } }) {
  return <GuestTickets token={params.token} />;
}
