import balance from './balance.json';
import { WORK_DAY } from './orders';
import { RESOURCES } from './state';

describe('tunables live in balance.json', () => {
  it('reads the working day from balance', () => {
    expect(WORK_DAY).toBe(balance.orders.workDay);
    expect(WORK_DAY).toEqual({ atWork: 0.08, leaveWork: 0.79 });
  });
  it('has the step, notify, long-press and fog values', () => {
    expect(balance.orders.stepSeconds).toBe(1);
    expect(balance.orders.notifyMs).toBe(150);
    expect(balance.orders.longPressMs).toBe(450);
    expect(balance.fog.waterClayRadius).toBe(balance.fog.startRadius * 2);
  });
});

describe('workshop recipes are sound', () => {
  const goods = [...RESOURCES, ...Object.keys(balance.products)] as string[];
  // Zero or negative amounts would divide the day's batches into NaN stocks (`planWorkshops`).
  it.each(Object.entries(balance.workshops))('%s names a job and real goods, with amounts above zero', (job, recipe) => {
    const r = recipe as { inputs: Record<string, number>; outputs: Record<string, number>; regionBonus?: Record<string, number> };
    expect(Object.keys(balance.jobs)).toContain(job);
    expect(Object.keys(r.outputs).length).toBeGreaterThan(0);
    for (const [id, n] of [...Object.entries(r.inputs), ...Object.entries(r.outputs)]) {
      expect(goods).toContain(id);
      expect(n).toBeGreaterThan(0);
    }
    for (const k of Object.values(r.regionBonus ?? {})) expect(k).toBeGreaterThan(0);
  });
});
