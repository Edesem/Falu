// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import balance from '../sim/balance.json';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged, type BuildingLook } from './buildings';

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };

describe('the goose pen', () => {
  const s = createInitialState(1, 'x');
  const g = buildingModelUnmerged(s, addBuilding(s, 'goosePen', { x: 30, y: 30, rot: 0 }, { done: true }), look);
  g.position.set(0, 0, 0);
  g.updateMatrixWorld(true);

  it('is a low wattle fence with a small hut and a trough, inside its footprint', () => {
    for (const name of ['wattle', 'hut', 'trough']) expect(g.getObjectByName(name), name).toBeTruthy();
    const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
    const [w, h] = balance.buildings.goosePen.size;
    expect(size.x).toBeLessThanOrEqual(w + 0.05);
    expect(size.z).toBeLessThanOrEqual(h + 0.05);
    expect(new THREE.Box3().setFromObject(g.getObjectByName('wattle')!).max.y).toBeLessThan(0.2);
  });
});
