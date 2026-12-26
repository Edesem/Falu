import * as THREE from 'three';
import { pathCrossings, type Crossing } from '../sim/crossings';
import type { GameMap } from '../sim/map';
import { mat } from './materials';
import { freeze } from './staticMatrix';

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

/** Stepping stones wherever a street crosses a creek; `update` lays them again when the streets change. The bridges over rivers are buildings (`bridgeModel.ts`). */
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
    const fords = pathCrossings({ ...map, bridges: [] });
    const next = JSON.stringify(fords.map((c) => [c.x, c.y, c.angle, c.length]));
    if (next === key) return;
    key = next;
    // Free what the old fords used on the graphics card (the materials are shared).
    group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    group.clear();
    for (const c of fords) group.add(fordModel(c));
    freeze(group);
  };
  return { group, update };
}
