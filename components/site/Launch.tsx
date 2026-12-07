import { CAMPUSES, GRID_HEAT, SCHOOLS } from "./map-data";
import MapPicker from "./MapPicker";
import WaitingRoom from "./WaitingRoom";
import Title from "./Title";

const CREAM = "#F6F2E9";
const DEEP = "#123A2E";
const widthFor = (label: string, sub: string) => Math.max(label.length * 7 + 28, sub.length * 5.7 + 28);

// Every school is the same kind of dot (Chapter Room isn't limited to a few campuses). The three
// that used to be launch pins join the rest.
const ALL = [...SCHOOLS, ...CAMPUSES.map(({ label, name, x, y }) => ({ label, name, x, y }))];

// School dots are shaded like the grid: darker where schools cluster, lighter where they stand alone.
const SCHOOL_SHADE = (() => {
  const sigma = 48;
  const d = ALL.map((a) =>
    ALL.reduce((sum, b) => sum + Math.exp(-((a.x - b.x) ** 2 + (a.y - b.y) ** 2) / (2 * sigma * sigma)), 0)
  );
  const max = Math.max(...d);
  return d.map((v) => +(0.28 + 0.5 * Math.min(1, (v - 1) / (max - 1 || 1)) ** 0.7).toFixed(3));
})();

/** A two-line emerald label pinned to a dot, shown on hover or focus. `caret` points it down at the dot. */
function Tip({ label, sub, x, y, w, caret, on }: { label: string; sub: string; x: number; y: number; w: number; caret?: number; on?: boolean }) {
  return (
    <g className={on ? "tip on" : "tip"} aria-hidden="true">
      <rect x={x} y={y} width={w} height={40} rx={10} fill={DEEP} />
      {caret !== undefined && <path d={`M${caret - 6} ${y + 40}h12l-6 6z`} fill={DEEP} />}
      <text x={x + w / 2} y={y + 17} textAnchor="middle" fill={CREAM}>
        {label}
      </text>
      <text className="tip-sub" x={x + w / 2} y={y + 31} textAnchor="middle" fill={CREAM}>
        {sub}
      </text>
    </g>
  );
}

/** The US as a fine emerald dot grid with every school as a darker dot. The grid darkens where the
 *  schools are. Picking a school fills it into the waiting room. */
function LaunchMap() {
  return (
    <MapPicker>
      <svg
        className="cr-map"
        viewBox="0 0 960 600"
        role="group"
        aria-label="Dot map of the United States with a dot for each school. Choose a school to add it to the waiting room."
      >
        {/* The dot grid, darker where the schools are and fading out where there are none. */}
        {GRID_HEAT.map(([o, d]) => (
          <path key={o} d={d} fill="none" stroke={DEEP} strokeOpacity={o} strokeWidth={4.4} strokeLinecap="round" style={{ pointerEvents: "none" }} />
        ))}
        {ALL.map((s, i) => {
          const sub = "Click to join the waiting room";
          const w = widthFor(s.name, sub);
          const x = Math.min(Math.max(s.x - w / 2, 4), 956 - w);
          return (
            <g key={s.label} className="cp" data-school={s.name} tabIndex={0} role="button" aria-label={`${s.name}: add to the waiting room`}>
              <circle className="hit" cx={s.x} cy={s.y} r={11} />
              <circle className="ring" cx={s.x} cy={s.y} r={9} />
              <circle className="sd" cx={s.x} cy={s.y} r={3.1} fill={DEEP} fillOpacity={SCHOOL_SHADE[i]} />
              <Tip label={s.name} sub={sub} x={x} y={s.y - 56} w={w} caret={s.x} />
            </g>
          );
        })}
      </svg>
    </MapPicker>
  );
}

export default function Launch() {
  return (
    <section id="launch" className="cr-launch cr-page cr-g-ivory">
      <div className="cr-launch-in">
        {/* One graphic: a cream panel holding the headline, the waiting room and the map. */}
        <div className="cr-launch-gfx">
          <div className="cr-head cr-launch-head" data-reveal>
            <Title eyebrow="Waiting room / any school" text="bring it to / your campus." />
            <p className="cr-sub">Opening spring 2027 for student orgs at any school. Pick yours on the map, or type it in, to join the waiting room.</p>
          </div>
          <div className="cr-launch-map">
            <LaunchMap />
            <p className="cr-map-hint">Click any school to add it to the waiting room.</p>
          </div>
          <WaitingRoom />
        </div>
      </div>
    </section>
  );
}
