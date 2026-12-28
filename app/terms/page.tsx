import type { Metadata, Viewport } from "next";
import LegalPage from "@/components/LegalPage";

// Notched phones: the page runs under the notch and the home indicator, and site.css keeps the
// words clear of them (the "mobile" block). Merged with the root layout's viewport.
export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The rules for using Chapter Room, for members and for the officers who run a chapter.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <LegalPage slug="terms-of-service" />;
}
