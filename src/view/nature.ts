import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Season } from '../sim/calendar';
import { NEIGHBOURS, tileAt, type GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { mat } from './materials';
import { fbm, hash2, stream } from './noise';

interface TreeSpot {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  tint: number;
  conifer: boolean;
  /** The map tile of a forest tree, whose tree node it stands for; hill woods have none. */
  tile?: [number, number];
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

/** Forest on the map's forest tiles and woods on the surrounding hills. */
export function buildTrees(s: GameState): {
  group: THREE.Group;
  recolor: (season: Season) => void;
  /** Stands every tree on the land again, after builders levelled a site beside the forest. */
  reseat: (map: GameMap) => void;
  /** The id of the tree node a ray hit on the forest stands for, if any. */
  treeNodeAt: (state: GameState, hit: THREE.Intersection) => number | undefined;
} {
  const { width, height } = s.map;
  const spots: TreeSpot[] = [];
  const rnd = stream(42);
  s.map.tiles.forEach((t, i) => {
    if (t.terrain !== 'forest') return;
    const tx = i % width;
    const ty = Math.floor(i / width);
    const n = 2 + (hash2(tx, ty, 1) < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const x = tx + 0.15 + rnd() * 0.7;
      const z = ty + 0.15 + rnd() * 0.7;
      spots.push({
        x,
        y: terrainHeight(s.map, x, z),
        z,
        scale: 0.75 + rnd() * 0.55,
        rot: rnd() * 6.28,
        tint: rnd(),
        conifer: rnd() < 0.72,
        tile: [tx, ty],
      });
    }
  });
  // Woods on the hills: dense behind the map's own forest edges, patchy elsewhere.
  for (let i = 0; i < 5200; i++) {
    const x = -45 + rnd() * (width + 90);
    const z = -40 + rnd() * (height + 80);
    const out = x < -0.3 || z < -0.3 || x > width + 0.3 || z > height + 0.3;
    if (!out) continue;
    const dist = Math.hypot(Math.max(0, -x, x - width), Math.max(0, -z, z - height));
    const dens = fbm(x * 0.08, z * 0.08, 3, 4);
    const edgeTile = s.map.tiles[Math.min(height - 1, Math.max(0, Math.floor(z))) * width + Math.min(width - 1, Math.max(0, Math.floor(x)))];
    const behindForest = edgeTile.terrain === 'forest' ? 0.35 : 0;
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

  const conifers = spots.filter((t) => t.conifer);
  const broad = spots.filter((t) => !t.conifer);
  const trunkGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6).translate(0, 0.25, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat('#5a4030'), spots.length);
  const cones = new THREE.InstancedMesh(coniferGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), conifers.length);
  const blobs = new THREE.InstancedMesh(broadleafGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), broad.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (mesh: THREE.InstancedMesh, list: TreeSpot[], offset = 0) =>
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, new THREE.Vector3(t.scale, t.scale, t.scale));
      mesh.setMatrixAt(i + offset, m);
    });
  place(trunks, conifers);
  place(trunks, broad, conifers.length);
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
  /** Whether the broadleaf trunks are drawn taller for winter, so a reseat keeps them so. */
  let winterTrunks = false;
  const recolor = (season: Season) => {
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
      m.compose(new THREE.Vector3(t.x, t.y - 0.02, t.z), q, new THREE.Vector3(t.scale, t.scale * k, t.scale));
      trunks.setMatrixAt(conifers.length + i, m);
    });
    trunks.instanceMatrix.needsUpdate = true;
  };
  const reseat = (map: GameMap) => {
    for (const t of spots) t.y = terrainHeight(map, t.x, t.z);
    place(trunks, conifers);
    place(trunks, broad, conifers.length);
    place(cones, conifers);
    place(blobs, broad);
    if (winterTrunks) recolor('winter');
    for (const mesh of [trunks, cones, blobs]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  const spotsOf = new Map<THREE.Object3D, TreeSpot[]>([
    [trunks, [...conifers, ...broad]],
    [cones, conifers],
    [blobs, broad],
  ]);
  const treeNodeAt = (state: GameState, hit: THREE.Intersection) => {
    const tile = hit.instanceId === undefined ? undefined : spotsOf.get(hit.object)?.[hit.instanceId]?.tile;
    if (!tile) return undefined;
    return state.nodes.find((n) => n.kind === 'tree' && n.x === tile[0] && n.y === tile[1])?.id;
  };
  return { group, recolor, reseat, treeNodeAt };
}

/** Rocks and bushes dotted around the hills and the forest edge. */
export function buildRocks(s: GameState): THREE.InstancedMesh {
  const { width, height } = s.map;
  const rnd = stream(7);
  const spots: [number, number, number][] = [];
  for (let i = 0; i < 260; i++) {
    const x = -20 + rnd() * (width + 40);
    const z = -20 + rnd() * (height + 40);
    if (x > -0.5 && z > -0.5 && x < width + 0.5 && z < height + 0.5) {
      const t = s.map.tiles[Math.floor(z) * width + Math.floor(x)];
      if (!t || t.terrain !== 'forest') continue;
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
  return rocks;
}

function rippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(128, 128);
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        // Tileable ripples from sines.
        const v =
          Math.sin((x / 128) * Math.PI * 6 + Math.sin((y / 128) * Math.PI * 4) * 1.5) * 0.5 +
          Math.sin((y / 128) * Math.PI * 10 + Math.sin((x / 128) * Math.PI * 2) * 2) * 0.5;
        const k = 128 + v * 60;
        const i = (y * 128 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = k;
        img.data[i + 3] = 255;
      }
    ctx.putImageData(img, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  return t;
}

/**
 * A soft cone of light over each pond tile, added up, for the water's alpha. Its half-way line runs along the
 * lake's outer tile edges but cuts its corners and steps, so the tiles read as one rounded shore.
 */
function shoreMask(cells: [number, number][], x0: number, z0: number, w: number, h: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const PX = 16;
  const c = document.createElement('canvas');
  c.width = w * PX;
  c.height = h * PX;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'lighter';
  for (const [x, z] of cells) {
    const cx = (x + 0.5 - x0) * PX;
    const cz = (z + 0.5 - z0) * PX;
    const g = ctx.createRadialGradient(cx, cz, 0, cx, cz, PX * 1.2);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - PX * 1.2, cz - PX * 1.2, PX * 2.4, PX * 2.4);
  }
  return new THREE.CanvasTexture(c);
}

/** The village lake, shaped by the map's pond tiles: rippling water in summer, ice in winter, with lily pads and a jetty. */
export function buildPond(map: GameMap): { group: THREE.Group; setSeason: (s: Season) => void; animate: (t: number) => void } {
  const { width } = map;
  const cells: [number, number][] = [];
  map.tiles.forEach((t, i) => {
    if (t.terrain === 'pond') cells.push([i % width, Math.floor(i / width)]);
  });
  const isPond = (x: number, z: number) => tileAt(map, x, z)?.terrain === 'pond';
  const level = map.waterLevel ?? 0;
  const group = new THREE.Group();
  group.position.y = level;
  if (!cells.length) return { group, setSeason: () => {}, animate: () => {} };

  // The lake's tiles and half a tile around them.
  const x0 = Math.min(...cells.map((c) => c[0])) - 0.5;
  const z0 = Math.min(...cells.map((c) => c[1])) - 0.5;
  const w = Math.max(...cells.map((c) => c[0])) + 1.5 - x0;
  const h = Math.max(...cells.map((c) => c[1])) + 1.5 - z0;
  const ripples = rippleTexture();
  ripples.repeat.set(w / 2.7, h / 2.7);
  const mask = shoreMask(cells, x0, z0, w, h);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      color: '#3d7aa6',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.9,
      bumpMap: ripples,
      bumpScale: 0.6,
      alphaMap: mask,
      alphaTest: mask ? 0.5 : 0,
    }),
  );
  water.name = 'water';
  water.rotation.x = -Math.PI / 2;
  water.position.set(x0 + w / 2, 0.02, z0 + h / 2);
  water.receiveShadow = true;
  group.add(water);

  const pads = new THREE.Group();
  pads.name = 'pads';
  const rnd = stream(3);
  for (let i = 0; i < Math.min(14, cells.length * 2); i++) {
    const [px, pz] = cells[Math.floor(rnd() * cells.length)];
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.09 + rnd() * 0.05, 10, 0.4, Math.PI * 1.8), mat('#4f8a3a'));
    pad.rotation.set(-Math.PI / 2, 0, rnd() * 6);
    pad.position.set(px + 0.2 + rnd() * 0.6, 0.027, pz + 0.2 + rnd() * 0.6);
    pads.add(pad);
    if (rnd() < 0.35) {
      const flower = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), mat('#f6d6e6'));
      flower.position.set(pad.position.x + 0.02, 0.045, pad.position.z);
      pads.add(flower);
    }
  }
  group.add(pads);

  // A little wooden jetty for the fishers, from a dry bank out over the water.
  const jetty = new THREE.Group();
  jetty.name = 'jetty';
  const banks: { x: number; z: number; dx: number; dz: number }[] = [];
  for (const [x, z] of cells)
    for (const [dx, dz] of NEIGHBOURS) if (tileAt(map, x - dx, z - dz)?.terrain === 'meadow' && isPond(x + dx, z + dz)) banks.push({ x, z, dx, dz });
  const bank = banks.sort((a, b) => b.dx - a.dx || a.z - b.z || a.x - b.x)[0];
  if (bank) {
    // Start just on the dry side of the shared edge and point into the lake.
    jetty.position.set(bank.x + 0.5 - bank.dx * 0.6, 0, bank.z + 0.5 - bank.dz * 0.6);
    jetty.rotation.y = -Math.atan2(bank.dz, bank.dx);
  } else jetty.visible = false;
  for (let i = 0; i < 5; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.4), mat('#8a6a45', { map: 'planks' }));
    plank.position.set(i * 0.17, 0.07, 0);
    plank.castShadow = plank.receiveShadow = true;
    jetty.add(plank);
  }
  for (const x of [0, 0.7]) for (const z of [-0.18, 0.18]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), mat('#5a4030'));
    post.position.set(x, 0.03, z);
    jetty.add(post);
  }
  const boat = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }));
  boat.scale.set(0.4, 0.22, 0.16);
  boat.position.set(0.95, 0.05, 0.35);
  boat.castShadow = true;
  jetty.add(boat);
  group.add(jetty);

  const wm = water.material as THREE.MeshStandardMaterial;
  let frozen = false;
  const setSeason = (s: Season) => {
    frozen = s === 'winter';
    pads.visible = !frozen && s !== 'autumn';
    boat.visible = !frozen;
    wm.color.set(frozen ? '#9fc3d8' : s === 'autumn' ? '#4a7090' : '#3d7aa6');
    wm.roughness = frozen ? 0.15 : 0.08;
    wm.opacity = frozen ? 0.97 : 0.9;
    wm.bumpScale = frozen ? 0.1 : 0.6;
  };
  const animate = (t: number) => {
    if (frozen) return;
    ripples.offset.set(t * 0.012, t * 0.008);
    pads.position.y = Math.sin(t * 1.3) * 0.002;
    boat.rotation.z = Math.sin(t * 0.9) * 0.05;
  };
  return { group, setSeason, animate };
}
