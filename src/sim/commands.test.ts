import { applyCommand } from './commands';
import { createFullVillage, createInitialState } from './state';
import { unlockAll } from './unlocks';
import { dailyProduction } from './jobs';

describe('job board', () => {
  it('+ moves an idle working-age villager into the job, preferring their family trade', () => {
    const s = createFullVillage();
    for (const v of s.villagers) v.job = 'idle';
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    const workers = s.villagers.filter((v) => v.job === 'woodcutter');
    expect(workers).toHaveLength(1);
    expect(['Ion', 'Gheorghe']).toContain(workers[0].name);
    expect(workers[0].name).toBe('Ion'); // adult before elder
  });

  it('+ never assigns a child under 10', () => {
    const s = createFullVillage();
    for (const v of s.villagers) v.job = v.age < 10 ? 'idle' : 'farmer';
    applyCommand(s, { type: 'changeJobCount', job: 'fisher', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'fisher')).toHaveLength(0);
  });

  it('− sends one worker back to idle, preferring someone outside their family trade', () => {
    const s = createFullVillage();
    for (const v of s.villagers) v.job = 'idle';
    const ion = s.villagers.find((v) => v.name === 'Ion')!;
    const janos = s.villagers.find((v) => v.name === 'János')!;
    ion.job = 'woodcutter';
    janos.job = 'woodcutter';
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: -1 });
    expect(janos.job).toBe('idle');
    expect(ion.job).toBe('woodcutter');
  });

  it('moving villagers between jobs changes the per-day numbers', () => {
    const s = createFullVillage();
    const before = dailyProduction(s).wood ?? 0;
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    expect(dailyProduction(s).wood ?? 0).toBeGreaterThan(before);
  });

  it('setJob sets one villager’s job directly', () => {
    const s = createFullVillage();
    const maria = s.villagers.find((v) => v.name === 'Maria')!;
    applyCommand(s, { type: 'setJob', villagerId: maria.id, job: 'woodcutter' });
    expect(maria.job).toBe('woodcutter');
  });

  it('setJob refuses to put a young child to work', () => {
    const s = createFullVillage();
    const zsofia = s.villagers.find((v) => v.name === 'Zsófia')!;
    applyCommand(s, { type: 'setJob', villagerId: zsofia.id, job: 'farmer' });
    expect(zsofia.job).toBe('idle');
  });
});

describe('path commands', () => {
  const bare = () => {
    const s = createInitialState(7);
    const c = s.map.clearing!;
    // A free row of the clearing, just below the village.
    return { s, row: c.y + c.h + 0.5, x: c.x };
  };

  it('drawPath is refused until the village has learned paths', () => {
    const { s, row, x } = bare();
    expect(applyCommand(s, { type: 'drawPath', points: [[x, row], [x + 4, row]] })).toMatch(/paths are locked/i);
    expect(s.map.paths).toHaveLength(1);
  });

  it('drawPath adds a path once unlocked, and removePath takes it away again', () => {
    const { s, row, x } = bare();
    unlockAll(s);
    s.nodes = s.nodes.filter((n) => n.kind === 'sheep' || Math.abs(n.y - row) > 2 || n.x < x - 2 || n.x > x + 6); // keep the corridor free, whatever the map put there
    expect(applyCommand(s, { type: 'drawPath', points: [[x, row], [x + 4, row]] })).toBeNull();
    expect(s.map.paths).toHaveLength(2);
    expect(applyCommand(s, { type: 'removePath', pathId: s.map.paths[1].id })).toBeNull();
    expect(s.map.paths).toHaveLength(1);
    expect(applyCommand(s, { type: 'removePath', pathId: 424242 })).toMatch(/no such path/i);
  });

  it('is deterministic: the same seed and commands give the same state', () => {
    const play = () => {
      const { s, row, x } = bare();
      unlockAll(s);
      applyCommand(s, { type: 'drawPath', points: [[x, row], [x + 2, row + 0.3], [x + 5, row]] });
      applyCommand(s, { type: 'drawPath', points: [[x + 2.4, row + 3], [x + 2.2, row + 0.5]] });
      applyCommand(s, { type: 'removePath', pathId: s.map.paths[0].id });
      return JSON.stringify(s);
    };
    expect(play()).toBe(play());
  });
});

describe('renameVillage', () => {
  it('changes the village name, trimmed', () => {
    const s = createFullVillage(1, 'Fenyves');
    expect(applyCommand(s, { type: 'renameVillage', name: '  Kisfalu ' })).toBeNull();
    expect(s.villageName).toBe('Kisfalu');
  });

  it('refuses an empty name and keeps the old one', () => {
    const s = createFullVillage(1, 'Fenyves');
    expect(applyCommand(s, { type: 'renameVillage', name: '   ' })).toMatch(/name/i);
    expect(s.villageName).toBe('Fenyves');
  });

  it('cuts a very long name to 30 letters', () => {
    const s = createFullVillage(1, 'Fenyves');
    applyCommand(s, { type: 'renameVillage', name: 'x'.repeat(50) });
    expect(s.villageName).toHaveLength(30);
  });
});

describe('a waiting spot and a change of job', () => {
  const waiting = (job: 'idle' | 'builder' = 'idle') => {
    const s = createFullVillage(1);
    for (const v of s.villagers) v.job = 'idle';
    const v = s.villagers.find((x) => x.age >= 20)!;
    v.job = job;
    v.stay = { x: 1, y: 1 };
    return { s, v };
  };

  it('is forgotten when the job board gives them work', () => {
    const { s, v } = waiting();
    for (const o of s.villagers) if (o !== v) o.job = 'farmer';
    expect(applyCommand(s, { type: 'changeJobCount', job: 'fisher', delta: 1 })).toBeNull();
    expect(v.job).toBe('fisher');
    expect(v.stay).toBeUndefined();
  });

  it('is forgotten when they come of age into a job', () => {
    for (const accept of [true, false]) {
      const { s, v } = waiting();
      s.decisions.push({ id: 99, villagerId: v.id, wish: 'fisher' } as (typeof s.decisions)[number]);
      expect(applyCommand(s, { type: 'resolveDecision', decisionId: 99, accept })).toBeNull();
      expect(v.job).not.toBe('idle');
      expect(v.stay).toBeUndefined();
    }
  });

  it('is kept by a builder released while waiting there', () => {
    const { s, v } = waiting('builder');
    expect(applyCommand(s, { type: 'changeJobCount', job: 'builder', delta: -1 })).toBeNull();
    expect(v.job).toBe('idle');
    expect(v.stay).toEqual({ x: 1, y: 1 });
  });
});
