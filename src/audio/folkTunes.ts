import type { Season } from '../sim/calendar';

/**
 * The band's tune book. The tunes are our own, written in the manner of the
 * Hungarian village music of Transylvania: four lines of two bars, falling
 * phrases, a tune repeated a fifth lower ("fifth-shift"), the long-short-short-long
 * step, and plain chords, most of them major, from a three-stringed "kontra" viola.
 */
export interface TuneLine {
  /** Notes as `C#5:1.5` (name, octave, beats); half a beat when no length is given. `|` is only a bar line for the eye. */
  melody: string;
  /** Chords by name, bar by bar; the chords in a bar share it equally. */
  chords: string;
}

export interface FolkTune {
  lines: TuneLine[];
}

/**
 * How the band backs a tune. `dance`: bass on the beat, chords off it (quick csárdás).
 * `slow`: pairs of chords in one bow, leaning on the second (slow csárdás).
 * `air`: long held chords under a song.
 */
export type Backing = 'dance' | 'slow' | 'air';

export interface TuneSet {
  /** Beats a minute. */
  tempo: number;
  backing: Backing;
  tunes: FolkTune[];
}

/** Every tune in the book is counted in four. */
export const BEATS_PER_BAR = 4;

const tune = (...lines: [melody: string, chords: string][]): FolkTune => ({ lines: lines.map(([melody, chords]) => ({ melody, chords })) });

export const SEASON_MUSIC: Record<Season, TuneSet> = {
  /** Fresh and walking: mostly major, with the lowered seventh of village tunes. */
  spring: {
    tempo: 108,
    backing: 'dance',
    tunes: [
      tune(
        ['D5:1 D5 E5 F#5:1 E5 D5 | A4 B4 C5 B4 A4:2', 'D D | Am D'],
        ['D5:1 D5 E5 F#5:1 E5 D5 | E5 F#5 E5 C5 D5:2', 'D D | C D'],
        ['A5:1 A5 G5 F#5:1 E5:1 | G5 F#5 E5 D5 E5:2', 'D D | C A'],
        ['F#5:1 F#5 G5 F#5:1 D5:1 | E5 F#5 E5 C5 D5:2', 'D D | C D'],
      ),
      tune(
        ['E5 E5 F#5 E5 C#5:1 A4:1 | B4 C#5 D5 B4 E5:2', 'A A | G A'],
        ['E5 E5 F#5 E5 C#5:1 A4:1 | B4 D5 C#5 B4 A4:2', 'A A | G A'],
        ['A5:1 G5 F#5 G5:1 E5:1 | F#5 E5 D5 C#5 B4:2', 'A C | D G'],
        ['C#5 D5 E5 C#5 D5:1 B4:1 | A4 B4 C#5 B4 A4:2', 'A G | A A'],
      ),
      // The second half is the first a fifth lower.
      tune(
        ['A5:1.5 G5 F#5 A5:1.5 | G5 E5 F#5 E5 D5:2', 'D D | C D'],
        ['A5:1.5 G5 F#5 A5:1.5 | G5 F#5 E5 F#5 D5:2', 'D D | Em D'],
        ['D5:1.5 C5 B4 D5:1.5 | C5 A4 B4 A4 G4:2', 'G G | F G'],
        ['D5:1.5 C5 B4 D5:1.5 | C5 B4 A4 B4 G4:2', 'G G | Am G'],
      ),
    ],
  },
  /** Quick csárdás for long working days. */
  summer: {
    tempo: 132,
    backing: 'dance',
    tunes: [
      tune(
        ['E5 E5 G5 E5 D5 E5 C5:1 | D5 D5 E5 D5 C5 B4 A4:1', 'Am C | D Am'],
        ['E5 E5 G5 E5 D5 E5 C5:1 | B4 C5 D5 B4 A4:1 A4:1', 'Am C | G Am'],
        ['A5 A5 G5 A5 E5:1 E5:1 | F#5 F#5 E5 F#5 D5:1 D5:1', 'Am A | D D'],
        ['E5 D5 C5 E5 D5 C5 B4 D5 | C5 B4 A4 G4 A4:1 A4:1', 'C G | Am Am'],
      ),
      tune(
        ['D5 F#5 A5 F#5 G5 F#5 E5:1 | D5 E5 F#5 D5 E5 C5 A4:1', 'D A | D Am'],
        ['D5 F#5 A5 F#5 G5 F#5 E5:1 | C5 D5 E5 C5 D5:1 D5:1', 'D A | C D'],
        ['A5 B5 A5 G5 F#5 G5 A5:1 | G5 A5 G5 F#5 E5 F#5 G5:1', 'D D | C C'],
        ['F#5 A5 G5 F#5 E5 G5 F#5 E5 | D5 C5 A4 C5 D5:1 D5:1', 'D A | Am D'],
      ),
      tune(
        ['A4 C#5 E5 C#5 D5 C#5 B4:1 | A4 C#5 E5 F#5 E5:1 E5:1', 'A G | A A'],
        ['A4 C#5 E5 C#5 D5 C#5 B4:1 | F#5 E5 D5 B4 A4:1 A4:1', 'A G | D A'],
        ['A5 G5 A5 B5 A5 G5 E5:1 | D5 E5 G5 E5 D5:1 D5:1', 'Am C | G D'],
        ['E5 E5 D5 C#5 B4 D5 C#5 B4 | A4 B4 C#5 B4 A4:1 A4:1', 'A G | A A'],
      ),
    ],
  },
  /** Slow csárdás, dotted and wistful. */
  autumn: {
    tempo: 80,
    backing: 'slow',
    tunes: [
      // The old falling five-note style: the second half answers a fifth lower.
      tune(
        ['E5:1 A5 G5 E5:1.5 D5 | E5 G5 E5 D5 E5:2', 'Am C | C Am'],
        ['E5:1 A5 G5 E5:1.5 D5 | C5 E5 D5 C5 A4:2', 'Am C | C Am'],
        ['A4:1 D5 C5 A4:1.5 G4 | A4 C5 A4 G4 A4:2', 'D Am | C Am'],
        ['A4:1 D5 C5 A4:1.5 G4 | E4 G4 A4 G4 A4:2', 'D Am | C Am'],
      ),
      tune(
        ['D5:1.5 E5 F5:1 E5 D5 | C#5 D5 E5 C#5 A4:2', 'Dm Dm | A A'],
        ['F5:1.5 G5 A5:1 G5 F5 | E5 F5 G5 E5 C5:2', 'F F | C C'],
        ['A5:1 A5 G5 F5:1 E5 D5 | G5 F5 E5 D5 C#5:2', 'F Dm | Gm A'],
        ['D5:1.5 E5 F5 E5 D5:1 | C#5 E5 D5 C#5 D5:2', 'Dm Dm | A Dm'],
      ),
      tune(
        ['A4:1.5 B4 C5 E5:1.5 | D5 C5 B4 C5 A4:2', 'Am C | G Am'],
        ['C5:1.5 D5 E5 G5:1.5 | F#5 E5 D5 E5 D5:2', 'C C | D D'],
        ['A5:1.5 G5 E5 G5:1.5 | E5 D5 C5 D5 E5:2', 'Am C | C E'],
        ['C5:1 E5 D5 B4:1.5 C5 | A4 B4 C5 B4 A4:2', 'Am E | Am Am'],
      ),
    ],
  },
  /** Songs for the fire: held chords and a quiet cimbalom. */
  winter: {
    tempo: 63,
    backing: 'air',
    tunes: [
      tune(
        ['A5:1.5 C6 G5 A5 G5:1 | F5 G5 A5 G5 D5:2', 'Dm C | F Dm'],
        ['A5:1.5 C6 G5 A5 G5:1 | F5 G5 F5 D5 C5:2', 'Dm C | Dm C'],
        ['D5:1.5 F5 C5 D5 C5:1 | D5 E5 F5 E5 A4:2', 'Dm C | Dm Am'],
        ['C5:1.5 D5 E5 F5 E5:1 | D5 C5 A4 C5 D5:2', 'F C | Am Dm'],
      ),
      tune(
        ['E5:2 D5:1 C5:1 | D5:1 C5 B4 A4:2', 'Am C | G Am'],
        ['C5:2 D5:1 E5:1 | G5:1 E5 D5 E5:2', 'C C | C Am'],
        ['A5:2 G5:1 E5:1 | F#5:1 E5 F#5 D5:2', 'Am C | D D'],
        ['E5:1.5 D5 C5:1 B4:1 | A4:1 B4 G4 A4:2', 'Am Am C G | Am G Am Am'],
      ),
      tune(
        ['D5:1 F#5:1 A5:1.5 G5 | F#5:1 E5:1 D5:2', 'D D | D A D D'],
        ['D5:1 F#5:1 A5:1.5 B5 | A5:1 G5:1 E5:2', 'D D | D C A A'],
        ['A5:1.5 G5 F#5:1 A5:1 | G5:1.5 F#5 E5:2', 'D D | C C'],
        ['D5:1 E5:1 F#5:1 D5:1 | E5:1 C5 E5 D5:2', 'D A D D | C D'],
      ),
    ],
  },
};

/** A lively round dance for the long table. */
const ST_MARTIN: TuneSet = {
  tempo: 116,
  backing: 'dance',
  tunes: [
    tune(
      ['G4:1 B4:1 D5:1 D5:1 | E5 D5 C5 B4 A4:1 D5:1', 'G G | C D'],
      ['G4:1 B4:1 D5:1 D5:1 | E5 D5 C5 A4 G4:2', 'G G | Am G'],
      ['G5:1 F#5 E5 D5:1 B4:1 | C5 D5 E5 C5 D5:2', 'C G | C G'],
      ['G5:1 F#5 E5 D5:1 B4:1 | A4 C5 B4 A4 G4:2', 'C G | D G'],
    ),
    tune(
      ['F#5:1 F#5 G5 A5:1 F#5:1 | G5:1 G5 F#5 E5:2', 'D D | C A'],
      ['F#5:1 F#5 G5 A5:1 F#5:1 | E5 F#5 E5 C#5 D5:2', 'D D | A D'],
      ['D5 C5 A4 C5 D5:1 D5:1 | E5 D5 C5 D5 E5:2', 'Am D | C A'],
      ['F#5:1 A5:1 G5 F#5 E5:1 | D5 E5 F#5 E5 D5:2', 'D A | D D'],
    ),
  ],
};

/** Dances for the day of a festival, played in place of the season's tunes; a festival without one keeps the season's. */
export const FESTIVAL_MUSIC: Record<string, TuneSet> = {
  stMartin: ST_MARTIN,
  /** The masked dancing of farsang: St Martin's round dances, driven harder. */
  farsang: { ...ST_MARTIN, tempo: 132 },
  /** The quickest csárdás of all, round the bonfire. */
  midsummer: {
    tempo: 150,
    backing: 'dance',
    tunes: [
      tune(
        ['A5 A5 F#5 A5 G5 G5 E5:1 | F#5 F#5 D5 F#5 E5 C#5 A4:1', 'D C | D A'],
        ['A5 A5 F#5 A5 G5 G5 E5:1 | F#5 D5 E5 C#5 D5:1 D5:1', 'D C | D A D D'],
        ['B5 B5 A5 G5 A5 A5 F#5:1 | G5 G5 F#5 E5 F#5 F#5 D5:1', 'G D | C D'],
        ['A4 D5 F#5 D5 E5 G5 F#5 E5 | D5 F#5 E5 C#5 D5:1 D5:1', 'D A | D A D D'],
      ),
      tune(
        ['E5 C#5 E5 A5 G5 E5 D5:1 | E5 C#5 E5 A5 B4 C#5 A4:1', 'A G | A A'],
        ['E5 C#5 E5 A5 G5 E5 D5:1 | C#5 E5 D5 B4 A4:1 A4:1', 'A G | A G A A'],
        ['A5 B5 A5 F#5 D5:1 D5:1 | G5 A5 G5 E5 C5:1 C5:1', 'D D | C C'],
        ['B4 D5 G5 D5 E5 C#5 E5:1 | D5 C#5 B4 C#5 A4:1 A4:1', 'G A | G A'],
      ),
    ],
  },
};
