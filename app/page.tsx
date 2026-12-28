import type { Viewport } from "next";
import SiteFooter from "@/components/sections/SiteFooter";
import Faq from "@/components/site/Faq";
import Hero from "@/components/site/Hero";
import Hierarchy from "@/components/site/Hierarchy";
import Highlights from "@/components/site/Highlights";
import Launch from "@/components/site/Launch";
import Nav from "@/components/site/Nav";
import Officers from "@/components/site/Officers";
import Reveal from "@/components/site/Reveal";
import { Features } from "@/components/site/Rivers";
import Security from "@/components/site/Security";
import Setup from "@/components/site/Setup";
import Splash from "@/components/site/Splash";
import SplashMark from "@/components/site/SplashMark";

// Notched phones: the page runs under the notch and the home indicator, and site.css keeps the
// words clear of them (the "mobile" block). Merged with the root layout's viewport.
export const viewport: Viewport = { viewportFit: "cover" };

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Chapter Room",
  applicationCategory: "BusinessApplication",
  operatingSystem: "iOS, Android",
  description:
    "Chats, feeds, events with location check-in, membership fees with payment plans, guest tickets and albums, in one app for student orgs.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home() {
  return (
    <div className="cr-site">
      <script
        type="application/ld+json"
        // Static, author-controlled object — no user input reaches this.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <Splash>
        <SplashMark />
      </Splash>
      <Nav />
      <main>
        {/* Grounds alternate so no two neighbours share a colour, on every screen size. The three
            grounds are the brand kit's: green (cr-g-emerald), ivory (cr-g-ivory) and night
            (cr-g-black, Security only): green, ivory, green, ivory, green, ivory, night, green,
            ivory, then the night footer. The CR watermark is on the cover only.
            The order follows what people ask, in turn: what is it, what does it do, what's it like
            for officers, how is it organised, how long does it take to set up, is it private,
            what about cost and timing, and where do I sign up. */}
        <Hero />
        <Features />
        <Highlights />
        <Officers />
        <Hierarchy />
        <Setup />
        <Security />
        <Faq />
        <Launch />
      </main>
      <SiteFooter />
      <Reveal />
    </div>
  );
}
