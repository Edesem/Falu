import { describe, expect, it } from 'vitest';
import balance from './balance.json';
import { REGIONS, regionIndexFor, regionStyleFor, terrainStyleFor } from './newGame';
import { generateTerrain } from './terrain';
import start from './start.json';
import { createInitialState } from './state';

const presets = balance.map.styles.regions as Record<string, { relief?: number; hillCount?: number; hillHeight?: number; coverRange?: number[]; treeLine?: number }>;
const index = (name: string) => REGIONS.indexOf(name);

describe('region terrain presets', () => {
  it('a location is a single region, named as itself', () => {
    expect(REGIONS).toEqual(start.regions);
    for (const r of REGIONS) expect(r).not.toMatch(/Between/);
  });

  it('every region has a preset', () => {
    for (const r of REGIONS) expect(presets[r]).toBeDefined();
  });

  it('a region gets exactly its own preset', () => {
    for (const r of REGIONS) {
      const s = regionStyleFor(7, index(r));
      expect(s.relief).toBe(presets[r].relief ?? 1);
      expect(s.hillCount).toBe(presets[r].hillCount ?? 1);
      expect(s.hillHeight).toBe(presets[r].hillHeight ?? 1);
      expect(s.coverRange).toEqual(presets[r].coverRange);
      const w = s.water!;
      for (const n of [w.lakeClass, w.rivers, w.creeks]) expect(Number.isInteger(n) && n! >= 0).toBe(true);
      expect(w.lakeClass! + w.rivers! + w.creeks!).toBeGreaterThan(0);
    }
  });

  it('does not depend on the seed once the region is chosen', () => {
    expect(regionStyleFor(1, 2)).toEqual(regionStyleFor(99, 2));
  });

  it('different regions give different land', () => {
    expect(regionStyleFor(3, index('Székelyföld'))).not.toEqual(regionStyleFor(3, index('Barcaság')));
    expect(regionStyleFor(3, index('Székelyföld')).relief).toBeGreaterThan(regionStyleFor(3, index('Barcaság')).relief!);
  });

  it('an explicit land choice replaces the preset land entirely', () => {
    const s = terrainStyleFor(5, { region: 1, terrain: 'rolling' });
    expect(s.riseRange).toEqual(balance.map.styles.terrain.rolling.riseRange);
    expect(s.relief).toBeUndefined();
    expect(s.hillCount).toBeUndefined();
    expect(s.hillHeight).toBeUndefined();
    expect(s.coverRange).toBeDefined();
  });

  it('an explicit woods choice replaces only the preset forest cover', () => {
    const s = terrainStyleFor(5, { region: 1, woods: 'sparse' });
    expect(s.coverRange).toEqual(balance.map.styles.woods.sparse.coverRange);
    expect(s.relief).toBe(regionStyleFor(5, 1).relief);
  });

  it('an explicit water choice overrides just that part of the plan', () => {
    const base = regionStyleFor(5, 1).water!;
    const s = terrainStyleFor(5, { region: 1, creeks: 'many' });
    expect(s.water!.creeks).toBe(3);
    expect(s.water!.rivers).toBe(base.rivers);
    expect(s.water!.lakeClass).toBe(base.lakeClass);
  });

  it('the label and the preset come from the same region', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const i = regionIndexFor(seed);
      expect(createInitialState(seed).location).toBe(REGIONS[i]);
      expect(terrainStyleFor(seed)).toEqual(regionStyleFor(seed, i));
    }
    REGIONS.forEach((_, i) => expect(regionIndexFor(7, i)).toBe(i));
  });

  it('Barcaság lies flat inside a ring of mountains', () => {
    const b = terrainStyleFor(5, { region: index('Barcaság') });
    expect(b.relief).toBeLessThan(1);
    expect(b.outerRelief).toBeGreaterThanOrEqual(1);
    // A chosen land replaces the region's, its mountains included.
    expect(terrainStyleFor(5, { region: index('Barcaság'), terrain: 'flat' }).outerRelief).toBeUndefined();
  });

  it('outer relief sets the height of the surrounding hills without touching the ground', () => {
    const flat = generateTerrain(3, 100, 75, undefined, { relief: 0.3 });
    const ringed = generateTerrain(3, 100, 75, undefined, { relief: 0.3, outerRelief: 1 });
    expect(ringed.hills).toBeGreaterThan(flat.hills * 3);
    expect(ringed.heights).toEqual(flat.heights);
  });

  it('the seed rolls every region over enough seeds', () => {
    expect(new Set(Array.from({ length: 200 }, (_, s) => regionIndexFor(s + 1))).size).toBe(REGIONS.length);
  });

  it('every region has its own tree line: lowest in Székelyföld, highest in Mezőség', () => {
    for (const r of REGIONS) expect(regionStyleFor(7, index(r)).treeLine).toBe(presets[r].treeLine);
    const line = (r: string) => presets[r].treeLine!;
    expect(line('Székelyföld')).toBe(Math.min(...REGIONS.map(line)));
    expect(line('Mezőség')).toBe(Math.max(...REGIONS.map(line)));
  });

  it('keeps the tree line of the region when the land or the woods are chosen', () => {
    const region = index('Mezőség');
    expect(presets['Mezőség'].treeLine).toBeDefined();
    for (const choice of [{ terrain: 'flat' }, { woods: 'thick' }] as const) {
      expect(terrainStyleFor(5, { region, ...choice }).treeLine).toBe(presets['Mezőség'].treeLine);
      expect(createInitialState(5, 'T', 'village', { region, ...choice }).map.treeLine).toBe(presets['Mezőség'].treeLine);
    }
  });
});
