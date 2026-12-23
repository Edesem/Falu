import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { WORK_DAY } from '../sim/orders';
import { createFullVillage, createInitialState, type Task, type Villager } from '../sim/state';
import { activityOf, festivalActivity, workOf } from './activity';

const NOON = (WORK_DAY.atWork + WORK_DAY.leaveWork) / 2;
const NIGHT = 0.99;
const vil = (over: Partial<Villager>): Villager => ({ id: 1, familyId: 1, name: 'János', age: 30, job: 'farmer', skills: {}, ...over });
const gather = (kind: string, leg: string) => ({ type: 'gather', nodeId: 1, kind, x: 0, y: 0, leg, legT: 0 }) as unknown as Task;

describe('what a villager is seen doing', () => {
  const s = createFullVillage(1);

  it('works by day and puts the tools down in the evening', () => {
    expect(activityOf(s, vil({ job: 'farmer' }), NOON)).toBe('hoe');
    expect(activityOf(s, vil({ job: 'farmer' }), NIGHT)).toBe('rest');
  });

  it('someone sent to gather uses the right movement, and only while at the tree, stone, bush or sheep', () => {
    const at = (kind: string, leg = 'work') => activityOf(s, vil({ job: 'idle', task: gather(kind, leg) }), NOON);
    expect(at('tree')).toBe('chop');
    expect(at('outcrop')).toBe('chop');
    expect(at('bush')).toBe('pick');
    expect(at('sheep')).toBe('tend');
    expect(at('tree', 'back')).toBe('rest');
  });

  it('works from first light: nobody stands at their work waiting for an hour to strike', () => {
    expect(activityOf(s, vil({ job: 'fisher' }), 0.02)).toBe('fish');
    expect(activityOf(s, vil({ job: 'idle', task: gather('tree', 'work') }), 0.02)).toBe('chop');
  });

  it('is at rest at the very start of the day, before anyone has taken a step', () => {
    expect(activityOf(s, vil({ job: 'farmer' }), 0)).toBe('rest');
  });

  it('builders hammer only when there is something to build', () => {
    const t = createInitialState(1, 'x');
    for (const b of t.buildings) b.done = true;
    expect(activityOf(t, vil({ job: 'builder' }), NOON)).toBe('rest');
    addBuilding(t, 'house', { x: 30, y: 30, rot: 0 }, { done: false });
    expect(activityOf(t, vil({ job: 'builder' }), NOON)).toBe('hammer');
    // An open site is worked from first light.
    expect(activityOf(t, vil({ job: 'builder' }), WORK_DAY.atWork / 2)).toBe('hammer');
  });

  it('field hands rest in winter, when the field gives no work', () => {
    const t = createFullVillage(1);
    t.day += balance.daysPerSeason * 2;
    const seen = [0, 1, 2, 3].map((k) => activityOf({ ...t, day: t.day + k * balance.daysPerSeason }, vil({ job: 'farmer' }), NOON));
    expect(seen).toContain('rest');
    expect(seen).toContain('hoe');
  });

  it('musicians play for the dancers at a festival', () => {
    expect(festivalActivity(vil({ job: 'musician' }))).toBe('fiddle');
    expect(festivalActivity(vil({ job: 'farmer' }))).toBe('dance');
  });

  it('gives someone sent to a tree or a building site the tool for it, whatever their job', () => {
    expect(workOf(vil({ job: 'idle', task: gather('tree', 'out') }))).toBe('woodcutter');
    expect(workOf(vil({ job: 'idle', task: gather('stone', 'out') }))).toBe('miner');
    expect(workOf(vil({ job: 'farmer', task: { type: 'build', buildingId: 1 } as Task }))).toBe('builder');
    expect(workOf(vil({ job: 'fisher' }))).toBe('fisher');
  });
});
