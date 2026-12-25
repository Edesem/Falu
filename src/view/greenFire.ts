/** The fires, torches and lanterns of the festivals on the green: how they are made, and how they burn from day to night. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { markOverlay } from './aoLayer';
import { geo, markShared, texture } from './materials';
import { hash2 } from './noise';

type V3 = [number, number, number];

// Every material here is kept for the page's lifetime: a festival comes again, and a freed material takes its shader with it.
const kept = new Map<string, THREE.Material>();
function keep<T extends THREE.Material>(key: string, make: () => T): T {
  let m = kept.get(key) as T | undefined;
  if (!m) kept.set(key, (m = markShared(make())));
  return m;
}

/** What gives light of its own: a candle flame, a lantern's horn pane. (Not from `mat`, whose parts lose their light when merged.) */
export const glowing = (color: string, strength = 1.6) =>
  keep(`lit|${color}|${strength}`, () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: strength, roughness: 0.7 }));

/** The firelight materials, with how strong each is after dark. */
const lights = new Map<THREE.Material, number>();
function firelight<T extends THREE.Material>(key: string, strength: number, make: () => T): T {
  const m = keep(`${key}|${strength}`, make);
  lights.set(m, strength);
  return m;
}

/** How far above the ground its firelight is drawn. */
const LIGHT_ABOVE = 0.05;

/** A round of firelight in the air and, unless said otherwise, on the ground. A real lamp would make three rebuild every shader. */
export function glow(g: THREE.Object3D, [x, y, z]: V3, size: number, strength: number, opts: { ground?: boolean; air?: number } = {}): void {
  const { ground = true, air: across = size } = opts;
  const look = { map: texture('firelight'), color: '#ff9a3c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const add = (o: THREE.Object3D, h: number) => {
    o.position.set(x, h, z);
    o.userData.glow = true;
    g.add(markOverlay(o));
  };
  const air = new THREE.Sprite(firelight('air', strength, () => new THREE.SpriteMaterial({ ...look, opacity: strength })));
  air.scale.setScalar(across);
  add(air, y);
  if (ground) add(new THREE.Mesh(geo(`firePool${size}`, () => new THREE.PlaneGeometry(size * 2.4, size * 2.4, 10, 10).rotateX(-Math.PI / 2)), firelight('pool', strength * 0.75, () => new THREE.MeshBasicMaterial({ ...look, opacity: strength * 0.75 }))), LIGHT_ABOVE);
}

/** Lays the firelight under `root` on the ground, which slopes away past the edge of a green. `heightAt` is the ground's height at a world point. */
export function drapeFirelight(root: THREE.Object3D, heightAt: (x: number, z: number) => number): void {
  root.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  root.traverse((o) => {
    const pool = o as THREE.Mesh;
    if (!pool.isMesh || !pool.userData.glow) return;
    pool.geometry = pool.geometry.clone();
    const at = pool.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).applyMatrix4(pool.matrixWorld);
      p.y = heightAt(p.x, p.z) + LIGHT_ABOVE;
      pool.worldToLocal(p);
      at.setXYZ(i, p.x, p.y, p.z);
    }
    pool.geometry.computeBoundingSphere();
  });
}

const TONGUES = ['#ff5a14', '#ff7e1e', '#ffa62e', '#ffd766'];

/** Tongues of flame, leaning and tapering, each its own height, in `parts` bundles that flicker apart. They stand on `at`. */
export function flames(g: THREE.Object3D, at: V3, r: number, h: number, n: number, parts = 1): void {
  const tongue = geo('greenTongue', () => {
    const f = new THREE.LatheGeometry([[0.001, 0], [0.7, 0.12], [1, 0.28], [0.78, 0.5], [0.42, 0.74], [0.14, 0.92], [0.001, 1]].map(([a, b]) => new THREE.Vector2(a, b)), 8);
    const p = f.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 4) * 0.35 * p.getY(i));
    return f;
  });
  const bundles: THREE.BufferGeometry[][] = Array.from({ length: parts }, () => []);
  const set = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const layer = Math.floor((i / n) * 4);
    const a = i * 2.4;
    const out = r * [0.72, 0.5, 0.28, 0.08][layer];
    set.position.set(Math.cos(a) * out, 0, Math.sin(a) * out);
    set.scale.set(r * 0.27, h * [0.55, 0.8, 1, 0.7][layer] * (0.8 + hash2(i, 31) * 0.4), r * 0.27);
    set.rotation.set(Math.sin(a) * 0.14, a, -Math.cos(a) * 0.14);
    set.updateMatrix();
    const one = tongue.clone().applyMatrix4(set.matrix);
    const c = new THREE.Color(TONGUES[layer]);
    one.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: one.attributes.position.count }, () => [c.r, c.g, c.b]).flat()), 3));
    bundles[i % parts].push(one);
  }
  for (const bundle of bundles) {
    const m = new THREE.Mesh(mergeGeometries(bundle)!, keep('flame', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false })));
    for (const one of bundle) one.dispose();
    m.name = 'flame';
    m.userData.mergeUnit = true; // it moves on its own
    m.position.set(...at);
    g.add(m);
  }
}

const SPARKS = 24;

/** The sparks over a bonfire that stands at the group's origin; `animateFestivalDecor` lifts them. */
export function sparks(g: THREE.Object3D): void {
  const points = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)),
    keep('sparks', () => new THREE.PointsMaterial({ color: '#ffc060', size: 0.05, transparent: true, depthWrite: false })),
  );
  points.name = 'sparks';
  points.frustumCulled = false;
  g.add(points);
}

/** How strongly the fires burn: low in the day, full after dark (`dayFraction` from the store). */
export function bonfireLevel(dayFraction: number): number {
  return 0.35 + 0.65 * Math.min(1, Math.max(0, (dayFraction - 0.6) / 0.2));
}

/** Flickers the flames, lifts the sparks and turns the firelight up with the dusk; the rest of a festival stands still. Call once a frame. */
export function animateFestivalDecor(group: THREE.Group, time: number, dayFraction: number): void {
  const level = bonfireLevel(dayFraction);
  const night = (level - 0.35) / 0.65;
  let burning = group.userData.burning as { flames: THREE.Object3D[]; sparks: THREE.Points[] } | undefined;
  if (!burning) {
    const found = (burning = group.userData.burning = { flames: [] as THREE.Object3D[], sparks: [] as THREE.Points[] });
    group.traverse((o) => {
      if (o.name === 'flame') found.flames.push(o);
      if (o.name === 'sparks') found.sparks.push(o as THREE.Points);
    });
  }
  burning.flames.forEach((flame, i) => {
    flame.scale.y = level * (1 + 0.12 * Math.sin(time * 9 + i * 2.3) + 0.07 * Math.sin(time * 17 + i));
  });
  for (const points of burning.sparks) {
    const pos = points.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const age = (time * (0.35 + (i % 5) * 0.08) + i / pos.count) % 1; // each spark rises, then starts over at the fire
      pos.setXYZ(i, Math.sin(i * 12.9 + time * 0.7) * 0.25 * age, 0.7 + age * 1.8, Math.cos(i * 7.3 + time * 0.6) * 0.25 * age);
    }
    pos.needsUpdate = true;
    (points.material as THREE.PointsMaterial).opacity = 0.15 + 0.85 * night;
  }
  for (const [m, strength] of lights) m.opacity = strength * (0.15 + 0.85 * night);
}
