import type { Season } from '../sim/calendar';

/** What photo mode previews. Everything here is view-only: nothing reaches the simulation. `null` means "as the game has it". */
export interface PhotoSettings {
  /** An hour of the day (0 to 24) to light the village at, or the live clock. */
  hour: number | null;
  /** A season to show the village in, or the real one. */
  season: Season | null;
  /** Blur what is far from the point the camera looks at. */
  dof: boolean;
}

export const defaultPhoto = (): PhotoSettings => ({ hour: null, season: null, dof: false });

/** A saved picture is this many times the size of the view on screen. */
export const PHOTO_SCALE = 2;

/** In photo mode the camera may come in closer than in play (see cameraLimits.ts). */
export const PHOTO_MIN_DISTANCE = 1.5;

/** The season to draw: the previewed one in photo mode, else the game's. */
export function photoSeason(photo: PhotoSettings | null, real: Season): Season {
  return photo?.season ?? real;
}

/** The time of day (0 = midnight, 0.5 = noon) to light with: the previewed hour in photo mode, else the clock's. */
export function photoTimeOfDay(photo: PhotoSettings | null, clock: number): number {
  if (photo?.hour == null) return clock;
  return (photo.hour / 24) % 1;
}

/** A file name for a picture of the village on a day, e.g. `uj-falu-day-12.png`. */
export function photoFileName(village: string, day: number): string {
  const slug = village
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'falu'}-day-${day}.png`;
}

/** The render scale for a saved picture of a view this many CSS pixels across: PHOTO_SCALE, kept within what the GPU can draw. */
export function photoRatio(width: number, height: number, maxSize: number): number {
  const longest = Math.max(width, height);
  return longest > 0 ? Math.min(PHOTO_SCALE, maxSize / longest) : PHOTO_SCALE;
}
