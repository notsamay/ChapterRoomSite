import type { Metadata, Viewport } from "next";
import LegalPage from "@/components/LegalPage";

// Notched phones: the page runs under the notch and the home indicator, and site.css keeps the
// words clear of them (the "mobile" block). Merged with the root layout's viewport.
export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "What Chapter Room collects, why, who in your chapter can see it, and what you can do about it.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return <LegalPage slug="privacy-policy" />;
}
