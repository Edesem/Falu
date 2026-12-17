import type { Season } from '../sim/calendar';
import { createRng } from '../sim/rng';

/** Semitones above the root for each mode, as pitch classes. */
export const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  /** The "Hungarian" or Gypsy minor, with its two augmented seconds. */
  hungarian: [0, 2, 3, 6, 7, 8, 11],
} as const;
export type Mode = keyof typeof MODES;

export interface SeasonMusic {
  /** MIDI note of the tonic, in the melody's octave. */
  root: number;
  mode: Mode;
  tempo: number;
  beatsPerBar: number;
  /** Rhythms for one bar, in beats; each must add up to `beatsPerBar`. */
  rhythms: number[][];
}

export const SEASON_MUSIC: Record<Season, SeasonMusic> = {
  spring: { root: 67, mode: 'mixolydian', tempo: 104, beatsPerBar: 4, rhythms: [[1, 1, 1, 1], [1, 0.5, 0.5, 2], [2, 1, 1], [0.5, 0.5, 1, 2]] },
  summer: { root: 69, mode: 'dorian', tempo: 132, beatsPerBar: 2, rhythms: [[0.5, 0.5, 0.5, 0.5], [0.5, 0.5, 1], [1, 1], [0.75, 0.25, 1]] },
  autumn: { root: 64, mode: 'hungarian', tempo: 92, beatsPerBar: 4, rhythms: [[1.5, 0.5, 2], [1, 1, 2], [1, 0.5, 0.5, 1, 1], [3, 1]] },
  winter: { root: 62, mode: 'aeolian', tempo: 66, beatsPerBar: 3, rhythms: [[2, 1], [1, 1, 1], [3]] },
};

/** Dance tunes for the day of a festival, played in place of the season's tune; a festival without one keeps the season's. */
export const FESTIVAL_MUSIC: Record<string, SeasonMusic> = {
  /** A lively major-mode round dance for the long table. */
  stMartin: { root: 67, mode: 'ionian', tempo: 116, beatsPerBar: 4, rhythms: [[1, 1, 1, 1], [1.5, 0.5, 1, 1], [0.5, 0.5, 1, 2], [1, 0.5, 0.5, 2]] },
  /** A fast, bright csárdás-like dance round the bonfire. */
  midsummer: { root: 67, mode: 'ionian', tempo: 152, beatsPerBar: 2, rhythms: [[0.5, 0.5, 0.5, 0.5], [0.75, 0.25, 0.5, 0.5], [1, 0.5, 0.5], [0.5, 0.5, 1]] },
};

export function festivalMusicFor(festival: string | undefined): SeasonMusic | undefined {
  return festival ? FESTIVAL_MUSIC[festival] : undefined;
}

export interface Note {
  midi: number;
  /** Start, in beats from the beginning of the tune. */
  beat: number;
  beats: number;
}

export interface Tune {
  season: Season;
  /** Set when the tune is a festival's own dance. */
  festival?: string;
  tempo: number;
  beatsPerBar: number;
  bars: number;
  melody: Note[];
  bass: Note[];
}

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** MIDI note of a scale degree (0 = tonic; may be negative or above an octave). */
function degreeToMidi(root: number, mode: Mode, degree: number): number {
  const scale = MODES[mode];
  const octave = Math.floor(degree / scale.length);
  const idx = degree - octave * scale.length;
  return root + octave * 12 + scale[idx];
}

const STEPS = [-2, -1, -1, 0, 1, 1, 2, 3, -3];
const BARS = 8;

/** Composes a short tune in the season's folk mode: a wandering melody that comes home, over a drone-like bass. */
export function composeTune(season: Season, seed: number, festival?: string): Tune {
  const m = festivalMusicFor(festival) ?? SEASON_MUSIC[season];
  const rng = createRng(seed);
  const melody: Note[] = [];
  const bass: Note[] = [];
  let degree = Math.floor(rng() * 5);
  let beat = 0;
  for (let bar = 0; bar < BARS; bar++) {
    const last = bar === BARS - 1;
    const rhythm = last ? [m.beatsPerBar] : m.rhythms[Math.floor(rng() * m.rhythms.length)];
    for (const beats of rhythm) {
      if (last) degree = degree > 3 ? 7 : 0;
      melody.push({ midi: degreeToMidi(m.root, m.mode, degree), beat, beats });
      beat += beats;
      degree = Math.max(-3, Math.min(9, degree + STEPS[Math.floor(rng() * STEPS.length)]));
    }
    const fifth = bar % 4 === 3 && !last;
    bass.push({ midi: m.root - 24 + (fifth ? 7 : 0), beat: bar * m.beatsPerBar, beats: m.beatsPerBar });
  }
  return { season, ...(festivalMusicFor(festival) ? { festival } : {}), tempo: m.tempo, beatsPerBar: m.beatsPerBar, bars: BARS, melody, bass };
}

/** Tonic of the tier-up sting (E, the autumn tune's root, so it sits well over any season). */
const STING_ROOT = 64;

/** A short rising fanfare in the Hungarian minor that lands on the tonic: one more step of climb for each tier. */
export function composeSting(tier: number): Note[] {
  const climb = Math.max(1, Math.min(6, Math.floor(tier)));
  const degrees = [...Array.from({ length: climb }, (_, i) => i), 7];
  return degrees.map((d, i) => ({
    midi: degreeToMidi(STING_ROOT, 'hungarian', d),
    beat: i * 0.5,
    beats: i === degrees.length - 1 ? 2 : 0.5,
  }));
}

/** Tonic of the carol (G, the spring tune's root). */
const CAROL_ROOT = 67;
const CAROL_DEGREES = [0, 2, 4, 2, 0, 2, 4, 5, 4, 2, 4, 5, 7, 5, 4, 2, 0];

/** A short carol in the major, in steady beats, for the Christmas carollers: it climbs, comes down and rests on the tonic. */
export function composeCarol(): Note[] {
  return CAROL_DEGREES.map((d, i) => {
    const last = i === CAROL_DEGREES.length - 1;
    return { midi: degreeToMidi(CAROL_ROOT, 'ionian', d), beat: i, beats: last ? 3 : 1 };
  });
}

interface FestivalJingle {
  root: number;
  mode: Mode;
  /** Scale degrees, one eighth-note apart (the last is held); they begin and end on the tonic. */
  degrees: number[];
}

/** A short phrase for the day a festival is held; festivals without one use the harvest fanfare. */
const FESTIVAL_JINGLES: Record<string, FestivalJingle> = {
  // Easter: a bright climb in a major mode, like bells over the green; the Orthodox date leans on the mixolydian flat seventh.
  easter: { root: 72, mode: 'ionian', degrees: [0, 2, 4, 7, 4, 7, 9, 7] },
  orthodoxEaster: { root: 69, mode: 'mixolydian', degrees: [0, 1, 2, 4, 2, 4, 6, 7] },
};

/** The notes of a festival's own jingle (beats are eighth-notes), or none when it has not got one. */
export function composeFestivalJingle(id: string): Note[] | undefined {
  const j = FESTIVAL_JINGLES[id];
  if (!j) return undefined;
  return j.degrees.map((d, i) => ({ midi: degreeToMidi(j.root, j.mode, d), beat: i * 0.5, beats: i === j.degrees.length - 1 ? 2 : 0.5 }));
}
