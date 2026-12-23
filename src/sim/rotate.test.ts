import balance from './balance.json';
import { addBuilding, groundProblem, poseObb, spotKey } from './building';
import { applyCommand } from './commands';
import type { BuildingKind } from './map';
import { routeBetween } from './pathfinding';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type GameState } from './state';

const STEP = (balance.placement.rotationStep * Math.PI) / 180;

/** A finished building of the kind on open ground with room around it. */
function built(s: GameState, kind: BuildingKind, done = true) {
  for (let y = 4; y < s.map.height - 4; y++)
    for (let x = 4; x < s.map.width - 4; x++) {
      const pose = { x, y, rot: 0 };
      const roomy = [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => groundProblem(s, poseObb(kind, { x: x + dx, y: y + dy, rot: 0 })) === null));
      if (roomy) return addBuilding(s, kind, pose, { done });
    }
  throw new Error('no free spot');
}

const rotate = (s: GameState, buildingId: number, steps: number) => applyCommand(s, { type: 'rotateBuilding', buildingId, steps });

describe('turning a finished building', () => {
  it('turns it where it stands, for free, keeping who it is', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    const before = { ...b };
    const stock = { ...s.resources };
    expect(rotate(s, b.id, 1)).toBeNull();
    const after = s.buildings.find((o) => o.id === before.id)!;
    expect(after).toMatchObject({ id: before.id, x: before.x, y: before.y, done: true });
    expect(after.rot).toBeCloseTo(STEP, 2);
    expect(s.map.pads.find((p) => p.ownerId === before.id)!.rot).toBe(after.rot);
    expect(s.resources).toEqual(stock);
  });

  it('turns back the other way to exactly where it was', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    rotate(s, b.id, 1);
    expect(rotate(s, b.id, -1)).toBeNull();
    expect(b.rot).toBe(0);
  });

  it('is remembered by a save', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse');
    rotate(s, b.id, 2);
    expect(deserialize(serialize(s))!.buildings.find((o) => o.id === b.id)!.rot).toBe(b.rot);
  });

  it('is refused when the turned building would not fit, and nothing changes', () => {
    const s = createFullVillage(1);
    const field = built(s, 'field');
    // Another building just off one side: clear of the square field, but not of its turned corner.
    addBuilding(s, 'storehouse', { x: field.x + 2.1, y: field.y, rot: 0 }, { done: true });
    expect(rotate(s, field.id, 3)).toMatch(/open land/);
    expect(field.rot).toBe(0);
  });

  it('is refused for a house, which faces its street', () => {
    const s = createFullVillage(1);
    const house = s.buildings.find((b) => b.kind === 'house')!;
    const rot = house.rot;
    expect(rotate(s, house.id, 1)).toBe('A house faces the street, so it cannot be turned');
    expect(house.rot).toBe(rot);
  });

  it('is refused for a building site', () => {
    const s = createFullVillage(1);
    const b = built(s, 'storehouse', false);
    expect(rotate(s, b.id, 1)).toBe('Only a finished building can be turned');
  });

  it("works for the village's barn, which is the only one there can be", () => {
    const s = createInitialState(1);
    const hall = s.buildings.find((b) => b.kind === 'villageHall')!;
    const results = [1, -1].map((steps) => rotate(s, hall.id, steps));
    expect(results).toContain(null);
    expect(results.join()).not.toMatch(/only one/);
  });

  it('forgets the remembered walking routes and free room', () => {
    const s = createFullVillage(1);
    const b = built(s, 'field');
    const [from, to]: [[number, number], [number, number]] = [[b.x - 4, b.y], [b.x + 4, b.y]];
    const route = routeBetween(s, from, to);
    const key = spotKey(s);
    expect(rotate(s, b.id, 3)).toBeNull();
    expect(routeBetween(s, from, to)).not.toEqual(route);
    expect(spotKey(s)).not.toBe(key);
  });
});
