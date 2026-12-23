import { calendarOf, type Season } from '../sim/calendar';
import { hoursOf } from '../sim/dayHours';
import { LOOKS } from './looks';

/**
 * The hour each game day begins: morning, after sunrise in every season, so the moments the game
 * pauses itself (always at the start of a day) are in daylight. One game day is one full turn
 * of day and night, so the sky follows the game clock: faster at fast speed, still when paused.
 * The turn is uneven (see `clockHour`): long days, a short night, and in winter a shorter day with a longer dark evening.
 */
export const DAY_START_HOUR = 8;

const USUAL_DAY: [number, number] = [5.5, 18.5];
/** Sunrise and sunset. Winter's day is shorter at both ends. */
const DAY_HOURS: Record<Season, [number, number]> = { spring: USUAL_DAY, summer: USUAL_DAY, autumn: USUAL_DAY, winter: [7, 16.5] };

export interface Daylight {
  /** Strength of direct sunlight, 0 (none) to 1 (noon). */
  sun: number;
  /** How deep into night it is, 0 (day) to 1 (full night). */
  night: number;
  /** Strength of the sky's ambient light, never so low the village cannot be seen. */
  ambient: number;
  /** Orange glow of sunrise and sunset, 0 to 1. */
  warmth: number;
  /** Unit vector towards the sun; y is negative at night. */
  sunDir: [number, number, number];
  /** The sun's direction that the moon is placed from: the sun's, held still while the clock races through the night. */
  moonFrom: [number, number, number];
}

/**
 * The shape of a game day, as fractions of it. The working day runs from 08:00 until the season's
 * sunset and takes most of the real day; villagers stop work shortly before (`hoursOf(season)`;
 * `WORK_ENDS` and `SUNSET_AT` are the times outside winter).
 * The evening (dusk, and the fonó in winter) runs from sunset to 23:00 and ends at `EVENING_ENDS`;
 * the night and the dawn pass in the rest, a short handover to the next morning rather than time you play through.
 */
export const WORK_ENDS = 0.79;
export const SUNSET_AT = 0.85;
export const EVENING_ENDS = 0.95;
const EVENING_END_HOUR = 23;

/** The game clock: [fraction of the game day, hour] points for a season, joined by straight lines. */
function clockPoints(season: Season): [number, number][] {
  return [
    [0, DAY_START_HOUR],
    [hoursOf(season).sunset, DAY_HOURS[season][1]],
    [EVENING_ENDS, EVENING_END_HOUR],
    [1, DAY_START_HOUR + 24],
  ];
}

/** The hour the clock shows at a fraction (0..1) of a game day in a season: 08:00 at 0, 08:00 the next morning (32) at 1. */
export function clockHour(dayFraction: number, season: Season): number {
  const pts = clockPoints(season);
  const f = Math.min(1, Math.max(0, dayFraction));
  let i = 1;
  while (i < pts.length - 1 && f > pts[i][0]) i++;
  const [f0, h0] = pts[i - 1];
  const [f1, h1] = pts[i];
  return h0 + ((h1 - h0) * (f - f0)) / (f1 - f0);
}

/** The fraction (0..1) of a game day in a season at which the clock shows an hour of the day (0..24). */
export function fractionAt(hour: number, season: Season): number {
  const pts = clockPoints(season);
  const h = ((((hour - DAY_START_HOUR) % 24) + 24) % 24) + DAY_START_HOUR;
  let i = 1;
  while (i < pts.length - 1 && h > pts[i][1]) i++;
  const [f0, h0] = pts[i - 1];
  const [f1, h1] = pts[i];
  return f0 + ((f1 - f0) * (h - h0)) / (h1 - h0);
}

/** Time of day in [0, 1) (0 = midnight, 0.5 = noon) from the game day and how far through it the clock is. */
export function timeOfDay(day: number, dayFraction: number): number {
  const t = day + clockHour(dayFraction, calendarOf(day).season) / 24;
  return t - Math.floor(t);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The sun at an hour (0..24) of a season's day: its height (sine of its elevation) and the unit vector towards it. */
function sunAt(h: number, season: Season): { elev: number; dir: [number, number, number] } {
  const [rise, set] = DAY_HOURS[season];
  const len = set - rise;
  // Sun height: a half sine over the day, a negative half sine over the night.
  let elev: number;
  if (h >= rise && h <= set) elev = Math.sin((Math.PI * (h - rise)) / len);
  else {
    const since = (h - set + 24) % 24;
    elev = -Math.sin((Math.PI * since) / (24 - len));
  }
  const x = -Math.sin(2 * Math.PI * (h / 24 - 0.5));
  const z = 0.45;
  const horiz = Math.sqrt(Math.max(0, 1 - elev * elev));
  const n = Math.hypot(x, z) || 1;
  return { elev, dir: [(x / n) * horiz, elev, (z / n) * horiz] };
}

/** Light for a time of day: sun height, night depth and the warm glow of dawn and dusk. */
export function daylight(t: number, season: Season): Daylight {
  const h = (((t % 1) + 1) % 1) * 24;
  const { elev, dir } = sunAt(h, season);
  const sun = smoothstep(-0.02, 0.35, elev);
  const night = 1 - smoothstep(-0.3, 0.02, elev);
  const warmth = elev > -0.2 ? Math.exp(-(((elev - 0.06) / 0.14) ** 2)) : 0;
  const ambient = 0.38 + 0.62 * (1 - night) * (0.55 + 0.45 * sun);
  // From the end of the evening to morning the clock runs many times faster: the moon waits where it was.
  const racing = h >= EVENING_END_HOUR || h < DAY_START_HOUR;
  const moonFrom = racing ? sunAt(EVENING_END_HOUR, season).dir : dir;
  return { sun, night, ambient, warmth, sunDir: dir, moonFrom };
}

const NIGHT = { top: '#0b1430', horizon: '#26355a', fog: '#1b2540' };
const DUSK = { top: '#5a6a9a', horizon: '#f08a4a', fog: '#d49a7a' };

function hexMix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return '#' + out.toString(16).padStart(6, '0');
}

/** Sky gradient and fog colours: the season's sky by day, orange at dawn and dusk, deep blue at night. */
export function skyColors(season: Season, d: Daylight): { top: string; horizon: string; fog: string } {
  const look = LOOKS[season];
  const day = { top: look.skyTop, horizon: look.skyHorizon, fog: look.fog };
  const out = { top: '', horizon: '', fog: '' };
  for (const k of ['top', 'horizon', 'fog'] as const) {
    const warm = d.warmth * (k === 'top' ? 0.35 : k === 'fog' ? 0.5 : 0.85);
    out[k] = hexMix(hexMix(day[k], DUSK[k], warm), NIGHT[k], d.night);
  }
  return out;
}

export interface CelestialLight {
  /** Unit vector towards the light that casts shadows, kept above the horizon so shadows stay on the map. */
  dir: [number, number, number];
  /** Where the moon is drawn in the sky (unit vector). */
  moonDir: [number, number, number];
  /** Strength of sunlight and moonlight, each 0..1. */
  sun: number;
  moon: number;
  /** Whether the moon, not the sun, casts the shadows now. */
  byMoon: boolean;
}

function unit(x: number, y: number, z: number): [number, number, number] {
  const n = Math.hypot(x, y, z) || 1;
  return [x / n, y / n, z / n];
}

/** The highest the shadow-casting sun climbs (as the y of its unit vector, about 45 degrees): a raking sun throws long shadows. */
const MAX_SHADOW_ELEVATION = 0.7;

/** The sun's direction with its height held between a floor (shadows stay on the map) and `MAX_SHADOW_ELEVATION`, keeping its compass bearing. */
function sunShadowDir([sx, sy, sz]: [number, number, number]): [number, number, number] {
  const y = Math.min(MAX_SHADOW_ELEVATION, Math.max(0.28, sy));
  // At the very top of the sky the bearing is lost in the height; the sun's path runs from x with a fixed z lean (see `daylight`).
  const h = Math.hypot(sx, sz) > 1e-6 ? [sx, sz] : [0, 1];
  const n = Math.hypot(h[0], h[1]);
  const k = Math.sqrt(1 - y * y) / n;
  return [h[0] * k, y, h[1] * k];
}

/**
 * The shadow-casting light: the sun by day, the moon by night. Both fade to almost nothing
 * around the horizon, so handing over from one to the other never shows as a jump.
 */
export function celestialLight(d: Daylight): CelestialLight {
  const [sx, sy, sz] = d.moonFrom;
  const moonDir = unit(-sx, Math.max(0.3, Math.abs(sy) * 0.8 + 0.15), -sz - 0.3);
  const sun = d.sun;
  const moon = d.night;
  const byMoon = moon > sun;
  const dir = byMoon ? moonDir : sunShadowDir(d.sunDir);
  return { dir, moonDir, sun, moon, byMoon };
}
