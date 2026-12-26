import * as THREE from 'three';
import { BUILDABLE_KINDS, BUILDING_SPECS, DEFAULT_HOUSE, type Building, type BuildingKind, type HouseOptions } from '../sim/map';
import { isChurch } from '../sim/churches';
import { createInitialState, type GameState } from '../sim/state';
import { buildingModelUnmerged } from './buildings';
import { BRIDGE_PICTURE } from './bridgeModel';
import { housePicturesReady } from './house/surfaces';
import { whenIdle } from './idle';
import type { SignLook } from './villageSign';
import { disposeInstances, ownShapes } from './disposeInstances';
import { compileInBackground } from './warmUp';

/** Thumbnail size in CSS pixels; drawn at twice that so it stays sharp. */
export const PREVIEW_W = 160;
export const PREVIEW_H = 104;

/** Which way the camera stands from a model, on the ground plane: a three-quarter view. */
export const PREVIEW_EYE = { x: 0.9, z: 1.55 };

/** The decorations used from their local +z side: a bench is sat on and a notice board read there. */
const FACES_BACK: ReadonlySet<BuildingKind> = new Set(['bench', 'noticeBoard']);

/** How far a model is turned for its picture. Fronts face local -z, away from the camera, so most are turned nearly round. */
export const previewTurn = (kind: BuildingKind) => Math.PI * (FACES_BACK.has(kind) ? 0.12 : 1.36);

/** The size of the bridge in its picture. */
const BRIDGE_SHOWN = [3.4, 1.4] as const;

const cache = new Map<string, string | null>();
let renderer: THREE.WebGLRenderer | null | undefined;
let world: GameState | undefined;

function getRenderer(): THREE.WebGLRenderer | null {
  if (renderer !== undefined) return renderer;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_W * 2;
    canvas.height = PREVIEW_H * 2;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(PREVIEW_W * 2, PREVIEW_H * 2, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } catch {
    renderer = null; // no WebGL here (a test, an old browser): the menu shows an icon instead
  }
  return renderer;
}

function previewKey(kind: BuildingKind, house?: HouseOptions, sign?: SignLook, saxon?: boolean): string {
  if (kind === 'villageSign' && sign) return `${kind}|${sign.tier}|${sign.name}`;
  return kind === 'house' ? `house|${JSON.stringify({ ...DEFAULT_HOUSE, ...house })}${saxon ? '|saxon' : ''}` : kind;
}

/**
 * The picture already drawn for this look: a data URL, null when the browser cannot draw one,
 * or undefined when it has not been drawn yet. Never draws, so it is safe to call in a render.
 */
export function cachedBuildingPreview(kind: BuildingKind, house?: HouseOptions, sign?: SignLook, saxon?: boolean): string | null | undefined {
  return cache.get(previewKey(kind, house, sign, saxon));
}

const pending = new Map<string, Promise<string | null>>();
const queue: Array<() => Promise<void>> = [];
let draining = false;

/** Draw one queued look per idle slot, so opening a tab never stalls a frame with many draws. */
function drain(): void {
  if (draining) return;
  draining = true;
  whenIdle(async function step() {
    await queue.shift()?.();
    if (queue.length) whenIdle(step);
    else draining = false;
  });
}

/** Draws the pictures ahead, so the build menu opens with them ready. A sign's picture carries the village's name and tier, so it waits for the menu. */
export function warmUpPreviews(kinds: readonly BuildingKind[] = BUILDABLE_KINDS): void {
  for (const kind of kinds) if (kind !== 'villageSign') void requestBuildingPreview(kind, kind === 'house' ? DEFAULT_HOUSE : undefined);
}

/**
 * What a building will look like, drawn from the same model the village uses. The picture is
 * drawn later, one at a time, outside the caller's frame; each look is drawn once and kept.
 * Resolves to a small picture as a data URL, or null when the browser cannot draw one.
 */
export function requestBuildingPreview(kind: BuildingKind, house?: HouseOptions, sign?: SignLook, saxon?: boolean): Promise<string | null> {
  const key = previewKey(kind, house, sign, saxon);
  const known = cache.get(key);
  if (known !== undefined) return Promise.resolve(known);
  let p = pending.get(key);
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      queue.push(async () => {
        const url = await draw(kind, house, sign, saxon);
        cache.set(key, url);
        pending.delete(key);
        resolve(url);
      });
    });
    pending.set(key, p);
    drain();
  }
  return p;
}

async function draw(kind: BuildingKind, house?: HouseOptions, sign?: SignLook, saxon?: boolean): Promise<string | null> {
  const gl = getRenderer();
  if (!gl) return null;
  try {
    if (kind === 'house' || kind === 'well' || kind === 'woodcutterHut') await housePicturesReady();
    world ??= createInitialState(1);
    // The sign carries the player's own village name and tier; everything else looks the same in any village.
    const s = sign ? { ...world, villageName: sign.name, progression: { ...world.progression, tier: sign.tier } } : world;
    // A finished building made on the spot, never added to the world, so nothing is left behind.
    // A bridge's picture is of a short one, so its rails and piers can be made out.
    const [w, h] = kind === 'bridge' ? BRIDGE_SHOWN : BUILDING_SPECS[kind].size;
    const b: Building = { id: -1, kind, x: 0, y: 0, rot: 0, w, h, required: 1, progress: 1, done: true, house: kind === 'house' ? { ...DEFAULT_HOUSE, ...house } : undefined };
    const model = ownShapes(buildingModelUnmerged(s, b, { season: 'summer', inhabited: false, festive: false, familyColor: '#b3213b', home: saxon && kind === 'house' ? { culture: 'saxon' } : undefined }));
    model.position.set(0, 0, 0);
    const church = isChurch(kind);
    model.rotation.y = previewTurn(kind);

    const scene = new THREE.Scene();
    scene.add(model);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(church ? 5 : 2.6, 40), new THREE.MeshStandardMaterial({ color: '#8fa666', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = kind === 'bridge' ? -BRIDGE_PICTURE.depth : -0.01;
    if (kind === 'bridge') (ground.material as THREE.MeshStandardMaterial).color.set('#5f8a94');
    scene.add(ground);
    scene.add(new THREE.HemisphereLight('#fff4dc', '#6b7a52', 1.5));
    const sun = new THREE.DirectionalLight('#fff0cf', 2.4);
    sun.position.set(-3, 5, 4);
    scene.add(sun);

    // Frame whatever was built, from a three-quarter view above.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    // A house's garden reaches toward the camera, so it is framed from a little further off.
    const span = church ? Math.max(size.x, size.y) * 1.25 : Math.max(size.x, size.z, size.y * 1.3, 1) * (kind === 'house' ? 1.15 : 1);
    const camera = new THREE.PerspectiveCamera(30, PREVIEW_W / PREVIEW_H, 0.1, 100);
    camera.position.set(centre.x + span * PREVIEW_EYE.x, centre.y + span * (church ? 0.6 : 1.05), centre.z + span * PREVIEW_EYE.z);
    camera.lookAt(centre.x, centre.y - size.y * (church ? 0.08 : 0.1), centre.z);

    // The first draws need new shaders: wait for them in the background, not inside render().
    await compileInBackground(gl, scene, camera, scene, null);
    gl.render(scene, camera);
    const url = gl.domElement.toDataURL('image/png');
    scene.remove(model);
    disposeInstances(model);
    ground.geometry.dispose();
    (ground.material as THREE.Material).dispose();
    return url;
  } catch {
    return null;
  }
}
