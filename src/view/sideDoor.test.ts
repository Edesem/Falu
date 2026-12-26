// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { houseDoor } from '../sim/doors';
import { createInitialState } from '../sim/state';
import { partBox } from './house/parts';
import { buildingModelUnmerged, type BuildingLook } from './buildings';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false };

describe('the door villagers walk into', () => {
  it.each(['small', 'large'] as const)('is the one drawn on the side of a %s house', (size) => {
    for (let seed = 1; seed <= 5; seed++) {
      const s = createInitialState(seed, 'x');
      const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true, house: { size, roof: 'thatch', porch: false, shutters: '#3b6ea5' } });
      const g = buildingModelUnmerged(s, b, look);
      g.position.set(b.x, 0, b.y);
      g.rotation.y = -b.rot;
      g.updateMatrixWorld(true);
      const door = partBox(g, 'door').getCenter(new THREE.Vector3()).applyMatrix4(g.matrixWorld);
      const [x, y] = houseDoor(b);
      expect(Math.hypot(door.x - x, door.z - y)).toBeLessThan(0.09); // the door is 0.16 wide
    }
  });
});
