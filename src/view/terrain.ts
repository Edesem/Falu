import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import { terrainHeight } from '../sim/terrain';

/** Mesh vertices per map tile along each side. */
const STEPS = 2;

/** The playable ground: the painted map texture laid over the map's rolling land. */
export function buildGroundMesh(map: GameMap, texture: THREE.Texture): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(map.width, map.height, map.width * STEPS, map.height * STEPS);
  geo.rotateX(-Math.PI / 2);
  geo.translate(map.width / 2, 0, map.height / 2);
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }));
  ground.receiveShadow = true;
  ground.name = 'ground';
  updateGroundHeights(ground, map);
  return ground;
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

/** The map tile a ray meets the ground at, or null off the map. */
export function groundTileAt(raycaster: THREE.Raycaster, ground: THREE.Mesh, map: GameMap): [number, number] | null {
  const hit = raycaster.intersectObject(ground, false)[0];
  if (!hit) return null;
  const x = Math.floor(hit.point.x);
  const y = Math.floor(hit.point.z);
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null;
  return [x, y];
}

/** The exact world point (x east, y south) where a ray meets the ground, or null off the map. */
export function groundPointAt(raycaster: THREE.Raycaster, ground: THREE.Mesh, map: GameMap): [number, number] | null {
  const hit = raycaster.intersectObject(ground, false)[0];
  if (!hit) return null;
  const { x, z: y } = hit.point;
  if (x < 0 || y < 0 || x > map.width || y > map.height) return null;
  return [x, y];
}

/** Stands an object on the land under its x and z, `lift` above it. */
export function seat(map: GameMap, obj: THREE.Object3D, lift = 0): void {
  obj.position.y = terrainHeight(map, obj.position.x, obj.position.z) + lift;
}
