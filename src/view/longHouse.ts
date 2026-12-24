import * as THREE from 'three';
import type { HouseOptions } from '../sim/map';
import type { HouseStyle } from './houseStyles';
import { markShared, part } from './materials';

/**
 * The Blender-made long house (public/models/longhouse.glb, built by tools/blender/longhouse.py).
 * Houses with a porch and a thatched roof are drawn from it; every other house is still built in code (buildings.ts).
 * The file is read once, after the first frame, and the view redraws the houses when it arrives.
 */

export type WindowFace = 'front' | 'right' | 'left' | 'back';

export interface LongHouseModel {
  /** One geometry per material name (plaster, plinth, thatch, darkwood, wood, glass, shutters, stone), in house coordinates. */
  parts: { name: string; geometry: THREE.BufferGeometry }[];
  /** Where chimney smoke rises. */
  smoke: THREE.Vector3;
  /** How high the walls go, for the builders' scaffold. */
  wallH: number;
  /** A spot just outside each window's centre, and the wall it is in. */
  windows: { face: WindowFace; position: THREE.Vector3 }[];
}

/** The model's walls, in the units of the file (the same as the game's). The street gable faces -z, like the plain house. */
export const LONG_HOUSE = { hw: 0.23, length: 0.8, shiftZ: 0.03 };

/** A house with a porch and a thatched roof is a long house: the porch and the thatch are part of the model. */
export function usesLongHouse(opts: HouseOptions | undefined, style: Pick<HouseStyle, 'longHouse'> = {}): boolean {
  return !!opts && opts.porch && opts.roof === 'thatch' && style.longHouse !== false;
}

/** How bright the thatch is, 0 to 1, from the house's roof tint (0.85 to 1.1 in houseVariety): the whole range, so no two shades of roof merge. */
export function thatchShade(roofTint: number): number {
  return Math.min(1, roofTint / 1.1);
}

/**
 * A large house is the same model, a little wider and run back along its plot: everything behind `STRETCH_FROM` moves
 * back by `LARGE_HOUSE_EXTRA`, so the walls and the roof grow longer while the porch, the door and the street gable
 * keep their shape. (Worked out with `HOUSE_SCALE`: it leaves the house about 0.3 short of the plot's back fence.)
 */
export const LARGE_HOUSE_EXTRA = 0.91;
/** Behind the yard door (it ends at 0.38) and before the end of the walls (0.4), so no door or window is pulled long. */
const STRETCH_FROM = 0.385;
/** The thatch is cut further forward, behind the chimney and before its back hip begins, so only the ridge grows longer. */
const THATCH_STRETCH_FROM = 0.08;
/** Above this there is only the roof (the ridge's poles), which is cut where the thatch is, whatever it is made of. */
const ROOF_ONLY_ABOVE = 0.6;

export function longHouseScale(large: boolean): THREE.Vector3 {
  return large ? new THREE.Vector3(1.1, 1, 1) : new THREE.Vector3(1, 1, 1);
}

/** A point of the model (a window, the smoke spot) where it ends up inside the house group. */
export function longHouseSpot(p: THREE.Vector3, large: boolean): THREE.Vector3 {
  const q = p.clone().multiply(longHouseScale(large));
  if (large && q.z > STRETCH_FROM) q.z += LARGE_HOUSE_EXTRA;
  return q.add(new THREE.Vector3(0, 0, LONG_HOUSE.shiftZ));
}

const stretchedGeometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** The part's geometry with its back end pulled out (one copy per part, shared by every large house). */
function stretched(g: THREE.BufferGeometry, from: number): THREE.BufferGeometry {
  let out = stretchedGeometry.get(g);
  if (!out) {
    out = markShared(g.clone());
    const at = out.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) if (at.getZ(i) > (at.getY(i) > ROOF_ONLY_ABOVE ? THATCH_STRETCH_FROM : from)) at.setZ(i, at.getZ(i) + LARGE_HOUSE_EXTRA);
    at.needsUpdate = true;
    out.computeBoundingBox();
    out.computeBoundingSphere();
    stretchedGeometry.set(g, out);
  }
  return out;
}

/** Reads the loaded file: its meshes by material name, the smoke spot and the window markers. */
export function parseLongHouse(root: THREE.Object3D): LongHouseModel {
  root.updateMatrixWorld(true);
  const parts: LongHouseModel['parts'] = [];
  const windows: LongHouseModel['windows'] = [];
  let smoke: THREE.Vector3 | undefined;
  let wallH: number | undefined;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const name = [mesh.material].flat()[0].name;
      // The geometry is shared by every long house on the map, so the view's disposal must leave it alone.
      parts.push({ name, geometry: markShared(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)) });
    } else if (o.name === 'smoke') {
      smoke = o.getWorldPosition(new THREE.Vector3());
    } else if (o.name === 'wall_top') {
      wallH = o.getWorldPosition(new THREE.Vector3()).y;
    } else if (o.name.startsWith('window_')) {
      windows.push({ face: o.name.split('_')[1] as WindowFace, position: o.getWorldPosition(new THREE.Vector3()) });
    }
  });
  if (!smoke) throw new Error('The long house file has no smoke marker.');
  if (wallH === undefined) throw new Error('The long house file has no wall_top marker.');
  return { parts, smoke, wallH, windows };
}

let model: LongHouseModel | undefined;

/** The model, once it has loaded. */
export const longHouseModel = (): LongHouseModel | undefined => model;

export function setLongHouseModel(m: LongHouseModel | undefined): void {
  model = m;
}

let loading: Promise<LongHouseModel> | undefined;

/** Fetches and reads the file (once per page). The loader is a separate chunk, so it is not paid for until a house wants the model. */
export function loadLongHouse(): Promise<LongHouseModel> {
  if (!loading) {
    const attempt = import('three/examples/jsm/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => parseLongHouse((await new GLTFLoader().loadAsync('models/longhouse.glb')).scene));
    loading = attempt;
    // A failed load is not kept: the next call (a new game in the same page) tries again.
    attempt.catch(() => {
      if (loading === attempt) loading = undefined;
    });
  }
  return loading;
}

/**
 * Keeps the model once it loads and redraws the houses; plain houses stay if it fails. Returns a function the view
 * calls when it closes, after which a late load changes nothing.
 */
export function startLongHouse(load: Promise<LongHouseModel>, refresh: () => void): () => void {
  let closed = false;
  load.then(
    (m) => {
      if (closed) return;
      setLongHouseModel(m);
      refresh();
    },
    (err) => console.warn('The long house model did not load; drawing the plain houses.', err),
  );
  return () => {
    closed = true;
  };
}

/** Adds the model's parts to `parent`, drawn with `style` (a material per part name; the plain wood stands in for a name it lacks). */
export function addLongHouse(parent: THREE.Object3D, m: LongHouseModel, style: Record<string, THREE.Material>, large: boolean): THREE.Group {
  const holder = new THREE.Group();
  holder.scale.copy(longHouseScale(large));
  holder.position.z = LONG_HOUSE.shiftZ;
  parent.add(holder);
  for (const p of m.parts) part(holder, large ? stretched(p.geometry, p.name === 'thatch' ? THATCH_STRETCH_FROM : STRETCH_FROM) : p.geometry, style[p.name] ?? style.darkwood);
  return holder;
}
