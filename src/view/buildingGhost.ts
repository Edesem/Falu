import * as THREE from 'three';
import { calendarOf, type Season } from '../sim/calendar';
import { BUILDING_SPECS, DEFAULT_HOUSE, type Building, type BuildingKind, type HouseOptions } from '../sim/map';
import type { Obb } from '../sim/geom';
import { obbCorners } from '../sim/geom';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { markOverlay } from './aoLayer';
import type { SignLook } from './villageSign';
import { buildingModelUnmerged } from './buildings';
import { isShared } from './materials';

/** How solid the see-through building looks while placing: enough to read its shape, not enough to hide the ground. */
export const GHOST_OPACITY = 0.5;

/** Same key = same look, so the view builds a ghost once and moves it with the pointer. */
export function ghostKey(kind: BuildingKind, house: HouseOptions | undefined, season: Season, sign?: SignLook): string {
  const written = kind === 'villageSign' && sign ? `|${sign.tier}|${sign.name}` : '';
  return `${season}|${kind === 'house' ? `house|${JSON.stringify({ ...DEFAULT_HOUSE, ...house })}` : kind}${written}`;
}

/** A finished, empty building of this kind as a see-through model, made at the origin. Free it with `disposeGhost`. */
export function buildGhost(s: GameState, kind: BuildingKind, house?: HouseOptions): THREE.Group {
  const [w, h] = BUILDING_SPECS[kind].size;
  const b: Building = { id: -1, kind, x: 0, y: 0, rot: 0, w, h, required: 1, progress: 1, done: true, house: kind === 'house' ? { ...DEFAULT_HOUSE, ...house } : undefined };
  const model = buildingModelUnmerged(s, b, { season: calendarOf(s.day).season, inhabited: false, festive: false });
  model.userData = {}; // no building id: the pointer must never pick the ghost
  model.traverse((o) => {
    markOverlay(o);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Own copies, so the materials the real buildings share stay solid.
    const ghostly = (m: THREE.Material) => {
      const c = m.clone();
      c.transparent = true;
      c.opacity = Math.min(c.opacity, GHOST_OPACITY);
      c.depthWrite = false;
      // clone() leaves the shader tweak (rim light) behind.
      c.onBeforeCompile = m.onBeforeCompile;
      c.customProgramCacheKey = m.customProgramCacheKey;
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(ghostly) : ghostly(mesh.material);
  });
  return model;
}

/** Frees the material copies a ghost made, and any geometry that is its own; cached shared geometry and textures stay. */
export function disposeGhost(ghost: THREE.Object3D): void {
  ghost.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!isShared(mesh.geometry)) mesh.geometry.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.dispose();
  });
}

/** Where the ghost stands for a box: the ground at its centre (the lowest corner for a decoration), turned as three.js turns. */
export function ghostPose(s: GameState, kind: BuildingKind, box: Obb): { x: number; y: number; z: number; rotY: number } {
  const y = BUILDING_SPECS[kind].decoration
    ? Math.min(...obbCorners(box).map(([cx, cy]) => terrainHeight(s.map, cx, cy)), terrainHeight(s.map, box.x, box.y))
    : terrainHeight(s.map, box.x, box.y);
  return { x: box.x, y, z: box.y, rotY: -box.rot };
}
