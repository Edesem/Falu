import balance from './balance.json';
import { folkRegionEffects, folkRegionHeating, folkRegionYield } from './folkRegions';
import { JOB_SPECS, dailyProduction, shareLeft, workerOutputMultiplier } from './jobs';
import { gatherRate } from './orders';
import { heatPerHouse } from './needs';
import { REGIONS } from './newGame';
import { deserialize, serialize } from './save';
import { SEASONS } from './calendar';
import { activeFamilies, createFullVillage, createInitialState, type GameState } from './state';
import { winterWoodNeed } from './winter';

/** One world for the whole file: the tests change only the region, the day and the jobs, on a copy. */
const base = createFullVillage(1);
const inRegion = (folkRegion: string | undefined, day = 0): GameState => {
  const s = structuredClone(base);
  s.folkRegion = folkRegion;
  s.day = day;
  return s;
};
const dayIn = (season: (typeof SEASONS)[number]) => SEASONS.indexOf(season) * balance.daysPerSeason;
const table = balance.regions as Record<string, { heating?: number; yield?: Record<string, Record<string, number>> }>;

describe('folk region rules data', () => {
  it('names only regions a village can lie in', () => {
    for (const name of Object.keys(table)) expect(REGIONS).toContain(name);
  });

  it('keeps factors on jobs that bring in a resource, known seasons and a sane range', () => {
    for (const { yield: jobs = {}, heating = 1 } of Object.values(table)) {
      for (const [job, bySeason] of Object.entries(jobs)) {
        expect(JOB_SPECS[job as keyof typeof JOB_SPECS]?.resource).toBeTruthy();
        for (const [season, f] of Object.entries(bySeason)) {
          expect(['*', ...SEASONS]).toContain(season);
          expect(f).toBeGreaterThanOrEqual(0.5);
          expect(f).toBeLessThanOrEqual(1.5);
        }
        if ('*' in bySeason) expect(Object.keys(bySeason)).toEqual(['*']);
      }
      expect(heating).toBeGreaterThanOrEqual(0.8);
      expect(heating).toBeLessThanOrEqual(1.5);
    }
  });

  it('differs the way the design doc says', () => {
    expect(folkRegionYield(inRegion('Mezőség'), 'woodcutter', 'spring')).toBeLessThan(1);
    expect(folkRegionYield(inRegion('Mezőség'), 'farmer', 'summer')).toBeGreaterThan(1);
    expect(folkRegionYield(inRegion('Székelyföld'), 'farmer', 'spring')).toBeLessThan(1);
    expect(folkRegionHeating(inRegion('Székelyföld'))).toBeGreaterThan(1);
    expect(folkRegionYield(inRegion('Barcaság'), 'miner', 'summer')).toBeLessThan(1);
    expect(folkRegionYield(inRegion('Szilágyság'), 'gatherer', 'autumn')).toBeGreaterThan(1);
  });

  it('gives Maros-Küküllő river, fruit and timber that is hard to get', () => {
    const s = inRegion('Maros-Küküllő');
    expect(folkRegionYield(s, 'fisher', 'summer')).toBeGreaterThan(1);
    expect(folkRegionYield(s, 'gatherer', 'summer')).toBeGreaterThan(1);
    expect(folkRegionYield(s, 'woodcutter', 'summer')).toBeLessThan(1);
  });

  it('never speeds up woodcutting: cut trees stay gone, so faster cutting only clears a hut sooner', () => {
    for (const name of REGIONS) expect(folkRegionYield(inRegion(name), 'woodcutter', 'spring')).toBeLessThanOrEqual(1);
  });

  it('changes nothing with no region, as in saves from before the rules', () => {
    const s = inRegion(undefined);
    for (const job of Object.keys(JOB_SPECS) as (keyof typeof JOB_SPECS)[])
      for (const season of SEASONS) expect(folkRegionYield(s, job, season)).toBe(1);
    expect(folkRegionHeating(s)).toBe(1);
  });
});

describe('a village in a region', () => {
  const farming = (region: string | undefined) => {
    const s = inRegion(region, dayIn('summer'));
    const v = s.villagers.find((x) => x.age >= 20 && x.age < 50)!;
    for (const o of s.villagers) o.job = o === v ? 'farmer' : 'idle';
    return { s, v };
  };

  it("brings in more or less by the region's factor, in the day's work and in the rounds' share", () => {
    const plain = farming(undefined);
    const rich = farming('Mezőség');
    const k = folkRegionYield(rich.s, 'farmer', 'summer');
    const food = JOB_SPECS.farmer.perDay.summer * workerOutputMultiplier(plain.s, plain.v);
    expect(dailyProduction(plain.s).food).toBeCloseTo(food);
    expect(dailyProduction(rich.s).food).toBeCloseTo(food * k);
    expect(shareLeft(rich.s, rich.v)).toBeCloseTo(food * k);
  });

  it.each([
    ['tree', 'woodcutter', 'Mezőség'],
    ['bush', 'gatherer', 'Szilágyság'],
    ['bush', 'gatherer', 'Székelyföld'],
    ['stone', 'miner', 'Barcaság'],
    ['outcrop', 'miner', 'Barcaság'],
    ['sheep', undefined, 'Székelyföld'],
  ] as const)('gathers a %s by hand at the factor of the work it is (%s, %s)', (kind, job, region) => {
    const plain = farming(undefined);
    const there = farming(region);
    const spot = { x: 1, y: 1 };
    there.s.day = plain.s.day = dayIn('spring');
    const k = job ? folkRegionYield(there.s, job, 'spring') : 1;
    expect(gatherRate(there.s, there.v, kind, spot)).toBeCloseTo(gatherRate(plain.s, plain.v, kind, spot) * k);
  });

  it("burns more wood in a harder winter, and counts it in the winter's need", () => {
    const winter = dayIn('winter');
    const cold = inRegion('Székelyföld', winter);
    const k = folkRegionHeating(cold);
    expect(heatPerHouse(cold)).toBeCloseTo(balance.heating.winter * k);
    expect(winterWoodNeed(cold)).toBeCloseTo(activeFamilies(cold).length * balance.heating.winter * k * balance.daysPerSeason);
    expect(heatPerHouse(inRegion('Székelyföld', dayIn('summer')))).toBe(balance.heating.other);
  });

  it('is set on a new game from where it lies, and kept through a save', () => {
    const s = createInitialState(1, 'T', 'bare', { region: REGIONS.indexOf('Székelyföld') });
    expect(s.folkRegion).toBe('Székelyföld');
    expect(s.folkRegion).toBe(s.location);
    expect(deserialize(serialize(s))!.folkRegion).toBe('Székelyföld');
  });
});

describe('what a region means, in words', () => {
  it('says each factor in percent, with the season when it has one', () => {
    expect(folkRegionEffects('Székelyföld')).toEqual([
      'Farming: 20% less in spring',
      'Winter fires: 20% more wood',
      'Cheese: 25% more from each batch',
      'Carvings: 25% more from each batch',
    ]);
  });

  it('says what Maros-Küküllő is good and bad at', () => {
    expect(folkRegionEffects('Maros-Küküllő')).toEqual([
      'Fishing: 15% more',
      'Gathering: 20% more',
      'Woodcutting: 15% less',
      'Wine: 25% more from each batch',
      'Fruit: 25% more from each batch',
      'Pálinka: 25% more from each batch',
    ]);
  });

  it('can leave out the land rules, for a village from before them that keeps its craft bonus', () => {
    expect(folkRegionEffects('Székelyföld', { land: false })).toEqual(['Cheese: 25% more from each batch', 'Carvings: 25% more from each batch']);
  });

  it('has only the craft bonus for a region with no land rules, and nothing for an unknown label', () => {
    expect(folkRegionEffects('Kalotaszeg')).toEqual(['Embroidery: 25% more from each batch', 'Carvings: 25% more from each batch']);
    expect(folkRegionEffects('Between A and B')).toEqual([]);
  });
});
