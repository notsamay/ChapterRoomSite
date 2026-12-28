/// <reference types="react-dom/canary" />
import { preload } from "react-dom";

/**
 * Preloads the few font files a page's first screen sets its text in (Dec 7), so they arrive with
 * the stylesheet and the words don't reflow when they land. next/font can only preload every face
 * of a family or none, and all eight brand faces together (216 KB) held back the stylesheet on a
 * phone, so app/layout.tsx preloads none and each page names the faces it needs here. The rest load
 * as soon as the page uses them. React puts these first in the head, as it does next/font's.
 *
 * The file names are the ones next/font gives the faces in app/fonts: a hash of each file, so they
 * only change if a font file is replaced. The site tests check that every preloaded file is served;
 * if that test fails, build the site and take the new name from .next/static/media (the file with
 * the same size as the font).
 */
const FILES = {
  "cabinet-900": "491c1f69d0682fd1-s.woff2", // CabinetGrotesk-Black: the headlines
  "cabinet-800": "024695b3d2a80567-s.woff2", // CabinetGrotesk-Extrabold: the portal’s headings
  "commissioner-400": "504bdc281ee6125c-s.woff2", // Commissioner-Regular
  "commissioner-500": "094700806fcf17d3-s.woff2", // Commissioner-Medium: the lead lines
  "commissioner-600": "baf427c033bdafa1-s.woff2", // Commissioner-SemiBold: pills and eyebrows
} as const;

export type Face = keyof typeof FILES;

export default function FontPreload({ faces }: { faces: Face[] }) {
  for (const face of faces) preload(`/_next/static/media/${FILES[face]}`, { as: "font", type: "font/woff2", crossOrigin: "" });
  return null;
}
