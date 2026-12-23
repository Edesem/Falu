import { describe, expect, it } from 'vitest';
import { createInitialState } from '../sim/state';
import { startGoal } from '../sim/goals';
import { addBuilding } from '../sim/building';
import { goalFocus } from './goalFocus';

function withGoal(id: string) {
  const s = createInitialState(3);
  s.goals.active = [];
  return { s, g: startGoal(s, id) };
}

describe('goalFocus', () => {
  it('points a house goal at a free plot', () => {
    const { s, g } = withGoal('raiseHouse');
    const free = s.plots.find((p) => !s.buildings.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 0.5));
    expect(free).toBeDefined();
    const at = goalFocus(s, g);
    expect(at?.type).toBe('map');
    expect(s.plots.some((p) => at?.type === 'map' && p.x === at.x && p.y === at.y)).toBe(true);
  });

  it('opens the Homes tab for a house goal when no plot is free', () => {
    const { s, g } = withGoal('raiseHouse');
    for (const p of s.plots) s.buildings.push({ id: 200 + p.id, kind: 'house', x: p.x, y: p.y, rot: p.rot, done: true } as never);
    expect(goalFocus(s, g)).toEqual({ type: 'build', category: 'homes' });
  });

  it('opens the Build tab of a building that does not stand yet', () => {
    const { s, g } = withGoal('buildStorehouse');
    s.buildings = s.buildings.filter((b) => b.kind !== 'storehouse');
    expect(goalFocus(s, g)).toEqual({ type: 'build', category: 'village' });
  });

  it('points a goal about a building at one that stands', () => {
    const { s, g } = withGoal('buildWoodcutterHut');
    const hut = addBuilding(s, 'woodcutterHut', { x: 20, y: 20, rot: 0 }, { done: true });
    expect(hut).toBeTruthy();
    const b = s.buildings.find((x) => x.kind === 'woodcutterHut')!;
    expect(goalFocus(s, g)).toEqual({ type: 'map', x: b.x, y: b.y });
  });

  it('points a festival goal at the green', () => {
    const { s, g } = withGoal('festivalScore');
    expect(goalFocus(s, g)).toBeNull();
    s.buildings.push({ id: 99, kind: 'green', x: 11, y: 12, rot: 0, w: 4, h: 4, done: true } as never);
    expect(goalFocus(s, g)).toEqual({ type: 'map', x: 11, y: 12 });
  });

  it('has no target for a stockpile goal', () => {
    const { s, g } = withGoal('storeWood');
    expect(goalFocus(s, g)).toBeNull();
  });
});
