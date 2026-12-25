/** Draws the found neighbouring villages (see `neighbourScene.ts`) in one group. */
import * as THREE from 'three';
import { buildingObb } from '../sim/building';
import { aabbOfObb, type Aabb } from '../sim/geom';
import type { Season } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { buildingKey, buildingModel, decorationGround, type BuildingLook } from './buildings';
import { disposeInstances } from './disposeInstances';
import { box, mat } from './materials';
import { neighbourBuildings, type ScenePiece } from './neighbourScene';
import { refreeze } from './staticMatrix';

export class NeighbourScenes {
  readonly group = new THREE.Group();
  /** Where the smoke rises from. */
  chimneys: THREE.Vector3[] = [];
  private key = '';

  /** Brings the scene up to date. Returns the ground each building takes, when it was redrawn. */
  update(s: GameState, season: Season): Aabb[] {
    const pieces = neighbourBuildings(s);
    const looks = pieces.map((p): BuildingLook => ({ ...p.look, season }));
    const key = pieces.map((p, i) => `${p.building.id}:${p.building.x},${p.building.y},${decorationGround(s.map, buildingObb(p.building)).high}|${buildingKey(p.building, looks[i])}`).join(';');
    if (key === this.key) return [];
    this.key = key;
    for (const child of this.group.children) disposeInstances(child);
    this.group.clear();
    this.chimneys = [];
    pieces.forEach((p, i) => this.group.add(this.draw(s, p, looks[i])));
    return pieces.map((p) => aabbOfObb(buildingObb(p.building)));
  }

  /** One building, standing on the highest ground under it with a stone footing down to the lowest. */
  private draw(s: GameState, { building }: ScenePiece, look: BuildingLook): THREE.Group {
    const model = buildingModel(s, building, look);
    delete model.userData.buildingId;
    const { low, high } = decorationGround(s.map, buildingObb(building));
    const g = new THREE.Group();
    g.position.copy(model.position).setY(high);
    g.rotation.copy(model.rotation);
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    refreeze(model);
    g.add(model);
    const drop = high - low;
    if (drop > 0.02) {
      const footing = new THREE.Mesh(box(building.w, drop, building.h), mat('#8d857a', { map: 'stone' }));
      footing.position.y = -drop / 2;
      g.add(footing);
    }
    const smoke = model.userData.smoke as THREE.Vector3 | undefined;
    if (smoke) {
      g.updateMatrixWorld(true);
      this.chimneys.push(model.localToWorld(smoke.clone()));
    }
    return g;
  }
}
