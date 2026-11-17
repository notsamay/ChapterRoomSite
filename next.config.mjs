/** @type {import('next').NextConfig} */
const nextConfig = {
  // The end-to-end tests build into their own folder (NEXT_DIST_DIR=.next-e2e), so they never
  // clash with a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
};
export default nextConfig;
