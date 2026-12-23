import * as THREE from 'three';
import balance from '../sim/balance.json';
import type { Season } from '../sim/calendar';
import type { Aabb } from '../sim/geom';
import type { GameState } from '../sim/state';
import { CAMERA_MAX_DISTANCE } from './cameraLimits';
import { wind } from './crops';
import { dirtyRect, type Feature } from './dirtyRect';
import type { GrassQuality } from './graphics';
import { GrassBend } from './grassBend';
import { GrassLand, LAND_PER_UNIT } from './grassLand';
import { GRASS_COLOUR, GRASS_DECLARATIONS, GRASS_FRAGMENT_DECLARATIONS, GRASS_LIGHT, GRASS_SHAPE } from './grassShader';
import { groundFeatures } from './groundFeatures';
import { LOOKS } from './looks';
import { geo, markShared } from './materials';
import { stream } from './noise';
import { withRim } from './rimLight';
import { freeze } from './staticMatrix';

/** The meadow grass's numbers (`balance.json`). */
export const GRASS = balance.grass;
const G = GRASS;

/** The side of a tile of grass, in world units. */
export const GRASS_TILE = 4;
/** How far from the camera grass is drawn at all: past the camera's farthest distance, plus a margin. */
export const GRASS_FAR = CAMERA_MAX_DISTANCE + G.lod.margin;
/** A tile draws one of this many amounts of its blades, so tiles can share the few geometries that takes. */
const STEPS = 24;
/** Taken off a tile's nearest distance, so the shader never wants a blade the tile left out. */
const SLACK = 0.3;

/** The share of the blades drawn for a grass setting. */
export function grassDensity(quality: GrassQuality): number {
  return quality === 'reduced' ? G.reducedDensity : 1;
}

/* ------------------------------------------------------------------------------------------------------- blades */

/**
 * One flat blade of unit height: a strip tapering in `segments` steps, two vertices to a row, and a single vertex at the
 * tip. x is the share of the width, y the height, z marks the one-triangle blade. The shader sizes, places, bends and lights it.
 */
export function bladeGeometry(segments: number): THREE.BufferGeometry {
  return geo(`grass-blade-${segments}`, () => {
    const pos: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const y = i / (segments + 1);
      const half = (1 - y * G.blade.taper) / 2;
      pos.push(-half, y, 0, half, y, 0);
    }
    pos.push(0, 1, 0);
    if (segments === 0) for (let i = 2; i < pos.length; i += 3) pos[i] = 1;
    for (let i = 0; i < segments; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    index.push(segments * 2, segments * 2 + 1, segments * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    return g;
  });
}

let blades: { place: Float32Array; look: Float32Array; count: number } | undefined;

/**
 * The blades of one tile, which every tile of every map shares. `place` is x and z from the tile's middle, the number it is
 * thinned by (0 to 1, ascending) and a spare; `look` four random numbers. The spots follow a low-discrepancy (R2) sequence with
 * some jitter: whatever share of them is drawn, they cover the tile evenly.
 */
export function grassBlades(): { place: Float32Array; look: Float32Array; count: number } {
  if (blades) return blades;
  const count = Math.round(G.density * GRASS_TILE * GRASS_TILE);
  const place = new Float32Array(count * 4);
  const look = new Float32Array(count * 4);
  const random = stream(G.seed);
  const jitter = 0.7 / Math.sqrt(count);
  const spot = (v: number) => (((v + (random() - 0.5) * jitter) % 1) + 1) % 1;
  for (let i = 0; i < count; i++) {
    place[i * 4] = (spot((i + 1) * 0.7548776662466927) - 0.5) * GRASS_TILE;
    place[i * 4 + 1] = (spot((i + 1) * 0.5698402909980532) - 0.5) * GRASS_TILE;
    place[i * 4 + 2] = i / count;
    for (let k = 0; k < 4; k++) look[i * 4 + k] = random();
  }
  return (blades = { place, look, count });
}

let shared: { place: THREE.InstancedBufferAttribute; look: THREE.InstancedBufferAttribute } | undefined;

/** The geometry that draws the first `step` / STEPS squared of the tile's blades. */
function tileGeometry(segments: number, step: number): THREE.InstancedBufferGeometry {
  return geo(`grass-tile-${segments}-${step}`, () => {
    const { place, look, count } = grassBlades();
    shared ??= { place: new THREE.InstancedBufferAttribute(place, 4), look: new THREE.InstancedBufferAttribute(look, 4) };
    const blade = bladeGeometry(segments);
    const g = new THREE.InstancedBufferGeometry();
    g.index = blade.index;
    g.setAttribute('position', blade.getAttribute('position'));
    g.setAttribute('faluPlace', shared.place);
    g.setAttribute('faluLook', shared.look);
    g.instanceCount = Math.ceil(count * (step / STEPS) ** 2);
    return g;
  });
}

/** The share of the blades kept where a world unit spans `px` pixels: all close up, fewer the smaller it looks. */
export function grassKeep(px: number): number {
  return Math.min(1, Math.max(G.lod.minKeep, Math.pow(px / G.lod.fullPx, G.lod.exponent)));
}

/** Pixels one unit spans at distance 1: the screen's height in device pixels times the camera's projection. */
export function grassPixelsPerUnit(viewHeightPx: number, camera: THREE.Camera): number {
  return viewHeightPx * 0.5 * camera.projectionMatrix.elements[5];
}

/* ----------------------------------------------------------------------------------------------------- material */

type Pair = [number, number];
type Triple = [number, number, number];
const pair = (v: readonly number[]) => new THREE.Vector2(...(v as Pair));
const windLength = Math.hypot(...(G.wind.direction as Pair));

/** Shared by every season's material: the maps the shader reads, the screen's size, and the numbers that never change. */
const common = {
  faluGrassW1: { value: null as THREE.Texture | null },
  faluGrassW2: { value: null as THREE.Texture | null },
  faluGrassFog: { value: null as THREE.Texture | null },
  faluGrassMap: { value: new THREE.Vector2(1, 1) },
  faluGrassLand: { value: null as THREE.Texture | null },
  faluGrassClear: { value: null as THREE.Texture | null },
  faluGrassBend: { value: null as THREE.Texture | null },
  faluGrassBendWindow: { value: new THREE.Vector3(0, 0, 1) },
  faluGrassLandInfo: { value: new THREE.Vector2(G.margin, LAND_PER_UNIT) },
  /** The view's height in pixels: the screen's own, and as rendered. */
  faluGrassPixels: { value: new THREE.Vector2(1080, 1080) },
  /** The share of the blades the grass setting draws, and the season's. Only the first is made up for in width. */
  faluGrassShare: { value: new THREE.Vector2(1, 1) },
  faluGrassLod: { value: new THREE.Vector4(G.lod.fullPx, G.lod.exponent, G.lod.minKeep, G.lod.widen) },
  /** Where the wind and the contrast between blades fade out, as blades get too small to show either without shimmering. */
  faluGrassFar: { value: new THREE.Vector4(G.wind.fadePx[0], G.wind.fadePx[1], G.far.mix, G.lod.widenShare) },
  faluGrassFade: { value: new THREE.Vector4(GRASS_FAR, G.lod.fade, G.lod.flatten[0], G.lod.flatten[1]) },
  faluGrassBlade: { value: new THREE.Vector4(G.blade.aspect, G.blade.tilt, G.blade.comb / 3.1416, G.blade.minPx) },
  faluGrassStyle: { value: new THREE.Vector4(G.blade.round, G.blade.upBias, G.blade.facing, G.look.shade) },
  faluGrassWindDir: { value: new THREE.Vector4(G.wind.direction[0] / windLength, G.wind.direction[1] / windLength, 1 / G.wind.gustLength, G.wind.gustSpeed) },
  faluGrassWindMix: { value: new THREE.Vector4(G.wind.sway, G.wind.gust, G.wind.flutter, 0) },
  faluGrassPatch: { value: new THREE.Vector4(G.look.patchScale, G.look.hue, G.look.value, G.look.dryMix) },
  faluGrassMask: { value: new THREE.Vector4(...(G.mask.bare as Pair), ...(G.mask.wood as Pair)) },
  faluGrassMask2: { value: new THREE.Vector4(...(G.mask.fog as Pair), G.hill.reach, G.hill.mix) },
  faluGrassHeads: { value: pair([G.seedHead.height, G.flower.height]) },
  // How far a tile moves its flowers, the tile's side, the one-triangle flower's width (that of the widest row of a
  // near flower's head: halfway up the blade) and where a flower's head colour starts.
  faluGrassFlower: { value: new THREE.Vector4(G.flower.nudge, GRASS_TILE, G.flower.headWidth * (1 - G.blade.taper / 2), G.flower.headFrom) },
  faluGrassHeadWidth: { value: G.flower.headWidth },
  // The blades drawn however far off, less those still growing in: only they flower.
  faluGrassBloomCut: { value: G.lod.minKeep * 0.85 },
};

/**
 * Tells the grass how tall the screen is in device pixels, whatever the adaptive render scale: it thins the field by it. Past
 * `lod.maxViewHeight` a sharper screen shows the same blades more finely instead of ever more of them.
 */
export function setGrassViewHeight(px: number): void {
  common.faluGrassPixels.value.x = Math.min(G.lod.maxViewHeight, Math.max(1, px));
}

/** Tells the grass how many pixels tall the view is really rendered: the wind fades out where blades get too small to show it. */
export function setGrassRenderHeight(px: number): void {
  common.faluGrassPixels.value.y = Math.max(1, px);
}

/** The screen height the grass is working with. */
export function grassViewHeight(): number {
  return common.faluGrassPixels.value.x;
}

/** Points the grass at the ground's two weight maps and the fog's mask, which their owners keep up to date. */
export function bindGrassMasks(t: { w1: THREE.Texture; w2: THREE.Texture; fog: THREE.Texture }, map: { width: number; height: number }): void {
  common.faluGrassW1.value = t.w1;
  common.faluGrassW2.value = t.w2;
  common.faluGrassFog.value = t.fog;
  common.faluGrassMap.value.set(map.width, map.height);
}

/** A season's blade on average, as a multiplier of the meadow's colour. The ground takes this colour at a distance. */
export function bladeMeanColor(season: Season): THREE.Color {
  const { root, tip } = LOOKS[season].grass;
  return new THREE.Color(...root).lerp(new THREE.Color(...tip), G.ground.tipMix);
}

const materials = new Map<Season, THREE.MeshStandardMaterial>();

/** The meadow grass's material for a season, shared by every tile of every view (see `grassShader.ts` for what it does). */
export function grassMaterial(season: Season): THREE.MeshStandardMaterial {
  let m = materials.get(season);
  if (m) return m;
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide });
  const { root, tip, glow } = LOOKS[season].grass;
  const { flowers } = LOOKS[season];
  const look = G.seasons[season];
  const uniforms = {
    faluGrassRoot: { value: new THREE.Color(...root) },
    faluGrassTip: { value: new THREE.Color(...tip) },
    faluGrassLight: { value: new THREE.Vector4(G.look.ao, glow * G.look.sss, G.wind.light, G.ground.tipMix) },
    faluGrassSize: { value: new THREE.Vector4(...(look.pasture as Pair), ...(look.tall as Pair)) },
    // Winter's few stalks are straw, whatever the snow under them.
    faluGrassKinds: { value: new THREE.Vector4(look.tallShare, look.seed, look.flower, season === 'winter' ? 1 : look.dry) },
    faluGrassSeed: { value: new THREE.Color(...((season === 'autumn' ? G.seedHead.autumn : G.seedHead.pale) as Triple)) },
    faluGrassFlowers: { value: Array.from({ length: 4 }, (_, i) => new THREE.Color(flowers.length ? flowers[i % flowers.length] : '#ffffff')) },
    faluGrassDry: { value: new THREE.Color().setRGB(...(G.straw as Triple), THREE.SRGBColorSpace) },
    faluGrassHill: { value: new THREE.Color(LOOKS[season].hills) },
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    Object.assign(shader.uniforms, common, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GRASS_DECLARATIONS}`)
      .replace('#include <beginnormal_vertex>', GRASS_SHAPE)
      .replace('#include <begin_vertex>', 'vec3 transformed = faluP;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GRASS_FRAGMENT_DECLARATIONS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GRASS_COLOUR}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${GRASS_LIGHT}`);
  };
  // Every season runs the same shader code (its numbers are uniforms), so they share one program.
  mat.customProgramCacheKey = () => 'meadow-grass';
  withRim(mat);
  m = markShared(mat);
  materials.set(season, m);
  return m;
}

/* ------------------------------------------------------------------------------------------------------- meadow */

interface Tile extends THREE.Mesh {
  /** Three culls a mesh by its own sphere when it has one, so tiles can share geometry and still lie on their own land. */
  boundingSphere: THREE.Sphere;
}

/**
 * The meadow's grass. The map is laid with square tiles that all draw the same patch of blades from one buffer; the
 * shader looks up the land under each blade, so the field takes no more memory on a bigger map and never has to be built
 * again. Call `updateLod` and `bend.step` each frame.
 */
export class Meadow {
  readonly group = new THREE.Group();
  readonly land: GrassLand;
  readonly bend = new GrassBend();
  private share = 1;

  constructor(s: GameState) {
    this.group.name = 'grass';
    this.land = new GrassLand(s);
    common.faluGrassLand.value = this.land.land;
    common.faluGrassClear.value = this.land.clear;
    common.faluGrassBend.value = this.bend.texture;
    common.faluGrassBendWindow.value = this.bend.window;
    const cols = Math.ceil((s.map.width + 2 * G.margin) / GRASS_TILE);
    const rows = Math.ceil((s.map.height + 2 * G.margin) / GRASS_TILE);
    const turn = stream(G.seed + (s.map.seed ?? 0));
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const tile = new THREE.Mesh(tileGeometry(0, 1), grassMaterial('summer')) as unknown as Tile;
        tile.name = `grass-${i}-${j}`;
        tile.position.set((i + 0.5) * GRASS_TILE - G.margin, 0, (j + 0.5) * GRASS_TILE - G.margin);
        // Turned by quarters, so the shared patch does not show as a pattern.
        tile.rotation.y = Math.floor(turn() * 4) * (Math.PI / 2);
        tile.boundingSphere = new THREE.Sphere();
        tile.receiveShadow = true;
        // Blades cannot be picked.
        tile.raycast = () => {};
        this.group.add(tile);
      }
    this.fitBounds();
    freeze(this.group);
  }

  /** The season, and the share of the blades the grass setting draws. */
  setLook(season: Season, quality: number): void {
    const material = grassMaterial(season);
    for (const t of this.group.children as THREE.Mesh[]) t.material = material;
    this.share = quality * G.seasons[season].density;
    common.faluGrassShare.value.set(quality, G.seasons[season].density);
  }

  /** Follows a building, tree, plot or levelled site that changed inside the boxes. */
  update(s: GameState, boxes: readonly Aabb[]): void {
    if (!boxes.length) return;
    this.land.update(s, boxes);
    this.fitBounds();
  }

  /**
   * Picks how many blades each tile draws and how finely they curve, by the size they have on screen (`pxPerUnit`:
   * `grassPixelsPerUnit`), and hides the tiles too far off. Allocates nothing: run it every frame.
   */
  updateLod(camera: THREE.Vector3, pxPerUnit: number): void {
    for (const t of this.group.children as Tile[]) {
      const dx = Math.max(0, Math.abs(t.position.x - camera.x) - GRASS_TILE / 2);
      const dz = Math.max(0, Math.abs(t.position.z - camera.z) - GRASS_TILE / 2);
      const dy = Math.max(0, camera.y - t.userData.top);
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      t.visible = d < GRASS_FAR;
      if (!t.visible) continue;
      const px = pxPerUnit / Math.max(0.3, d - SLACK);
      const step = Math.min(STEPS, Math.ceil(Math.sqrt(grassKeep(px) * this.share) * STEPS));
      let level = 0;
      while (px < G.lod.segments[level][0]) level++;
      t.geometry = tiles[level][step] ??= tileGeometry(G.lod.segments[level][1], step);
    }
  }

  /** Frees this meadow's textures. The blades and materials are shared and stay. */
  dispose(): void {
    this.land.dispose();
    this.bend.dispose();
  }

  /** Sets each tile's sphere round its land and the tallest blades on it. */
  private fitBounds(): void {
    const half = GRASS_TILE / 2;
    for (const t of this.group.children as Tile[]) {
      const { x, z } = t.position;
      const [lo, hi] = this.land.heightRange(x - half, z - half, x + half, z + half);
      const top = hi + TALLEST;
      t.userData.top = top;
      t.boundingSphere.center.set(0, (lo + top) / 2, 0);
      t.boundingSphere.radius = Math.hypot(half + TALLEST, half + TALLEST, (top - lo) / 2);
    }
  }
}

/** The geometries tiles pick from, by level of detail and step. */
const tiles: THREE.InstancedBufferGeometry[][] = G.lod.segments.map(() => []);
/** The tallest any blade or stalk gets: none leans or sways farther than its own length. */
const TALLEST = Math.max(...Object.values(G.seasons).flatMap((s) => [...s.pasture, ...s.tall])) * Math.max(G.seedHead.height, G.flower.height);

/* ------------------------------------------------------------------------------------------------ what it stands on */

/**
 * What the grass's own textures depend on, with the box each can reach: buildings, levelled sites, trees and plots
 * (tall grass grows along their edges). Everything else that clears the grass is in the ground's maps and the fog.
 */
export function grassFeatures(s: GameState, features: readonly Feature[] = groundFeatures(s)): Feature[] {
  return features.filter((f) => /^(building|pad|trees|plot):/.test(f.id));
}

/** The box of each feature that appeared, vanished or changed between two lists (one box each, so distant changes stay apart). */
export function grassDirtyBoxes(prev: readonly Feature[], next: readonly Feature[]): Aabb[] {
  const before = new Map(prev.map((f) => [f.id, f]));
  const boxes: Aabb[] = [];
  for (const f of next) {
    const was = before.get(f.id);
    if (!was || was.hash !== f.hash) boxes.push(dirtyRect(was ? [was] : [], [f])!);
    before.delete(f.id);
  }
  for (const f of before.values()) boxes.push(dirtyRect([f], [])!);
  return boxes;
}
