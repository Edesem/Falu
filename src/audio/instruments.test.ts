import { bowedLine, BASS, FIDDLE, KONTRA, roomEcho, struckString } from './instruments';

const RATE = 16000;
const rms = (x: Float32Array, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] ** 2;
  return Math.sqrt(sum / (to - from));
};
/** How strongly a frequency sounds in a stretch of samples. */
const strength = (x: Float32Array, freq: number, from: number, to: number) => {
  let re = 0;
  let im = 0;
  for (let i = from; i < to; i++) {
    re += x[i] * Math.cos((2 * Math.PI * freq * i) / RATE);
    im += x[i] * Math.sin((2 * Math.PI * freq * i) / RATE);
  }
  return Math.hypot(re, im) / (to - from);
};

describe('bowed strings', () => {
  it('plays each note of a line at its own pitch', () => {
    const line = bowedLine([{ freq: 440, at: 0, dur: 0.5 }, { freq: 660, at: 0.5, dur: 0.5 }], FIDDLE, RATE, 1);
    const [a, b] = [[0.1, 0.45], [0.6, 0.95]].map(([f, t]) => [f * RATE, t * RATE] as const);
    expect(strength(line, 440, ...a)).toBeGreaterThan(5 * strength(line, 660, ...a));
    expect(strength(line, 660, ...b)).toBeGreaterThan(5 * strength(line, 440, ...b));
  });

  it('starts and ends in silence, without a click, and never clips', () => {
    for (const voice of [FIDDLE, KONTRA, BASS]) {
      const line = bowedLine([{ freq: 220, at: 0, dur: 0.6 }], voice, RATE, 2);
      expect(Math.abs(line[0])).toBeLessThan(0.01);
      expect(Math.abs(line[line.length - 1])).toBeLessThan(0.01);
      expect(line.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
      expect(rms(line)).toBeGreaterThan(0.02);
    }
  });

  it('a new bow stroke dips between notes, a slur does not', () => {
    const at = (slur: boolean) => {
      const line = bowedLine([{ freq: 440, at: 0, dur: 0.5 }, { freq: 494, at: 0.5, dur: 0.5, slur }], FIDDLE, RATE, 3);
      return rms(line, 0.49 * RATE, 0.51 * RATE);
    };
    expect(at(false)).toBeLessThan(0.8 * at(true));
  });

  it('is never the same twice: another seed gives another stroke', () => {
    const notes = [{ freq: 440, at: 0, dur: 0.3 }];
    expect(bowedLine(notes, FIDDLE, RATE, 1)).toEqual(bowedLine(notes, FIDDLE, RATE, 1));
    expect(bowedLine(notes, FIDDLE, RATE, 1)).not.toEqual(bowedLine(notes, FIDDLE, RATE, 2));
  });
});

describe('struck strings', () => {
  it('rings at its pitch and dies away', () => {
    const note = struckString(294, 1.2, RATE, 1);
    expect(strength(note, 294, 0, RATE / 2)).toBeGreaterThan(5 * strength(note, 350, 0, RATE / 2));
    expect(rms(note, 0, 0.2 * RATE)).toBeGreaterThan(4 * rms(note, 0.9 * RATE, 1.1 * RATE));
    expect(note.every((v) => Math.abs(v) <= 1)).toBe(true);
    expect(Math.abs(note[note.length - 1])).toBeLessThan(0.01);
  });
});

describe('the room', () => {
  it('fades out, and differs between the ears', () => {
    const [left, right] = roomEcho(RATE);
    expect(rms(left, 0, 0.1 * RATE)).toBeGreaterThan(5 * rms(left, left.length - 0.1 * RATE, left.length));
    expect(left).not.toEqual(right);
  });
});
