import { useEffect } from 'react';
import type { TapSound } from '../audio/effects';
import { useAudio } from './audio';

/** What answers a click. A slider is left out: the effects slider plays its own sample. */
const CLICKABLE = 'button, summary, select, input:not([type="range"])';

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
  if (el.matches('.dock-panel > .close')) return 'close';
  return el.getAttribute('role') === 'tab' ? 'tab' : 'pick';
}

/** Answers every click on the page with a sound. One listener for all, so a new button needs nothing of its own. */
export function useClickSounds(): void {
  const audio = useAudio()?.audio;
  useEffect(() => {
    if (!audio) return;
    const onClick = (e: MouseEvent) => {
      const sound = clickSoundOf(e.target);
      if (!sound) return;
      audio.unlock(); // the very first click may be this one
      audio.tap(sound);
    };
    // Capture: heard before the click changes the page or a handler stops it.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [audio]);
}
