import * as THREE from 'three';
import { calendarOf, type Season } from '../sim/calendar';
import { BUILDING_SPECS, DEFAULT_HOUSE, type Building, type BuildingKind, type HouseOptions } from '../sim/map';
import { plotWidthAt } from '../sim/building';
import { localToWorld, type Obb } from '../sim/geom';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { markOverlay } from './aoLayer';
import type { SignLook } from './villageSign';
import { buildingModelUnmerged, decorationGround, towerKey } from './buildings';
import { villageStitchers } from './embroideredGoods';
import { houseHome } from './houseStyles';
import { isShared, markShared } from './materials';

/** How solid the see-through building looks while placing: enough to read its shape, not enough to hide the ground. */
export const GHOST_OPACITY = 0.5;

/** The preview is drawn after the water (order 0), which is one see-through sheet and would hide what lies over it. */
export const GHOST_ORDER = 1;

/** Same key = same look, so the view builds a ghost once and moves it with the pointer. */
export function ghostKey(kind: BuildingKind, house: HouseOptions | undefined, season: Season, sign?: SignLook, tower?: Building['tower'], stitchers?: string, saxon?: boolean): string {
  const written = kind === 'villageSign' && sign ? `|${sign.tier}|${sign.name}` : '';
  return `${season}|${kind === 'house' ? `house|${JSON.stringify({ ...DEFAULT_HOUSE, ...house })}` : kind}${written}${tower ? `|${towerKey(tower)}` : ''}${kind === 'embroideryWorkshop' && stitchers ? `|${stitchers}` : ''}${kind === 'house' && saxon ? '|saxon' : ''}`;
}

const ghostly = new WeakMap<THREE.Material, THREE.Material>();

/**
 * The see-through twin of a material, so the ones the real buildings share stay solid. Kept as long as its original:
 * a disposed material takes its shader with it, and building that again freezes the page.
 */
function ghostMaterial(m: THREE.Material): THREE.Material {
  let c = ghostly.get(m);
  if (!c) {
    c = m.clone();
    c.transparent = true;
    c.opacity = Math.min(c.opacity, GHOST_OPACITY);
    c.depthWrite = false;
    // Without depth the order of front and back faces shows little, and two passes make three re-check the shader every frame.
    c.forceSinglePass = true;
    // clone() leaves the shader tweak (rim light) behind.
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    if (isShared(m)) markShared(c);
    ghostly.set(m, c);
  }
  // Lit windows brighten and dim through the day.
  if (m instanceof THREE.MeshStandardMaterial) (c as THREE.MeshStandardMaterial).emissiveIntensity = m.emissiveIntensity;
  return c;
}

/** A finished, empty building of this kind (with the tower and size of the one being moved) as a see-through model, made at the origin. A house is laid out by where it will stand: `at`. Free it with `disposeGhost`. */
export function buildGhost(s: GameState, kind: BuildingKind, house?: HouseOptions, tower?: Building['tower'], [w, h]: readonly [number, number] = BUILDING_SPECS[kind].size, at?: { x: number; y: number }): THREE.Group {
  const b: Building = { id: -1, kind, x: at?.x ?? 0, y: at?.y ?? 0, rot: 0, w, h, required: 1, progress: 1, done: true, house: kind === 'house' ? { ...DEFAULT_HOUSE, ...house } : undefined, plotWidth: at && plotWidthAt(s, at), tower };
  const model = buildingModelUnmerged(s, b, { season: calendarOf(s.day).season, inhabited: false, festive: false, home: houseHome(s, b), stitchers: kind === 'embroideryWorkshop' ? villageStitchers(s) : undefined });
  model.position.set(0, 0, 0);
  model.userData = {}; // no building id: the pointer must never pick the ghost
  model.traverse((o) => {
    markOverlay(o);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.renderOrder = GHOST_ORDER;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(ghostMaterial) : ghostMaterial(mesh.material);
  });
  return model;
}

/** Frees any geometry or material that is the ghost's own; the cached, shared ones stay. */
export function disposeGhost(ghost: THREE.Object3D): void {
  ghost.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!isShared(mesh.geometry)) mesh.geometry.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (!isShared(m)) m.dispose();
  });
}

/** The length bridges' ghosts are made at, in steps of this, and stretched from there: a river's width changes all along it. */
const BRIDGE_STEP = 0.5;

/** The size to build the ghost of a box at, and how far to stretch it along its width to fill the box. */
export function ghostSize(kind: BuildingKind, box: Obb): { size: [number, number]; stretch: number } {
  if (kind !== 'bridge') return { size: [box.w, box.h], stretch: 1 };
  const w = Math.max(1, Math.round(box.w / BRIDGE_STEP)) * BRIDGE_STEP;
  return { size: [w, box.h], stretch: box.w / w };
}

/** Where the ghost stands for a box: the ground at its centre (the highest under it for a decoration, the banks for a bridge), turned as three.js turns. */
export function ghostPose(s: GameState, kind: BuildingKind, box: Obb): { x: number; y: number; z: number; rotY: number } {
  // A bridge lies from bank to bank: the ground under its middle is the river bed.
  const bank = (side: number) => terrainHeight(s.map, ...localToWorld(box, (side * box.w) / 2, 0));
  const y = kind === 'bridge' ? (bank(-1) + bank(1)) / 2 : BUILDING_SPECS[kind].decoration ? decorationGround(s.map, box).high : terrainHeight(s.map, box.x, box.y);
  return { x: box.x, y, z: box.y, rotY: -box.rot };
}
