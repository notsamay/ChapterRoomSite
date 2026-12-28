import type { CSSProperties } from "react";
import AutoVideo from "./AutoVideo";
import type { Clip } from "./media";

/**
 * A real recording inside the iPhone from the brand graphics: the same 3D model as the Instagram
 * posts (graphite frame, black bezel), rendered straight on with its screen cut out
 * (/kit/phone/frame.webp, 700 × 1447, and frame-1100.webp for 2x and 3x screens). Built the way the brand templates build a phone: the screen,
 * the frame over it, a faint sheen on the glass, and (on a computer) a reflection on the floor.
 * `width` is the screen's width; the frame adds 4.19% of its own width on each side.
 *
 * The reflection is a still: the bottom of the frame and of the recording's first frame, turned
 * over and faded out. It used to be a live mirror of the whole phone (-webkit-box-reflect), which
 * made the browser draw the phone and its video twice on every frame.
 */
export default function Phone({
  clip,
  alt,
  width = 300,
  keep = false,
  animate = false,
  playing = true,
  reflect = true,
}: {
  clip: Clip;
  alt: string;
  width?: number;
  keep?: boolean;
  animate?: boolean;
  playing?: boolean;
  /** The floor reflection under the phone. Off where the phone is cut by a card's edge. */
  reflect?: boolean;
}) {
  return (
    <div
      className="cr-phone"
      data-keep={keep ? "" : undefined}
      data-reflect={reflect ? "" : undefined}
      style={{ "--w": `${width}px` } as CSSProperties}
    >
      <div className="cr-phone-screen">
        <AutoVideo clip={clip} alt={alt} className={animate ? "cr-anim" : undefined} eager={keep} playing={playing} />
        <span className="cr-phone-glass" aria-hidden="true" />
      </div>
      {/* The frame is up to 376px wide, so 2x and 3x screens get the 1100px render (frame-1100.webp,
          from the same render as frame.webp); the 700px one was upscaled on phones and soft. Low
          priority: no phone with a recording is on the first screen, so the frame shouldn't be
          preloaded ahead of the cover. It still loads straight away, and every phone shares it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="cr-phone-frame"
        src="/kit/phone/frame.webp"
        srcSet="/kit/phone/frame.webp 1x, /kit/phone/frame-1100.webp 2x"
        alt=""
        aria-hidden="true"
        width={700}
        height={1447}
        decoding="async"
        fetchPriority="low"
      />
      {reflect && (
        <span className="cr-phone-floor" aria-hidden="true">
          <span className="cr-phone-floor-in">
            <span className="cr-phone-floor-screen">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className={animate ? "cr-anim" : undefined} src={clip.poster} alt="" loading="lazy" decoding="async" />
            </span>
          </span>
        </span>
      )}
    </div>
  );
}

/**
 * The phone rising from the bottom edge of a card (the bento tiles): the top of the screen shows,
 * the card's edge cuts the rest, as on the best product sites. The phone is the full model, so the
 * screen keeps its own corners, status bar and Dynamic Island instead of being cut out of it.
 */
export function TilePhone({ clip, alt, playing = true }: { clip: Clip; alt: string; playing?: boolean }) {
  return (
    <div className="cr-tile-phone">
      <Phone clip={clip} alt={alt} playing={playing} reflect={false} />
    </div>
  );
}

/** A real piece of a screen, cut with even room above and below, lifted off the card. */
export function Lifted({ src, alt, w, h, hi, sizes }: { src: string; alt: string; w: number; h: number; hi?: string; sizes?: string }) {
  // hi: the same cut at 3x (1.5 times as wide), for screens that show it at more than w pixels.
  const srcSet = hi ? `${src} ${w}w, ${hi} ${Math.round(w * 1.5)}w` : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="cr-lifted" src={src} srcSet={srcSet} sizes={hi ? sizes : undefined} alt={alt} width={w} height={h} loading="lazy" decoding="async" />
  );
}
