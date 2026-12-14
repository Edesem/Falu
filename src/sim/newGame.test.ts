import { describe, expect, it } from 'vitest';
import { REGIONS } from './newGame';
import { createInitialState } from './state';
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
