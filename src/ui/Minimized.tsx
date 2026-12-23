import { useState, type ReactNode } from 'react';

const read = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
};

/**
 * Whether one of the panels over the village is shrunk to a line; remembered between visits.
 * `mark` names what the panel is showing: when it changes (another family asks to settle), the panel opens again.
 * `covers` says whether what was minimized still takes in what is shown now; by default the two must be the same.
 */
export function useMinimized(name: string, mark = 'yes', covers = (was: string, now: string) => was === now): [boolean, (minimized: boolean) => void] {
  const key = `falu-min-${name}`;
  const [stored, setStored] = useState(() => read(key));
  const set = (minimized: boolean) => {
    const next = minimized ? mark : '';
    setStored(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Storage may be unavailable; the choice lasts until the panel is taken off the screen.
    }
  };
  return [stored !== '' && covers(stored, mark), set];
}

export function MinimizeButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="small minimize" aria-label={`Minimize ${label}`} title={`Minimize ${label}`} onClick={onClick}>
      –
    </button>
  );
}

/** What is left of a minimized panel: one line that opens it again. */
export function MinimizedBar({ label, className, onClick, children }: { label: string; className: string; onClick: () => void; children: ReactNode }) {
  return (
    <button className={`minimized ${className}`} aria-label={`Show ${label}`} title={`Show ${label}`} onClick={onClick}>
      {children} <span aria-hidden="true">+</span>
    </button>
  );
}
