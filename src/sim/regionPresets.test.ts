import { describe, expect, it } from 'vitest';
import balance from './balance.json';
import { PAIR_LABELS, REGIONS, blendStyles, pairPlacement, pairStyleFor, regionPresetStyle, regionStyleFor, terrainStyleFor } from './newGame';
import { createRng } from './rng';
import start from './start.json';
import { createInitialState } from './state';

const presets = balance.map.styles.regions as Record<string, { relief?: number; hillCount?: number; coverRange?: number[] }>;
const pairOf = (i: number) => start.regionPairs[i];

describe('region terrain presets', () => {
  it('every region in regionPairs has a preset', () => {
    for (const [a, b] of start.regionPairs) {
      expect(presets[a]).toBeDefined();
      expect(presets[b]).toBeDefined();
    }
  });

  it('the blend is the first preset at 0 and the second at 1', () => {
    const [a, b] = ['Barcaság', 'Székelyföld'];
    const lo = blendStyles(a, b, 0, () => 0.5);
    const hi = blendStyles(a, b, 1, () => 0.5);
    expect(lo.relief).toBeCloseTo(presets[a].relief ?? 1);
    expect(hi.relief).toBeCloseTo(presets[b].relief ?? 1);
    expect(hi.coverRange![0]).toBeGreaterThan(lo.coverRange![0]);
  });

  it('a blended style stays between its two presets', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const idx = seed % start.regionPairs.length;
      const [a, b] = pairOf(idx);
      const s = pairStyleFor(seed, idx);
      const rs = [presets[a].relief ?? 1, presets[b].relief ?? 1];
      expect(s.relief!).toBeGreaterThanOrEqual(Math.min(...rs) - 1e-9);
      expect(s.relief!).toBeLessThanOrEqual(Math.max(...rs) + 1e-9);
      const cs = [presets[a].coverRange![0], presets[b].coverRange![0]];
      expect(s.coverRange![0]).toBeGreaterThanOrEqual(Math.min(...cs) - 1e-9);
      expect(s.coverRange![0]).toBeLessThanOrEqual(Math.max(...cs) + 1e-9);
      const w = s.water!;
      expect(Number.isInteger(w.rivers)).toBe(true);
      expect(Number.isInteger(w.creeks)).toBe(true);
      expect(Number.isInteger(w.lakeClass)).toBe(true);
    }
  });

  it('is the same style for the same seed and region', () => {
    expect(regionStyleFor(9, 1)).toEqual(regionStyleFor(9, 1));
  });

  it('different regions give different land', () => {
    const basin = pairStyleFor(3, 4); // Székelyföld / Barcaság
    const ridge = pairStyleFor(3, 1); // Mezőség / Székelyföld
    expect(basin).not.toEqual(ridge);
  });

  it('an explicit land choice replaces the preset land entirely', () => {
    const s = terrainStyleFor({ region: 1, terrain: 'rolling' }, 5);
    expect(s.riseRange).toEqual(balance.map.styles.terrain.rolling.riseRange);
    expect(s.relief).toBeUndefined();
    expect(s.hillCount).toBeUndefined();
    expect(s.hillHeight).toBeUndefined();
    expect(s.coverRange).toBeDefined(); // woods still follow the region
  });

  it('an explicit woods choice replaces only the preset forest cover', () => {
    const s = terrainStyleFor({ region: 1, woods: 'sparse' }, 5);
    expect(s.coverRange).toEqual(balance.map.styles.woods.sparse.coverRange);
    expect(s.relief).toBe(regionStyleFor(5, 1).relief);
  });

  it('an explicit water choice overrides just that part of the plan', () => {
    const base = regionStyleFor(5, 1).water!;
    const s = terrainStyleFor({ region: 1, creeks: 'many' }, 5);
    expect(s.water!.creeks).toBe(3);
    expect(s.water!.rivers).toBe(base.rivers);
    expect(s.water!.lakeClass).toBe(base.lakeClass);
  });

  it('the label and the preset come from the same region', { timeout: 30000 }, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { index } = pairPlacement(seed);
      expect(createInitialState(seed).location).toBe(PAIR_LABELS[index]);
      expect(terrainStyleFor({}, seed)).toEqual(pairStyleFor(seed, index));
    }
    for (let i = 0; i < PAIR_LABELS.length; i++) expect(pairPlacement(7, i).index).toBe(i);
  });

  it('a picked region has its own preset as land, not a blend', () => {
    REGIONS.forEach((r, i) => {
      expect(presets[r], r).toBeDefined();
      const s = regionStyleFor(11, i);
      expect(s.relief).toBeCloseTo(presets[r].relief ?? 1);
      expect(s.coverRange![0]).toBeCloseTo(presets[r].coverRange![0]);
      expect(terrainStyleFor({ region: i }, 11)).toEqual({ ...s, water: expect.any(Object) });
    });
  });

  it('a picked region is the village location and never touches the seed roll', () => {
    REGIONS.forEach((r, i) => expect(createInitialState(3, 'T', 'bare', { region: i }).location).toBe(r));
    expect(createInitialState(3).location).toBe(createInitialState(3, 'T', 'bare', {}).location);
  });

  it('a picked region is never left dry', () => {
    for (const r of REGIONS)
      for (let seed = 1; seed <= 30; seed++) {
        const w = regionPresetStyle(r, createRng(seed)).water!;
        expect(w.lakeClass! + w.rivers! + w.creeks!).toBeGreaterThan(0);
      }
  });

  it('a hilly region has more relief than a plain one', () => {
    const relief = (r: string) => blendStyles(r, r, 0, () => 0).relief!;
    expect(relief('Székelyföld')).toBeGreaterThan(relief('Kalotaszeg'));
    expect(relief('Kalotaszeg')).toBeGreaterThan(relief('Szilágyság'));
    expect(relief('Szilágyság')).toBeGreaterThan(relief('Barcaság'));
    expect(blendStyles('Székelyföld', 'Barcaság', 0, () => 0).relief).toBeGreaterThan(blendStyles('Székelyföld', 'Barcaság', 1, () => 0).relief!);
  });

  it('a blend never leaves a region dry', () => {
    for (const [a, b] of start.regionPairs)
      for (let seed = 1; seed <= 30; seed++) {
        const r = createRng(seed);
        const w = blendStyles(a, b, r(), r).water!;
        expect(w.lakeClass! + w.rivers! + w.creeks!).toBeGreaterThan(0);
      }
  });

  it('a blank water choice keeps the location, and no preset has an unknown lake class', () => {
    const s = terrainStyleFor({ region: 1, creeks: 'many' }, 5);
    expect(s.water!.lakeClass).toBe(regionStyleFor(5, 1).water!.lakeClass);
    for (const [a, b] of start.regionPairs) for (const t of [0, 1]) expect(blendStyles(a, b, t, () => 0.5).water!.lakeClass).toBeGreaterThanOrEqual(0);
  });
});
