import balance from './balance.json';
import { applyCommand } from './commands';
import { forestOutlook } from './forestOutlook';
import { createFullVillage, type GameState } from './state';
import { advanceDay } from './tick';
import { unlockAll } from './unlocks';

const YEAR = 4 * balance.daysPerSeason;
const SEEDS = [1, 3, 6];

/** Plants up to `n` saplings in rings around the first woodcutter's hut, as far out as the hut reaches. */
function plantAround(s: GameState, n: number): number {
  const hut = s.buildings.find((b) => b.kind === 'woodcutterHut')!;
  let planted = 0;
  for (let r = 2; r < 12 && planted < n; r += 0.9)
    for (let a = 0; a < 2 * Math.PI && planted < n; a += 0.3)
      if (!applyCommand(s, { type: 'plantTree', x: hut.x + Math.cos(a) * r, y: hut.y + Math.sin(a) * r })) planted++;
  return planted;
}

/** Plays ten years with `cutters` woodcutters, planting `plant` saplings every spring. Returns the wood left in reach at each year's end and the days a family was cold. */
function play(seed: number, cutters: number, plant: number) {
  const s = createFullVillage(seed);
  unlockAll(s);
  const stock: number[] = [];
  let coldDays = 0;
  for (let d = 0; d < 10 * YEAR; d++) {
    while (s.villagers.filter((v) => v.job === 'woodcutter').length < cutters && !applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 }));
    if (plant && d % YEAR === balance.daysPerSeason) {
      s.resources.wood = Math.max(s.resources.wood, balance.nodes.plant.cost.wood * plant);
      plantAround(s, plant);
    }
    advanceDay(s);
    if (s.families.some((f) => f.cold)) coldDays++;
    if (d % YEAR === YEAR - 1) stock.push(forestOutlook(s)!.stock);
  }
  return { stock, coldDays, state: s };
}

describe('ten years of wood', () => {
  it.each(SEEDS)('a player who plants every spring keeps wood coming for ten years (seed %i)', (seed) => {
    const { stock, coldDays } = play(seed, 1, 60);
    expect(coldDays).toBe(0);
    // The forest ends the decade with real wood in reach.
    expect(stock[9]).toBeGreaterThan(300);
  }, 120_000);

  it.each(SEEDS)('heavy cutting with no planting runs the forest dry in three to five years (seed %i)', (seed) => {
    const { stock, state } = play(seed, 3, 0);
    const dryYear = stock.findIndex((v) => v < 5) + 1;
    expect(dryYear).toBeGreaterThanOrEqual(3);
    expect(dryYear).toBeLessThanOrEqual(5);
    // No game over: the village is still running, with its people, just short of wood.
    expect(state.villagers.length).toBeGreaterThan(0);
  }, 120_000);
});
