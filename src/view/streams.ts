import * as THREE from 'three';
import { deckProfile, deckSpan, pathCrossings, type Crossing } from '../sim/crossings';
import type { GameMap } from '../sim/map';
import { terrainHeight } from '../sim/terrain';
import { mat } from './materials';
import { freeze } from './staticMatrix';

/** How far apart a bridge's piers stand, and how far they are driven into the bed. */
const PIER_EVERY = 1.7;
const PIER_FOOT = 0.25;

/** A plank bridge from bank to bank, humped over the water, with rails along it and piers down to the bed. */
function bridgeModel(map: GameMap, c: Crossing): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridge';
  const planks = mat('#8a6a45', { map: 'planks' });
  const wood = mat('#5a4030');
  const span = deckSpan(c);
  const width = c.pathWidth + 0.3;
  const deckAt = deckProfile(map, c);
  /** The deck's height over the group's origin, and its slope. */
  const y = (along: number) => deckAt(along) - c.level;
  const slope = (along: number) => Math.atan2(y(along + 0.1) - y(along - 0.1), 0.2);
  const add = (m: THREE.Mesh) => {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  const count = Math.ceil(span / 0.18);
  const deck = new THREE.BoxGeometry(0.17, 0.05, width);
  for (let i = 0; i < count; i++) {
    const along = (i - (count - 1) / 2) * (span / count);
    const plank = new THREE.Mesh(deck, planks);
    plank.position.set(along, y(along) - 0.03, 0);
    plank.rotation.z = slope(Math.max(-span / 2 + 0.1, Math.min(span / 2 - 0.1, along)));
    add(plank);
  }
  // Beams under the deck and rails over it, in short lengths that follow the hump.
  const pieces = Math.max(4, Math.round(span / 0.8));
  const piece = span / pieces;
  const rail = new THREE.BoxGeometry(piece + 0.04, 0.035, 0.045);
  const beam = new THREE.BoxGeometry(piece + 0.04, 0.09, 0.09);
  const post = new THREE.BoxGeometry(0.05, 0.3, 0.05);
  for (const side of [-1, 1]) {
    const z = (side * width) / 2;
    for (let i = 0; i < pieces; i++) {
      const [a, b] = [-span / 2 + i * piece, -span / 2 + (i + 1) * piece];
      const tilt = Math.atan2(y(b) - y(a), piece);
      const mid = (y(a) + y(b)) / 2;
      for (const [shape, lift, inset] of [[rail, 0.27, 0], [beam, -0.1, 0.08 * side]] as const) {
        const m = new THREE.Mesh(shape, wood);
        m.position.set((a + b) / 2, mid + lift, z - inset);
        m.rotation.z = tilt;
        add(m);
      }
    }
    for (let i = 0; i <= pieces; i++) {
      const along = Math.max(-span / 2 + 0.05, Math.min(span / 2 - 0.05, -span / 2 + i * piece));
      const m = new THREE.Mesh(post, wood);
      m.position.set(along, y(along) + 0.13, z);
      add(m);
    }
  }
  // Pairs of piers with a cross-tie, standing on the bed.
  const pairs = Math.max(1, Math.floor(c.length / PIER_EVERY));
  for (let i = 0; i < pairs; i++) {
    const along = (i - (pairs - 1) / 2) * (c.length / pairs);
    const top = y(along) - 0.08;
    for (const side of [-1, 1]) {
      const z = side * (width / 2 - 0.1);
      const bed = terrainHeight(map, c.x + Math.cos(c.angle) * along - Math.sin(c.angle) * z, c.y + Math.sin(c.angle) * along + Math.cos(c.angle) * z) - c.level - PIER_FOOT;
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, top - bed, 7), wood);
      pier.position.set(along, (top + bed) / 2, z);
      add(pier);
    }
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, width), wood);
    tie.position.set(along, top - 0.06, 0);
    add(tie);
  }
  g.position.set(c.x, c.level, c.y);
  g.rotation.y = -c.angle;
  return g;
}

function fordModel(c: Crossing): THREE.Group {
  const g = new THREE.Group();
  g.name = 'ford';
  const stone = mat('#8f8a80', { flat: true });
  const geometry = new THREE.DodecahedronGeometry(0.17, 0);
  const count = Math.max(3, Math.round((c.length + 0.8) / 0.4));
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geometry, stone);
    // Spread along the street, a little off its line, each a different squat size.
    const k = Math.sin(i * 12.9898 + c.x * 78.233 + c.y * 37.719) * 43758.5453;
    const r = k - Math.floor(k);
    m.position.set((i - (count - 1) / 2) * 0.4, -0.07, (r - 0.5) * 0.25);
    m.scale.set(1 + r * 0.4, 0.62, 1 + r * 0.5);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(c.x, c.level, c.y);
  g.rotation.y = -c.angle;
  return g;
}

/** Plank bridges over rivers and stepping stones across creeks, wherever a street crosses one; `update` rebuilds them when the streets change. */
export function buildCrossings(): { group: THREE.Group; update: (map: GameMap) => void } {
  const group = new THREE.Group();
  group.name = 'crossings';
  let key = '';
  // A path that changes is a new object (or array), so the same objects mean the same crossings.
  let seen: readonly unknown[] = [];
  const update = (map: GameMap) => {
    const now = [map.streams, ...map.paths.flatMap((p) => [p.points, Math.floor(p.built ?? -1)])];
    if (now.length === seen.length && now.every((p, i) => p === seen[i])) return;
    seen = now;
    const crossings = pathCrossings(map);
    const next = JSON.stringify(crossings.map((c) => [c.kind, c.x, c.y, c.angle, c.length]));
    if (next === key) return;
    key = next;
    // Free what the old bridges and fords used on the graphics card (the materials are shared).
    group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    group.clear();
    for (const c of crossings) group.add(c.kind === 'bridge' ? bridgeModel(map, c) : fordModel(c));
    freeze(group);
  };
  return { group, update };
}
