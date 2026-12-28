import { CASTLE, LOGO_H, LOGO_STOPS, LOGO_W, WORDMARK } from "./splashLogo";

/** The lockup on the opening screen, drawn from its outlines (see Splash.tsx). */
export default function SplashMark() {
  return (
    <svg className="cr-splash-logo" viewBox={`0 0 ${LOGO_W} ${LOGO_H}`} focusable="false">
      <defs>
        <linearGradient id="cr-splash-ink" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="996.5">
          {LOGO_STOPS.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <path fill="url(#cr-splash-ink)" fillRule="evenodd" d={CASTLE} />
      <path fill="url(#cr-splash-ink)" fillRule="evenodd" d={WORDMARK} />
    </svg>
  );
}
