import balance from './balance.json';
import { addBuilding, storageCap } from './building';
import { createFullVillage, type GameState, type Villager } from './state';
import { dailyProduction, workerOutputMultiplier } from './jobs';
import { advanceDay } from './tick';

function soloVillage(job: string, opts: Partial<Villager> = {}): GameState {
  const state = createFullVillage();
  const worker = state.villagers.find((v) => v.name === 'Ion')!; // Pădurariu, trade woodcutter
  for (const v of state.villagers) v.job = 'idle';
  Object.assign(worker, { job, skills: {} }, opts);
  return state;
}

function atSeason(state: GameState, season: 0 | 1 | 2 | 3): GameState {
  state.day = season * balance.daysPerSeason;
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

  it('reed cutters and clay diggers make 8 a day but nothing in winter', () => {
    expect(dailyProduction(soloVillage('reedCutter')).reed).toBeCloseTo(8);
    expect(dailyProduction(soloVillage('clayDigger')).clay).toBeCloseTo(8);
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

  it('a woodcutter in the family trade makes its rate × 1.25', () => {
    expect(dailyProduction(soloVillage('woodcutter')).wood).toBeCloseTo(balance.jobs.woodcutter.perDay.summer * 1.25);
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
  it('rises by the skill rate per season in the same job', () => {
    const s = soloVillage('fisher');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(s);
    expect(v.skills.fisher).toBeCloseTo(balance.work.skillPerSeason);
  });

  it('rises twice as fast in the family trade', () => {
    const s = soloVillage('woodcutter');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    const before = v.skills.woodcutter ?? 0;
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(s);
    expect(v.skills.woodcutter! - before).toBeCloseTo(balance.work.skillPerSeason * 2);
  });

  it('rises faster working beside an elder in the same job', () => {
    const s = soloVillage('fisher');
    const v = s.villagers.find((x) => x.name === 'Ion')!;
    s.villagers.find((x) => x.name === 'Gheorghe')!.job = 'fisher';
    for (let i = 0; i < balance.daysPerSeason; i++) advanceDay(s);
    expect(v.skills.fisher).toBeCloseTo(balance.work.skillPerSeason * 1.5);
  });
});

describe('daily resources', () => {
  it('production is added to stores each day', () => {
    const s = soloVillage('woodcutter');
    advanceDay(s);
    expect(s.resources.wood).toBeCloseTo(120 + balance.jobs.woodcutter.perDay.summer * 1.25 - 4 * balance.heating.other); // the cut, less the heating of four houses
  });
});

describe('node jobs and the stores (#214, #204)', () => {
  const NODE_JOBS = ['woodcutter', 'miner', 'gatherer'] as const;

  it.each(NODE_JOBS)('a season of one plain %s does not fill the stores on its own', (job) => {
    const perDay = Object.values(balance.jobs[job].perDay);
    const season = Math.max(...perDay) * balance.daysPerSeason;
    expect(season).toBeLessThan(storageCap(createFullVillage()));
  });

  // #254: the rule above is for ONE worker. A full hut holds several (`buildings.*.jobs`) and can
  // out-produce the stores in a season if nothing is spent. That is by design: the player is
  // expected to heat, build and trade with it. Pinned here so a rebalance changes it on purpose.
  it.each([
    ['woodcutter', 'woodcutterHut'],
  ] as const)('a full %s hut can saturate the stores if nothing is spent', (job, hut) => {
    const workers = (balance.buildings[hut].jobs as Record<string, number>)[job];
    const perDay = Math.max(...Object.values(balance.jobs[job].perDay));
    const season = perDay * 1.25 * (1 + balance.work.maxSkill) * balance.daysPerSeason;
    expect(workers).toBeGreaterThan(1);
    expect(season * workers).toBeGreaterThan(storageCap(createFullVillage()));
  });
});

describe('hut workers with little room in the stores', () => {
  it('cut only what the stores can take, so no felled wood is thrown away', () => {
    const s = soloVillage('woodcutter');
    const standing = () => s.nodes.reduce((sum, n) => sum + (n.kind === 'tree' ? n.amount : 0), 0);
    s.resources.wood = storageCap(s) - 4;
    const before = standing();
    expect(dailyProduction(s, true).wood).toBeCloseTo(4);
    expect(before - standing()).toBeCloseTo(4);
  });
});

describe('hut workers whose nodes run out', () => {
  /** A quarry at (10, 10) with one small outcrop next to it and one miner. */
  function quarry(amount: number): GameState {
    const s = soloVillage('miner');
    s.buildings.push({ id: 901, kind: 'quarry', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    s.nodes = [{ id: 1, kind: 'outcrop', x: 10.5, y: 10.5, amount }];
    s.resources.stone = 0;
    return s;
  }
  const notes = (s: GameState) => s.log.filter((l) => /nothing left in reach/i.test(l.text));

  it('logs once when the last outcrop in reach is used up', () => {
    const s = quarry(0.5);
    advanceDay(s);
    expect(s.nodes).toHaveLength(0);
    expect(notes(s)).toHaveLength(1);
    expect(notes(s)[0].text).toMatch(/miner/i);
    advanceDay(s);
    expect(notes(s)).toHaveLength(1);
  });

  it('says it once a season at most, however often the odd tree grows back and is cut', () => {
    const s = soloVillage('woodcutter');
    s.buildings = s.buildings.filter((b) => b.kind !== 'woodcutterHut');
    s.buildings.push({ id: 901, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    for (let i = 0; i < 5; i++) {
      s.resources.wood = 100;
      s.nodes = [{ id: 1, kind: 'tree', x: 10.5, y: 10.5, amount: 2 }];
      advanceDay(s);
    }
    expect(notes(s)).toHaveLength(1);
  });

  it('says nothing while there is still stone in reach', () => {
    const s = quarry(10_000);
    advanceDay(s);
    expect(notes(s)).toHaveLength(0);
  });

  it('does not log from a forecast that only looks at the day', () => {
    const s = quarry(0.5);
    dailyProduction(s);
    expect(notes(s)).toHaveLength(0);
  });
});
