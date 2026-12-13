import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import balance from '../sim/balance.json';
import { distanceToPolygon, polygonArea } from '../sim/geom';
import type { GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { bankPoint } from '../sim/world';
import { mat } from './materials';
import { freeze } from './staticMatrix';
import { withRim } from './rimLight';
import { waterMaterial } from './water';
import { fbm, hash2, stream } from './noise';
import { densityAt, forestDensity } from './forestDensity';
import { treeStage, type TreeStage } from '../sim/nodes';
import { treeLook, type TreeLook } from './treeLook';

const FULL_LOOK = treeLook('mature');
const HIDDEN_LOOK: TreeLook = { trunkWidth: 0.001, trunkHeight: 0.001, crown: 0.001 };

interface TreeSpot {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  tint: number;
  conifer: boolean;
  /** The tree node a forest tree stands for; hill woods have none. */
  nodeId?: number;
  /** How grown the tree looks now (`treeLook`); starts full. */
  look?: TreeLook;
}

function coniferGeometry(): THREE.BufferGeometry {
  const tiers = [
    [0.42, 0.55, 0.5],
    [0.33, 0.48, 0.82],
    [0.22, 0.42, 1.1],
  ].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0).toNonIndexed());
  return mergeGeometries(tiers)!;
}

function broadleafGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.36, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 0.85 + hash2(Math.round(p.getX(i) * 100), Math.round(p.getY(i) * 100) + Math.round(p.getZ(i) * 31)) * 0.3;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.9 + 0.78, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

const FOLIAGE: Record<Season, { conifer: string; broad: string[] | null }> = {
  spring: { conifer: '#2f5a2c', broad: ['#6fa845', '#7fb84f', '#5e9a3e'] },
  summer: { conifer: '#2a5228', broad: ['#4f8a35', '#5a9438', '#467d30'] },
  autumn: { conifer: '#2d4f2a', broad: ['#d18a2e', '#c4552a', '#e0b23a', '#9a6a2a'] },
  winter: { conifer: '#b9c9c8', broad: null },
};

/** Forest where the tree nodes stand and woods on the surrounding hills. */
export function buildTrees(s: GameState): {
  group: THREE.Group;
  recolor: (season: Season) => void;
  /** Draws only the trees on explored ground (`seen` answers for a world point); the rest are left out of the draw calls. */
  applyFog: (seen: (x: number, z: number) => boolean) => void;
  /** Stands every tree on the land again, after builders levelled a site beside the forest. */
  reseat: (map: GameMap) => void;
  /** Redraws trees whose stage changed (cut to stumps, regrown to young or mature); cheap when nothing changed. */
  update: (s: GameState) => void;
  /** The id of the tree node a ray hit on the forest stands for, if any. */
  treeNodeAt: (hit: THREE.Intersection) => number | undefined;
} {
  const { width, height } = s.map;
  const spots: TreeSpot[] = [];
  const rnd = stream(42);
  for (const node of s.nodes) {
    // Planted trees are drawn by the view's own small models, which grow with their age.
    if (node.kind !== 'tree' || node.plantedOn !== undefined) continue;
    const n = 2 + (hash2(node.x, node.y, 1) < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const x = node.x + (rnd() - 0.5) * 0.7;
      const z = node.y + (rnd() - 0.5) * 0.7;
      spots.push({
        x,
        y: terrainHeight(s.map, x, z),
        z,
        scale: 0.75 + rnd() * 0.55,
        rot: rnd() * 6.28,
        tint: rnd(),
        conifer: rnd() < 0.72,
        nodeId: node.id,
      });
    }
  }
  const density = forestDensity(
    s.nodes.filter((n) => n.kind === 'tree'),
    width,
    height,
  );
  // Woods on the hills: dense behind the map's own forest edges, patchy elsewhere.
  for (let i = 0; i < 5200; i++) {
    const x = -45 + rnd() * (width + 90);
    const z = -40 + rnd() * (height + 80);
    const out = x < -0.3 || z < -0.3 || x > width + 0.3 || z > height + 0.3;
    if (!out) continue;
    const dist = Math.hypot(Math.max(0, -x, x - width), Math.max(0, -z, z - height));
    const dens = fbm(x * 0.08, z * 0.08, 3, 4);
    // Dense where the map's own forest reaches its edge: how thickly trees stand at the nearest point of the map.
    const behindForest = densityAt(density, Math.min(width, Math.max(0, x)), Math.min(height, Math.max(0, z))) > 0.3 ? 0.35 : 0;
    if (dens + behindForest < 0.52 + Math.max(0, 0.15 - dist * 0.05)) continue;
    spots.push({
      x,
      y: terrainHeight(s.map, x, z),
      z,
      scale: 0.9 + rnd() * 0.8,
      rot: rnd() * 6.28,
      tint: rnd(),
      conifer: rnd() < (dist > 8 ? 0.8 : 0.6),
    });
  }

  const allSpots = spots;
  let conifers = spots.filter((t) => t.conifer);
  let broad = spots.filter((t) => !t.conifer);
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6).translate(0, 0.25, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat('#5a4030'), spots.length);
  const cones = new THREE.InstancedMesh(coniferGeometry(), withRim(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })), conifers.length);
  const blobs = new THREE.InstancedMesh(broadleafGeometry(), withRim(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })), broad.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const trunkScale = (t: TreeSpot, tall: number) => {
    const l = t.look ?? FULL_LOOK;
    return new THREE.Vector3(t.scale * l.trunkWidth, t.scale * l.trunkHeight * tall, t.scale * l.trunkWidth);
  };
  const crownScale = (t: TreeSpot) => new THREE.Vector3().setScalar(t.scale * (t.look ?? FULL_LOOK).crown);
  /** Whether the broadleaf trunks are drawn taller for winter, so every redraw keeps them so. */
  let winterTrunks = false;
  const place = (mesh: THREE.InstancedMesh, list: TreeSpot[], offset = 0, broadTrunks = false) =>
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      // Broadleaf trunks (after the conifers') stand taller in winter, bare of leaves.
      const k = mesh === trunks ? trunkScale(t, broadTrunks && winterTrunks ? 1.6 : 1) : crownScale(t);
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, k);
      mesh.setMatrixAt(i + offset, m);
    });
  place(trunks, conifers);
  place(trunks, broad, conifers.length, true);
  place(cones, conifers);
  place(blobs, broad);
  for (const mesh of [trunks, cones, blobs]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
  }
  const group = new THREE.Group();
  group.add(trunks, cones, blobs);

  const c = new THREE.Color();
  let lookSeason: Season | null = null;
  const recolor = (season: Season) => {
    lookSeason = season;
    winterTrunks = season === 'winter';
    const f = FOLIAGE[season];
    conifers.forEach((t, i) => {
      c.set(f.conifer).multiplyScalar(0.8 + t.tint * 0.4);
      cones.setColorAt(i, c);
    });
    blobs.visible = !!f.broad;
    if (f.broad) {
      broad.forEach((t, i) => {
        c.set(f.broad![Math.floor(t.tint * f.broad!.length)]).multiplyScalar(0.85 + hash2(i, 3) * 0.3);
        blobs.setColorAt(i, c);
      });
      blobs.instanceColor!.needsUpdate = true;
    }
    cones.instanceColor!.needsUpdate = true;
    // Bare branches in winter: thin the broadleaf trunks out a little taller.
    broad.forEach((t, i) => {
      const k = season === 'winter' ? 1.6 : 1;
      q.setFromAxisAngle(up, t.rot);
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, trunkScale(t, k));
      trunks.setMatrixAt(conifers.length + i, m);
    });
    trunks.instanceMatrix.needsUpdate = true;
  };
  /** Redraws every instance from the spots' current heights and looks. */
  const replace = () => {
    place(trunks, conifers);
    place(trunks, broad, conifers.length, true);
    place(cones, conifers);
    place(blobs, broad);
    if (winterTrunks) recolor('winter');
    for (const mesh of [trunks, cones, blobs]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  const reseat = (map: GameMap) => {
    for (const t of spots) t.y = terrainHeight(map, t.x, t.z);
    replace();
  };
  const stages = new Map<number, TreeStage | 'gone'>();
  let seenDay = -1;
  let seenCount = -1;
  let seenStock = -1;
  const update = (state: GameState) => {
    // Redrawn on a new day, when nodes appear or vanish mid-day (a stump cleared by planting), or when wood is cut
    // mid-day (stock only falls within a day, so its total changes); a load of an earlier day starts afresh.
    if (state.day < seenDay) stages.clear();
    let stock = 0;
    for (const n of state.nodes) if (n.kind === 'tree') stock += n.amount;
    if (state.day === seenDay && state.nodes.length === seenCount && stock === seenStock) return;
    seenDay = state.day;
    seenCount = state.nodes.length;
    seenStock = stock;
    let changed = false;
    for (const n of state.nodes) {
      if (n.kind !== 'tree' || n.plantedOn !== undefined) continue;
      const stage = treeStage(state, n);
      if (stages.get(n.id) === stage) continue;
      stages.set(n.id, stage);
      for (const t of byNode.get(n.id) ?? []) t.look = treeLook(stage);
      changed = true;
    }
    // A node that is gone (a stump cleared by planting or a path) leaves its spot hidden rather than frozen as a stump.
    const present = new Set(state.nodes.map((n) => n.id));
    for (const [id, spotList] of byNode)
      if (!present.has(id) && stages.get(id) !== 'gone') {
        stages.set(id, 'gone');
        for (const t of spotList) t.look = HIDDEN_LOOK;
        changed = true;
      }
    if (changed) replace();
  };
  const byNode = new Map<number, TreeSpot[]>();
  for (const t of spots) if (t.nodeId !== undefined) byNode.set(t.nodeId, [...(byNode.get(t.nodeId) ?? []), t]);
  const spotsOf = new Map<THREE.Object3D, TreeSpot[]>([
    [trunks, [...conifers, ...broad]],
    [cones, conifers],
    [blobs, broad],
  ]);
  /**
   * Draws only the trees standing where `seen` says the land is explored: the instance lists are packed with the
   * visible trees and the meshes' counts cut to match, so hidden woods cost the GPU nothing.
   */
  const applyFog = (seen: (x: number, z: number) => boolean) => {
    const live = allSpots.filter((t) => seen(t.x, t.z));
    conifers = live.filter((t) => t.conifer);
    broad = live.filter((t) => !t.conifer);
    trunks.count = live.length;
    cones.count = conifers.length;
    blobs.count = broad.length;
    spotsOf.set(trunks, [...conifers, ...broad]);
    spotsOf.set(cones, conifers);
    spotsOf.set(blobs, broad);
    replace();
    if (lookSeason) recolor(lookSeason);
    for (const mesh of [cones, blobs]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  const treeNodeAt = (hit: THREE.Intersection) => {
    const spot = hit.instanceId === undefined ? undefined : spotsOf.get(hit.object)?.[hit.instanceId];
    return spot?.look === HIDDEN_LOOK ? undefined : spot?.nodeId;
  };
  return { group: freeze(group), recolor, applyFog, reseat, update, treeNodeAt };
}

/** Rocks and bushes dotted around the hills and the forest edge. */
export function buildRocks(s: GameState): THREE.InstancedMesh {
  const { width, height } = s.map;
  const rnd = stream(7);
  const density = forestDensity(
    s.nodes.filter((n) => n.kind === 'tree'),
    width,
    height,
  );
  const spots: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const x = -20 + rnd() * (width + 40);
    const z = -20 + rnd() * (height + 40);
    if (x > -0.5 && z > -0.5 && x < width + 0.5 && z < height + 0.5) {
      if (densityAt(density, x, z) < 0.3) continue;
    }
    spots.push([x, terrainHeight(s.map, x, z), z]);
  }
  const geo = new THREE.DodecahedronGeometry(0.12, 0);
  const rocks = new THREE.InstancedMesh(geo, mat('#8f8a80', { flat: true }), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  spots.forEach(([x, y, z], i) => {
    q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3));
    const k = 0.6 + rnd() * 1.6;
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(k * 1.3, k * 0.7, k));
    rocks.setMatrixAt(i, m);
  });
  rocks.castShadow = rocks.receiveShadow = true;
  return freeze(rocks);
}

/**
 * The water's alpha: the lake polygon filled white and blurred, so the water fades out toward its edge. The mask covers
 * the polygon's bounding box, which the water mesh's UVs map onto.
 */
function shoreMask(points: [number, number][], x0: number, z0: number, w: number, h: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const PX = 16;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * PX);
  c.height = Math.ceil(h * PX);
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.filter = `blur(${PX * 0.18}px)`;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  points.forEach(([x, z], i) => (i ? ctx.lineTo((x - x0) * PX, (z - z0) * PX) : ctx.moveTo((x - x0) * PX, (z - z0) * PX)));
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

/** The village lake, shaped by the map's lake polygon: rippling water in summer, ice in winter, with lily pads and a jetty. */
export function buildPond(map: GameMap): {
  group: THREE.Group;
  setSeason: (s: Season) => void;
  animate: (t: number) => void;
  /** The sky colour the water mirrors. */
  setSky: (c: THREE.ColorRepresentation) => void;
  /** Whether the boat is out and rocking, so its shadow moves with real time. */
  rocking: () => boolean;
} {
  const poly = map.regions.find((r) => r.kind === 'pond');
  const level = map.waterLevel ?? 0;
  const group = new THREE.Group();
  group.position.y = level;
  if (!poly) return { group, setSeason: () => {}, animate: () => {}, setSky: () => {}, rocking: () => false };
  const points = poly.points;

  const x0 = Math.min(...points.map((p) => p[0]));
  const z0 = Math.min(...points.map((p) => p[1]));
  const w = Math.max(...points.map((p) => p[0])) - x0;
  const h = Math.max(...points.map((p) => p[1])) - z0;
  const mask = shoreMask(points, x0, z0, w, h);
  // The shape lies in the XY plane and the mesh is laid flat, which sends shape y to world -z.
  const geometry = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))));
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - x0) / w, (pos.getY(i) + z0 + h) / h);
  const surface = waterMaterial();
  surface.material.alphaMap = mask;
  const water = new THREE.Mesh(geometry, surface.material);
  water.name = 'water';
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.02, 0);
  water.receiveShadow = true;
  group.add(water);

  const pads = new THREE.Group();
  pads.name = 'pads';
  const rnd = stream(3);
  const padCount = Math.min(14, Math.floor(polygonArea(points) * 1.5));
  for (let i = 0, tries = 0; i < padCount && tries < 200; tries++) {
    const px = x0 + rnd() * w;
    const pz = z0 + rnd() * h;
    if (distanceToPolygon([px, pz], points) > -0.2) continue;
    i++;
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.09 + rnd() * 0.05, 10, 0.4, Math.PI * 1.8), mat('#4f8a3a'));
    pad.rotation.set(-Math.PI / 2, 0, rnd() * 6);
    pad.position.set(px, 0.027, pz);
    pad.receiveShadow = true;
    pads.add(pad);
    if (rnd() < 0.35) {
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#f6d6e6'));
      flower.position.set(pad.position.x + 0.02, 0.045, pad.position.z);
      flower.receiveShadow = true;
      pads.add(flower);
    }
  }
  group.add(pads);

  // A little wooden jetty for the fishers, from a dry bank out over the water.
  const jetty = new THREE.Group();
  jetty.name = 'jetty';
  // Start on the dry bank at the lake vertex nearest the village and point toward the lake's middle.
  const C = map.clearing ?? balance.map.clearing;
  const home = [C.x + C.w / 2, C.y + C.h / 2];
  let near = 0;
  points.forEach((p, i) => {
    if (Math.hypot(p[0] - home[0], p[1] - home[1]) < Math.hypot(points[near][0] - home[0], points[near][1] - home[1])) near = i;
  });
  const [bx, bz] = bankPoint(poly, near, 0.3);
  const [vx, vz] = points[near];
  jetty.position.set(bx, 0, bz);
  jetty.rotation.y = -Math.atan2(vz - bz, vx - bx);
  for (let i = 0; i < 5; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.4), mat('#8a6a45', { map: 'planks' }));
    plank.position.set(i * 0.17, 0.07, 0);
    plank.castShadow = plank.receiveShadow = true;
    jetty.add(plank);
  }
  for (const x of [0, 0.7]) for (const z of [-0.18, 0.18]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), mat('#5a4030'));
    post.position.set(x, 0.03, z);
    post.receiveShadow = true;
    jetty.add(post);
  }
  const boat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }));
  boat.scale.set(0.4, 0.22, 0.16);
  boat.position.set(0.95, 0.05, 0.35);
  boat.castShadow = boat.receiveShadow = true;
  jetty.add(boat);
  group.add(jetty);
  freeze(group);
  // animate() moves these every frame.
  pads.matrixAutoUpdate = true;
  boat.matrixAutoUpdate = true;

  let frozen = false;
  const setSeason = (s: Season) => {
    frozen = s === 'winter';
    pads.visible = !frozen && s !== 'autumn';
    boat.visible = !frozen;
    surface.setSeason(s);
  };
  const animate = (t: number) => {
    if (frozen) return;
    pads.position.y = Math.sin(t * 1.3) * 0.002;
    boat.rotation.z = Math.sin(t * 0.9) * 0.05;
  };
  return { group, setSeason, animate, setSky: surface.setSky, rocking: () => !frozen };
}
