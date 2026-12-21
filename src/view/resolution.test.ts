import { AdaptiveResolution, canvasRendering, grassPixelRatio, EFFECTS_PIXEL_RATIO_CAP, isAdaptiveMode, MAX_PIXEL_RATIO, PIXEL_LOOK_SIZE, pixelRatioCap, SLOW_FRAME_MS } from './resolution';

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

/** Feeds whole windows of frames at `ms`; reports the 1-based window of each change. */
function windows(a: AdaptiveResolution, ms: number, count: number): { window: number; ratio: number }[] {
  const out: { window: number; ratio: number }[] = [];
  const perWindow = Math.ceil(1000 / ms);
  for (let w = 1; w <= count; w++) {
    for (let i = 0; i < perWindow; i++) {
      const r = a.frame(ms);
      if (r !== null) out.push({ window: w, ratio: r });
    }
  }
  return out;
}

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

  it('waits a cooldown of two windows before the next step down', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    const changes = windows(a, 40, 8);
    // Slow windows 1-2 step down; 3-4 are cooldown; 5-6 are slow again, so the second step is window 6.
    expect(changes).toEqual([
      { window: 2, ratio: 1.75 },
      { window: 6, ratio: 1.5 },
    ]);
  });

  it('waits a cooldown after a step up too', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    windows(a, 40, 2); // down to 1.75
    const up = windows(a, 10, 5); // two cooldown windows, then three fast windows
    expect(up).toEqual([{ window: 5, ratio: 2 }]);
    // Slow again straight away: two cooldown windows, then two slow windows.
    expect(windows(a, 40, 4)).toEqual([{ window: 4, ratio: 1.75 }]);
  });

  it('resets the slow streak when a window falls in the band', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    windows(a, 40, 1);
    windows(a, 25, 1);
    expect(windows(a, 40, 1)).toEqual([]);
    expect(a.ratio).toBe(2);
  });

  it('does not mistake a 30 fps refresh cap for load', () => {
    expect(SLOW_FRAME_MS).toBeGreaterThan(33.4);
    const a = new AdaptiveResolution({ cap: 2 });
    expect(run(a, 33.4, 120)).toEqual([]);
    expect(a.ratio).toBe(2);
  });

  it('adapts on a persistently slow machine with 300 ms frames', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    expect(run(a, 300, 30).length).toBeGreaterThan(0);
    expect(a.ratio).toBeLessThan(2);
  });

  it('does not flip forever when only the higher ratio is too slow', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    const changes: number[] = [];
    for (let t = 0; t < 120000; ) {
      const ms = a.ratio >= 1.5 ? 40 : 18;
      const r = a.frame(ms);
      if (r !== null) changes.push(r);
      t += ms;
    }
    expect(changes.length).toBeLessThanOrEqual(7);
    expect(a.ratio).toBe(1.25);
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

  it('discards gaps longer than a second', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    for (let i = 0; i < 20; i++) expect(a.frame(5000)).toBeNull();
    expect(run(a, 16, 2)).toEqual([]);
    // A gap in the middle of a slow window does not count towards it.
    const b = new AdaptiveResolution({ cap: 2 });
    windows(b, 40, 1);
    b.frame(5000);
    expect(windows(b, 40, 1)).toEqual([{ window: 1, ratio: 1.75 }]);
  });

  it('reset clears a partial window and the streaks but keeps the ratio', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    windows(a, 40, 2);
    expect(a.ratio).toBe(1.75);
    for (let i = 0; i < 24; i++) a.frame(40); // 960 ms of a slow window
    a.reset();
    expect(a.ratio).toBe(1.75);
    a.frame(40); // would have completed the window without the reset
    expect(windows(a, 40, 1)).toEqual([]);
  });

  it('stays at a cap below 1', () => {
    const a = new AdaptiveResolution({ cap: 0.75 });
    expect(run(a, 60, 20)).toEqual([]);
    expect(a.ratio).toBe(0.75);
  });

  it('keeps the adapted ratio when setCap gets the same cap', () => {
    const a = new AdaptiveResolution({ cap: 2 });
    windows(a, 40, 2);
    a.setCap(2);
    expect(a.ratio).toBe(1.75);
  });

  it('restore returns to the cap with no history', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    windows(a, 40, 2);
    expect(a.ratio).toBe(1.25);
    a.restore();
    expect(a.ratio).toBe(1.5);
    // History is gone: a single slow window after the restore is not enough.
    expect(windows(a, 40, 1)).toEqual([]);
    expect(windows(a, 40, 1)).toEqual([{ window: 1, ratio: 1.25 }]);
  });

  it('forgets a failed raise after a long calm stretch', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    windows(a, 40, 2); // down
    expect(windows(a, 10, 5)).toEqual([{ window: 5, ratio: 1.5 }]); // up
    windows(a, 10, 30); // holds for a long time
    expect(windows(a, 40, 2)).toEqual([{ window: 2, ratio: 1.25 }]);
    // Not treated as a failed raise: the next raise needs the usual three fast windows.
    expect(windows(a, 10, 5)).toEqual([{ window: 5, ratio: 1.5 }]);
  });

  it('still backs off when a raise fails soon after', () => {
    const a = new AdaptiveResolution({ cap: 1.5 });
    windows(a, 40, 2);
    windows(a, 10, 5);
    windows(a, 10, 5);
    windows(a, 40, 2); // down again, the raise failed
    expect(windows(a, 10, 5)).toEqual([]);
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

describe('grassPixelRatio', () => {
  it('follows the real render scale when the scale is fixed, so a fast setting does not draw sub-pixel blades', () => {
    expect(grassPixelRatio(2, 1, { effects: true, resolution: 'fast' })).toBe(1);
    expect(grassPixelRatio(2, 1.5, { effects: true, resolution: 'sharp' })).toBe(1.5);
    expect(grassPixelRatio(2, 1.5, { effects: false, resolution: 'auto' })).toBe(1.5);
  });

  it('keeps the screen density in adaptive mode, so a cheaper frame does not thin the meadow and raise the scale', () => {
    expect(grassPixelRatio(2, 1, { effects: true, resolution: 'auto' })).toBe(2);
  });
});

describe('pixel look', () => {
  const base = { effects: true, resolution: 'auto' as const, pixelLook: true };

  it('draws one buffer pixel for every 3 CSS pixels, the menus\' art pixel, whatever the screen or resolution setting', () => {
    expect(PIXEL_LOOK_SIZE).toBe(3);
    for (const resolution of ['auto', 'sharp', 'fast'] as const) {
      expect([1, 2, 3].map((d) => pixelRatioCap(d, { ...base, resolution }))).toEqual([1 / 3, 1 / 3, 1 / 3]);
    }
  });

  it('is never adaptive, so the art pixel never changes size', () => {
    expect(isAdaptiveMode({ ...base, pixelLook: false })).toBe(true);
    expect(isAdaptiveMode(base)).toBe(false);
    expect(isAdaptiveMode({ ...base, pixelLook: false, effects: false })).toBe(false);
    expect(isAdaptiveMode({ ...base, pixelLook: false, resolution: 'sharp' })).toBe(false);
  });

  it('sizes the grass by the pixels it really draws, so blades are not thinner than an art pixel', () => {
    expect(grassPixelRatio(2, 1 / 3, base)).toBe(1 / 3);
    expect(grassPixelRatio(2, 1.5, { ...base, pixelLook: false })).toBe(2);
  });

  it('scales the canvas up with hard pixel edges only in the pixel look', () => {
    expect(canvasRendering(base)).toBe('pixelated');
    expect(canvasRendering({ ...base, pixelLook: false })).toBe('auto');
  });
});
