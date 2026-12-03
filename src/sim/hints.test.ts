import { hints } from './hints';
import { addBuilding } from './building';
import { createInitialState } from './state';

describe('hints', () => {
  it('in the first season, says when winter comes and how much wood it needs', () => {
    const s = createInitialState();
    s.day = 10;
    expect(hints(s)).toContain('Winter is coming in 80 days. You’ll need about 240 wood to stay warm.');
  });

  it('explains the job board on the first days', () => {
    expect(hints(createInitialState()).some((h) => h.includes('job board'))).toBe(true);
  });

  it('points to the reed bed and clay pit until they exist', () => {
    const s = createInitialState();
    expect(hints(s).some((h) => h.includes('reed bed'))).toBe(true);
    addBuilding(s, 'reedBed', 24, 4, { done: true });
    addBuilding(s, 'clayPit', 29, 19, { done: true });
    expect(hints(s).some((h) => h.includes('reed bed'))).toBe(false);
  });

  it('shows at most four hints, and none after the first year', () => {
    const s = createInitialState();
    expect(hints(s).length).toBeLessThanOrEqual(4);
    s.day = 130;
    expect(hints(s)).toEqual([]);
  });
});
