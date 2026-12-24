import balance from '../balance.json';
import { applyCommand } from '../commands';
import { BUILDING_SPECS } from '../map';
import { forestOutlook } from '../forestOutlook';
import { createFullVillage, type GameState } from '../state';
import { advanceDay } from '../tick';
import { unlockAll } from '../unlocks';
import { winterWoodNeed } from '../winter';

const YEAR = 4 * balance.daysPerSeason;
/**
 * The decade is 1,200 days (ten years of 30-day seasons, the length these windows were measured at). With shorter seasons a year is shorter and the
 * same days make more years, so `SCALE` turns "years of the old calendar" into years of this one.
 */
const SCALE = 30 / balance.daysPerSeason;
const YEARS = 10 * SCALE;
/*
 * The seeds (3, 6 and 22) are those whose first hut has a moderate stock of wood in reach (2,000-3,500): the bounds below are measured on them. Seed 1 and others
 * land beside thin woods on the 100 x 75 map, which is a property of the layout, not a regression. Each seed has its own test file
 * (`tenYears.seed<N>.test.ts`), so the decades, the slowest runs of the suite, are played side by side.
 * Seed 3 is played on every run. The other two repeat the same checks on other land, and are played only when `VITE_EVERY_SEED` is set:
 * CI sets it on pushes to `main`. Set it too when changing woodcutter output, the hut radius or `nodes.tree`.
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

/**
 * Plays ten years with `cutters` woodcutters, planting `plant` saplings a year, spread over the seasons. With `spend` the village builds with
 * all the wood it has over a winter's worth for its fires, so the cutters never wait for room in the stores. Returns the wood left in reach at each year's end,
 * the days a family was cold and the wood spent each year.
 */
function play(seed: number, cutters: number, { plant = 0, spend = false, years = YEARS } = {}) {
  const s = createFullVillage(seed, 'T', { woods: 'normal' });
  unlockAll(s);
  s.folkRegion = undefined; // the forest is measured, not the region's yields and winters
  expect(s.buildings.some((b) => b.kind === 'woodcutterHut' && b.done), 'the village starts with a woodcutter hut').toBe(true);
  const stock: number[] = [];
  const planted: number[] = new Array(years).fill(0);
  const spent: number[] = new Array(years).fill(0);
  let coldDays = 0;
  for (let d = 0; d < years * YEAR; d++) {
    // Villagers drift off jobs over the years, so the crew is topped up daily to exactly the minimum asked for.
    while (s.villagers.filter((v) => v.job === 'woodcutter').length < cutters && !applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 }));
    // A fifth of the year's planting at the start of each season, paid for from the village's own wood.
    if (plant && d % balance.daysPerSeason === 0) planted[Math.floor(d / YEAR)] += plantAround(s, plant / SCALE / 4);
    // The decade is longer than a life now, and nobody here welcomes newcomers: the crew is kept from growing old, so only the forest is measured.
    for (const v of s.villagers) if (v.age > 50) v.age = 30;
    advanceDay(s);
    if (s.families.some((f) => f.cold)) coldDays++;
    // Once the wild wood is cut out the fires burn what was kept back, so a builder keeps a whole winter's worth.
    const over = Math.max(0, s.resources.wood - winterWoodNeed(s));
    if (spend) {
      s.resources.wood -= over;
      spent[Math.floor(d / YEAR)] += over;
    }
    if (d % YEAR === YEAR - 1) stock.push(forestOutlook(s)!.stock);
  }
  return { stock, coldDays, planted, spent, state: s };
}

/** The wood scenarios for one seed. They depend on woodcutter output, the hut radius and `nodes.tree`: look at them together when those change. */
export function describeTenYears(seed: number, { always = false } = {}): void {
  describe.skipIf(!always && !import.meta.env.VITE_EVERY_SEED)(`ten years of wood (seed ${seed})`, () => {
    it(`one cutter keeps an idle village warm for ten years and leaves the forest standing (seed ${seed})`, () => {
      const { stock, coldDays } = play(seed, 1);
      expect(coldDays).toBe(0);
      expect(stock[YEARS - 1]).toBeGreaterThan(stock[0] * 0.8);
    }, 120_000);

    // Measured on these seeds: an unplanted wood gives a village that never stops building about 3,000 to 5,600 wood a year, whatever the crew, and a
    // planted one 7,600 or more from the third year.
    it(`building without a pause wears the forest out, and it goes on giving what grows back (seed ${seed})`, () => {
      const { stock, spent, state } = play(seed, 3, { spend: true, years: 6 });
      expect(stock[0], 'cut out in the first year').toBeLessThan(500);
      expect(state.families.filter((f) => f.leftOnDay !== undefined).map((f) => f.surname), 'no family is driven out by the cold').toEqual([]);
      for (const wood of spent) expect(wood).toBeGreaterThan(2000);
      for (const wood of spent.slice(2)) expect(wood).toBeLessThan(6500);
      // No game over: the village is still running, just short of wood.
      expect(state.villagers.length).toBeGreaterThan(0);
    }, 120_000);

    it(`planting every season gives a building village far more wood than the wild forest (seed ${seed})`, () => {
      const { stock, spent, planted } = play(seed, 3, { plant: 60, spend: true, years: 6 });
      expect(planted.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(150);
      expect(spent[5]).toBeGreaterThan(9000);
      expect(stock[5]).toBeGreaterThan(300);
    }, 120_000);
  });
}
