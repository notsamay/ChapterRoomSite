import type { Metadata } from "next";
import PayLink from "@/components/pay/PayLink";
import "../pay.css";

// A payment link: joinchapterroom.com/pay/<token>. A member shares it from the app and someone else
// (a parent, say) pays that member's voucher here by card, with no account and no app. The page
// itself knows nothing; everything it shows comes from the app's pay-link function, by token.
export const metadata: Metadata = {
  title: "Pay",
  description: "Pay a Chapter Room voucher for a member.",
  // A private link: nothing here should be indexed or leak its address to other sites.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PayPage({ params }: { params: { token: string } }) {
  return <PayLink token={params.token} />;
}
