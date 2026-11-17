import type { Metadata } from "next";
import GuestBuy from "@/components/guest/GuestBuy";
import "../../pay/pay.css";
import "../../guest.css";

// Guest tickets: joinchapterroom.com/v/<link>. An officer turns on guest sales for a ticket or merch
// voucher and shares this link, so people outside the org can buy without an account.
export const metadata: Metadata = {
  title: "Tickets",
  description: "Buy tickets through Chapter Room.",
  // Shared on purpose, but not something search engines should list or other sites should see.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function GuestBuyPage({ params }: { params: { slug: string } }) {
  return <GuestBuy slug={params.slug} />;
}
