import { createOpenFullVillage, createOpenInitialState, openMap } from './openMap';
import { createInitialState } from '../state';

describe('test villages with the fog lifted', () => {
  it('a new game with the whole map explored, from the same seed and name', () => {
    const s = createOpenInitialState(3, 'Test');
    expect(s.explored.every((c) => c === 1)).toBe(true);
    expect(s.villagers).toEqual(createInitialState(3, 'Test').villagers);
  });

  it('a full village with the whole map explored', () => {
    const s = createOpenFullVillage(1);
    expect(s.explored.every((c) => c === 1)).toBe(true);
    expect(s.buildings.length).toBeGreaterThan(0);
  });

  it('openMap lifts the fog of a state it is given', () => {
    const s = createInitialState(1);
    expect(openMap(s).explored.every((c) => c === 1)).toBe(true);
  });
});
