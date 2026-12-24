import { SEASONS } from '../sim/calendar';
import { composeCarol, composeFestivalJingle, composeSting, composeTune, festivalMusicFor, FESTIVAL_MUSIC, MODES, SEASON_MUSIC, midiToHz, readChords, readMelody, secondsAt } from './music';

const pitchClass = (midi: number, root: number) => (((midi - root) % 12) + 12) % 12;

const chordTones = (midis: number[]) => new Set(midis.map((m) => m % 12));

/** Every tune in the game: each season's, then each festival's. */
const EVERY_TUNE = [
  ...SEASONS.flatMap((season) => SEASON_MUSIC[season].tunes.map((_, seed) => ({ label: `${season} ${seed}`, tune: composeTune(season, seed) }))),
  ...Object.entries(FESTIVAL_MUSIC).flatMap(([id, m]) => m.tunes.map((_, seed) => ({ label: `${id} ${seed}`, tune: composeTune('summer', seed, id) }))),
];

describe('folk tunes', () => {
  it('converts MIDI notes to frequencies', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });

  it('has several tunes for every season, and plays them in turn', () => {
    for (const season of SEASONS) {
      const n = SEASON_MUSIC[season].tunes.length;
      expect(n).toBeGreaterThanOrEqual(3);
      const heard = new Set(Array.from({ length: n }, (_, seed) => JSON.stringify(composeTune(season, seed + 1).melody.slice(0, 12))));
      expect(heard.size).toBe(n);
    }
  });

  it.each(EVERY_TUNE)('$label: four sung lines that fill their bars exactly', ({ tune }) => {
    expect(tune.bars % tune.verseBars).toBe(0);
    let beat = 0;
    for (const n of tune.melody) {
      expect(n.beat).toBeCloseTo(beat);
      expect(n.beats).toBeGreaterThan(0);
      beat += n.beats;
    }
    expect(beat).toBeCloseTo(tune.bars * tune.beatsPerBar);
    // Each two-bar line starts on a note of its own, so the band can take a breath there.
    for (let line = 0; line < tune.bars; line += 2) expect(tune.melody.some((n) => Math.abs(n.beat - line * tune.beatsPerBar) < 1e-6)).toBe(true);
  });

  it.each(EVERY_TUNE)('$label: comes home, with tune, chord and bass on the same note', ({ tune }) => {
    const home = tune.melody[tune.melody.length - 1].midi % 12;
    expect(tune.bass[tune.bass.length - 1].midi % 12).toBe(home);
    expect(chordTones(tune.chords[tune.chords.length - 1].midis)).toContain(home);
  });

  it.each(EVERY_TUNE)('$label: the melody sits on its chords at the strong beats', ({ tune }) => {
    const strong = tune.melody.filter((n) => n.beat % 2 === 0);
    const fits = strong.filter((n) => {
      const chord = tune.harmony.find((c) => n.beat >= c.beat && n.beat < c.beat + c.beats)!;
      return chordTones(chord.midis).has(n.midi % 12);
    });
    expect(fits.length / strong.length).toBeGreaterThanOrEqual(0.75);
  });

  it.each(EVERY_TUNE)('$label: every part stays in reach of its instrument', ({ tune }) => {
    for (const n of tune.melody) {
      expect(n.midi).toBeGreaterThanOrEqual(55); // a fiddle's open G
      expect(n.midi).toBeLessThanOrEqual(88);
    }
    for (const c of tune.chords) for (const m of c.midis) expect(m).toBeGreaterThanOrEqual(55);
    for (const n of tune.bass) {
      expect(n.midi).toBeGreaterThanOrEqual(28);
      expect(n.midi).toBeLessThan(50);
    }
  });

  it('leans on the plain village chords: D, A, A minor and C', () => {
    const names = SEASONS.flatMap((s) => SEASON_MUSIC[s].tunes.flatMap((t) => t.lines.flatMap((l) => l.chords.split(/[\s|]+/))));
    const plain = names.filter((n) => ['D', 'A', 'Am', 'C'].includes(n));
    expect(plain.length / names.length).toBeGreaterThan(0.6);
    for (const c of ['D', 'A', 'Am', 'C']) expect(names).toContain(c);
  });

  it.each(EVERY_TUNE)('$label: sings four lines, then the last two again', ({ tune }) => {
    expect(tune.verseBars).toBe(12);
    const line = (i: number) => tune.melody.filter((n) => n.beat >= i * 8 && n.beat < (i + 1) * 8).map((n) => [n.midi, n.beat - i * 8, n.beats]);
    expect(line(4)).toEqual(line(2));
    expect(line(5)).toEqual(line(3));
    expect(new Set([0, 1, 2, 3].map((i) => JSON.stringify(line(i)))).size).toBe(4);
  });

  it('plays a song two to four times over, most often three, before the next', () => {
    const times = Array.from({ length: 200 }, (_, seed) => composeTune('spring', seed)).map((t) => t.bars / t.verseBars);
    expect(new Set(times)).toEqual(new Set([2, 3, 4]));
    const share = (n: number) => times.filter((t) => t === n).length;
    expect(share(3)).toBeGreaterThan(share(2));
    expect(share(3)).toBeGreaterThan(share(4));
  });

  it('plays the tune plainly first, then with ornaments', () => {
    const tune = composeTune('spring', 0);
    const round = tune.verseBars * tune.beatsPerBar;
    const first = tune.melody.filter((n) => n.beat < round);
    const second = tune.melody.filter((n) => n.beat >= round && n.beat < 2 * round);
    expect(first.some((n) => n.grace !== undefined)).toBe(false);
    expect(second.some((n) => n.grace !== undefined) || second.length > first.length).toBe(true);
  });

  it('adds only notes the tune already uses when it varies', () => {
    for (const { tune } of EVERY_TUNE) {
      const first = new Set(tune.melody.filter((n) => n.beat < 32).map((n) => n.midi));
      for (const n of tune.melody) for (const m of [n.midi, n.grace ?? n.midi]) expect(first).toContain(m);
    }
  });

  it('is the same tune for the same seed', () => {
    expect(composeTune('autumn', 5)).toEqual(composeTune('autumn', 5));
  });

  it('ornaments a tune differently when it comes round again', () => {
    const n = SEASON_MUSIC.autumn.tunes.length;
    expect(composeTune('autumn', 1).melody).not.toEqual(composeTune('autumn', 1 + n).melody);
  });

  it('winter is slower than summer', () => {
    expect(composeTune('winter', 1).tempo).toBeLessThan(composeTune('summer', 1).tempo);
  });

  it('eases into the last bar like a band finishing together', () => {
    const tune = composeTune('spring', 0);
    const spb = 60 / tune.tempo;
    const lastBar = (tune.bars - 1) * tune.beatsPerBar;
    expect(secondsAt(tune, 4)).toBeCloseTo(4 * spb);
    expect(secondsAt(tune, lastBar)).toBeCloseTo(lastBar * spb);
    expect(secondsAt(tune, lastBar + 4) - secondsAt(tune, lastBar)).toBeGreaterThan(4 * spb);
  });
});

describe('reading tunes', () => {
  it('reads notes with lengths, half a beat when none is given', () => {
    expect(readMelody('A4 C#5:1.5 | Bb4:2')).toEqual([
      { midi: 69, beat: 0, beats: 0.5 },
      { midi: 73, beat: 0.5, beats: 1.5 },
      { midi: 70, beat: 2, beats: 2 },
    ]);
  });

  it('shares a bar equally between its chords', () => {
    expect(readChords('D | Am C', 4).map((c) => [c.root, c.minor, c.beat, c.beats])).toEqual([[2, false, 0, 4], [9, true, 4, 2], [0, false, 6, 2]]);
  });

  it('refuses a note or chord it cannot read', () => {
    expect(() => readMelody('H4')).toThrow();
    expect(() => readChords('Xm', 4)).toThrow();
  });
});

describe('carol', () => {
  it('is a short tune in the major that ends on the tonic', () => {
    const carol = composeCarol();
    expect(carol.length).toBeGreaterThan(8);
    const tonic = 67;
    expect(carol[carol.length - 1].midi % 12).toBe(tonic % 12);
    for (const n of carol) expect(MODES.ionian).toContain(((n.midi - tonic) % 12 + 12) % 12);
    carol.forEach((n, i) => i && expect(n.beat).toBeCloseTo(carol[i - 1].beat + carol[i - 1].beats));
  });
});

describe('tier-up sting', () => {
  it('stays in the Hungarian minor, ends on the tonic and grows with the tier', () => {
    const root = 64;
    const lens = [1, 2, 3].map((t) => composeSting(t).length);
    expect(lens[0]).toBeLessThan(lens[2]);
    for (const tier of [1, 2, 3]) {
      const notes = composeSting(tier);
      for (const n of notes) expect(MODES.hungarian).toContain(pitchClass(n.midi, root));
      expect(pitchClass(notes[notes.length - 1].midi, root)).toBe(0);
      expect(notes.every((n, i) => i === 0 || n.beat >= notes[i - 1].beat)).toBe(true);
    }
  });
});

describe('festival music', () => {
  it('Midsummer has its own dance, faster than the summer tunes', () => {
    const m = FESTIVAL_MUSIC.midsummer;
    expect(m.tempo).toBeGreaterThan(SEASON_MUSIC.summer.tempo);
    expect(festivalMusicFor('midsummer')).toBe(m);
    expect(festivalMusicFor('nothing')).toBeUndefined();
    expect(composeTune('summer', 5, 'midsummer')).toMatchObject({ festival: 'midsummer', tempo: m.tempo });
  });

  it("St Martin's Day has its own dance, livelier than the autumn tunes", () => {
    const m = FESTIVAL_MUSIC.stMartin;
    expect(m.tempo).toBeGreaterThan(SEASON_MUSIC.autumn.tempo);
    expect(composeTune('autumn', 4, 'stMartin')).toMatchObject({ festival: 'stMartin', tempo: m.tempo });
  });

  it('farsang dances faster than the winter tunes', () => {
    expect(festivalMusicFor('farsang')!.tempo).toBeGreaterThan(SEASON_MUSIC.winter.tempo);
  });

  it('an unknown festival falls back to the season tune', () => {
    expect(composeTune('summer', 5, 'nothing')).toEqual(composeTune('summer', 5));
  });
});

describe('festival jingles', () => {
  it('has a bright rising Easter jingle for each date, ending on its tonic', async () => {
    const { composeFestivalJingle } = await import('./music');
    for (const id of ['easter', 'orthodoxEaster']) {
      const j = composeFestivalJingle(id)!;
      expect(j.length).toBeGreaterThanOrEqual(6);
      expect(j[j.length - 1].midi % 12).toBe(j[0].midi % 12);
      expect(Math.max(...j.map((n) => n.midi))).toBeGreaterThan(j[0].midi);
      j.slice(1).forEach((n, i) => expect(n.beat).toBeGreaterThan(j[i].beat));
    }
  });

  it('the two dates sound different, and an unknown festival has none', async () => {
    const { composeFestivalJingle } = await import('./music');
    expect(composeFestivalJingle('easter')).not.toEqual(composeFestivalJingle('orthodoxEaster'));
    expect(composeFestivalJingle('harvest')).toBeUndefined();
  });
});

describe('a festival id that is a name every object has (#535)', () => {
  it.each(['constructor', 'toString', '__proto__'])('%s has no music of its own', (id) => {
    expect(festivalMusicFor(id)).toBeUndefined();
    expect(composeFestivalJingle(id)).toBeUndefined();
    expect(() => composeTune('autumn', 1, id)).not.toThrow();
  });
});
