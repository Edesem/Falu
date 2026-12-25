import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { fieldArea, fieldPlaces, landShare } from './fields';
import { boxRound } from './fieldShape';
import type { Pt } from './geom';
import { dailyGrain, dailyProduction, workerOutputMultiplier } from './jobs';
import type { Building } from './map';
import { createFullVillage, type GameState, type Villager } from './state';
import { sharedPlace } from './workShare';

/** A finished field of `area` square units, three units wide, its left edge at `x`. */
function shaped(s: GameState, x: number, area: number): Building {
  const h = area / 3;
  const ring: Pt[] = [[x, 4], [x + 3, 4], [x + 3, 4 + h], [x, 4 + h]];
  const b = addBuilding(s, 'field', { x: x + 1.5, y: 4 + h / 2, rot: 0 }, { done: true });
  Object.assign(b, boxRound([ring], 0), { shape: [ring] });
  return b;
}

/** The test village with no fields but these, and `farmers` grown farmers with nothing to tell them apart. */
function farm(areas: number[], farmers: number): { s: GameState; hands: Villager[]; fields: Building[] } {
  const s = createFullVillage();
  s.buildings = s.buildings.filter((b) => b.kind !== 'field');
  s.day = balance.daysPerSeason; // summer
  const fields = areas.map((a, i) => shaped(s, 4 + 5 * i, a));
  for (const v of s.villagers) v.job = 'idle';
  const hands = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge).slice(0, farmers);
  for (const v of hands) Object.assign(v, { job: 'farmer', skills: {}, age: 30 });
  return { s, hands, fields };
}

describe('field rules', () => {
  it('gives a field a place for every 112.5 square metres, rounded to the nearest, and at least one', () => {
    const { fields } = farm([1, 4.5, 6.7, 6.8, 9, 11.6, 36], 0);
    expect(fields.map(fieldArea).map((a) => Math.round(a * 10) / 10)).toEqual([1, 4.5, 6.7, 6.8, 9, 11.6, 36]);
    expect(fields.map(fieldPlaces)).toEqual([1, 1, 1, 2, 2, 3, 8]);
  });

  it('counts a plain box field as 225 square metres with two places', () => {
    const s = createFullVillage();
    const plain = s.buildings.filter((b) => b.kind === 'field');
    expect(plain.map(fieldPlaces)).toEqual(plain.map(() => 2));
    expect(jobCapacity(s, 'farmer')).toBe(2 * plain.length);
  });

  it('adds up the places of the finished fields for the farmers', () => {
    const { s, fields } = farm([9, 11.6, 4.5], 0);
    expect(jobCapacity(s, 'farmer')).toBe(2 + 3 + 1);
    fields[0].done = false;
    expect(jobCapacity(s, 'farmer')).toBe(4);
  });

  it('limits each farmer to the land there is: 11.6 units feed 2.58 farmers', () => {
    for (const [k, share] of [[1, 1], [2, 1], [3, 11.6 / 4.5 / 3]] as const) {
      const { s, hands } = farm([11.6], k);
      for (const v of hands) expect(landShare(s, v)).toBeCloseTo(share, 6);
      const summer = balance.jobs.farmer.perDay.summer;
      const bare = workerOutputMultiplier({ ...s, buildings: [] }, hands[0]);
      expect(dailyProduction(s).food).toBeCloseTo(summer * bare * share * k, 6);
      expect(dailyGrain(s)).toBeCloseTo(summer * bare * share * k * balance.food.grainPerFood, 6);
    }
  });

  it('takes nothing off a farmer when there is no field at all', () => {
    const { s, hands } = farm([], 2);
    expect(landShare(s, hands[0])).toBe(1);
  });

  it('asks what a farmer would get for someone who is not one yet, as if they joined', () => {
    const { s, hands } = farm([9], 2);
    const other = s.villagers.find((v) => !hands.includes(v) && v.age >= balance.work.minWorkingAge)!;
    expect(landShare(s, { ...other, job: 'farmer' })).toBeCloseTo(2 / 3, 6);
  });

  it('shares farmers over standard fields exactly as before', () => {
    const { s, hands, fields } = farm([9, 9], 7);
    hands.forEach((v, i) => {
      expect(sharedPlace(s, v, 'farmer', 'field')).toEqual({ building: fields[i % 2], slot: Math.floor(i / 2) });
    });
  });

  it('sends farmers where there is a free place and the most land for each', () => {
    const { s, hands, fields } = farm([4.5, 18], 5);
    expect(hands.map((v) => sharedPlace(s, v, 'farmer', 'field')!.building)).toEqual([fields[1], fields[1], fields[1], fields[0], fields[1]]);
  });
});
