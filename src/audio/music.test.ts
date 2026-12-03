import { SEASONS } from '../sim/calendar';
import { composeTune, MODES, SEASON_MUSIC, midiToHz } from './music';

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
