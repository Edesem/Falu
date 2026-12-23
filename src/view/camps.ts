import * as THREE from 'three';
import balance from '../sim/balance.json';
import { leaveWorkOn } from '../sim/dayHours';
import { blockedAt, pathLength, pointAlong } from '../sim/pathfinding';
import { campTonight, type Point } from '../sim/positions';
import type { GameState } from '../sim/state';
import { markOverlay } from './aoLayer';
import { cyl, geo, markShared, mat, part, texture } from './materials';
import { mergeStatic } from './mergeStatic';
import { withRim } from './rimLight';
import { footingHeight } from './terrain';

/** The tents and campfires of villagers whom dark found too far from home (`campTonight`). */

/** The tent, in world units (5 m): about 2 m wide, 1.6 m high and 2.4 m long. */
const TENT = { halfWidth: 0.2, height: 0.31, halfLength: 0.24 };
/** How far the tent reaches from its middle, corners included. */
export const TENT_REACH = Math.hypot(TENT.halfWidth, TENT.halfLength);
/** How far the camper stands from the middle of the tent, behind them, and from the fire, in front. */
const TENT_GAP = 0.6;
const FIRE_GAP = 0.42;
/** People this near each other share one camp. */
const SHARE = 1.6;
/** How many units further off a camp may be pitched when there is no clear ground right there. */
const STEPS_OFF = 5;
/** How long, as a fraction of a day, a tent takes to go up at dusk and to be packed at dawn (about two seconds). */
const PITCH = 0.008;
/** When campers leave the fire and turn in for the night: about eight seconds after dark stops them. */
export const turnInOn = (day: number) => leaveWorkOn(day) + 0.03;

export interface Camper {
  id: number;
  at: Point;
}

export interface CampSite {
  /** The middle of the tent, and which way its opening looks (a three.js turn about y): towards the fire. */
  x: number;
  y: number;
  turn: number;
  fire: Point;
  folk: number[];
}

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Where the tents and fires go for people camping at these spots: one camp for those standing together, turned to the clearest ground round them. */
export function campSites(s: GameState, campers: readonly Camper[]): CampSite[] {
  const groups: Camper[][] = [];
  for (const c of campers) {
    const near = groups.find((g) => gap(g[0].at, c.at) <= SHARE);
    if (near) near.push(c);
    else groups.push([c]);
  }
  return groups.map((group) => {
    const [px, py] = group[0].at;
    let best: CampSite | undefined;
    let fewest = Infinity;
    for (let k = 0; k < 16 * STEPS_OFF && fewest > 0; k++) {
      // From the first camper's id, so neighbouring camps do not all face one way.
      const a = group[0].id * 2.4 + (k * Math.PI) / 8;
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      // With no clear ground round them (dark fell on a bridge), a few steps further off.
      const off = Math.floor(k / 16);
      const [cx, cy] = [px - ux * off, py - uy * off];
      const [x, y] = [cx - ux * TENT_GAP, cy - uy * TENT_GAP];
      const fire: Point = [cx + ux * FIRE_GAP, cy + uy * FIRE_GAP];
      const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]): Point => [
        x + ux * i * TENT.halfLength - uy * j * TENT.halfWidth,
        y + uy * i * TENT.halfLength + ux * j * TENT.halfWidth,
      ]);
      let trouble = [[x, y] as Point, fire, ...corners].filter((p) => blockedAt(s, p[0], p[1])).length;
      for (const c of campers) if (gap(c.at, [x, y]) < TENT_REACH + 0.12 || gap(c.at, fire) < 0.25) trouble++;
      if (trouble >= fewest) continue;
      fewest = trouble;
      best = { x, y, turn: Math.atan2(ux, uy), fire, folk: group.map((c) => c.id) };
    }
    return best!;
  });
}

/** What changes with the light: the glow through the canvas and round the fire. */
interface GlowMaterials {
  canvas: THREE.MeshStandardMaterial;
  flames: THREE.MeshBasicMaterial[];
  pool: THREE.MeshBasicMaterial;
  halo: THREE.SpriteMaterial;
}

let glowMaterials: GlowMaterials | undefined;

/** Shared by every camp and kept for as long as the page, so a new camp never waits for a shader. */
function materials(): GlowMaterials {
  const glow = { map: texture('firelight'), color: '#ff8a2c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 };
  return (glowMaterials ??= {
    canvas: markShared(withRim(new THREE.MeshStandardMaterial({ color: '#d9c9a3', roughness: 0.95, side: THREE.DoubleSide, flatShading: true, emissive: '#ff8a3a', emissiveIntensity: 0 }))),
    flames: ['#ff6a1a', '#ffa030', '#ffd86a'].map((color) => markShared(new THREE.MeshBasicMaterial({ color }))),
    pool: markShared(new THREE.MeshBasicMaterial(glow)),
    halo: markShared(new THREE.SpriteMaterial(glow)),
  });
}

/** The canvas: two slopes, a closed back and two front flaps tied open. The opening looks along +z. */
function canvasGeometry(): THREE.BufferGeometry {
  const { halfWidth: w, height: h, halfLength: l } = TENT;
  const tri = (...p: number[][]) => p.flat();
  const flap = (side: number) => tri([side * w, 0, l], [0, h, l], [side * w * 0.62, 0, l + 0.07]);
  const at = [
    ...[-1, 1].flatMap((side) => [...tri([side * w, 0, -l], [side * w, 0, l], [0, h, l]), ...tri([side * w, 0, -l], [0, h, l], [0, h, -l])]),
    ...tri([-w, 0, -l], [w, 0, -l], [0, h, -l]),
    ...flap(-1),
    ...flap(1),
  ];
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}

function buildTent(): THREE.Group {
  const { halfWidth: w, height: h, halfLength: l } = TENT;
  const g = new THREE.Group();
  g.name = 'tent';
  part(g, geo('tentCanvas', canvasGeometry), materials().canvas);
  const wood = mat('#6b4a2c');
  // At each end two poles cross just above the ridge, with a third along it.
  const lean = Math.atan2(w, h);
  const length = Math.hypot(w, h) * 1.1;
  for (const z of [-l, l]) {
    for (const side of [-1, 1]) part(g, cyl(0.008, 0.01, length, 5), wood, side * (w - Math.sin(lean) * (length / 2)), Math.cos(lean) * (length / 2), z, [0, 0, side * lean]);
  }
  part(g, cyl(0.008, 0.008, l * 2 + 0.06, 5), wood, 0, h, 0, [Math.PI / 2, 0, 0]);
  // A red wool blanket spread inside.
  part(g, geo('tentBlanket', () => new THREE.BoxGeometry(0.16, 0.015, 0.36)), mat('#9a3b32'), 0, 0.01, 0);
  mergeStatic(g);
  return g;
}

/** Heights of the three flames, tallest first. */
const FLAMES = [0.13, 0.105, 0.08];

function buildFire(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'fire';
  const hearth = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    part(hearth, geo('campStone', () => new THREE.DodecahedronGeometry(0.026)), mat(i % 2 ? '#8b867c' : '#77736b', { flat: true }), Math.cos(a) * 0.1, 0.012, Math.sin(a) * 0.1, [a, a * 2, 0]);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const log = part(hearth, cyl(0.011, 0.014, 0.12, 6), mat('#4a3020'), Math.cos(a) * 0.035, 0.04, Math.sin(a) * 0.035);
    // Leaning in on each other over the fire.
    log.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.cos(a), 1.1, -Math.sin(a)).normalize());
  }
  mergeStatic(hearth);
  g.add(hearth);
  const { flames, pool, halo } = materials();
  FLAMES.forEach((height, i) => {
    const flame = new THREE.Mesh(geo(`campFlame${i}`, () => new THREE.ConeGeometry(0.042 - i * 0.01, height, 7).translate(0, height / 2, 0)), flames[i]);
    flame.name = 'flame';
    flame.position.set(Math.cos(i * 2.1) * 0.016 * i, 0.02, Math.sin(i * 2.1) * 0.016 * i);
    g.add(flame);
  });
  // The light it throws: a warm pool on the grass and a halo in the air. A real lamp would make three rebuild every material's shader.
  const ground = markOverlay(new THREE.Mesh(geo('campGlow', () => new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2)), pool));
  ground.name = 'glow';
  ground.position.y = 0.05;
  const air = markOverlay(new THREE.Sprite(halo));
  air.name = 'halo';
  air.position.y = 0.1;
  air.scale.setScalar(0.9);
  g.add(ground, air);
  return g;
}

let models: { tent: THREE.Group; fire: THREE.Group } | undefined;

/** Hands back a model whose geometry outlives any one camp (`disposeScene` leaves it alone). */
function kept(model: THREE.Group): THREE.Group {
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) markShared(o.geometry as THREE.BufferGeometry);
  });
  return model;
}

/** One camp, tent and fire both at the origin until they are placed. Every camp shares the same shapes and materials. */
export function buildCamp(): THREE.Group {
  models ??= { tent: kept(buildTent()), fire: kept(buildFire()) };
  return new THREE.Group().add(models.tent.clone(), models.fire.clone());
}

/** Who is camping at this moment, and how far up their tents are (0..1): from dusk on, and at dawn while they pack. */
function campedNow(s: GameState, dayFraction: number): { campers: Camper[]; up: number } {
  const leaveWork = leaveWorkOn(s.day);
  if (dayFraction >= leaveWork) {
    const campers = s.villagers.flatMap((v) => {
      const at = campTonight(s, v);
      return at ? [{ id: v.id, at }] : [];
    });
    return { campers, up: Math.min(1, (dayFraction - leaveWork) / PITCH) };
  }
  if (dayFraction >= PITCH) return { campers: [], up: 0 };
  return { campers: s.villagers.flatMap((v) => (v.camp ? [{ id: v.id, at: [v.camp.x, v.camp.y] as Point }] : [])), up: 1 - dayFraction / PITCH };
}

/** Draws the camps: call `update` once a frame. */
export class Camps {
  readonly group = new THREE.Group();
  private key = '';
  private sites: CampSite[] = [];
  /** Where each camper stands by the fire. */
  private spots = new Map<number, Point>();

  constructor() {
    this.group.name = 'camps';
  }

  private turnIn = 1;

  /** `dark` runs from 0 (day) to 1 (night); `time` is in seconds, for the flicker. */
  update(s: GameState, dayFraction: number, dark: number, time: number): void {
    this.turnIn = turnInOn(s.day);
    const { campers, up } = campedNow(s, dayFraction);
    // The same people at the same spots at dusk and at dawn keep the same camps.
    const key = campers.map((c) => `${c.id}:${c.at[0].toFixed(3)},${c.at[1].toFixed(3)}`).join('|');
    if (key !== this.key) {
      this.key = key;
      this.sites = campSites(s, campers);
      this.spots = new Map(campers.map((c) => [c.id, c.at]));
      this.group.clear(); // nothing to dispose: all of it is shared
      for (const site of this.sites) {
        const camp = buildCamp();
        const [tent, fire] = camp.children;
        tent.position.set(site.x, footingHeight(s.map, site.x, site.y, TENT.halfWidth), site.y);
        tent.rotation.y = site.turn;
        fire.position.set(site.fire[0], footingHeight(s.map, site.fire[0], site.fire[1], 0.1), site.fire[1]);
        this.group.add(camp);
      }
    }
    if (!this.sites.length) return;
    const size = Math.max(0.001, up);
    const flicker = 1 + 0.07 * Math.sin(time * 9) + 0.05 * Math.sin(time * 17.3);
    const { canvas, pool, halo } = materials();
    canvas.emissiveIntensity = 0.1 * dark * up * flicker;
    pool.opacity = (0.12 + 0.6 * dark) * up * flicker;
    halo.opacity = (0.12 + 0.5 * dark) * up * flicker;
    this.group.children.forEach((camp, n) => {
      const [tent, fire] = camp.children;
      tent.scale.setScalar(size);
      fire.scale.setScalar(size);
      let i = 0;
      for (const o of fire.children) {
        if (o.name !== 'flame') continue;
        o.scale.y = 1 + 0.22 * Math.sin(time * 10 + i * 2.3 + n) + 0.12 * Math.sin(time * 19 + i + n * 1.7);
        o.rotation.y = time * (1 + i * 0.4);
        i++;
      }
    });
  }

  /**
   * Where to draw a villager who `villagerPosition` has standing at `at`: campers go in by the tent's opening at `turnInOn(day)`
   * and are out by the fire again at dawn. `inside` is when they are out of sight. Anyone else stays where they are.
   */
  place(villagerId: number, at: Point, dayFraction: number): { at: Point; inside: boolean } {
    const site = this.sites.find((c) => c.folk.includes(villagerId));
    if (!site || dayFraction < this.turnIn) return { at, inside: false };
    const spot = this.spots.get(villagerId)!;
    const door: Point = [site.x + Math.sin(site.turn) * TENT.halfLength, site.y + Math.cos(site.turn) * TENT.halfLength];
    const way: Point[] = [spot, door, [site.x, site.y]];
    const days = pathLength(way) / balance.orders.walkUnitsPerDay;
    const done = Math.min(1, (dayFraction - this.turnIn) / days);
    return { at: pointAlong(way, done), inside: done >= 1 };
  }

  /** Where the camps lie on the grass, to press it flat (see `GrassBend`): under each tent, from back to opening, and each fire. */
  treads(): { x: number; z: number }[] {
    return this.sites.flatMap(({ x, y, turn, fire }) => [
      ...[-1, 0, 1].flatMap((i) =>
        [-0.5, 0.5].map((j) => ({
          x: x + Math.sin(turn) * i * TENT.halfLength + Math.cos(turn) * j * TENT.halfWidth,
          z: y + Math.cos(turn) * i * TENT.halfLength - Math.sin(turn) * j * TENT.halfWidth,
        })),
      ),
      { x, z: y },
      { x: fire[0], z: fire[1] },
    ]);
  }

  /** The fire someone is camping by, or null. */
  fireOf(villagerId: number): Point | null {
    return this.sites.find((c) => c.folk.includes(villagerId))?.fire ?? null;
  }
}
