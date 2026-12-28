"""Makes the pictures behind the site's sections (public/kit/ground/), used by app/site.css.

  grain-*.webp   the grain as a plain see-through texture, matched to what public/kit/grain-soft.png
                 looked like blended in with soft-light on each ground
  grid-*.webp    the faint 18px grid in a section's corners: 1.5px lines, gone 440px from the corner

    pip install pillow numpy && python3 scripts/make-grounds.py
"""
import numpy as np
from PIL import Image

OUT = "public/kit/ground/"
save = lambda im, name, **k: Image.fromarray(im).save(OUT + name, lossless=True, quality=100, method=6, **k)

# Grain: white where the old texture was light, black where it was dark. (white, black, lift)
s = np.asarray(Image.open("public/kit/grain-soft.png").convert("RGBA")).astype(float)[..., 0] / 255
for name, (w, b, lift) in {"emerald": (0.055, 0.18, 0.5), "night": (0.03, 0.22, 0.5), "ivory": (0.11, 0.018, 0)}.items():
    im = np.zeros((128, 128, 4), np.uint8)
    im[..., :3] = np.where(s > 0.5, 255, 0)[..., None]
    im[..., 3] = np.where(s > 0.5, np.round((2 * s - 1) * w * 255 + lift), np.round(np.maximum(0, (1 - 2 * s) * b * 255 - lift)))
    save(im, f"grain-{name}.webp", exact=True)

# Grid: 450px boxes (25 squares) for the corners; on a phone one 468px box holds both.
BOX, FADE = 450, 440
fade = lambda x, y: np.clip(1 - np.hypot(x, y) / FADE, 0, 1)


def grid(width, mask, rgb, alpha, dpr):
    px = (np.arange(int(width * dpr)) + 0.5) / dpr
    py = (np.arange(int(BOX * dpr)) + 0.5) / dpr
    v = np.where(px % 18 < 1.5, alpha, 0)[None, :]
    h = np.where(py % 18 < 1.5, alpha, 0)[:, None]
    x, y = np.meshgrid(px, py)
    a = np.round(255 * (1 - (1 - v) * (1 - h)) * mask(x, y)).astype(np.uint8)
    im = np.zeros((*a.shape, 4), np.uint8)
    im[..., :3], im[..., 3] = rgb, a
    im[a == 0] = 0
    return im


for name, rgb, alpha in (("light", (255, 255, 255), 0.05), ("dark", (18, 58, 46), 0.055), ("night", (255, 255, 255), 0.045)):
    for k, (cx, cy) in {"tl": (0, 0), "tr": (1, 0), "bl": (0, 1), "br": (1, 1)}.items():
        for d in (1, 2):
            save(grid(BOX, lambda x, y: fade(x - cx * BOX, y - cy * BOX), rgb, alpha, d), f"grid-{name}-{k}@{d}x.webp")
    for k, cy in (("t", 0), ("b", 1)):
        for d in (2, 3):
            both = lambda x, y: 1 - (1 - fade(x, y - cy * BOX)) * (1 - fade(x - 390, y - cy * BOX))
            save(grid(468, both, rgb, alpha, d), f"grid-{name}-phone-{k}@{d}x.webp")
