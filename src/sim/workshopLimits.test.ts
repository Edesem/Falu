import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { createFullVillage, type GameState, type WorkJob } from './state';
import { dailyDelta, dailyFoodNeed } from './tick';
import { dailyHeatingNeed } from './winter';
import { recipes, workshopStatus } from './workshops';

const B = balance as unknown as { workshops: Record<string, { inputs: Record<string, number>; outputs: Record<string, number> }> };

/** The full village with everyone idle but `n` adults in `job`. */
function village(job: string, n: number): GameState {
  const s = createFullVillage();
  for (const v of s.villagers) v.job = 'idle';
  s.villagers
    .filter((v) => v.age >= balance.work.minWorkingAge)
    .slice(0, n)
    .forEach((v) => {
      v.job = job as WorkJob;
      v.skills = {};
    });
  return s;
}
const cowshed = (s: GameState, done = true) => addBuilding(s, 'cowshed', { x: 14, y: 14, rot: 0 }, { done });

describe('workshops leave the families their meals and firewood', () => {
  it('milkers take only the food that is not needed for the day\'s meals', () => {
    const s = village('milker', 2);
    cowshed(s);
    const recipe = recipes().milker;
    s.resources.food = dailyFoodNeed(s) + recipe.inputs.food; // one batch spare
    const st = workshopStatus(s, 'milker');
    expect(st.batches).toBeCloseTo(1);
    expect(st.reason).toBe('the food is needed for meals');
  });

  it('says there is no food when there is none to take', () => {
    const s = village('milker', 1);
    cowshed(s);
    s.resources.food = 0;
    expect(workshopStatus(s, 'milker').reason).toBe('no food');
  });

  it('holds back the wood for the day\'s fires', () => {
    const saved = B.workshops.milker;
    B.workshops.milker = { inputs: { wood: 1 }, outputs: { milk: 1 } };
    try {
      const s = village('milker', 2);
      cowshed(s);
      s.resources.wood = dailyHeatingNeed(s);
      const st = workshopStatus(s, 'milker');
      expect(st.batches).toBe(0);
      expect(st.reason).toBe('the wood is needed for the fires');
    } finally {
      B.workshops.milker = saved;
    }
  });

  it('the forecast leaves the meals alone too', () => {
    const s = village('milker', 2);
    cowshed(s);
    s.resources.food = dailyFoodNeed(s);
    expect(dailyDelta(s).milk ?? 0).toBe(0);
  });
});

describe('workshop workers need a place in a finished workshop', () => {
  it('nobody works with no workshop, and the card says so', () => {
    const s = village('milker', 1);
    cowshed(s, false);
    s.resources.food = 200;
    const st = workshopStatus(s, 'milker');
    expect(st.batches).toBe(0);
    expect(st.reason).toBe('no workshop');
  });

  it('still says there is no workshop when the food is short too', () => {
    const s = village('milker', 1);
    s.resources.food = dailyFoodNeed(s) - 1;
    expect(workshopStatus(s, 'milker').reason).toBe('no workshop');
  });

  it('only as many work as there are places, the best first', () => {
    const s = village('milker', 5);
    cowshed(s);
    s.resources.food = 200;
    const places = jobCapacity(s, 'milker');
    expect(places).toBeLessThan(5);
    const all = workshopStatus(s, 'milker');
    const best = s.villagers.filter((v) => v.job === 'milker')[4];
    best.skills.milker = balance.work.maxSkill;
    expect(workshopStatus(s, 'milker').wanted).toBeGreaterThan(all.wanted);
    s.villagers.filter((v) => v.job === 'milker' && v !== best).slice(places - 1).forEach((v) => (v.job = 'idle'));
    expect(workshopStatus(s, 'milker').wanted).toBeGreaterThan(all.wanted);
  });
});
