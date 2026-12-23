/** The parts of the 3D view a save keeps, so a loaded game looks just as it did (see `GameStore.keep`). */
import type * as THREE from 'three';
import type { createWalkers } from './walker';
import type { Point } from '../sim/positions';

type Triple = [number, number, number];

export interface CameraView {
  position: Triple;
  target: Triple;
}

export function cameraView(camera: THREE.Camera, target: THREE.Vector3): CameraView {
  return { position: camera.position.toArray(), target: target.toArray() };
}

const isTriple = (v: unknown): v is Triple => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function applyCameraView(saved: unknown, camera: THREE.Camera, target: THREE.Vector3): void {
  const view = saved as Partial<CameraView> | null | undefined;
  if (!isTriple(view?.position) || !isTriple(view.target)) return;
  camera.position.fromArray(view.position);
  target.fromArray(view.target);
}

/** A villager's mesh, as much of it as is saved. */
interface Figure {
  rotation: { y: number };
  userData: { heading?: number };
}

type Walkers = ReturnType<typeof createWalkers>;

export type FigureViews = Record<number, { heading: number; drawn?: Point }>;

/** Which way each villager faces, and where one is drawn while still walking over to where the sim has them. */
export function figureViews(figures: ReadonlyMap<number, Figure>, walkers: Walkers): FigureViews {
  return Object.fromEntries([...figures].map(([id, f]) => [id, { heading: f.rotation.y, drawn: walkers.drawnWhileWalking(id) }]));
}

export function applyFigureViews(saved: unknown, figures: ReadonlyMap<number, Figure>, walkers: Walkers): void {
  for (const [key, view] of Object.entries((saved ?? {}) as FigureViews)) {
    const id = Number(key);
    const figure = figures.get(id);
    if (!figure) continue;
    figure.rotation.y = figure.userData.heading = view.heading;
    if (view.drawn) walkers.resume(id, view.drawn);
  }
}
