import * as THREE from 'three';
import { markShared, part } from './materials';

/**
 * The village's barn as it grows: one Blender model per tier in public/models/villagehall.glb (built by
 * tools/blender/villagehall.py). The file is read once, after the first frame; until then, or if it cannot be read,
 * the building is drawn in code (`buildings.ts`).
 */

/** For each tier, one geometry per material name, in the building's own coordinates (the street side faces -z). */
export type HallModel = { name: string; geometry: THREE.BufferGeometry }[][];

/** How high each tier's street door is, in world units (`DOOR_H` in the Blender script). */
export const HALL_DOORS = [0.62, 0.62, 0.46, 0.5];

/** Reads the loaded file: its meshes are named `tier<N>_<material>`. */
export function parseHall(root: THREE.Object3D): HallModel {
  root.updateMatrixWorld(true);
  const tiers: HallModel = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const tier = /^tier(\d)_/.exec(mesh.name);
    if (!tier) throw new Error(`The village hall file has a part with no tier: ${mesh.name}`);
    // Shared by every redraw, so the view's disposal must leave it alone.
    (tiers[+tier[1]] ??= []).push({ name: [mesh.material].flat()[0].name, geometry: markShared(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)) });
  });
  return tiers;
}

let model: HallModel | undefined;

/** The model, once it has loaded. */
export const hallModel = (): HallModel | undefined => model;

export function setHallModel(m: HallModel | undefined): void {
  model = m;
}

/** What the hall's look depends on besides the season: the view redraws it when this changes. */
export const hallKey = (tier: number): string => `hall${tier}${model ? '-model' : ''}`;

let loading: Promise<HallModel> | undefined;

/** Fetches and reads the file, once per page. A failed load is not kept, so a new game in the same page tries again. */
export function loadHall(): Promise<HallModel> {
  if (!loading) {
    const attempt = import('three/examples/jsm/loaders/GLTFLoader.js').then(async ({ GLTFLoader }) => parseHall((await new GLTFLoader().loadAsync('models/villagehall.glb')).scene));
    loading = attempt;
    attempt.catch(() => {
      if (loading === attempt) loading = undefined;
    });
  }
  return loading;
}

/** Keeps the model once it loads and redraws the village. Returns a function the view calls when it closes, after which a late load changes nothing. */
export function startHall(load: Promise<HallModel>, refresh: () => void): () => void {
  let closed = false;
  load.then(
    (m) => {
      if (closed) return;
      setHallModel(m);
      refresh();
    },
    (err) => console.warn('The village hall model did not load; drawing the plain building.', err),
  );
  return () => {
    closed = true;
  };
}

/** Adds one tier's parts to `parent`, drawn with a material per part name. */
export function addHall(parent: THREE.Object3D, m: HallModel, tier: number, style: Record<string, THREE.Material>): void {
  for (const p of m[tier]) part(parent, p.geometry, style[p.name] ?? style.darkwood);
}
