/** Pauses and plays every recording in a section (the recordings still stop on their own off screen). */
export default function Pause({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="cr-pause" onClick={onToggle} aria-pressed={!playing}>
      {playing ? (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="2" y="1.5" width="2.6" height="9" rx="0.8" fill="currentColor" />
          <rect x="7.4" y="1.5" width="2.6" height="9" rx="0.8" fill="currentColor" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M3 1.6v8.8L10.4 6z" fill="currentColor" />
        </svg>
      )}
      {playing ? "Pause" : "Play"}
    </button>
  );
}
