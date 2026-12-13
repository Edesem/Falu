import balance from './balance.json';
import { addBuilding } from './building';
import { createFullVillage, type GameState, type Villager } from './state';
import { dailyProduction, workerOutputMultiplier } from './jobs';
import { advanceDay } from './tick';
import { DAYLIGHT_SECONDS_PER_DAY, WORK_DAY } from './orders';

function soloVillage(job: string, opts: Partial<Villager> = {}): GameState {
  const state = createFullVillage();
  const worker = state.villagers.find((v) => v.name === 'Ion')!; // Pădurariu, trade woodcutter
  for (const v of state.villagers) v.job = 'idle';
  Object.assign(worker, { job, skills: {} }, opts);
  return state;
}

function atSeason(state: GameState, season: 0 | 1 | 2 | 3): GameState {
  state.day = season * 30;
  return state;
}

describe('production per job', () => {
  it('a farmer makes 2 food in spring, 5 in summer and autumn, none in winter', () => {
    const s = soloVillage('farmer');
    expect(dailyProduction(atSeason(s, 0)).food).toBeCloseTo(2);
    expect(dailyProduction(atSeason(s, 1)).food).toBeCloseTo(5);
    expect(dailyProduction(atSeason(s, 2)).food).toBeCloseTo(5);
    expect(dailyProduction(atSeason(s, 3)).food ?? 0).toBe(0);
  });

  it('a fisher makes 2 food a day, 1 in winter', () => {
    const s = soloVillage('fisher');
    expect(dailyProduction(atSeason(s, 0)).food).toBeCloseTo(2);
    expect(dailyProduction(atSeason(s, 3)).food).toBeCloseTo(1);
  });

  it('reed cutters and clay diggers make 4 a day but nothing in winter', () => {
    expect(dailyProduction(soloVillage('reedCutter')).reed).toBeCloseTo(4);
    expect(dailyProduction(soloVillage('clayDigger')).clay).toBeCloseTo(4);
    expect(dailyProduction(atSeason(soloVillage('clayDigger'), 3)).clay ?? 0).toBe(0);
  });

  it('a spinner makes 1 cloth a day (1.25 by a warm fonó), only in winter', () => {
    const warm = (s: GameState) => {
      addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
      return s;
    };
    expect(dailyProduction(warm(soloVillage('spinner'))).cloth ?? 0).toBe(0);
    expect(dailyProduction(atSeason(warm(soloVillage('spinner')), 3)).cloth).toBeCloseTo(1 + balance.fono.craftBoost);
  });

  it('a musician earns 2 coins and a smith 3 coins a day', () => {
    expect(dailyProduction(soloVillage('musician')).coins).toBeCloseTo(2);
    expect(dailyProduction(soloVillage('smith')).coins).toBeCloseTo(3);
  });

  it('a woodcutter in the family trade makes 400 wood × 1.25', () => {
    expect(dailyProduction(soloVillage('woodcutter')).wood).toBeCloseTo(500);
  });

  it('idle villagers make nothing', () => {
    const s = soloVillage('idle');
    expect(dailyProduction(s)).toEqual({});
  });
});

describe('worker output multiplier', () => {
  it('a child under 10 cannot work; a child from 10 works at half speed', () => {
    const s = soloVillage('fisher');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    v.age = 9;
    expect(workerOutputMultiplier(s, v)).toBe(0);
    v.age = 12;
    expect(workerOutputMultiplier(s, v)).toBeCloseTo(0.5);
  });

  it('elders work at half speed', () => {
    const s = soloVillage('fisher', { age: 65 });
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    expect(workerOutputMultiplier(s, v)).toBeCloseTo(0.5);
  });

  it('skill adds up to +50%', () => {
    const s = soloVillage('fisher', { skills: { fisher: 0.5 } });
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    expect(workerOutputMultiplier(s, v)).toBeCloseTo(1.5);
    v.skills.fisher = 0.9;
    expect(workerOutputMultiplier(s, v)).toBeCloseTo(1.5);
  });

  it('each smith makes every other worker 10% faster, up to 20%', () => {
    const s = soloVillage('fisher');
    const smiths = s.villagers.filter((v) => v.name === 'Gyula' || v.name === 'Rozália' || v.name === 'István');
    const ion = s.villagers.find((x) => x.name === 'Ion')!;
    smiths[0].job = 'smith';
    expect(workerOutputMultiplier(s, ion)).toBeCloseTo(1.1);
    smiths[1].job = 'smith';
    smiths[2].job = 'smith';
    expect(workerOutputMultiplier(s, ion)).toBeCloseTo(1.2);
  });
});

describe('skill', () => {
  it('rises by 5% per season in the same job', () => {
    const s = soloVillage('fisher');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    for (let i = 0; i < 30; i++) advanceDay(s);
    expect(v.skills.fisher).toBeCloseTo(0.05);
  });

  it('rises twice as fast in the family trade', () => {
    const s = soloVillage('woodcutter');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    const before = v.skills.woodcutter ?? 0;
    for (let i = 0; i < 30; i++) advanceDay(s);
    expect(v.skills.woodcutter! - before).toBeCloseTo(0.1);
  });

  it('rises faster working beside an elder in the same job', () => {
    const s = soloVillage('fisher');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    s.villagers.find((x) => x.name === 'Gheorghe')!.job = 'fisher';
    for (let i = 0; i < 30; i++) advanceDay(s);
    expect(v.skills.fisher).toBeCloseTo(0.075);
  });
});

describe('daily resources', () => {
  it('production is added to stores each day', () => {
    const s = soloVillage('woodcutter');
    advanceDay(s);
    expect(s.resources.wood).toBeCloseTo(120 + 5 - 2); // +5 cut, −2 heating
  });
});

describe('node jobs match the hand-gather pace (#214)', () => {
  /** What a hand order gathers in a day's working window, ignoring the walk: 1 unit a second at `secondsPerUnit` 1. */
  const handDay = (kind: 'tree' | 'outcrop' | 'bush') =>
    ((WORK_DAY.leaveWork - WORK_DAY.atWork) * DAYLIGHT_SECONDS_PER_DAY) / balance.orders.gather[kind].secondsPerUnit;

  const withHutAndNodes = (job: 'woodcutter' | 'miner' | 'gatherer', kind: 'tree' | 'outcrop' | 'bush', building: 'woodcutterHut' | 'quarry' | 'gatherersHut', season: 0 | 1 | 2 | 3) => {
    const s = atSeason(soloVillage(job, { age: 30 }), season);
    s.nodes = [];
    s.resources.wood = s.resources.stone = s.resources.food = 0;
    const b = addBuilding(s, building, { x: 30, y: 30, rot: 0 }, { done: true });
    for (let i = 0; i < 10; i++) s.nodes.push({ id: 9000 + i, kind, x: b.x + 2 + i * 0.3, y: b.y, amount: 1000 });
    return s;
  };

  it.each([
    ['woodcutter', 'tree', 'woodcutterHut', 'wood', 1],
    ['miner', 'outcrop', 'quarry', 'stone', 1],
    ['gatherer', 'bush', 'gatherersHut', 'food', 1],
  ] as const)('a %s at the hut brings in about between half and all of a day of hand gathering in summer', (job, kind, building, res, season) => {
    const s = withHutAndNodes(job, kind, building, season);
    s.villagers.find((v) => v.job === job)!.skills = {};
    s.villagers.find((v) => v.job === job)!.job = job;
    const got = dailyProduction(s)[res] ?? 0;
    expect(got / workerOutputMultiplier(s, s.villagers.find((v) => v.job === job)!)).toBeLessThanOrEqual(handDay(kind) + 1e-9);
    expect(got / workerOutputMultiplier(s, s.villagers.find((v) => v.job === job)!)).toBeGreaterThan(handDay(kind) * 0.5);
  });
});
