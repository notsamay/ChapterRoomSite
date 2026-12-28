import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./site.css";
import "./legal.css";

// The brand faces, self-hosted: Cabinet Grotesk for headlines and the wordmark,
// Commissioner for everything else.
// Not preloaded as families (Dec 7): next/font preloads every face of a family, so all eight
// (216 KB) went out at high priority on every page, ahead of the stylesheet and the opening
// screen, and held back the first paint on a phone on 4G. Each page now preloads only the faces
// its first screen sets text in (components/site/FontPreload.tsx); the rest load as soon as the
// page uses them (the home page never uses Cabinet 500 or 700, so those no longer load there).
const cabinet = localFont({
  src: [
    { path: "./fonts/CabinetGrotesk-Medium.woff2", weight: "500" },
    { path: "./fonts/CabinetGrotesk-Bold.woff2", weight: "700" },
    { path: "./fonts/CabinetGrotesk-Extrabold.woff2", weight: "800" },
    { path: "./fonts/CabinetGrotesk-Black.woff2", weight: "900" },
  ],
  display: "swap",
  variable: "--font-cabinet",
  preload: false,
});

const commissioner = localFont({
  src: [
    { path: "./fonts/Commissioner-Regular.woff2", weight: "400" },
    { path: "./fonts/Commissioner-Medium.woff2", weight: "500" },
    { path: "./fonts/Commissioner-SemiBold.woff2", weight: "600" },
    { path: "./fonts/Commissioner-Bold.woff2", weight: "700" },
  ],
  display: "swap",
  variable: "--font-commissioner",
  preload: false,
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://joinchapterroom.com";

const description =
  "Chats, feeds, events with check-in, membership fees and albums. Everything your student org runs on, in one app. Launching spring 2027 on iPhone and Android.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Chapter Room — Run your whole org from one place",
    template: "%s · Chapter Room",
  },
  description,
  applicationName: "Chapter Room",
  keywords: [
    "fraternity chapter management app",
    "sorority chapter app",
    "student org app",
    "club management app",
    "attendance check-in",
    "membership fees",
    "geofenced check-in",
  ],
  authors: [{ name: "Chapter Room" }],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Chapter Room",
    title: "Chapter Room — Run your whole org from one place",
    description,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Chapter Room" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Chapter Room — Run your whole org from one place",
    description,
    images: ["/og.png"],
  },
  icons: {
    icon: [{ url: "/media/app-icon.png", type: "image/png" }],
    apple: [{ url: "/media/app-icon.png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#123A2E",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // suppressHydrationWarning: the splash sets data-splash on <html> before React loads (see Splash.tsx).
  return (
    <html lang="en" className={`${cabinet.variable} ${commissioner.variable}`} suppressHydrationWarning>
      <body className="bg-pine font-sans text-cream antialiased">{children}</body>
    </html>
  );
}
