import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';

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

/** The button that should take the keyboard focus as it appears, after the one that was pressed is gone. */
let focusNext: string | null = null;

/** For a press by keyboard (a click with no mouse button behind it), passes the focus on to the button named `to`. */
function passFocus(e: MouseEvent, to: string) {
  if (e.detail !== 0) return;
  focusNext = to;
  // The new button appears before the next task; if none does, nothing later may take the focus.
  setTimeout(() => {
    if (focusNext === to) focusNext = null;
  });
}

/** A ref that focuses the button as it appears, if the focus was passed to it. */
function useTakeFocus(name: string) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focusNext !== name) return;
    focusNext = null;
    ref.current?.focus();
  }, [name]);
  return ref;
}

export function MinimizeButton({ label, onClick }: { label: string; onClick: () => void }) {
  const ref = useTakeFocus(`Minimize ${label}`);
  return (
    <button
      ref={ref}
      className="small minimize"
      aria-label={`Minimize ${label}`}
      title={`Minimize ${label}`}
      onClick={(e) => {
        passFocus(e, `Show ${label}`);
        onClick();
      }}
    >
      –
    </button>
  );
}

/** What is left of a minimized panel: one line that opens it again. */
export function MinimizedBar({ label, className, onClick, children }: { label: string; className: string; onClick: () => void; children: ReactNode }) {
  const ref = useTakeFocus(`Show ${label}`);
  return (
    <button
      ref={ref}
      className={`minimized ${className}`}
      aria-label={`Show ${label}`}
      title={`Show ${label}`}
      onClick={(e) => {
        passFocus(e, `Minimize ${label}`);
        onClick();
      }}
    >
      {children} <span aria-hidden="true">+</span>
    </button>
  );
}
