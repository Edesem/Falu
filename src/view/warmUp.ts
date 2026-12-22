import * as THREE from 'three';
import { calendarOf } from '../sim/calendar';
import { BUILDABLE_KINDS, BUILDING_SPECS, DEFAULT_HOUSE, type Building, type BuildingKind } from '../sim/map';
import type { GameState } from '../sim/state';
import { buildGhost } from './buildingGhost';
import { buildingModel } from './buildings';
import { disposeScene } from './disposeScene';
import { whenIdle } from './idle';

/**
 * Shaders are built the first time something is drawn with them, and drawing waits for that: the page freezes, for
 * seconds on some graphics drivers. These helpers build them ahead, off the page's thread where the browser can.
 */

/**
 * Builds the shaders `object` needs to be drawn in `scene`, and resolves when they are ready. `target` is what the scene is
 * drawn into (null: the screen), since three builds different shaders for each. Never fails: what could not be built
 * early is built when it is drawn.
 */
export async function compileInBackground(renderer: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, target: THREE.WebGLRenderTarget | null): Promise<void> {
  const before = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    let ready: Promise<unknown>;
    try {
      ready = renderer.compileAsync(object, camera, scene);
    } finally {
      renderer.setRenderTarget(before);
    }
    await ready;
  } catch {
    // Drawing it will build the shader, or report what is wrong with it.
  }
}

/** Everything a building of the kind is drawn as, from the pointer to the finished house. */
function looksOf(s: GameState, kind: BuildingKind): THREE.Group {
  const [w, h] = BUILDING_SPECS[kind].size;
  const finished: Building = { id: -1, kind, x: 0, y: 0, rot: 0, w, h, required: 2, progress: 2, done: true, house: kind === 'house' ? DEFAULT_HOUSE : undefined };
  const look = { season: calendarOf(s.day).season, inhabited: false, festive: false };
  return new THREE.Group().add(buildGhost(s, kind), buildingModel(s, { ...finished, progress: 1, done: false }, look), buildingModel(s, finished, look));
}

/** Prepares the shaders of every kind of building with `compile`, one kind per idle moment, until `stopped`. */
export async function warmUpBuildings(
  s: GameState,
  compile: (o: THREE.Object3D) => Promise<void>,
  stopped: () => boolean,
  idle: () => Promise<void> = () => new Promise(whenIdle),
): Promise<void> {
  for (const kind of BUILDABLE_KINDS) {
    await idle();
    if (stopped()) return;
    const looks = looksOf(s, kind);
    await compile(looks);
    disposeScene(looks);
  }
}
