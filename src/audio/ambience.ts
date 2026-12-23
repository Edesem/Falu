import type { Season } from '../sim/calendar';
import { hoursOf } from '../sim/dayHours';

/** How loud each layer of the countryside is, 0..1. */
export interface AmbienceLevels {
  /** Birdsong: scattered chirps by day. */
  birds: number;
  /** A low breeze that never fully stops. */
  wind: number;
  /** The airy hiss of grass and leaves moving. */
  grass: number;
}

const SEASON_LEVELS: Record<Season, AmbienceLevels> = {
  spring: { birds: 1, wind: 0.35, grass: 0.7 },
  summer: { birds: 0.8, wind: 0.3, grass: 0.9 },
  autumn: { birds: 0.35, wind: 0.6, grass: 0.5 },
  winter: { birds: 0.12, wind: 0.85, grass: 0 },
};

/** How long, as a fraction of a day, dusk takes to quiet the birds before sunset. */
const DUSK = 0.1;

/** Dawn chorus: loudest early, easing off through the day, silent at night. */
function birdsByTime(f: number, sunset: number): number {
  if (f >= sunset) return 0;
  const dawn = Math.max(0, 1 - f * 1.6) * 0.35;
  const dusk = Math.min(1, (sunset - f) / DUSK);
  return Math.min(1, (0.65 + dawn) * dusk);
}

export function ambienceLevels(season: Season, dayFraction: number): AmbienceLevels {
  const base = SEASON_LEVELS[season];
  const { sunset } = hoursOf(season);
  // Ease into night over dusk, rather than stepping at nightfall.
  const night = Math.min(1, Math.max(0, (dayFraction - (sunset - DUSK)) / DUSK));
  return {
    birds: base.birds * birdsByTime(dayFraction, sunset),
    wind: base.wind * (1 - 0.2 * night),
    grass: base.grass * (1 - 0.5 * night),
  };
}

/**
 * Seconds until the next chirp. `roll` (0..1) is a random number, so the
 * timing is testable. Louder birds mean shorter gaps.
 */
export function nextChirpDelay(birds: number, roll: number): number {
  if (birds <= 0) return Infinity;
  return (0.6 + roll * 3.5) / birds;
}
