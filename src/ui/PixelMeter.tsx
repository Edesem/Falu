import './pixelMeter.css';

/**
 * A progress meter: a flat green fill in an ink-framed groove, with the value written beside it, `have/need` unless
 * `value` says it another way. The label is for screen readers; the caller writes it where it lines up.
 */
export function PixelMeter({ label, have, need, value = `${have}/${need}` }: { label: string; have: number; need: number; value?: string }) {
  const share = need > 0 ? Math.min(1, Math.max(0, have / need)) : 0;
  return (
    <span className="px-meter">
      <span className="px-meter-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={need} aria-valuenow={have} aria-valuetext={value}>
        <span style={{ width: `${share * 100}%` }} />
      </span>
      <span className="px-meter-value" aria-hidden="true">
        {value}
      </span>
    </span>
  );
}
