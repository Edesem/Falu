import balance from '../balance.json';
import { applyCommand } from '../commands';
import { BUILDING_SPECS } from '../map';
import { forestOutlook } from '../forestOutlook';
import { createFullVillage, type GameState } from '../state';
import { advanceDay } from '../tick';
import { unlockAll } from '../unlocks';

const YEAR = 4 * balance.daysPerSeason;
/**
 * The decade is 1,200 days (ten years of 30-day seasons, the length these windows were measured at). With shorter seasons a year is shorter and the
 * same days make more years, so `SCALE` turns "years of the old calendar" into years of this one: forests regrow and saplings grow by the day count.
 */
const SCALE = 30 / balance.daysPerSeason;
const YEARS = 10 * SCALE;
/*
 * The seeds (3, 6 and 22) are those whose first hut has a moderate stock of wood in reach (2,000-3,500): the windows below are tuned for that. Seed 1 and others
 * land beside thin woods on the 100 x 75 map, which is a property of the layout, not a regression. Each seed has its own test file
 * (`tenYears.seed<N>.test.ts`), so the decades, the slowest runs of the suite, are played side by side.
 */

/** Plants up to `n` saplings on the open ground nearest the first woodcutter's hut, within its reach, trying a fine lattice nearest first. */
function plantAround(s: GameState, n: number): number {
  const hut = s.buildings.find((b) => b.kind === 'woodcutterHut')!;
  const reach = BUILDING_SPECS.woodcutterHut.radius ?? balance.orders.searchRadius;
  const spots: [number, number][] = [];
  for (let dx = -reach; dx <= reach; dx += 0.45)
    for (let dy = -reach; dy <= reach; dy += 0.45) if (Math.hypot(dx, dy) <= reach) spots.push([hut.x + dx, hut.y + dy]);
  spots.sort((a, b) => Math.hypot(a[0] - hut.x, a[1] - hut.y) - Math.hypot(b[0] - hut.x, b[1] - hut.y));
  let planted = 0;
  for (const [x, y] of spots) {
    if (planted >= n) break;
    if (!applyCommand(s, { type: 'plantTree', x, y })) planted++;
  }
  return planted;
}

/** Plays ten years with `cutters` woodcutters, planting `plant` saplings a year, spread over the seasons. Returns the wood left in reach at each year's end and the days a family was cold. */
function play(seed: number, cutters: number, plant: number) {
  const s = createFullVillage(seed, 'T', { woods: 'normal' });
  unlockAll(s);
  expect(s.buildings.some((b) => b.kind === 'woodcutterHut' && b.done), 'the village starts with a woodcutter hut').toBe(true);
  const stock: number[] = [];
  const planted: number[] = new Array(YEARS).fill(0);
  let coldDays = 0;
  for (let d = 0; d < YEARS * YEAR; d++) {
    // Villagers drift off jobs over the years, so the crew is topped up daily to exactly the minimum asked for.
    while (s.villagers.filter((v) => v.job === 'woodcutter').length < cutters && !applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 }));
    // A fifth of the year's planting at the start of each season, paid for from the village's own wood.
    if (plant && d % balance.daysPerSeason === 0) planted[Math.floor(d / YEAR)] += plantAround(s, plant / SCALE / 4);
    advanceDay(s);
    if (s.families.some((f) => f.cold)) coldDays++;
    if (d % YEAR === YEAR - 1) stock.push(forestOutlook(s)!.stock);
  }
  return { stock, coldDays, planted, state: s };
}

/** The ten years of wood scenarios for one seed. These windows depend on woodcutter output, the hut radius and `nodes.tree`: retune them together when those change. */
export function describeTenYears(seed: number): void {
  describe(`ten years of wood (seed ${seed})`, () => {
    it(`a player who plants every season keeps wood coming for ten years (seed ${seed})`, () => {
      const { stock, coldDays, planted } = play(seed, 1, 60);
      // The planting really happened (about 30 saplings a year, as much as the open ground in reach allows), from the village's own wood.
      expect(planted.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(300);
      expect(coldDays).toBe(0);
      // The forest ends the decade with real wood in reach.
      expect(stock[YEARS - 1]).toBeGreaterThan(300);
    }, 120_000);

    // The year the forest runs dry, by crew size: measured on these seeds with `jobs.woodcutter.perDay` at 6 (one cutter: year 4-5, two: 3-4, three: 2-3), each window a year wider either side. Retune them with the rate, the hut radius and `nodes.tree`.
    const DRY_YEARS = [
      { cutters: 1, from: 3 * SCALE, to: 5 * SCALE },
      { cutters: 2, from: 2 * SCALE, to: 4 * SCALE },
      { cutters: 3, from: 1 * SCALE, to: 3 * SCALE },
    ];
    const CASES = DRY_YEARS.map((w) => ({ ...w, seed }));
    it.each(CASES)('cutting with no planting runs the forest dry in years $from to $to with $cutters cutters (seed $seed)', ({ cutters, from, to }) => {
      const { stock, state } = play(seed, cutters, 0);
      const dry = stock.findIndex((v) => v < 5);
      expect(dry, 'the forest should run dry within the decade').not.toBe(-1);
      const dryYear = dry + 1;
      expect(dryYear).toBeGreaterThanOrEqual(from);
      expect(dryYear).toBeLessThanOrEqual(to);
      // No game over: the village is still running, with its people, just short of wood.
      expect(state.villagers.length).toBeGreaterThan(0);
    }, 120_000);
  });
}
