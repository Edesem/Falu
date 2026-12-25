/** The paths marked out but not yet paved: a pale ribbon from the end of what the builders have laid. */
import * as THREE from 'three';
import balance from '../sim/balance.json';
import type { GameMap, Path } from '../sim/map';
import { pathSamples, pointAtLength } from '../sim/paths';
import { markOverlay } from './aoLayer';
import { ribbonGeometry } from './pathRibbon';
import { terrainHeight } from '../sim/terrain';

const P = balance.paths;

/** The samples of a path still to be paved, from the end of what is laid; empty for a finished one. */
export function unlaidSamples(path: Path): [number, number][] {
  if (path.built === undefined) return [];
  const line = pathSamples(path);
  const from = Math.floor(path.built + 1e-9) * P.sectionLength;
  const out: [number, number][] = [pointAtLength(line, from)];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (run > from) out.push(line[i]);
  }
  return out;
}

/** One mesh per unpaved path; `update` rebuilds only when a path or what is laid of it changes. */
export function buildPlannedPaths(): { group: THREE.Group; update: (map: GameMap) => void } {
  const group = new THREE.Group();
  group.name = 'planned-paths';
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const colour = new THREE.Color('#e8d3a2');
  let key = '';
  const update = (map: GameMap) => {
    const planned = map.paths.filter((p) => p.built !== undefined);
    const next = planned.map((p) => `${p.id}:${Math.floor(p.built!)}`).join();
    if (next === key) return;
    key = next;
    group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    group.clear();
    for (const path of planned) {
      const g = ribbonGeometry(unlaidSamples(path), path.width, P.softEdge, (x, y) => terrainHeight(map, x, y), 0.02);
      const colours = new Float32Array(g.alpha.length * 4);
      g.alpha.forEach((a, i) => colours.set([colour.r, colour.g, colour.b, a * 0.45], i * 4));
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4));
      geometry.setIndex(new THREE.BufferAttribute(g.indices, 1));
      const mesh = new THREE.Mesh(geometry, material);
      markOverlay(mesh);
      mesh.renderOrder = 2;
      group.add(mesh);
    }
  };
  return { group, update };
}
