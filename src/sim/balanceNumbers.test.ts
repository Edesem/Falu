import balance from './balance.json';
import { WORK_DAY } from './orders';

describe('tunables live in balance.json', () => {
  it('reads the working day from balance', () => {
    expect(WORK_DAY).toBe(balance.orders.workDay);
    expect(WORK_DAY).toEqual({ atWork: 0.05, leaveWork: 0.79, home: 0.85 });
  });
  it('has the step, notify, long-press and fog values', () => {
    expect(balance.orders.stepSeconds).toBe(1);
    expect(balance.orders.notifyMs).toBe(150);
    expect(balance.orders.longPressMs).toBe(450);
    expect(balance.fog.waterClayRadius).toBe(balance.fog.startRadius * 2);
  });
});
