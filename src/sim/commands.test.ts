import { applyCommand } from './commands';
import { createInitialState } from './state';
import { dailyProduction } from './jobs';

describe('job board', () => {
  it('+ moves an idle working-age villager into the job, preferring their family trade', () => {
    const s = createInitialState();
    for (const v of s.villagers) v.job = 'idle';
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    const workers = s.villagers.filter((v) => v.job === 'woodcutter');
    expect(workers).toHaveLength(1);
    expect(['Ion', 'Gheorghe']).toContain(workers[0].name);
    expect(workers[0].name).toBe('Ion'); // adult before elder
  });

  it('+ never assigns a child under 10', () => {
    const s = createInitialState();
    for (const v of s.villagers) v.job = v.age < 10 ? 'idle' : 'farmer';
    applyCommand(s, { type: 'changeJobCount', job: 'fisher', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'fisher')).toHaveLength(0);
  });

  it('− sends one worker back to idle, preferring someone outside their family trade', () => {
    const s = createInitialState();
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
    const s = createInitialState();
    const before = dailyProduction(s).wood ?? 0;
    applyCommand(s, { type: 'changeJobCount', job: 'woodcutter', delta: 1 });
    expect(dailyProduction(s).wood ?? 0).toBeGreaterThan(before);
  });

  it('setJob sets one villager’s job directly', () => {
    const s = createInitialState();
    const maria = s.villagers.find((v) => v.name === 'Maria')!;
    applyCommand(s, { type: 'setJob', villagerId: maria.id, job: 'reedCutter' });
    expect(maria.job).toBe('reedCutter');
  });

  it('setJob refuses to put a young child to work', () => {
    const s = createInitialState();
    const zsofia = s.villagers.find((v) => v.name === 'Zsófia')!;
    applyCommand(s, { type: 'setJob', villagerId: zsofia.id, job: 'farmer' });
    expect(zsofia.job).toBe('idle');
  });
});
