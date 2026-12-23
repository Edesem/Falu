import { useId, type KeyboardEvent } from 'react';
import { RADIO_KEYS } from './radioKeys';

/**
 * One setting shown as a row of buttons, one per choice, instead of a dropdown. It is a radio group:
 * one tab stop (the chosen button) and the arrow keys move the choice.
 */
export function ChoiceGroup<T extends string>({ label, hint, tip, value, options, onChange }: {
  label: string;
  /** Explanation shown under the label. */
  hint?: string;
  /** The same as a tooltip, where there is no room for it. */
  tip?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = RADIO_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step(i, options.length);
    onChange(options[next].value);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="choice-field" title={tip}>
      <span id={id} className="choice-label">{label}</span>
      {hint && <span className="choice-hint">{hint}</span>}
      <div className="choice-group" role="radiogroup" aria-labelledby={id}>
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
