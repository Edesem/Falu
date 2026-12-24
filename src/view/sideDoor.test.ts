// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { houseDoor, PORCH_SETBACK } from '../sim/doors';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged, type BuildingLook } from './buildings';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false };

describe('the door villagers walk into', () => {
  it.each(['small', 'large'] as const)('stays on the wall of a %s thatched house with a porch, which stands further back', (size) => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true, house: { size, roof: 'thatch', porch: true, shutters: '#3b6ea5' } });
    // Without the model (not loaded yet) the house is built in code, at the same distance from the street.
    const g = buildingModelUnmerged(s, b, look);
    g.updateMatrixWorld(true);
    const front = new THREE.Box3().setFromObject(g.getObjectByName('wall')!, true).min.z - g.position.z;
    expect(front).toBeCloseTo(-0.4 + PORCH_SETBACK, 3);
    expect(houseDoor(b)[1] - b.y).toBeGreaterThan(front + PORCH_SETBACK);
  });

  it.each(['small', 'large'] as const)('is the one drawn on the side of a %s house', (size) => {
    for (let seed = 1; seed <= 5; seed++) {
      const s = createInitialState(seed, 'x');
      const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true, house: { size, roof: 'thatch', porch: false, shutters: '#3b6ea5' } });
      const g = buildingModelUnmerged(s, b, look);
      g.position.set(b.x, 0, b.y);
      g.rotation.y = -b.rot;
      g.updateMatrixWorld(true);
      const door = new THREE.Box3().setFromObject(g.getObjectByName('door')!, true).getCenter(new THREE.Vector3());
      const [x, y] = houseDoor(b);
      expect(Math.hypot(door.x - x, door.z - y)).toBeLessThan(0.09); // the door is 0.16 wide
    }
  });
});
