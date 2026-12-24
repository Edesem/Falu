import { describe, expect, it } from 'vitest';
import balance from './balance.json';
import { applyCommand } from './commands';
import { calendarOf } from './calendar';
import { addGoal, checkGoals, completeGoal, eligibleTemplates, fillGoals, goalProgress, GOAL_TEMPLATES, pickGoals, startGoal } from './goals';
import { createRng } from './rng';
import { deserialize, serialize } from './save';
import { GameStore } from './store';
import { createFullVillage, createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

const SEEDS = [1, 3, 6, 22, 40, 99, 12345];
const SEASON = balance.daysPerSeason;

const ids = (s: GameState) => s.goals.active.map((g) => g.id);
/** A fresh game with one chosen goal as the only active one. */
function withGoal(id: string, seed = 3, day = 0): GameState {
  const s = createInitialState(seed);
  s.day = day;
  s.goals.active = [];
  startGoal(s, id);
  return s;
}
function atSeason(s: GameState, season: 'spring' | 'summer' | 'autumn' | 'winter', dayOfSeason = 1): void {
  s.day = ['spring', 'summer', 'autumn', 'winter'].indexOf(season) * SEASON + dayOfSeason - 1;
}

describe('a new game', () => {
  it.each(SEEDS)('has 2 to 3 goals on day 1 (seed %i)', (seed) => {
    const s = createInitialState(seed);
    expect(s.goals.active.length).toBeGreaterThanOrEqual(2);
    expect(s.goals.active.length).toBeLessThanOrEqual(3);
    expect(new Set(ids(s)).size).toBe(s.goals.active.length);
    for (const g of s.goals.active) {
      const p = goalProgress(s, g);
      expect(p.have, g.text).toBeLessThan(p.need);
    }
    expect(s.goals.completed).toEqual([]);
  });

  it('draws the same goals from the same seed', () => {
    expect(createInitialState(6).goals).toEqual(createInitialState(6).goals);
  });

  it('picks goals through the seeded generator, so the same rng gives the same picks', () => {
    const s = createInitialState(6);
    s.goals.active = [];
    expect(pickGoals(s, createRng(5), 3)).toEqual(pickGoals(s, createRng(5), 3));
  });

  it('writes the target into the goal text', () => {
    for (const g of createInitialState(1).goals.active) {
      expect(g.text).not.toContain('{target}');
    }
  });
});

describe('stockpile goals', () => {
  it('complete when the store holds the target: Renown, a chronicle line and a notice', () => {
    const s = withGoal('storeWood');
    const g = s.goals.active[0];
    expect(goalProgress(s, g).need).toBe(g.target);
    const before = s.renown;
    s.resources.wood = g.target;
    checkGoals(s);
    expect(s.goals.active).toEqual([]);
    expect(s.goals.completed).toContain('storeWood');
    expect(s.renown).toBe(before + g.reward);
    expect(s.log.some((l) => l.chronicle && l.text.includes(g.text))).toBe(true);
    expect(s.goals.notices).toEqual([{ id: 'storeWood', text: g.text, reward: g.reward }]);
  });

  it('is not offered when the stock is already there, nor in winter', () => {
    const s = createInitialState(3);
    s.resources.wood = 100000;
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('storeWood');
    s.resources.wood = 0;
    atSeason(s, 'autumn');
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('storeWood');
    atSeason(s, 'winter', 5);
    const winter = eligibleTemplates(s).filter((t) => t.kind === 'stockpile');
    expect(winter).toEqual([]);
  });

  it('scales its target with the population', () => {
    const small = createInitialState(3);
    const big = createInitialState(3);
    for (let i = 0; i < 10; i++) big.villagers.push({ ...big.villagers[0], id: 900 + i });
    expect(startGoal(big, 'storeWood').target).toBeGreaterThan(startGoal(small, 'storeWood').target);
  });
});

describe('goal numbers come from balance.json', () => {
  it('rounds a stockpile target to balance.goals.roundTo', () => {
    const was = balance.goals.roundTo;
    try {
      balance.goals.roundTo = 70;
      const s = createInitialState(3);
      s.goals.active = [];
      expect(startGoal(s, 'storeWood').target % 70).toBe(0);
    } finally {
      balance.goals.roundTo = was;
    }
  });

  it('offers the festival goal from balance.festival.minFamilies families', () => {
    const was = balance.festival.minFamilies;
    try {
      balance.festival.minFamilies = 1;
      const s = createInitialState(3);
      atSeason(s, 'summer');
      s.buildings.push({ ...s.buildings[0], id: 9003, kind: 'green' });
      expect(eligibleTemplates(s).map((t) => t.id)).toContain('festivalScore');
    } finally {
      balance.festival.minFamilies = was;
    }
  });
});

describe('build goals', () => {
  it('complete when another building of the kind is finished', () => {
    const s = withGoal('raiseHouse');
    checkGoals(s);
    expect(s.goals.active).toHaveLength(1);
    s.built.house = (s.built.house ?? 0) + 1;
    checkGoals(s);
    expect(s.goals.completed).toContain('raiseHouse');
  });

  it('is not offered without a free plot', () => {
    const s = createInitialState(3);
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('raiseHouse');
    s.plots = s.plots.filter((p) => s.buildings.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 0.5));
    s.plots = [];
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('raiseHouse');
  });

  it('is not offered for a building that is still locked', () => {
    const s = createInitialState(3);
    s.progression.taken = s.progression.taken.filter((id) => id !== 'storehouse');
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('buildStorehouse');
  });
});

describe('people goals', () => {
  it('a new family completes the welcome goal', () => {
    const s = withGoal('welcomeFamily');
    const f = s.families[0];
    s.families.push({ ...f, id: 777, surname: 'Newcomer' });
    checkGoals(s);
    expect(s.goals.completed).toContain('welcomeFamily');
  });

  it('a woodcutter with enough skill completes the skill goal, and it needs a woodcutter to be offered', () => {
    const s = createInitialState(3);
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('skilledWoodcutter');
    s.villagers[0].job = 'woodcutter';
    s.villagers[0].skills.woodcutter = 0.1;
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('skilledWoodcutter');
    startGoal(s, 'skilledWoodcutter');
    s.goals.active = s.goals.active.filter((g) => g.id === 'skilledWoodcutter');
    checkGoals(s);
    expect(s.goals.completed).not.toContain('skilledWoodcutter');
    s.villagers[0].skills.woodcutter = 0.4;
    checkGoals(s);
    expect(s.goals.completed).toContain('skilledWoodcutter');
  });
});

describe('festival goals', () => {
  it('completes when the festival after the goal began scores enough', () => {
    const s = withGoal('festivalScore');
    s.festival.last = { day: s.day + SEASON, score: 90 };
    checkGoals(s);
    expect(s.goals.completed).not.toContain('festivalScore');
    s.festival.last = { day: s.day + SEASON, score: 120 };
    checkGoals(s);
    expect(s.goals.completed).toContain('festivalScore');
  });

  it('an old festival does not count', () => {
    const s = withGoal('festivalScore', 3, 40);
    s.festival.last = { day: 10, score: 500 };
    checkGoals(s);
    expect(s.goals.completed).toEqual([]);
  });

  it('is only offered before the harvest festival, with enough families to hold one', () => {
    const s = createInitialState(3);
    s.buildings.push({ ...s.buildings[0], id: 9003, kind: 'green' });
    s.families.push({ ...s.families[0], id: 779 });
    atSeason(s, 'spring'); // it would lapse a season before the festival
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalScore');
    s.families.pop();
    atSeason(s, 'summer');
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalScore'); // one family only
    s.families.push({ ...s.families[0], id: 778 });
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('festivalScore');
    atSeason(s, 'autumn', 3);
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalScore');
  });
});

describe('festival goals at the turn of the season', () => {
  it('counts the festival held on the day summer ends, before the goal lapses', () => {
    const s = withGoal('festivalScore', 3, 0);
    s.goals.active[0].endsOn = SEASON; // as if offered in the season before the festival
    s.day = SEASON - 1;
    s.festival.last = { day: SEASON, score: 150 };
    advanceDay(s);
    expect(s.goals.completed).toContain('festivalScore');
  });
});

describe('goals that cannot be met', () => {
  it('does not offer the festival goal without a village green', () => {
    const s = createInitialState(3);
    s.families.push({ ...s.families[0], id: 780 });
    atSeason(s, 'summer');
    s.buildings.push({ ...s.buildings[0], id: 9001, kind: 'green' });
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('festivalScore');
    s.buildings.pop();
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('festivalScore');
  });

  it('does not count trees planted before the goal began, even on the same day', () => {
    const s = createInitialState(3);
    s.goals.active = [];
    for (let i = 0; i < 12; i++) s.nodes.push({ id: 5000 + i, kind: 'tree', x: 1, y: 1, amount: 5, plantedOn: s.day });
    startGoal(s, 'plantTrees');
    checkGoals(s);
    expect(s.goals.completed).toEqual([]);
  });

  it('does not offer the tree goal without wood for all of them', () => {
    const s = createInitialState(3);
    s.resources.wood = 3;
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('plantTrees');
  });

  it('drops a goal of a removed template when a save loads', () => {
    const s = createInitialState(3);
    s.goals.active.push({ id: 'gone', kind: 'build', text: 'Old goal', target: 1, reward: 1, startDay: 0, baseline: 0 });
    expect(deserialize(serialize(s)).goals.active.map((g) => g.id)).not.toContain('gone');
  });

  it('are not offered when the target is more than the storehouses can hold', () => {
    const s = createInitialState(3);
    s.resources.wood = 0;
    s.resources.food = 0;
    for (let i = 0; i < 80; i++) s.villagers.push({ ...s.villagers[0], id: 900 + i });
    atSeason(s, 'autumn');
    expect(eligibleTemplates(s).filter((t) => t.kind === 'stockpile')).toEqual([]);
  });

  it('are dropped, not thrown on, when a save names a goal that no longer exists', () => {
    const s = createInitialState(3);
    s.goals.active.push({ id: 'gone', kind: 'build', text: 'Old goal', target: 1, reward: 1, startDay: 0, baseline: 0 });
    expect(() => checkGoals(s)).not.toThrow();
    expect(s.goals.active.map((g) => g.id)).not.toContain('gone');
    s.goals.active.push({ id: 'gone', kind: 'build', text: 'Old goal', target: 1, reward: 1, startDay: 0, baseline: 0 });
    expect(() => advanceDay(s)).not.toThrow();
    expect(s.goals.active.map((g) => g.id)).not.toContain('gone');
  });
});

describe('land goals', () => {
  it('planting trees since the goal began completes it', () => {
    const s = withGoal('plantTrees');
    const need = s.goals.active[0].target;
    for (let i = 0; i < need - 1; i++) s.nodes.push({ id: 5000 + i, kind: 'tree', x: 1, y: 1, amount: 5, plantedOn: s.day });
    checkGoals(s);
    expect(s.goals.completed).toEqual([]);
    s.nodes.push({ id: 6000, kind: 'tree', x: 1, y: 1, amount: 5, plantedOn: s.day });
    checkGoals(s);
    expect(s.goals.completed).toContain('plantTrees');
  });

  it('trees planted before the goal began do not count', () => {
    const s = createInitialState(3);
    s.day = 20;
    for (let i = 0; i < 50; i++) s.nodes.push({ id: 5000 + i, kind: 'tree', x: 1, y: 1, amount: 5, plantedOn: 3 });
    s.goals.active = [];
    startGoal(s, 'plantTrees');
    checkGoals(s);
    expect(s.goals.completed).toEqual([]);
  });

  it('is not offered in winter', () => {
    const s = createInitialState(3);
    atSeason(s, 'winter');
    expect(eligibleTemplates(s).map((t) => t.id)).not.toContain('plantTrees');
  });

  it('exploring more of the map completes the explore goal, which needs fog left to lift', () => {
    const s = withGoal('exploreMap');
    checkGoals(s);
    expect(s.goals.completed).toEqual([]);
    s.explored.fill(1);
    checkGoals(s);
    expect(s.goals.completed).toContain('exploreMap');
    const t = createInitialState(3);
    t.explored.fill(1);
    expect(eligibleTemplates(t).map((x) => x.id)).not.toContain('exploreMap');
  });
});

describe('the goal cycle', () => {
  it('checks goals after a successful command', () => {
    const s = withGoal('storeWood');
    s.resources.wood = 100000;
    applyCommand(s, { type: 'setCozy', cozy: true });
    expect(s.goals.completed).toContain('storeWood');
  });

  it('picks a replacement the next day, not at once', () => {
    const s = createInitialState(3);
    const n = s.goals.active.length;
    const done = s.goals.active[0].id;
    completeGoal(s, done);
    expect(s.goals.active).toHaveLength(n - 1);
    advanceDay(s);
    expect(s.goals.active).toHaveLength(n);
    expect(ids(s)).not.toContain(done);
  });

  it('never offers a goal twice at once or one already completed', () => {
    const s = createInitialState(22);
    for (let i = 0; i < 6; i++) {
      for (const g of [...s.goals.active]) completeGoal(s, g.id);
      fillGoals(s);
      expect(new Set(ids(s)).size).toBe(s.goals.active.length);
      // The festival goal may be offered again for the next festival, by design.
      for (const id of ids(s).filter((i) => i !== 'festivalSoon')) expect(s.goals.completed).not.toContain(id);
      s.day += 1;
    }
  });

  it('lets a season-end goal expire with no penalty, and picks another', () => {
    const s = withGoal('plantTrees', 3, 0);
    const renown = s.renown;
    s.day = SEASON - 1;
    advanceDay(s);
    expect(calendarOf(s.day).season).toBe('summer');
    expect(s.goals.active.filter((g) => g.startDay === 0)).toEqual([]); // the lapsed goal is gone
    expect(ids(s)).not.toContain('plantTrees');
    expect(s.goals.completed).not.toContain('plantTrees');
    expect(s.renown).toBe(renown);
    expect(s.goals.active.length).toBeGreaterThanOrEqual(1);
  });

  it('offers the wood goal to a village of four houses that has no storehouse yet', () => {
    const s = createFullVillage(3);
    s.goals.active = [];
    expect(s.villagers.length).toBeGreaterThanOrEqual(14);
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('storeWood');
  });

  it('keeps a stockpile goal until winter begins, then lets it lapse', () => {
    const s = withGoal('storeWood', 3, 0);
    s.day = 2 * SEASON - 1;
    advanceDay(s);
    expect(s.goals.active.map((g) => g.id)).toContain('storeWood');
    s.day = 3 * SEASON - 1;
    advanceDay(s);
    expect(calendarOf(s.day).season).toBe('winter');
    expect(s.goals.active.map((g) => g.id)).not.toContain('storeWood');
  });

  it('keeps a goal without an end through the season change', () => {
    const s = withGoal('raiseHouse', 3, 0);
    s.day = SEASON - 1;
    advanceDay(s);
    expect(s.goals.active.map((g) => g.id)).toContain('raiseHouse');
  });

  it('stays reproducible over a run of days', () => {
    const run = () => {
      const s = createInitialState(6);
      for (let i = 0; i < 30; i++) advanceDay(s);
      return s.goals;
    };
    expect(run()).toEqual(run());
  });

  it('has valid templates', () => {
    for (const t of GOAL_TEMPLATES) {
      expect(t.reward, t.id).toBeGreaterThan(0);
      expect(t.text.length, t.id).toBeGreaterThan(0);
    }
    expect(new Set(GOAL_TEMPLATES.map((t) => t.id)).size).toBe(GOAL_TEMPLATES.length);
  });
});

describe('a lapsed goal', () => {
  it.each(SEEDS)('is not drawn again on the day it lapsed (seed %i)', (seed) => {
    const s = withGoal('plantTrees', seed, SEASON - 1);
    s.resources.wood = 100000;
    s.goals.active[0].endsOn = SEASON;
    advanceDay(s);
    expect(ids(s)).not.toContain('plantTrees');
  });

  it('may be drawn again from the next day', () => {
    const s = withGoal('plantTrees', 3, SEASON - 1);
    s.resources.wood = 100000;
    advanceDay(s);
    expect(eligibleTemplates(s).map((t) => t.id)).toContain('plantTrees');
  });
});

describe('goals that come back', () => {
  const YEAR = 4 * SEASON;
  /** Completes `id` `times` times, each in its own year, and leaves the village at the start of the next one. */
  function doneFor(id: string, times: number): GameState {
    const s = createInitialState(3);
    s.goals.active = [];
    for (let i = 0; i < times; i++) {
      s.day = i * YEAR;
      startGoal(s, id);
      completeGoal(s, id);
    }
    s.day = times * YEAR;
    s.resources.wood = 0;
    return s;
  }
  const eligible = (s: GameState) => eligibleTemplates(s).map((t) => t.id);

  it('is not offered again in the year it was completed, and is from the next year', () => {
    const s = doneFor('plantTrees', 1);
    s.resources.wood = 100000;
    s.day = YEAR - 1 - SEASON; // autumn of the first year
    expect(eligible(s)).not.toContain('plantTrees');
    expect(addGoal(s, 'plantTrees')).toBe(false);
    s.day = YEAR;
    expect(eligible(s)).toContain('plantTrees');
    expect(addGoal(s, 'plantTrees')).toBe(true);
  });

  it('asks for more each time, up to the most raises in balance.json', () => {
    const plant = (times: number) => startGoal(doneFor('plantTrees', times), 'plantTrees').target;
    expect([0, 1, 2, 3, 4, 5, 6].map(plant)).toEqual([10, 13, 15, 18, 20, 20, 20]);
  });

  it('never asks for more skill than anyone can reach', () => {
    const most = balance.work.maxSkill * 100;
    for (const id of ['skilledWoodcutter', 'skilledFarmer']) {
      expect([0, 1, 2, 4].map((n) => startGoal(doneFor(id, n), id).target)).toEqual([40, most, most, most]);
    }
  });

  it('brings a saved skill goal that asks too much down to what can be reached', () => {
    const s = createInitialState(3);
    s.goals.active = [];
    const g = startGoal(s, 'skilledWoodcutter');
    g.target = 60;
    g.text = 'A woodcutter with 60% skill';
    const [loaded] = deserialize(serialize(s)).goals.active.filter((x) => x.id === 'skilledWoodcutter');
    expect(loaded.target).toBe(50);
    expect(loaded.text).toBe('A woodcutter with 50% skill');
  });

  it('raises a stockpile target and keeps it round', () => {
    const fresh = startGoal(doneFor('storeWood', 0), 'storeWood').target;
    const again = startGoal(doneFor('storeWood', 2), 'storeWood').target;
    expect(again).toBeGreaterThan(fresh);
    expect(again % balance.goals.roundTo).toBe(0);
  });

  it('words more than one in the plural, and never past a goal’s own ceiling', () => {
    expect(startGoal(doneFor('raiseHouse', 1), 'raiseHouse').text).toBe('Raise 2 more houses');
    expect(startGoal(doneFor('welcomeFamily', 1), 'welcomeFamily').text).toBe('Welcome 2 new families');
    expect(startGoal(doneFor('buildFono', 3), 'buildFono').target).toBe(1);
  });

  it('keeps a goal of an older save done for the year the save is loaded in', () => {
    const s = createInitialState(3);
    s.day = 2 * YEAR + 5;
    s.goals.completed = ['plantTrees'];
    delete (s.goals as Partial<GameState['goals']>).doneYear;
    const loaded = deserialize(serialize(s));
    expect(loaded.goals.doneYear).toEqual({ plantTrees: calendarOf(s.day).year });
  });
});

describe('saves', () => {
  it('round-trips the goals', () => {
    const s = createInitialState(6);
    expect(deserialize(serialize(s)).goals).toEqual(s.goals);
  });

  it('gives an old save goals', () => {
    const s = createInitialState(6);
    const json = JSON.parse(serialize(s));
    delete json.state.goals;
    const loaded = deserialize(JSON.stringify(json));
    expect(loaded.goals.active.length).toBeGreaterThanOrEqual(2);
    expect(loaded.goals.completed).toEqual([]);
  });
});

describe('dev menu', () => {
  it('completeGoal on the store completes an active goal for its Renown', () => {
    const store = new GameStore(createInitialState(6));
    const g = store.state.goals.active[0];
    const before = store.state.renown;
    store.completeGoal(g.id);
    expect(store.state.goals.completed).toContain(g.id);
    expect(store.state.renown).toBe(before + g.reward);
  });

  it('ignores an id that is not active', () => {
    const store = new GameStore(createInitialState(6));
    const before = store.state.renown;
    store.completeGoal('nope');
    expect(store.state.renown).toBe(before);
  });

  it('dismissGoalNotices clears the celebration queue', () => {
    const s = createInitialState(6);
    completeGoal(s, s.goals.active[0].id);
    expect(s.goals.notices).toHaveLength(1);
    applyCommand(s, { type: 'dismissGoalNotices' });
    expect(s.goals.notices).toEqual([]);
  });
});
