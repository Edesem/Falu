import { SEASONS } from '../sim/calendar';
import { composeCarol, composeSting, composeTune, festivalMusicFor, FESTIVAL_MUSIC, MODES, SEASON_MUSIC, midiToHz } from './music';

const pitchClass = (midi: number, root: number) => (((midi - root) % 12) + 12) % 12;

describe('folk tunes for each season', () => {
  it('converts MIDI notes to frequencies', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });

  it('keeps every melody note inside the season’s mode', () => {
    for (const season of SEASONS) {
      const { root, mode } = SEASON_MUSIC[season];
      const tune = composeTune(season, 7);
      for (const n of tune.melody) expect(MODES[mode]).toContain(pitchClass(n.midi, root));
    }
  });

  it('fills its bars exactly, with no gaps or overlaps', () => {
    const tune = composeTune('spring', 3);
    let beat = 0;
    for (const n of tune.melody) {
      expect(n.beat).toBeCloseTo(beat);
      beat += n.beats;
    }
    expect(beat).toBe(tune.bars * tune.beatsPerBar);
  });

  it('comes home to the tonic at the end', () => {
    for (const season of SEASONS) {
      const tune = composeTune(season, 11);
      const last = tune.melody[tune.melody.length - 1];
      expect(pitchClass(last.midi, SEASON_MUSIC[season].root)).toBe(0);
    }
  });

  it('is the same tune for the same seed and a new one for another', () => {
    expect(composeTune('autumn', 5)).toEqual(composeTune('autumn', 5));
    expect(composeTune('autumn', 5).melody).not.toEqual(composeTune('autumn', 6).melody);
  });

  it('plays a bass note on every bar, on the root or fifth', () => {
    const tune = composeTune('summer', 2);
    const { root } = SEASON_MUSIC.summer;
    expect(tune.bass).toHaveLength(tune.bars);
    for (const n of tune.bass) expect([0, 7]).toContain(pitchClass(n.midi, root));
  });

  it('winter is slower than summer', () => {
    expect(composeTune('winter', 1).tempo).toBeLessThan(composeTune('summer', 1).tempo);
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
  it('Midsummer has its own lively dance in a major mode, faster than the summer tune', () => {
    const m = FESTIVAL_MUSIC.midsummer;
    expect(m.mode).toBe('ionian');
    expect(m.tempo).toBeGreaterThan(SEASON_MUSIC.summer.tempo);
    expect(festivalMusicFor('midsummer')).toBe(m);
    expect(festivalMusicFor('nothing')).toBeUndefined();
  });

  it('a festival tune stays in the festival mode and fills its bars exactly', () => {
    const { root, mode, tempo } = FESTIVAL_MUSIC.midsummer;
    const tune = composeTune('summer', 5, 'midsummer');
    expect(tune.tempo).toBe(tempo);
    for (const n of tune.melody) expect(MODES[mode]).toContain(pitchClass(n.midi, root));
    let beat = 0;
    for (const n of tune.melody) {
      expect(n.beat).toBeCloseTo(beat);
      beat += n.beats;
    }
    expect(beat).toBeCloseTo(tune.bars * tune.beatsPerBar);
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

describe("St Martin's Day music", () => {
  it('has its own livelier dance in a major mode', () => {
    const m = FESTIVAL_MUSIC.stMartin;
    expect(m.tempo).toBeGreaterThan(SEASON_MUSIC.autumn.tempo);
    expect(m.mode).not.toBe(SEASON_MUSIC.autumn.mode);
  });

  it('keeps its tune in its own mode, fills its bars and comes home', () => {
    const { root, mode } = FESTIVAL_MUSIC.stMartin;
    const tune = composeTune('autumn', 4, 'stMartin');
    expect(tune.festival).toBe('stMartin');
    expect(tune.tempo).toBe(FESTIVAL_MUSIC.stMartin.tempo);
    let beat = 0;
    for (const n of tune.melody) {
      expect(MODES[mode]).toContain(pitchClass(n.midi, root));
      expect(n.beat).toBeCloseTo(beat);
      beat += n.beats;
    }
    expect(beat).toBe(tune.bars * tune.beatsPerBar);
    expect(pitchClass(tune.melody[tune.melody.length - 1].midi, root)).toBe(0);
  });
});
