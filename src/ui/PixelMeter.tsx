import { fmt } from './labels';
import './PixelMeter.css';

/** How far something has got: a bar that fills up, with the value beside it as `have/need` (which is what screen readers hear). */
export function PixelMeter({ have, need }: { have: number; need: number }) {
  const full = need > 0 ? Math.max(0, Math.min(1, have / need)) : 1;
  return (
    <span className="pixel-meter">
      <span className="pixel-meter-track" aria-hidden="true">
        <span className="pixel-meter-fill" style={{ width: `${Math.round(full * 100)}%` }} />
      </span>
      <span className="pixel-meter-value">
        {`${fmt(have)}/${fmt(need)}`}
      </span>
    </span>
  );
}
