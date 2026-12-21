import { addBuilding, moveProblem, placementProblem, removeDecoration } from './building';
import { applyCommand } from './commands';
import { distanceToPaths } from './paths';
import { deserialize, serialize } from './save';
import { entranceSignPose } from './sign';
import { createFullVillage, createInitialState, type GameState } from './state';

const signs = (s: GameState) => s.buildings.filter((b) => b.kind === 'villageSign');

/** The first open spot, well away from `from`, where a sign can stand. */
function freeSpot(s: GameState, from: { x: number; y: number }) {
  for (let d = 2; d < 20; d += 0.5)
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
      const pose = { x: Math.round(from.x + dx), y: Math.round(from.y + dy), rot: 0 };
      if (placementProblem(s, 'villageSign', pose) === null) return pose;
    }
  throw new Error('no free spot');
}

describe('the village sign', () => {
  it('starts beside the first end of the street, facing whoever walks in along it', () => {
    const pose = entranceSignPose({ id: 1, width: 1.1, points: [[10, 10], [14, 10]] });
    expect(pose.x).toBeLessThan(10);
    expect(Math.abs(pose.y - 10)).toBeGreaterThan(0.55);
    // The view turns a building by -rot: its local +z must point to world -x.
    expect(Math.sin(-pose.rot)).toBeCloseTo(-1);
  });

  it('stands beside the street in a new game, already built', () => {
    const s = createInitialState(1);
    expect(signs(s)).toHaveLength(1);
    const [sign] = signs(s);
    expect(sign.done).toBe(true);
    expect(distanceToPaths(s, sign.x, sign.y)).toBeLessThan(1.5);
  });

  it('starts on clear ground, also for an old save with something already on the usual spot', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createInitialState(seed);
      const [sign] = signs(s);
      expect(moveProblem(s, sign.id, sign)).toBeNull();
    }
    const s = createInitialState(1);
    const usual = entranceSignPose(s.map.paths[0]);
    s.buildings = s.buildings.filter((b) => b.kind !== 'villageSign');
    addBuilding(s, 'storehouse', { ...usual, rot: 0 }, { done: true });
    const old = JSON.parse(serialize(s));
    old.version = 8;
    const loaded = deserialize(JSON.stringify(old));
    const [sign] = signs(loaded);
    expect(moveProblem(loaded, sign.id, sign)).toBeNull();
  });

  it('can be placed more than once', () => {
    const s = createFullVillage();
    for (let i = 0; i < 2; i++) {
      const at = freeSpot(s, signs(s)[0]);
      expect(applyCommand(s, { type: 'placeBuilding', kind: 'villageSign', ...at })).toBeNull();
    }
    expect(signs(s)).toHaveLength(3);
  });

  it('moves to a new spot for free, staying built', () => {
    const s = createFullVillage();
    const [sign] = signs(s);
    const wood = s.resources.wood;
    const to = freeSpot(s, sign);
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: sign.id, ...to })).toBeNull();
    expect(signs(s)).toHaveLength(1);
    expect(signs(s)[0]).toMatchObject({ x: to.x, y: to.y, done: true });
    expect(s.resources.wood).toBe(wood);
  });

  it('may be set down again where it already stands', () => {
    const s = createFullVillage();
    const to = freeSpot(s, signs(s)[0]);
    const id = () => signs(s)[0].id;
    applyCommand(s, { type: 'moveBuilding', buildingId: id(), ...to });
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: id(), ...to })).toBeNull();
  });

  it('refuses a taken spot and stays where it was', () => {
    const s = createFullVillage();
    const [sign] = signs(s);
    const before = { x: sign.x, y: sign.y };
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: sign.id, x: house.x, y: house.y, rot: 0 })).not.toBeNull();
    expect(signs(s)[0]).toMatchObject(before);
    expect(s.buildings).toContain(sign);
  });

  it('does not move other buildings', () => {
    const s = createFullVillage();
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: house.id, x: 5, y: 5, rot: 0 })).toBe('That cannot be moved');
  });

  it('gives no wood back when the one the village started with is taken down', () => {
    const s = createInitialState(1);
    const wood = s.resources.wood;
    expect(removeDecoration(s, signs(s)[0].id)).toBeNull();
    expect(signs(s)).toHaveLength(0);
    expect(s.resources.wood).toBe(wood);
  });

  it('is given to a village saved before signs could be moved, once', () => {
    const s = createInitialState(1);
    s.buildings = s.buildings.filter((b) => b.kind !== 'villageSign');
    const old = JSON.parse(serialize(s));
    old.version = 8;
    expect(signs(deserialize(JSON.stringify(old)))).toHaveLength(1);
    // A player who took theirs down does not get it back.
    expect(signs(deserialize(serialize(s)))).toHaveLength(0);
  });
});
