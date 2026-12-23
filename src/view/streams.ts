import * as THREE from 'three';
import type { Season } from '../sim/calendar';
import { pathCrossings, type Crossing } from '../sim/crossings';
import type { GameMap, Stream } from '../sim/map';
import balance from '../sim/balance.json';
import { mat } from './materials';
import { freeze } from './staticMatrix';
import { waterMaterial } from './water';

/** How far in from a bank the water is fully opaque, in world units; the foam band sits within it. */
const EDGE = balance.map.streams.look.edge;
/** A hair above the lake's water, so a river's mouth does not flicker against it. */
const LIFT = balance.map.streams.look.lift;

/**
 * The water of a river or creek as a flat ribbon along its centreline, each point at its own water level. Three vertices
 * a point (left bank, middle, right bank). The uvs carry the distance in from the bank (0 at the bank, 1 from `EDGE` in),
 * which the shared alpha map turns into the soft edge and foam band the lake's shore mask gives the lake.
 */
export function streamRibbon(s: Stream): THREE.BufferGeometry {
  const n = s.points.length;
  const pos = new Float32Array(n * 9);
  const uv = new Float32Array(n * 6);
  const normal = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const a = s.points[Math.max(0, i - 1)];
    const b = s.points[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const nz = (b[0] - a[0]) / len;
    const half = s.widths[i] / 2;
    const [x, z] = s.points[i];
    const y = s.levels[i] + LIFT;
    const mid = Math.min(1, half / EDGE);
    const row = [
      [x + nx * half, z + nz * half, 0],
      [x, z, mid],
      [x - nx * half, z - nz * half, 0],
    ];
    row.forEach(([px, pz, u], k) => {
      const o = (i * 3 + k) * 3;
      pos.set([px, y, pz], o);
      normal.set([0, 1, 0], o);
      uv.set([u, i / (n - 1)], (i * 3 + k) * 2);
    });
  }
  const index: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const L0 = i * 3;
    const C0 = L0 + 1;
    const R0 = L0 + 2;
    const L1 = L0 + 3;
    const C1 = L0 + 4;
    const R1 = L0 + 5;
    index.push(L0, L1, C0, C0, L1, C1, C0, C1, R0, R0, C1, R1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** A one-row alpha map: the water is half clear at the bank, as the lake's blurred mask is at its shore, and opaque further in. */
function bankMask(): THREE.DataTexture {
  const w = 32;
  const data = new Uint8Array(w * 4);
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    const v = Math.round((0.5 + 0.5 * (t * t * (3 - 2 * t))) * 255);
    data.set([v, v, v, v], i * 4);
  }
  const tex = new THREE.DataTexture(data, w, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** The rivers and creeks of a map, with the lake's water look (ripples, sky mirror, foam at the banks, ice in winter). */
export function buildStreams(map: Pick<GameMap, 'streams'>): {
  group: THREE.Group;
  setSeason: (s: Season) => void;
  setSky: (c: THREE.ColorRepresentation) => void;
} {
  const group = new THREE.Group();
  group.name = 'streams';
  const surface = waterMaterial();
  surface.material.alphaMap = bankMask();
  for (const s of map.streams ?? []) {
    const mesh = new THREE.Mesh(streamRibbon(s), surface.material);
    mesh.name = 'stream';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  freeze(group);
  return { group, setSeason: surface.setSeason, setSky: surface.setSky };
}

function bridgeModel(c: Crossing): THREE.Group {
  const g = new THREE.Group();
  g.name = 'bridge';
  const planks = mat('#8a6a45', { map: 'planks' });
  const wood = mat('#5a4030');
  const span = c.length + 1.2;
  const width = balance.paths.width + 0.3;
  const count = Math.ceil(span / 0.18);
  const deck = new THREE.BoxGeometry(0.17, 0.04, width);
  for (let i = 0; i < count; i++) {
    const plank = new THREE.Mesh(deck, planks);
    plank.position.set((i - (count - 1) / 2) * (span / count), 0, 0);
    plank.castShadow = plank.receiveShadow = true;
    g.add(plank);
  }
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.03, 0.04), wood);
    rail.position.set(0, 0.2, (side * width) / 2);
    rail.castShadow = rail.receiveShadow = true;
    g.add(rail);
    for (const end of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.05), wood);
      post.position.set((end * (span - 0.1)) / 2, 0.1, (side * width) / 2);
      post.castShadow = post.receiveShadow = true;
      g.add(post);
    }
  }
  g.position.set(c.x, c.level + 0.12, c.y);
  g.rotation.y = -c.angle;
  return g;
}

function fordModel(c: Crossing): THREE.Group {
  const g = new THREE.Group();
  g.name = 'ford';
  const stone = mat('#8f8a80', { flat: true });
  const geometry = new THREE.DodecahedronGeometry(0.13, 0);
  const count = Math.max(3, Math.round((c.length + 0.8) / 0.4));
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geometry, stone);
    // Spread along the street, a little off its line, each a different squat size.
    const k = Math.sin(i * 12.9898 + c.x * 78.233 + c.y * 37.719) * 43758.5453;
    const r = k - Math.floor(k);
    m.position.set((i - (count - 1) / 2) * 0.4, -0.04, (r - 0.5) * 0.25);
    m.scale.set(1.1 + r * 0.5, 0.45, 0.9 + r * 0.4);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(c.x, c.level, c.y);
  g.rotation.y = -c.angle;
  return g;
}

/** Plank bridges over rivers and stepping stones across creeks, wherever a street crosses one; `update` rebuilds them when the streets change. */
export function buildCrossings(): { group: THREE.Group; update: (map: Pick<GameMap, 'paths' | 'streams'>) => void } {
  const group = new THREE.Group();
  group.name = 'crossings';
  let key = '';
  // A path that changes is a new object (or array), so the same objects mean the same crossings.
  let seen: readonly unknown[] = [];
  const update = (map: Pick<GameMap, 'paths' | 'streams'>) => {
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
    for (const c of crossings) group.add(c.kind === 'bridge' ? bridgeModel(c) : fordModel(c));
    freeze(group);
  };
  return { group, update };
}
