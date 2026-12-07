import { AdaptiveResolution, EFFECTS_PIXEL_RATIO_CAP, MAX_PIXEL_RATIO, pixelRatioCap } from './resolution';

describe('pixelRatioCap', () => {
  it('exposes the defaults in one place', () => {
    expect(MAX_PIXEL_RATIO).toBe(2);
    expect(EFFECTS_PIXEL_RATIO_CAP).toBe(1.5);
  });

  it('caps sharp at 2 whatever the effects setting', () => {
    for (const effects of [true, false]) {
      expect([1, 1.25, 2, 3].map((d) => pixelRatioCap(d, { effects, resolution: 'sharp' }))).toEqual([1, 1.25, 2, 2]);
    }
  });

  it('caps fast at 1', () => {
    for (const effects of [true, false]) {
      expect([1, 1.25, 2, 3].map((d) => pixelRatioCap(d, { effects, resolution: 'fast' }))).toEqual([1, 1, 1, 1]);
    }
  });

  it('caps auto at 1.5 with effects and 2 without', () => {
    expect([1, 1.25, 2, 3].map((d) => pixelRatioCap(d, { effects: true, resolution: 'auto' }))).toEqual([1, 1.25, 1.5, 1.5]);
    expect([1, 1.25, 2, 3].map((d) => pixelRatioCap(d, { effects: false, resolution: 'auto' }))).toEqual([1, 1.25, 2, 2]);
  });

  it('treats a missing device ratio as 1', () => {
    for (const d of [0, NaN, undefined as unknown as number, -2]) {
      expect(pixelRatioCap(d, { effects: false, resolution: 'sharp' })).toBe(1);
    }
  });
});

/** Feeds `seconds` of frames at `ms` each; returns the last non-null ratio change. */
function run(a: AdaptiveResolution, ms: number, seconds: number): number[] {
  const changes: number[] = [];
  const n = Math.ceil((seconds * 1000) / ms);
  for (let i = 0; i < n; i++) {
    const r = a.frame(ms);
    if (r !== null) changes.push(r);
  }
  return changes;
}

describe('AdaptiveResolution', () => {
  it('starts at the cap', () => {
    expect(new AdaptiveResolution({ cap: 1.5 }).ratio).toBe(1.5);
  });

  it('steps down after two slow windows', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    expect(run(a, 40, 1.1)).toEqual([]);
    expect(run(a, 40, 1.1)).toEqual([1.75]);
    expect(a.ratio).toBe(1.75);
  });

  it('waits a cooldown of two windows before the next change', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    const changes = run(a, 40, 12);
    expect(changes[0]).toBe(1.75);
    expect(changes[1]).toBe(1.5);
    // Two slow windows to the first change, two cooldown, two more to the second: 6 windows minimum.
    const b = new AdaptiveResolution({ cap: 2 });
    expect(run(b, 40, 5.5).length).toBe(1);
  });

  it('never goes below 1', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    run(a, 60, 60);
    expect(a.ratio).toBe(1);
  });

  it('steps back up after three fast windows, never above the cap', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    run(a, 60, 20);
    expect(a.ratio).toBe(1);
    const up = run(a, 10, 30);
    expect(up[0]).toBe(1.25);
    expect(a.ratio).toBe(1.5);
    expect(Math.max(...up)).toBe(1.5);
  });

  it('does not step up before three fast windows', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    run(a, 60, 20);
    expect(run(a, 10, 2.5)).toEqual([]);
  });

  it('ignores frame times in the hysteresis band', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    expect(run(a, 25, 60)).toEqual([]);
    expect(a.ratio).toBe(2);
  });

  it('does not oscillate on alternating slow and fast windows', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    for (let i = 0; i < 10; i++) {
      expect(run(a, 40, 1.05)).toEqual([]);
      expect(run(a, 10, 1.05)).toEqual([]);
    }
    expect(a.ratio).toBe(2);
  });

  it('does not step back up when frames settle in the band after a step down', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    run(a, 40, 3);
    const lowered = a.ratio;
    expect(lowered).toBeLessThan(2);
    expect(run(a, 25, 60)).toEqual([]);
    expect(a.ratio).toBe(lowered);
  });

  it('ignores hitches longer than 250 ms', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    for (let i = 0; i < 20; i++) expect(a.frame(1000)).toBeNull();
    expect(a.ratio).toBe(2);
    // Hitches do not count towards a window either: 2 s of fast frames with hitches mixed in stay fast.
    expect(run(a, 16, 2)).toEqual([]);
  });

  it('stays at a cap below 1', () => {
    const a = new AdaptiveResolution({ cap: 0.75 });
    expect(run(a, 60, 20)).toEqual([]);
    expect(a.ratio).toBe(0.75);
  });

  it('resets to the new cap and forgets history on setCap', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    run(a, 40, 1.1);
    a.setCap(1.5);
    expect(a.ratio).toBe(1.5);
    // One slow window before setCap must not count.
    expect(run(a, 40, 1.1)).toEqual([]);
    expect(run(a, 40, 1.1)).toEqual([1.25]);
  });
});
