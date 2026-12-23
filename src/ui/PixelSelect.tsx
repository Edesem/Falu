import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './icons';

export interface PixelOption<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  /** A colour being offered, shown as a small square. */
  colour?: string;
}

/** The picture beside an option's name, on the button and in the list alike. */
function Picture({ of }: { of: PixelOption<string> }) {
  if (of.icon) return <Icon name={of.icon} />;
  return of.colour ? <span className="pixel-select-colour" style={{ background: of.colour }} /> : null;
}

/** The space between the button and its list: the button's 6px shadow and one art pixel for the list's frame. */
const GAP = 9;
/** Clear ground kept between the list and the edge of the screen. */
const EDGE = 12;
/** Letters typed closer together than this spell one word. */
const TYPING_MS = 700;

interface Box { left: number; right: number; top: number; bottom: number; width: number }
interface Size { width: number; height: number }

/** Where the list goes on screen: under the button, or above it when it does not fit below and there is more room there. */
export function menuPlace(button: Box, list: Size, screen: Size): { left: number; top: number; maxHeight: number } {
  const below = screen.height - EDGE - (button.bottom + GAP);
  const above = button.top - GAP - EDGE;
  const up = list.height > below && above > below;
  const maxHeight = Math.max(0, up ? above : below);
  return {
    left: Math.max(EDGE, Math.min(button.left, screen.width - EDGE - list.width)),
    top: up ? button.top - GAP - Math.min(list.height, maxHeight) : button.bottom + GAP,
    maxHeight,
  };
}

interface Props<T extends string> {
  /** What is being chosen, for screen readers. */
  label: string;
  /** The current choice; anything not among the options shows the placeholder. */
  value: T | '';
  options: readonly PixelOption<T>[];
  placeholder?: string;
  onPick: (value: T) => void;
}

/**
 * A drop-down menu in the game's pixel art, in place of the browser's own. The focus stays on the button, which tells
 * screen readers which option the keys are on. The list hangs on the `.app` element, as the panels cut off what
 * sticks out of them.
 */
export function PixelSelect<T extends string>({ label, value, options, placeholder = '', onPick }: Props<T>) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  /** What the open list hangs on; null while shut. */
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [marked, setMarked] = useState<T | ''>(value);
  const open = host !== null;
  const chosen = options.find((o) => o.value === value);
  // The options can change while the list is open (a job's last place is taken), so the mark may have to move.
  const active = options.find((o) => o.value === marked) ?? chosen ?? options[0];
  const optionId = (v: T) => `${id}-${v}`;

  const show = () => {
    button.current?.focus(); // Safari does not focus a clicked button
    typed.current.text = '';
    setMarked(value);
    setHost(button.current?.closest<HTMLElement>('.app') ?? document.body);
  };
  const shut = () => setHost(null);
  const pick = (v: T) => {
    shut();
    if (v !== value) onPick(v);
  };

  // The panel under the list can change as the days pass, so the list is put in place after every render.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!button.current || !list.current) return;
      const box = button.current.getBoundingClientRect();
      const el = list.current;
      el.style.minWidth = `${box.width}px`;
      const at = menuPlace(box, { width: el.offsetWidth, height: el.scrollHeight }, { width: window.innerWidth, height: window.innerHeight });
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
      el.style.maxHeight = `${at.maxHeight}px`;
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  });

  // A dialog can open by itself (market day, a season's end) without taking the focus; the list must not go on listening behind it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- looks at the page after every render, which a new dialog comes with
  useEffect(() => {
    if (open && document.querySelector('.modal-backdrop')) setHost(null);
  });

  const activeId = open && active ? optionId(active.value) : undefined;
  useLayoutEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!button.current?.contains(at) && !list.current?.contains(at)) setHost(null);
    };
    // Capture: a press on the map must shut the list even if the map keeps the event to itself.
    window.addEventListener('pointerdown', onPointer, true);
    return () => window.removeEventListener('pointerdown', onPointer, true);
  }, [open]);

  const type = (letter: string, now: number) => {
    const t = typed.current;
    t.text = now - t.at > TYPING_MS ? letter : t.text + letter;
    t.at = now;
    const starts = (text: string) => (o: PixelOption<T>) => o.label.toLowerCase().startsWith(text);
    const text = t.text.toLowerCase();
    // One letter pressed again and again steps through everything that starts with it.
    const again = text.length > 1 && [...text].every((c) => c === text[0]);
    const same = again ? options.filter(starts(text[0])) : [];
    const hit = again ? same[(same.findIndex((o) => o === active) + 1) % same.length] : options.find(starts(text));
    if (hit) setMarked(hit.value);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!open) {
      if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation(); // Space would pause the game, and the arrows would move the camera
      // A click, so that it sounds like one.
      if (!e.repeat) button.current?.click();
      return;
    }
    // While the list is open every key belongs to it, not to the game.
    e.stopPropagation();
    if (e.key === 'Tab') return shut();
    // The browser keeps its own keys, such as F5.
    if (/^F\d+$/.test(e.key)) return;
    e.preventDefault();
    const i = active ? options.indexOf(active) : -1;
    const mark = (n: number) => options[n] && setMarked(options[n].value);
    if (e.key === 'Escape') shut();
    else if (e.key === 'ArrowDown') mark(i + 1);
    else if (e.key === 'ArrowUp') mark(i - 1);
    else if (e.key === 'Home') mark(0);
    else if (e.key === 'End') mark(options.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat && activeId) document.getElementById(activeId)?.click();
    } else if (e.key.length === 1) type(e.key, e.timeStamp);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="pixel-select"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={activeId}
        onClick={() => (open ? shut() : show())}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => e.key === ' ' && e.preventDefault()} // Firefox clicks a button when Space is let go
        onBlur={shut}
      >
        {chosen && <Picture of={chosen} />}
        <span className="pixel-select-text">{chosen?.label ?? placeholder}</span>
        <Icon name={open ? 'up' : 'down'} />
      </button>
      {host &&
        createPortal(
          // Pressing the list must not take the focus off the button, which would shut it before the click lands.
          <ul ref={list} id={id} className="pixel-select-list" role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
            {options.map((o) => (
              <li
                key={o.value}
                id={optionId(o.value)}
                role="option"
                aria-selected={o === chosen}
                className={o === active ? 'active' : undefined}
                onPointerMove={() => setMarked(o.value)}
                onClick={() => pick(o.value)}
              >
                <Picture of={o} />
                {o.label}
              </li>
            ))}
          </ul>,
          host,
        )}
    </>
  );
}
