import * as THREE from 'three';
import { watersNear } from '../sim/channel';
import { standHeight } from '../sim/crossings';
import type { GameMap } from '../sim/map';
import { crossingsOf } from '../sim/pathfinding';
import { terrainHeight } from '../sim/terrain';
import { freeze, refreeze } from './staticMatrix';

/** Mesh vertices per world unit along each side. */
const STEPS = 2;

/** The playable ground: the map's rolling land, wearing the ground material (see `groundMaterial.ts`). */
export function buildGroundMesh(map: GameMap, material: THREE.Material): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(map.width, map.height, map.width * STEPS, map.height * STEPS);
  geo.rotateX(-Math.PI / 2);
  geo.translate(map.width / 2, 0, map.height / 2);
  const ground = new THREE.Mesh(geo, material);
  ground.receiveShadow = true;
  ground.castShadow = true;
  ground.name = 'ground';
  updateGroundHeights(ground, map);
  return freeze(ground);
}

/** Lifts the ground's vertices to the map's heights again, after builders levelled a site. */
export function updateGroundHeights(ground: THREE.Mesh, map: GameMap): void {
  const pos = ground.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(map, pos.getX(i), pos.getZ(i)));
  pos.needsUpdate = true;
  ground.geometry.computeVertexNormals();
  ground.geometry.computeBoundingBox();
  ground.geometry.computeBoundingSphere();
}

/** The exact world point (x east, y south) where a ray meets the ground, or null off the map. */
export function groundPointAt(raycaster: THREE.Raycaster, ground: THREE.Mesh, map: GameMap): [number, number] | null {
  const hit = raycaster.intersectObject(ground, false)[0];
  if (!hit) return null;
  const { x, z: y } = hit.point;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return null;
  return [x, y];
}

/** How far round a tree's foot the land is checked, in world units: roughly the flare of its trunk. */
export const TRUNK_FOOT = 0.2;

/**
 * The lowest land under a trunk's foot: the centre and a ring of `radius` round it. On a slope the uphill side is
 * higher than the centre and the downhill side lower, so a trunk set at the centre height hangs in the air on the
 * downhill side; set at this height, it touches the ground all round.
 */
export function footingHeight(map: GameMap, x: number, z: number, radius = TRUNK_FOOT): number {
  let low = terrainHeight(map, x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    low = Math.min(low, terrainHeight(map, x + Math.cos(a) * radius, z + Math.sin(a) * radius));
  }
  return low;
}

/** How near the water the stones of a ford can lie: further off there is only the ground to stand on. */
const DECK_REACH = 1.2;

/** Stands an object on the land under its x and z (or on the bridge or ford there), `lift` above it. A frozen object's matrices follow. */
export function seat(map: GameMap, obj: THREE.Object3D, lift = 0): void {
  const { x, z } = obj.position;
  // Looked up for everyone, every frame: the fords only matter beside a stream.
  const byFord = !!map.streams?.length && map.paths.length > 0 && watersNear(map, x, z, DECK_REACH).some((w) => w.on);
  // A bridge can be built out well past the water.
  const over = byFord || map.bridges?.some((d) => Math.hypot(x - d.x, z - d.y) < d.w / 2 + d.h);
  obj.position.y = (over ? standHeight(map, crossingsOf(map), x, z) : terrainHeight(map, x, z)) + lift;
  refreeze(obj);
}
