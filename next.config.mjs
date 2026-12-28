// Caching for the files in public/ (Dec 7). Next serves them with `max-age=0`, so every visit
// asked the server again for each picture, recording and script, one round trip each, even when
// nothing had changed. These files keep their names when they change (no fingerprint in the
// name, unlike /_next/static), so they can't be cached for long: for an hour the browser uses its
// copy without asking; after that, for up to a week, it still shows its copy straight away and
// checks for a newer one in the background, so a replaced file shows up on the next visit.
// Fonts are under /_next/static (next/font), which Next already caches for good.
const PUBLIC_ASSET_CACHE = "public, max-age=3600, stale-while-revalidate=604800";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The end-to-end tests build into their own folder (NEXT_DIST_DIR=.next-e2e), so they never
  // clash with a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return ["/kit/:path*", "/media/:path*", "/samples/:path*"].map((source) => ({
      source,
      headers: [{ key: "Cache-Control", value: PUBLIC_ASSET_CACHE }],
    }));
  },
};
export default nextConfig;
