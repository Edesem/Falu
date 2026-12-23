import { describe, expect, it } from 'vitest';
import { REGIONS } from './newGame';
import { createInitialState } from './state';
import { createRng } from './rng';
import { rollWaterPlan } from './water';
import { GameStore } from './store';

const relief = (seed: number, terrain: 'flat' | 'rolling' | 'hilly') => {
  const m = createInitialState(seed, 'T', 'bare', { terrain }).map;
  const hs = m.heights!;
  return { range: Math.max(...hs) - Math.min(...hs) };
};

describe('new game options', () => {
  it('with no options a game is the same as before', () => {
    const a = createInitialState(7, 'T');
    const b = createInitialState(7, 'T', 'bare', {});
    expect(b.map.heights).toEqual(a.map.heights);
    expect(b.location).toBe(a.location);
    expect(b.families[0].culture).toBe(a.families[0].culture);
  });

  it.each(['hungarian', 'romanian', 'roma', 'saxon'] as const)('starts as a %s family when asked', (culture) => {
    for (const seed of [1, 2, 3]) {
      const s = createInitialState(seed, 'T', 'bare', { culture });
      expect(s.families).toHaveLength(1);
      expect(s.families[0].culture).toBe(culture);
      expect(s.villagers.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('places the village in the chosen region', () => {
    REGIONS.forEach((r, i) => expect(createInitialState(5, 'T', 'bare', { region: i }).location).toBe(r));
  });

  it('flat land is flatter than hilly land on the same seed', () => {
    for (const seed of [1, 2, 3]) {
      const flat = relief(seed, 'flat');
      const hilly = relief(seed, 'hilly');
      expect(flat.range).toBeLessThan(hilly.range);
    }
  });

  it('very hilly land is extreme: far higher than rolling land, with tall hills', () => {
    for (const seed of [1, 2, 3, 4]) {
      const rolling = relief(seed, 'rolling');
      const hilly = relief(seed, 'hilly');
      expect(hilly.range).toBeGreaterThan(rolling.range * 2);
      expect(hilly.range).toBeGreaterThan(9);
    }
  });

  it('thick woods are extremely thick: at least half the map is forest', () => {
    for (const seed of [1, 2, 3, 4]) {
      const thick = createInitialState(seed, 'T', 'bare', { woods: 'thick' }).map.forestCover!;
      expect(thick).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('sparse woods carry less cover than thick woods', () => {
    for (const seed of [1, 2, 3]) {
      const sparse = createInitialState(seed, 'T', 'bare', { woods: 'sparse' }).map.forestCover!;
      const thick = createInitialState(seed, 'T', 'bare', { woods: 'thick' }).map.forestCover!;
      expect(sparse).toBeLessThan(thick);
    }
  });

  it('rolling land and normal woods are narrower than random, not the same as it', () => {
    const range = (o: object) => createInitialState(6, 'T', 'bare', o).map.heights!.join();
    expect(range({ terrain: 'rolling' })).not.toBe(range({}));
    const cover = (o: object) => createInitialState(6, 'T', 'bare', o).map.forestCover!;
    expect(cover({ woods: 'normal' })).toBeGreaterThan(cover({ woods: 'sparse' }));
    expect(cover({ woods: 'normal' })).toBeLessThan(cover({ woods: 'thick' }));
  });

  it('cozy mode can be chosen at the start', () => {
    expect(createInitialState(1, 'T', 'bare', { cozy: true }).settings.cozy).toBe(true);
    expect(createInitialState(1, 'T').settings.cozy).toBe(false);
  });

  it('GameStore.newGame passes the options on', () => {
    const store = new GameStore();
    store.newGame('Fenyves', 3, { culture: 'saxon', region: 1 });
    expect(store.state.families[0].culture).toBe('saxon');
    expect(store.state.location).toBe(REGIONS[1]);
  });
});

describe('water options', () => {
  const water = (seed: number, o: object) => {
    const m = createInitialState(seed, 'T', 'bare', o).map;
    return { lake: m.regions.some((r) => r.kind === 'pond'), rivers: (m.streams ?? []).filter((s) => s.kind === 'river').length, creeks: (m.streams ?? []).filter((s) => s.kind === 'creek').length };
  };
  const lakeArea = (seed: number, lake: 'small' | 'large') => {
    const m = createInitialState(seed, 'T', 'bare', { lake, mapSize: 'large' }).map;
    const p = m.regions.find((r) => r.kind === 'pond')!.points;
    return Math.abs(p.reduce((t, [x, y], i) => t + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2;
  };

  it('no lake means no lake, whatever the seed rolled', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) expect(water(seed, { lake: 'none' }).lake).toBe(false);
  });
  it('no rivers and no creeks leave the map without streams', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = water(seed, { rivers: 'none', creeks: 'none' });
      expect(w.rivers + w.creeks).toBe(0);
    }
  });
  it('asks for rivers and creeks and gets them', { timeout: 30000 }, () => {
    for (const seed of [1, 2, 3, 4]) {
      expect(water(seed, { terrain: 'rolling', rivers: 'one', mapSize: 'large' }).rivers).toBeGreaterThanOrEqual(1);
      expect(water(seed, { terrain: 'rolling', creeks: 'many', mapSize: 'large' }).creeks).toBeGreaterThanOrEqual(2);
    }
  });
  it('two rivers need a bigger map: the small map keeps to one', () => {
    expect(rollWaterPlan(createRng(5), 100, 75, { rivers: 2 }).rivers).toBe(1);
    expect(rollWaterPlan(createRng(5), 180, 135, { rivers: 2 }).rivers).toBe(2);
  });
  it('refuses water values out of range with a clear message', () => {
    const roll = (wanted: Parameters<typeof rollWaterPlan>[3]) => () => rollWaterPlan(createRng(5), 100, 75, wanted);
    expect(roll({ lakeClass: 9 })).toThrow(/lakeClass.*9/);
    expect(roll({ lakeClass: -1 })).toThrow(/lakeClass/);
    expect(roll({ rivers: -1 })).toThrow(/rivers.*-1/);
    expect(roll({ rivers: 1.5 })).toThrow(/rivers/);
    expect(roll({ creeks: 99 })).toThrow(/creeks/);
    expect(roll({ creeks: NaN })).toThrow(/creeks/);
  });
  it('treats a water value left undefined as the seed\'s roll', () => {
    expect(rollWaterPlan(createRng(5), 100, 75, { lakeClass: undefined, rivers: undefined })).toEqual(rollWaterPlan(createRng(5), 100, 75));
  });
  // Each lakeArea builds a whole large map (~0.8 s), so keep the seeds few and the timeout generous, like the rivers test.
  it('a large lake is bigger than a small one', { timeout: 30000 }, () => {
    for (const seed of [1, 2]) expect(lakeArea(seed, 'large')).toBeGreaterThan(lakeArea(seed, 'small'));
  });
  it('a player who did not ask for a dry map gets water, whatever the location has (#374)', () => {
    const dryOf = (o: object) => {
      const w = water(3, o);
      return !w.lake && w.rivers + w.creeks === 0;
    };
    // Barcaság has no lake and no creek of its own, Székelyföld no lake and no river.
    expect(dryOf({ region: REGIONS.indexOf('Barcaság'), rivers: 'none' })).toBe(false);
    expect(dryOf({ region: REGIONS.indexOf('Székelyföld'), creeks: 'none' })).toBe(false);
    expect(dryOf({ region: REGIONS.indexOf('Barcaság'), lake: 'none', rivers: 'none' })).toBe(false);
    // Asked for all three, a dry map is what was asked.
    expect(dryOf({ lake: 'none', rivers: 'none', creeks: 'none' })).toBe(true);
  });
  it('rivers asked for on a very hilly map are laid even where every course climbs a hill (#394)', () => {
    const w = water(34, { terrain: 'hilly', rivers: 'two', lake: 'none' });
    expect(w.lake).toBe(false);
    expect(w.rivers + w.creeks).toBeGreaterThan(0);
  });
  it('a river asked for is laid even where creeks fit under the hill limit and it does not (#394)', () => {
    const w = water(3, { terrain: 'hilly', rivers: 'one', creeks: 'many' });
    expect(w.rivers).toBeGreaterThan(0);
    expect(w.creeks).toBeGreaterThan(0);
  });
  it('leaving water unset changes nothing', () => {
    expect(createInitialState(9, 'T', 'bare', {}).map.streams).toEqual(createInitialState(9, 'T', 'bare', { lake: undefined }).map.streams);
  });
});
