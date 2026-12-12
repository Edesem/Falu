import balance from './balance.json';
import { FOLK_REGION_IDS, FOLK_REGIONS, regionSpec } from './folkRegions';
import { SEASONS } from './calendar';

const CULTURES = ['hungarian', 'romanian', 'roma', 'saxon'];
const JOBS = Object.keys(balance.jobs);

describe('folk regions data', () => {
  it('has exactly the four regions of the design doc', () => {
    expect([...FOLK_REGION_IDS].sort()).toEqual(['kalotaszeg', 'marosKukullo', 'mezoseg', 'szekelyfold']);
    expect(FOLK_REGION_IDS.map((id) => regionSpec(id).name)).toEqual(['Mezőség', 'Kalotaszeg', 'Székelyföld', 'Maros-Küküllő']);
  });

  it('lists easy and hard products for every region', () => {
    for (const id of FOLK_REGION_IDS) {
      expect(regionSpec(id).easy.length).toBeGreaterThan(0);
      expect(regionSpec(id).hard.length).toBeGreaterThan(0);
    }
  });

  it('names only known regions in its adjacent pairs, each pair of two different regions', () => {
    expect(FOLK_REGIONS.adjacent.length).toBeGreaterThan(0);
    for (const [a, b] of FOLK_REGIONS.adjacent) {
      expect(FOLK_REGION_IDS).toContain(a);
      expect(FOLK_REGION_IDS).toContain(b);
      expect(a).not.toBe(b);
    }
  });

  it('gives neighbour weights over known cultures that sum to 1', () => {
    for (const id of FOLK_REGION_IDS) {
      const w = regionSpec(id).neighbours;
      for (const c of Object.keys(w)) expect(CULTURES).toContain(c);
      expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    }
  });

  it('keeps yield factors positive, on known jobs and seasons, and never below the floor', () => {
    for (const id of FOLK_REGION_IDS) {
      for (const [job, bySeason] of Object.entries(regionSpec(id).yield)) {
        expect(JOBS).toContain(job);
        for (const [season, f] of Object.entries(bySeason as Record<string, number>)) {
          expect(['*', ...SEASONS]).toContain(season);
          expect(f).toBeGreaterThanOrEqual(FOLK_REGIONS.minYield);
        }
      }
      expect(regionSpec(id).heating).toBeGreaterThan(0);
    }
  });

  it('makes Kalotaszeg the neutral baseline: today\'s terrain and no modifiers', () => {
    const k = regionSpec('kalotaszeg');
    expect(k.yield).toEqual({});
    expect(k.heating).toBe(1);
    expect(k.terrain.forestCover).toEqual([balance.map.forest.minCover, balance.map.forest.maxCover]);
    expect(k.terrain.pondRadius).toEqual(balance.map.pond.radius);
    expect(k.terrain.clayRadius).toEqual(balance.map.clay.radius);
    expect(k.terrain.rise).toEqual(balance.map.terrain.rise);
    expect(k.terrain.outerHills).toEqual(balance.map.terrain.outerHills);
  });

  it('makes the regions differ the way the design doc says', () => {
    const cover = (id: Parameters<typeof regionSpec>[0]) => regionSpec(id).terrain.forestCover[1];
    expect(cover('szekelyfold')).toBeGreaterThan(cover('kalotaszeg'));
    expect(cover('mezoseg')).toBeLessThan(cover('kalotaszeg'));
    expect(regionSpec('szekelyfold').heating).toBeGreaterThan(1);
    expect(regionSpec('mezoseg').yield.woodcutter?.['*']).toBeLessThan(1);
    expect(regionSpec('szekelyfold').yield.farmer?.spring).toBeLessThan(1);
    expect(regionSpec('marosKukullo').neighbours.hungarian).toBeGreaterThan(0);
  });

  it('keeps terrain ranges ordered and sane, and modifiers plausible', () => {
    for (const id of FOLK_REGION_IDS) {
      const { terrain, heating, yield: y } = regionSpec(id);
      for (const [lo, hi] of Object.values(terrain)) expect(lo).toBeLessThanOrEqual(hi);
      expect(terrain.forestCover[0]).toBeGreaterThanOrEqual(0);
      expect(terrain.forestCover[1]).toBeLessThanOrEqual(1);
      expect(terrain.pondRadius[0]).toBeGreaterThan(0);
      expect(terrain.clayRadius[0]).toBeGreaterThan(0);
      expect(heating).toBeGreaterThanOrEqual(0.5);
      expect(heating).toBeLessThanOrEqual(2);
      for (const bySeason of Object.values(y)) for (const f of Object.values(bySeason as Record<string, number>)) expect(f).toBeLessThanOrEqual(2);
    }
  });

  it('lists each adjacent pair once, in either order', () => {
    const keys = FOLK_REGIONS.adjacent.map(([a, b]) => [a, b].sort().join('|'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('has a table entry for every id and no others', () => {
    expect(Object.keys(FOLK_REGIONS.table).sort()).toEqual([...FOLK_REGION_IDS].sort());
  });

  it('never mixes a whole-year factor with a season factor for one job', () => {
    for (const id of FOLK_REGION_IDS)
      for (const bySeason of Object.values(regionSpec(id).yield)) {
        const keys = Object.keys(bySeason as object);
        if (keys.includes('*')) expect(keys).toEqual(['*']);
      }
  });
});
