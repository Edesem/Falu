import { useSyncExternalStore } from 'react';

/** The narrowest tablets are this many CSS pixels on their short side (Android's own line, sw600dp); phones are under it. */
const TABLET_SHORT_SIDE = 600;

/** Browsers name themselves so on a phone. An Android tablet leaves "Mobile" out. */
const PHONE_BROWSER = /iPhone|iPod|Android.*Mobile/;

export interface Device {
  /** Whether the main pointer is a finger. */
  coarse: boolean;
  userAgent: string;
  /** The whole screen in CSS pixels, not the window: a tablet with the game in half its screen is still a tablet. */
  width: number;
  height: number;
}

/** A phone: held in the hand (a finger first, or a phone's browser, for those with a stylus) and small. */
export function isPhone({ coarse, userAgent, width, height }: Device): boolean {
  // Windows runs on tablets small and scaled enough to pass for a phone, and on no phone still in use.
  if (/Windows/.test(userAgent)) return false;
  const short = Math.min(width, height);
  return short > 0 && short < TABLET_SHORT_SIDE && (coarse || PHONE_BROWSER.test(userAgent));
}

/** Whether the main pointer is a finger, so there is no keyboard to speak of. */
export function isTouchFirst(): boolean {
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

const read = () => isPhone({ coarse: isTouchFirst(), userAgent: navigator.userAgent, width: window.screen.width, height: window.screen.height });

/** A folding phone changes its screen when opened, and says so by resizing the window. */
function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, read);
}
