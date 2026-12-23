import type { Season } from '../sim/calendar';
import { createRng } from '../sim/rng';
import { BEATS_PER_BAR, FESTIVAL_MUSIC, SEASON_MUSIC, type Backing, type TuneSet } from './folkTunes';

export { FESTIVAL_MUSIC, SEASON_MUSIC };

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

/** The festival's own dances, or none when it keeps the season's tunes. */
export function festivalMusicFor(festival: string | undefined): TuneSet | undefined {
  return festival && Object.hasOwn(FESTIVAL_MUSIC, festival) ? FESTIVAL_MUSIC[festival] : undefined;
}

export interface Note {
  midi: number;
  /** Start, in beats from the beginning of the tune. */
  beat: number;
  beats: number;
}

export interface MelodyNote extends Note {
  /** A quick note flicked before this one (MIDI). */
  grace?: number;
  /** Played in the same bow as the note before. */
  slur?: boolean;
}

/** A chord as named in the tune book. */
export interface NamedChord {
  /** Pitch class of the root (C = 0). */
  root: number;
  minor: boolean;
  beat: number;
  beats: number;
}

export interface ChordStroke {
  midis: number[];
  beat: number;
  beats: number;
  /** Leaned on, against the softer strokes round it. */
  accent: boolean;
}

export interface Tune {
  season: Season;
  /** Set when the tune is a festival's own dance. */
  festival?: string;
  tempo: number;
  beatsPerBar: number;
  bars: number;
  /** Bars in one time through the song; it is sung several times over. */
  verseBars: number;
  melody: MelodyNote[];
  /** The chord sounding at each moment. */
  harmony: { midis: number[]; beat: number; beats: number }[];
  /** The kontra viola's bow strokes on those chords. */
  chords: ChordStroke[];
  bass: Note[];
  /** Broken chords on the cimbalom (a struck dulcimer). */
  cimbalom: Note[];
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

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClassOf = (letter: string, sign: string) => (LETTERS[letter] + (sign === '#' ? 1 : sign === 'b' ? 11 : 0)) % 12;

/** Reads a line of the tune book (see `TuneLine.melody`). */
export function readMelody(text: string): Note[] {
  let beat = 0;
  return text.split(/[\s|]+/).filter(Boolean).map((token) => {
    const m = /^([A-G])([#b]?)(\d)(?::([\d.]+))?$/.exec(token);
    if (!m) throw new Error(`Cannot read the note "${token}"`);
    const beats = m[4] ? Number(m[4]) : 0.5;
    const note = { midi: 12 * (Number(m[3]) + 1) + pitchClassOf(m[1], m[2]), beat, beats };
    beat += beats;
    return note;
  });
}

/** Reads a line's chords (see `TuneLine.chords`). */
export function readChords(text: string, beatsPerBar: number): NamedChord[] {
  return text.split('|').flatMap((bar, i) => {
    const names = bar.trim().split(/\s+/);
    const beats = beatsPerBar / names.length;
    return names.map((name, j) => {
      const m = /^([A-G])([#b]?)(m?)$/.exec(name);
      if (!m) throw new Error(`Cannot read the chord "${name}"`);
      return { root: pitchClassOf(m[1], m[2]), minor: m[3] === 'm', beat: i * beatsPerBar + j * beats, beats };
    });
  });
}

/** The lowest note of this pitch class at or above `floor`. */
const atOrAbove = (pitchClass: number, floor: number) => floor + ((((pitchClass - floor) % 12) + 12) % 12);
const pitchesOf = (c: NamedChord) => [c.root, c.root + (c.minor ? 3 : 4), c.root + 7];
const ascending = (a: number, b: number) => a - b;

/** The lowest notes of the kontra viola (its G string), the cimbalom's broken chords, and the bass. */
const KONTRA_FLOOR = 55;
const CIMBALOM_FLOOR = 57;
const BASS_FLOOR = 33;
/** Which chord notes the cimbalom strikes, half a beat apart, counting up from its lowest. */
const CIMBALOM_AIR = [0, 2, 3, 4, 5, 4, 3, 2];
const CIMBALOM_DANCE = [3, 5, 4, 5];
/** The order a verse sings its four lines in: all four, then the last two again. */
const VERSE = [0, 1, 2, 3, 2, 3];
/** How many times over a song may be sung, plainly at first and then ornamented; most often three. */
const TIMES_SUNG = [2, 3, 3, 4];
/** Beats the band holds the closing chord. */
const CLOSE_BEATS = 2;

/** Adds the turns a village fiddler plays the second time round, using only notes the tune already has. */
function ornament(notes: Note[], rng: () => number): MelodyNote[] {
  const pitches = [...new Set(notes.map((n) => n.midi))].sort(ascending);
  const above = (midi: number) => pitches.find((p) => p > midi && p <= midi + 3);
  return notes.flatMap((n, i): MelodyNote[] => {
    const next = notes[i + 1];
    const upper = above(n.midi);
    if (n.beats === 1 && next && rng() < 0.35) {
      const [low, high] = [n.midi, next.midi].sort(ascending);
      const turn = pitches.find((p) => p > low && p < high) ?? upper;
      if (turn !== undefined) return [{ ...n, beats: 0.5 }, { midi: turn, beat: n.beat + 0.5, beats: 0.5 }];
    }
    return [upper !== undefined && n.beats >= 1 && rng() < 0.45 ? { ...n, grace: upper } : n];
  });
}

/** Joins each off-beat note to the one before in a single bow, unless it repeats it. */
function withBowing(notes: MelodyNote[]): MelodyNote[] {
  return notes.map((n, i) => (i > 0 && n.beat % 1 !== 0 && n.midi !== notes[i - 1].midi ? { ...n, slur: true } : n));
}

/** The kontra's strokes and the bass under one chord. */
function backingFor(chord: NamedChord, backing: Backing): { strokes: ChordStroke[]; bass: Note[] } {
  const midis = pitchesOf(chord).map((p) => atOrAbove(p, KONTRA_FLOOR)).sort(ascending);
  const root = atOrAbove(chord.root, BASS_FLOOR);
  const fifth = atOrAbove(chord.root + 7, BASS_FLOOR);
  const strokes: ChordStroke[] = [];
  const bass: Note[] = [];
  if (backing === 'air') {
    strokes.push({ midis, beat: chord.beat, beats: chord.beats, accent: false });
    bass.push({ midi: root, beat: chord.beat, beats: chord.beats });
    return { strokes, bass };
  }
  for (let i = 0; i < chord.beats; i++) {
    const beat = chord.beat + i;
    if (backing === 'slow') strokes.push({ midis, beat, beats: 0.5, accent: false });
    strokes.push({ midis, beat: beat + 0.5, beats: backing === 'slow' ? 0.5 : 0.4, accent: true });
    bass.push({ midi: i % 2 ? fifth : root, beat, beats: backing === 'slow' ? 0.95 : 0.7 });
  }
  return { strokes, bass };
}

/** Arranges one tune from the season's (or festival's) set for the band; the seed picks the tune and its ornaments. */
export function composeTune(season: Season, seed: number, festival?: string): Tune {
  const own = festivalMusicFor(festival);
  const { tempo, backing, tunes } = own ?? SEASON_MUSIC[season];
  const rng = createRng(seed);
  const song = tunes[seed % tunes.length].lines;
  const lines = VERSE.map((i) => song[i]);
  const rounds = TIMES_SUNG[Math.floor(rng() * TIMES_SUNG.length)];
  const lineBeats = 2 * BEATS_PER_BAR;
  const roundBeats = lines.length * lineBeats;
  const later = <T extends { beat: number }>(items: T[], beats: number): T[] => items.map((x) => ({ ...x, beat: x.beat + beats }));

  const plain = lines.flatMap((l, i) => later(readMelody(l.melody), i * lineBeats));
  const named = lines.flatMap((l, i) => later(readChords(l.chords, BEATS_PER_BAR), i * lineBeats));
  const melody: MelodyNote[] = [];
  const chords: NamedChord[] = [];
  for (let round = 0; round < rounds; round++) {
    melody.push(...later(round === 0 ? plain : ornament(plain, rng), round * roundBeats));
    chords.push(...later(named, round * roundBeats));
  }

  // The band stops its rhythm for the last note and holds the chord together.
  const end = rounds * roundBeats;
  const close = end - CLOSE_BEATS;
  const parts = chords.map((c) => backingFor(c, backing));
  const strokes = parts.flatMap((p) => p.strokes).filter((s) => s.beat < close);
  const bass = parts.flatMap((p) => p.bass).filter((n) => n.beat < close);
  const last = backingFor({ ...chords[chords.length - 1], beat: close, beats: CLOSE_BEATS }, 'air');
  const cimbalom = chords.flatMap((c) => {
    if (backing !== 'air' && c.beat < roundBeats) return [];
    const tones = [0, 12].flatMap((octave) => pitchesOf(c).map((p) => atOrAbove(p, CIMBALOM_FLOOR) + octave)).sort(ascending);
    const pattern = backing === 'air' ? CIMBALOM_AIR : CIMBALOM_DANCE;
    return Array.from({ length: c.beats * 2 }, (_, i) => {
      const beat = c.beat + i / 2;
      return { midi: tones[pattern[(beat * 2) % pattern.length]], beat, beats: 0.5 };
    });
  });

  return {
    season,
    ...(own ? { festival } : {}),
    tempo,
    beatsPerBar: BEATS_PER_BAR,
    bars: end / BEATS_PER_BAR,
    verseBars: roundBeats / BEATS_PER_BAR,
    melody: withBowing(melody),
    harmony: chords.map((c) => ({ midis: pitchesOf(c), beat: c.beat, beats: c.beats })),
    chords: [...strokes, ...last.strokes],
    bass: [...bass, ...last.bass],
    cimbalom: cimbalom.filter((n) => n.beat <= close),
  };
}

/** How much slower the last bar is played. */
const FINAL_SLOWING = 1.15;

/** When a beat of the tune falls, in seconds from its start: steady, then easing into the last bar. */
export function secondsAt(tune: Pick<Tune, 'tempo' | 'bars' | 'beatsPerBar'>, beat: number): number {
  const lastBar = (tune.bars - 1) * tune.beatsPerBar;
  return ((Math.min(beat, lastBar) + Math.max(0, beat - lastBar) * FINAL_SLOWING) * 60) / tune.tempo;
}

/** Tonic of the tier-up sting (E, which sits well over any season). */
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

/** Tonic of the carol (G). */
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
  if (!Object.hasOwn(FESTIVAL_JINGLES, id)) return undefined;
  const j = FESTIVAL_JINGLES[id];
  return j.degrees.map((d, i) => ({ midi: degreeToMidi(j.root, j.mode, d), beat: i * 0.5, beats: i === j.degrees.length - 1 ? 2 : 0.5 }));
}
