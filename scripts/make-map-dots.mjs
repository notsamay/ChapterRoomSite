// Draws the waiting-room map's dot grid (GRID_HEAT in components/site/map-data.ts) to
// public/kit/map-dots-960.png and -1920.png, exactly as the page used to draw it as SVG paths.
// Then save each as lossless WebP (any converter; colour #123A2E, transparent ground).
//   node scripts/make-map-dots.mjs
import { chromium } from "playwright-core";
import fs from "node:fs";

const src = fs.readFileSync("components/site/map-data.ts", "utf8");
const heat = JSON.parse(src.match(/GRID_HEAT[^=]*= (\[\[.*\]\]);?/s)[1]);
const dots = heat.map(([o, d]) => `<path d="${d}" fill="none" stroke="#123A2E" stroke-opacity="${o}" stroke-width="4.4" stroke-linecap="round"/>`).join("");
const browser = await chromium.launch();
for (const scale of [1, 2]) {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 600 }, deviceScaleFactor: scale })).newPage();
  await page.setContent(`<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600" width="960" height="600" style="display:block">${dots}</svg>`);
  await page.screenshot({ path: `public/kit/map-dots-${960 * scale}.png`, omitBackground: true });
}
await browser.close();
