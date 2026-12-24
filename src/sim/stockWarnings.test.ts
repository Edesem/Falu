import { calendarOf } from './calendar';
import balance from './balance.json';
import { storageCap } from './building';
import { BUILDING_SPECS } from './map';
import { createFullVillage, type GameState } from './state';
import { lowStocks } from './stockWarnings';
import { winterWoodNeed } from './winter';

const dayOf = (season: string) => {
  let day = 0;
  while (calendarOf(day).season !== season) day++;
  return day + 7;
};

/** A village with plenty of everything, nobody at work, so only the rule under test can speak. */
function village(season: string): GameState {
  const state = createFullVillage();
  state.day = dayOf(season);
  state.villagers.forEach((v) => (v.job = 'idle'));
  const full = storageCap(state);
  Object.assign(state.resources, { food: full, wood: full, reed: full, clay: full, stone: full });
  return state;
}

const low = (state: GameState, good: string) => lowStocks(state).find((l) => l.good === good);

describe('low stocks', () => {
  it('says nothing of a village with plenty', () => {
    expect(lowStocks(village('summer'))).toEqual([]);
  });

  it('warns of a stock that would run out within a season at today’s rate', () => {
    const state = village('summer');
    state.resources.food = 5;
    expect(low(state, 'food')?.why).toMatch(/runs out in \d+ days?/);
  });

  it('warns in autumn of less wood than the winter will burn', () => {
    const state = village('autumn');
    const need = Math.round(winterWoodNeed(state));
    state.resources.wood = need - 1;
    expect(low(state, 'wood')?.why).toBe(`winter needs about ${need}`);
    state.resources.wood = need + 1;
    expect(low(state, 'wood')).toBeUndefined();
  });

  it('asks in winter only for what is left of it', () => {
    const state = village('winter');
    const left = (balance.daysPerSeason - (state.day % balance.daysPerSeason)) / balance.daysPerSeason;
    state.resources.wood = Math.ceil(winterWoodNeed(state) * left) + 1;
    expect(low(state, 'wood')).toBeUndefined();
  });

  it('warns of too little of a material to build a house', () => {
    const state = village('summer');
    const cost = BUILDING_SPECS.house.cost.reed!;
    state.resources.reed = cost - 1;
    expect(low(state, 'reed')).toEqual({ good: 'reed', have: cost - 1, why: `a house needs ${cost}` });
  });

  it('warns of a store that is already empty and still being drawn on', () => {
    const state = village('summer');
    state.resources.food = 0;
    expect(low(state, 'food')?.why).toBe('none left');
  });

  it('asks for no more than the stores can hold', () => {
    const state = village('autumn');
    const family = state.families[0];
    while (winterWoodNeed(state) <= storageCap(state)) state.families.push({ ...family, id: state.families.length + 1000 });
    state.resources.wood = storageCap(state);
    expect(low(state, 'wood')).toBeUndefined();
  });
});
