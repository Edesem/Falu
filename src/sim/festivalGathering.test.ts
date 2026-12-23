import balance from './balance.json';
import { addBuilding } from './building';
import { createFullVillage, type GameState } from './state';
import { holdFestival } from './festival';
import { applyCommand } from './commands';
import { villagerPosition, festivalGathering, festivalDancing, festivalEvening } from './positions';

const D = balance.daysPerSeason;
const AUTUMN_FIRST = 2 * D;

function festivalDay(): { s: GameState; green: { x: number; y: number } } {
  const s = createFullVillage();
  s.day = AUTUMN_FIRST;
  const green = addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  applyCommand(s, { type: 'setFeast', amount: 50 });
  holdFestival(s, 'harvest');
  return { s, green };
}

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const grownUp = (s: GameState) => s.villagers.find((v) => v.age >= 17)!;
const EVENING = 0.85;

describe('villagers gather at the green on a festival day', () => {
  it('a grown-up stands by the green in the evening and is home by the small hours', () => {
    const { s, green } = festivalDay();
    const v = grownUp(s);
    expect(festivalGathering(s, v)).toBe(true);
    expect(dist(villagerPosition(s, v, EVENING), [green.x, green.y])).toBeLessThan(2.5);
    expect(dist(villagerPosition(s, v, 0.99), [green.x, green.y])).toBeGreaterThan(2.5);
  });

  it('nobody gathers when the festival was not held', () => {
    const { s, green } = festivalDay();
    s.festival.history = [];
    const v = grownUp(s);
    expect(festivalGathering(s, v)).toBe(false);
    expect(dist(villagerPosition(s, v, EVENING), [green.x, green.y])).toBeGreaterThan(2.5);
  });

  it('nobody gathers the day after', () => {
    const { s } = festivalDay();
    s.day += 1;
    expect(festivalGathering(s, grownUp(s))).toBe(false);
  });

  it('someone sent to a spot by the player does not gather', () => {
    const { s } = festivalDay();
    const v = grownUp(s);
    v.task = { type: 'go', x: 5, y: 5, day: s.day, at: 0 } as never;
    expect(festivalGathering(s, v)).toBe(false);
  });

  it('the evening starts when work ends, not at midnight', () => {
    const { s } = festivalDay();
    const v = grownUp(s);
    expect(festivalEvening(s, v, 0.4)).toBe(false);
    expect(festivalEvening(s, v, EVENING)).toBe(true);
    expect(festivalEvening(s, v, 0.99)).toBe(true); // someone with far to go is still on the way home
  });

  it('young singles dance while they are at the green', () => {
    const { s } = festivalDay();
    const v = grownUp(s);
    v.age = 20;
    v.spouseId = undefined;
    v.betrothedId = undefined;
    v.job = 'farmer';
    expect(festivalDancing(s, v, EVENING)).toBe(true);
    expect(festivalDancing(s, v, 0.2)).toBe(false);
  });

  it('musicians dance too, and married farmers only watch', () => {
    const { s } = festivalDay();
    const v = grownUp(s);
    v.age = 40;
    v.spouseId = 99999;
    v.job = 'farmer';
    expect(festivalDancing(s, v, EVENING)).toBe(false);
    v.job = 'musician';
    expect(festivalDancing(s, v, EVENING)).toBe(true);
  });
});
