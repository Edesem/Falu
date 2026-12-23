import { useEffect } from 'react';
import type { TapSound } from '../audio/effects';
import { useAudio } from './audio';
import { RADIO_KEYS } from './radioKeys';

/** What answers a click. A slider is left out: the effects slider plays its own sample. */
const CLICKABLE = 'button, summary, select, [role="option"], input:not([type="range"])';

/**
 * The sound of clicking on something, or null for a click on nothing. Reads the page as it is before the click does
 * its work. The words of a checkbox are not counted: the browser clicks the box for them, and that is.
 */
export function clickSoundOf(target: EventTarget | null): TapSound | null {
  const el = target instanceof Element ? target.closest(CLICKABLE) : null;
  if (!el || el.matches(':disabled')) return null;
  // The audio window opens outside the menu's own element, so the whole page counts as the menu while it is up.
  if (document.querySelector('.main-menu')) return 'menu';
  if (el.closest('.dock')) return el.getAttribute('aria-pressed') === 'true' ? 'close' : 'hotbar';
  if (el.matches('.close')) return 'close';
  return el.getAttribute('role') === 'tab' ? 'tab' : 'pick';
}

/** Whether a key press moves a choice or a tab, which raises no click of its own. */
function movesChoice(e: KeyboardEvent): boolean {
  if (!(e.target instanceof Element) || !(e.key in RADIO_KEYS)) return false;
  // Tabs lie in a row: up and down do nothing there.
  return e.target.matches('[role="radio"]') || (e.target.matches('[role="tab"]') && e.key !== 'ArrowUp' && e.key !== 'ArrowDown');
}

/** Answers every click on the page with a sound. One listener for all, so a new button needs nothing of its own. */
export function useClickSounds(): void {
  const audio = useAudio()?.audio;
  useEffect(() => {
    if (!audio) return;
    const answer = (e: Event) => {
      const sound = clickSoundOf(e.target);
      if (!sound) return;
      audio.unlock(); // the very first click may be this one
      audio.tap(sound);
    };
    const onKey = (e: KeyboardEvent) => movesChoice(e) && answer(e);
    // Capture: heard before the click changes the page or a handler stops it.
    document.addEventListener('click', answer, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', answer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [audio]);
}
