import balance from './balance.json';
import { createInitialState } from './state';
import { advanceDay } from './tick';

const D = balance.daysPerSeason;

/** A finished, empty house on the second plot of a fresh village. */
function withEmptyHouse(day: number) {
  const s = createInitialState(1);
  s.buildings.push({ id: s.nextId++, kind: 'house', x: 14.5, y: 12.5, rot: 0, w: 1, h: 1, progress: 40, required: 40, done: true });
  s.day = day;
  return s;
}

describe('a family asks to settle as soon as a house stands empty', () => {
  it('on the next day, not only when a season begins', () => {
    const s = withEmptyHouse(3);
    advanceDay(s);
    expect(s.settlers).toBeDefined();
  });

  it('but not in winter', () => {
    const s = withEmptyHouse(3 * D + 2);
    advanceDay(s);
    expect(s.settlers).toBeUndefined();
  });
});
