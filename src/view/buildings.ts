import * as THREE from 'three';
import { constructionStage } from '../sim/building';
import type { Season } from '../sim/calendar';
import { NEIGHBOURS, tileAt, type Building } from '../sim/map';
import type { GameState } from '../sim/state';
import { box, cyl, geo, mat, part } from './materials';
import { hash2 } from './noise';

const WOOD = '#6b4a2e';
const DARK_WOOD = '#4a3220';
const PLASTER = '#f7f3ea';
const RAW_CLAY = '#b99a76';
const PLINTH = '#8d8478';
const SNOW = '#f4f8fb';

export interface BuildingLook {
  season: Season;
  familyColor?: string;
  inhabited: boolean;
  festive: boolean;
}

/** Which way a building faces: local -z points to the street. */
export function facing(s: GameState, b: Building): number {
  const t = tileAt(s.map, b.x, b.y);
  const plot = t?.plotId !== undefined ? s.plots.find((p) => p.id === t.plotId) : undefined;
  if (plot && plot.tiles.length > 1) {
    const dx = plot.tiles[1][0] - plot.tiles[0][0];
    const dy = plot.tiles[1][1] - plot.tiles[0][1];
    return Math.atan2(dx, dy);
  }
  for (const [dx, dy] of NEIGHBOURS)
    for (let i = 0; i < b.w; i++)
      if (tileAt(s.map, b.x + dx + i, b.y + dy)?.street || tileAt(s.map, b.x + dx, b.y + dy + i)?.street)
        return Math.atan2(-dx, -dy);
  return 0;
}

function roofMaterial(kind: 'thatch' | 'shingle', season: Season): THREE.Material {
  if (season === 'winter') return mat(SNOW, { map: kind, rough: 0.8 });
  return kind === 'thatch' ? mat('#c9a463', { map: 'thatch' }) : mat('#7a5236', { map: 'shingle' });
}

/** A steep gable roof over a wall box of half-width hw and length len, ridge along z. */
function gableRoof(
  g: THREE.Object3D,
  hw: number,
  len: number,
  wallTop: number,
  rise: number,
  roof: THREE.Material,
  gableMat: THREE.Material,
  overhang = 0.07,
  cover = 1,
): void {
  const slope = Math.hypot(hw + overhang, rise + overhang * (rise / hw));
  const angle = Math.atan2(rise, hw);
  const L = len + overhang * 2;
  for (const side of [-1, 1]) {
    const w = slope * cover;
    const m = part(g, box(+w.toFixed(3), 0.035, +L.toFixed(3)), roof);
    // Hinge the slope at the ridge and let it fall outwards.
    const cx = side * (Math.cos(angle) * (slope - w / 2));
    const cy = wallTop + rise - Math.sin(angle) * (slope - w / 2) + 0.015;
    m.position.set(cx, cy, 0);
    m.rotation.z = -side * angle;
  }
  // Gable triangles (boarded, like Hungarian village gables).
  const tri = geo(`gable${hw},${rise}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-hw, 0);
    s.lineTo(hw, 0);
    s.lineTo(0, rise);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  });
  for (const end of [-1, 1]) {
    const m = part(g, tri, gableMat, 0, wallTop, end * (len / 2 + 0.002));
    m.rotation.y = end > 0 ? 0 : Math.PI;
  }
  // Ridge beam.
  part(g, box(0.04, 0.04, +(L + 0.02).toFixed(3)), mat(DARK_WOOD), 0, wallTop + rise + 0.03, 0);
}

function window(g: THREE.Object3D, shutters: string, x: number, y: number, z: number, rotY: number): void {
  const w = new THREE.Group();
  w.position.set(x, y, z);
  w.rotation.y = rotY;
  part(w, box(0.1, 0.12, 0.012), mat('#efe6d6'), 0, 0, 0);
  part(w, box(0.075, 0.095, 0.014), mat('#2c3a4a', { rough: 0.25 }), 0, 0, 0.002);
  part(w, box(0.075, 0.008, 0.016), mat('#efe6d6'), 0, 0, 0.004);
  for (const side of [-1, 1]) part(w, box(0.045, 0.12, 0.012), mat(shutters), side * 0.075, 0, 0.004);
  g.add(w);
}

/** The house of a family: whitewashed, steep roof with its gable to the street. */
function house(g: THREE.Group, b: Building, look: BuildingLook): void {
  const opts = b.house ?? { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };
  const large = opts.size === 'large';
  const hw = large ? 0.31 : 0.26;
  const len = large ? 0.86 : 0.74;
  const wallH = large ? 0.42 : 0.38;
  const plinth = 0.07;
  const z0 = -0.06;
  const body = new THREE.Group();
  body.position.z = z0;
  g.add(body);
  part(body, box(hw * 2 + 0.02, plinth, len + 0.02), mat(PLINTH, { map: 'stone' }), 0, plinth / 2, 0);
  part(body, box(hw * 2, wallH - plinth, len), mat(PLASTER, { map: 'plaster' }), 0, plinth + (wallH - plinth) / 2, 0);
  // A painted band under the eaves, typical of the region.
  part(body, box(hw * 2 + 0.004, 0.025, len + 0.004), mat(opts.shutters), 0, wallH - 0.04, 0);
  gableRoof(body, hw, len, wallH, large ? 0.44 : 0.4, roofMaterial(opts.roof, look.season), mat('#8a6040', { map: 'planks', side: THREE.DoubleSide }), opts.porch ? 0.14 : 0.07);
  if (look.season === 'winter') {
    // Icicle-ish eave line of snow.
    for (const side of [-1, 1]) part(body, box(0.03, 0.03, len + 0.1), mat(SNOW), side * (hw + 0.07), wallH - 0.02, 0);
  }
  // Two windows look onto the street, one more on the yard side.
  for (const x of [-0.11, 0.11]) window(body, opts.shutters, x, wallH * 0.6, -len / 2 - 0.007, Math.PI);
  window(body, opts.shutters, hw + 0.007, wallH * 0.6, -len * 0.25, Math.PI / 2);
  window(body, opts.shutters, -hw - 0.007, wallH * 0.6, 0.05, -Math.PI / 2);
  // Door on the yard side.
  part(body, box(0.012, 0.22, 0.11), mat(DARK_WOOD, { map: 'planks' }), hw + 0.006, plinth + 0.11, len * 0.12);
  // Chimney.
  const chimY = wallH + 0.32;
  part(body, box(0.07, 0.22, 0.07), mat(look.season === 'winter' ? '#e8e4de' : '#d9d2c4', { map: 'plaster' }), 0.08, chimY, len * 0.18);
  part(body, box(0.09, 0.025, 0.09), mat('#8a7f72'), 0.08, chimY + 0.12, len * 0.18);
  g.userData.smoke = new THREE.Vector3(0.08, chimY + 0.16, len * 0.18 + z0);
  if (opts.porch) {
    // Tornác: a columned porch along the yard side.
    part(body, box(0.12, 0.04, len * 0.8), mat('#9c8a72', { map: 'stone' }), hw + 0.07, 0.02, len * 0.05);
    for (let i = 0; i < 4; i++) {
      const z = -len * 0.32 + i * (len * 0.74) / 3;
      part(body, cyl(0.016, 0.02, wallH - 0.04, 6), mat('#7a5232'), hw + 0.11, 0.04 + (wallH - 0.04) / 2, z);
    }
    part(body, box(0.02, 0.06, len * 0.8), mat('#7a5232'), hw + 0.11, 0.14, len * 0.05);
  }
  // A carved, roofed gate in the family colour (after Székely gates).
  if (look.familyColor) gate(g, look.familyColor, look.season, 0.3, -0.47);
  // Bench by the street.
  part(g, box(0.16, 0.025, 0.05), mat(WOOD), -0.12, 0.06, -0.42);
  part(g, box(0.02, 0.05, 0.04), mat(DARK_WOOD), -0.18, 0.025, -0.42);
  part(g, box(0.02, 0.05, 0.04), mat(DARK_WOOD), -0.06, 0.025, -0.42);
  // Picket fence along the street front.
  fenceLine(g, -0.5, -0.27, -0.49, 0.18, 0.49);
}

function fenceLine(g: THREE.Object3D, x0: number, x1: number, z: number, x2?: number, x3?: number): void {
  const runs: [number, number][] = [[x0, x1]];
  if (x2 !== undefined && x3 !== undefined) runs.push([x2, x3]);
  for (const [a, c] of runs) {
    for (let x = a; x <= c + 1e-6; x += 0.06) part(g, box(0.018, 0.13, 0.012), mat('#8b6a45'), x, 0.065, z);
    part(g, box(+(c - a).toFixed(3), 0.014, 0.01), mat('#6f5236'), (a + c) / 2, 0.1, z + 0.008);
  }
}

function gate(g: THREE.Object3D, color: string, season: Season, x: number, z: number): void {
  const gg = new THREE.Group();
  gg.position.set(x, 0, z);
  g.add(gg);
  for (const side of [-1, 1]) part(gg, box(0.035, 0.32, 0.035), mat('#6b4428'), side * 0.11, 0.16, 0);
  part(gg, box(0.26, 0.04, 0.03), mat(color), 0, 0.3, 0);
  part(gg, box(0.18, 0.13, 0.012), mat(color, { map: 'planks' }), 0, 0.12, 0);
  part(gg, box(0.32, 0.025, 0.1), season === 'winter' ? mat(SNOW) : mat('#7a5236', { map: 'shingle' }), 0, 0.34, 0, [0.0, 0, 0]);
}

function woodcutterHut(g: THREE.Group, look: BuildingLook): void {
  const hw = 0.22;
  const len = 0.5;
  const wallH = 0.3;
  part(g, box(hw * 2, wallH, len), mat('#8a6440', { map: 'logs' }), 0, wallH / 2, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
    part(g, box(0.05, wallH + 0.02, 0.05), mat('#6b4a2e', { map: 'logs' }), x * hw, wallH / 2, z * (len / 2));
  gableRoof(g, hw, len, wallH, 0.26, roofMaterial('shingle', look.season), mat('#6b4a2e', { map: 'planks', side: THREE.DoubleSide }), 0.08);
  part(g, box(0.1, 0.2, 0.012), mat(DARK_WOOD, { map: 'planks' }), 0.04, 0.1, -len / 2 - 0.006);
  // Woodpile and chopping block.
  const logMat = mat('#9a7048');
  const endMat = mat('#d8b884');
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 4 - r; i++) {
      const m = part(g, cyl(0.035, 0.035, 0.32, 7), logMat, -0.36, 0.035 + r * 0.06, -0.12 + i * 0.07 + r * 0.035, [0, 0, Math.PI / 2]);
      part(g, cyl(0.03, 0.03, 0.005, 7), endMat, -0.2, m.position.y, m.position.z, [0, 0, Math.PI / 2]);
    }
  part(g, cyl(0.06, 0.065, 0.08, 9), mat('#8a6440'), 0.3, 0.04, -0.32);
  part(g, box(0.012, 0.012, 0.14), mat('#5a3a20'), 0.3, 0.12, -0.32, [0.6, 0, 0]);
  part(g, box(0.06, 0.04, 0.012), mat('#9aa3aa', { rough: 0.4 }), 0.3, 0.085, -0.38, [0.6, 0, 0]);
}

function storehouse(g: THREE.Group, look: BuildingLook): void {
  // A timber barn on stone feet.
  const hw = 0.28;
  const len = 0.7;
  const wallH = 0.42;
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) part(g, box(0.06, 0.06, 0.06), mat(PLINTH, { map: 'stone' }), x * (hw - 0.03), 0.03, z * (len / 2 - 0.03));
  part(g, box(hw * 2, wallH - 0.06, len), mat('#a77b50', { map: 'planks' }), 0, 0.06 + (wallH - 0.06) / 2, 0);
  for (const z of [-1, 1]) {
    part(g, box(hw * 2 + 0.01, 0.025, 0.02), mat(DARK_WOOD), 0, wallH * 0.55, z * (len / 2 + 0.005));
    part(g, box(0.025, wallH - 0.06, 0.02), mat(DARK_WOOD), 0, 0.06 + (wallH - 0.06) / 2, z * (len / 2 + 0.005));
  }
  part(g, box(0.24, 0.26, 0.015), mat('#7a5232', { map: 'planks' }), 0, 0.19, -len / 2 - 0.012);
  part(g, box(0.24, 0.02, 0.018), mat(DARK_WOOD), 0, 0.19, -len / 2 - 0.02, [0, 0, 0.8]);
  gableRoof(g, hw, len, wallH, 0.38, roofMaterial('shingle', look.season), mat('#7a5232', { map: 'planks', side: THREE.DoubleSide }), 0.09);
  // Sacks and a barrel by the door.
  part(g, cyl(0.05, 0.05, 0.12, 10), mat('#8a5a32', { map: 'planks' }), 0.24, 0.06, -0.42);
  part(g, new THREE.SphereGeometry(0.06, 8, 6), mat('#d8c8a0'), -0.22, 0.05, -0.42);
}

const CROP: Record<Season, { soil: string; crop: string; height: number; spread: number }> = {
  spring: { soil: '#7a5c3e', crop: '#8cc256', height: 0.07, spread: 0.028 },
  summer: { soil: '#86683f', crop: '#e3c35a', height: 0.22, spread: 0.03 },
  autumn: { soil: '#86683f', crop: '#c2a868', height: 0.04, spread: 0.025 },
  winter: { soil: '#eef3f6', crop: '#e8eef2', height: 0.02, spread: 0.05 },
};

function field(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const c = CROP[look.season];
  const w = b.w - 0.12;
  const d = b.h - 0.12;
  part(g, box(w, 0.04, d), mat(c.soil), 0, 0.02, 0).castShadow = false;
  const rows = 9;
  const per = 24;
  const furrowMat = mat(look.season === 'winter' ? '#dde6ec' : '#5a4128');
  const shown = Math.ceil(rows * fill);
  for (let r = 0; r < shown; r++) {
    const z = -d / 2 + (r + 0.5) * (d / rows);
    part(g, box(w - 0.06, 0.02, 0.04), furrowMat, 0, 0.045, z + d / rows / 2).castShadow = false;
  }
  if (look.season === 'winter' || fill <= 0) return;
  const tuft = geo(`tuft`, () => new THREE.ConeGeometry(1, 1, 5));
  const n = shown * per;
  const inst = new THREE.InstancedMesh(tuft, mat(c.crop, { flat: true }), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  let k = 0;
  for (let r = 0; r < shown; r++)
    for (let i = 0; i < per; i++) {
      const x = -w / 2 + 0.06 + (i + 0.5) * ((w - 0.12) / per) + (hash2(r, i, b.id) - 0.5) * 0.04;
      const z = -d / 2 + (r + 0.5) * (d / rows) + (hash2(i, r, b.id) - 0.5) * 0.03;
      const h = c.height * (0.8 + hash2(i, r, 3) * 0.4);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i, r) * 6);
      m.compose(new THREE.Vector3(x, 0.04 + h / 2, z), q, new THREE.Vector3(c.spread, h, c.spread));
      inst.setMatrixAt(k, m);
      inst.setColorAt(k++, col.set('#ffffff').multiplyScalar(0.85 + hash2(r, i, 9) * 0.3));
    }
  inst.castShadow = true;
  inst.receiveShadow = true;
  g.add(inst);
  if (look.season === 'autumn') {
    // Haystacks after the harvest.
    for (const [x, z] of [[-0.6, -0.4], [0.5, 0.55], [0.55, -0.7]]) {
      part(g, geo('stack', () => new THREE.ConeGeometry(0.2, 0.42, 9)), mat('#c9a95c', { map: 'thatch' }), x, 0.25, z);
      part(g, cyl(0.2, 0.2, 0.06, 9), mat('#b8975a'), x, 0.04, z);
    }
  }
}

function reedBed(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  part(g, box(b.w - 0.2, 0.03, b.h - 0.2), mat(winter ? '#cfe0ea' : '#4f6b4a', { rough: 0.4 }), 0, 0.015, 0).castShadow = false;
  const n = Math.round(110 * fill);
  if (!n) return;
  const blade = geo('reed', () => new THREE.ConeGeometry(1, 1, 4));
  const color = winter ? '#cdb98a' : look.season === 'autumn' ? '#b9a05a' : '#6f9a45';
  const inst = new THREE.InstancedMesh(blade, mat(color, { flat: true }), n);
  const tops = new THREE.InstancedMesh(geo('cattail', () => new THREE.CapsuleGeometry(1, 3, 2, 6)), mat('#6b4426'), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const x = (hash2(i, 1, b.id) - 0.5) * (b.w - 0.25);
    const z = (hash2(i, 2, b.id) - 0.5) * (b.h - 0.25);
    const h = 0.35 + hash2(i, 3) * 0.3;
    q.setFromEuler(e.set((hash2(i, 4) - 0.5) * 0.25, 0, (hash2(i, 5) - 0.5) * 0.25));
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(0.018, h, 0.018));
    inst.setMatrixAt(i, m);
    const show = hash2(i, 6) < 0.25 && !winter ? 0.012 : 0;
    m.compose(new THREE.Vector3(x, h * 0.82, z), q, new THREE.Vector3(show, show, show));
    tops.setMatrixAt(i, m);
  }
  inst.castShadow = true;
  g.add(inst, tops);
}

function clayPit(g: THREE.Group, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  const pit = geo('pit', () => new THREE.CylinderGeometry(0.62, 0.45, 0.12, 14, 1, true));
  part(g, pit, mat(winter ? '#d8d2ca' : '#9c6a3c', { side: THREE.DoubleSide }), 0, -0.04, 0).castShadow = false;
  part(g, geo('pitfloor', () => new THREE.CircleGeometry(0.45, 14)), mat(winter ? '#e4e0da' : '#8a5a30'), 0, -0.095, 0, [-Math.PI / 2, 0, 0]);
  if (fill < 0.4) return;
  // Spoil heap and drying bricks.
  part(g, geo('heap', () => new THREE.SphereGeometry(0.25, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), mat(winter ? SNOW : '#b07a45', { flat: true }), 0.62, 0, -0.55).scale.set(1, 0.6, 0.8);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 4; j++) part(g, box(0.08, 0.04, 0.05), mat('#b5683a'), -0.65 + j * 0.1, 0.02 + i * 0.045, 0.62 - (i % 2) * 0.02);
  part(g, box(0.5, 0.02, 0.08), mat(WOOD, { map: 'planks' }), 0.1, 0.03, 0.55, [0, 0.4, 0]);
}

function green(g: THREE.Group, b: Building, look: BuildingLook, fill: number): void {
  const winter = look.season === 'winter';
  const lawn = { spring: '#7fb352', summer: '#84aa4e', autumn: '#94a259', winter: '#f1f5f8' }[look.season];
  part(g, box(b.w - 0.08, 0.03, b.h - 0.08), mat(lawn), 0, 0.015, 0).castShadow = false;
  if (fill < 1) return;
  // An old linden tree with a round bench.
  part(g, cyl(0.06, 0.09, 0.6, 8), mat('#5a4030'), -0.35, 0.3, -0.3);
  if (!winter) {
    const leaf = mat(look.season === 'autumn' ? '#d39a3a' : '#4f8a35', { flat: true });
    for (const [x, y, z, r] of [[-0.35, 0.8, -0.3, 0.34], [-0.15, 0.7, -0.25, 0.22], [-0.48, 0.68, -0.15, 0.22], [-0.35, 1.02, -0.36, 0.2]])
      part(g, geo(`blob${r}`, () => new THREE.IcosahedronGeometry(r, 1)), leaf, x, y, z);
  } else {
    for (const a of [0, 2, 4]) part(g, cyl(0.015, 0.025, 0.4, 5), mat('#5a4030'), -0.35 + Math.cos(a) * 0.1, 0.7, -0.3 + Math.sin(a) * 0.1, [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5]);
  }
  part(g, geo('ringbench', () => new THREE.TorusGeometry(0.16, 0.025, 4, 14)), mat(WOOD), -0.35, 0.08, -0.3, [Math.PI / 2, 0, 0]);
  // A maypole.
  part(g, cyl(0.018, 0.025, 1.2, 6), mat('#e8dcc4'), 0.4, 0.6, 0.35);
  part(g, geo('wreath', () => new THREE.TorusGeometry(0.08, 0.018, 5, 12)), mat(winter ? '#e8e8e8' : '#4f8a35'), 0.4, 1.12, 0.35, [Math.PI / 2, 0, 0]);
  const ribbons = ['#c0392b', '#2e5aac', '#e0a526', '#ffffff'];
  ribbons.forEach((c, i) => {
    const a = (i / ribbons.length) * Math.PI * 2;
    part(g, box(0.012, 0.45, 0.004), mat(c), 0.4 + Math.cos(a) * 0.07, 0.88, 0.35 + Math.sin(a) * 0.07, [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25]);
  });
  if (look.festive) {
    // Bunting strung around the green on poles, and a feast table.
    const corners: [number, number][] = [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]];
    for (const [x, z] of corners) part(g, cyl(0.012, 0.015, 0.7, 5), mat('#7a5232'), x, 0.35, z);
    const flags = ['#c0392b', '#f4f1e6', '#2c8c6c', '#e0a526', '#2e5aac'];
    let f = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i];
      const [bx, bz] = corners[(i + 1) % 4];
      for (let t = 0.08; t < 1; t += 0.12) {
        const sag = Math.sin(t * Math.PI) * 0.12;
        const flag = part(g, geo('flag', () => new THREE.ConeGeometry(0.03, 0.07, 3)), mat(flags[f++ % flags.length]), ax + (bx - ax) * t, 0.64 - sag, az + (bz - az) * t, [Math.PI, 0, 0]);
        flag.castShadow = false;
      }
    }
    part(g, box(0.7, 0.03, 0.2), mat(WOOD, { map: 'planks' }), 0.2, 0.18, -0.55);
    for (const x of [-0.1, 0.5]) part(g, box(0.03, 0.17, 0.16), mat(DARK_WOOD), x, 0.085, -0.55);
    part(g, box(0.66, 0.005, 0.18), mat('#f4ecdc'), 0.2, 0.198, -0.55);
    for (let i = 0; i < 5; i++) part(g, geo('loaf', () => new THREE.SphereGeometry(0.03, 8, 5)), mat(i % 2 ? '#c98a3e' : '#b34a32'), -0.05 + i * 0.12, 0.215, -0.55);
  }
}

/** Builders' work in progress: foundations, frame, rafters, then whitewash. */
function site(g: THREE.Group, b: Building, look: BuildingLook): void {
  const f = b.progress / b.required;
  const stage = constructionStage(b);
  const hw = b.kind === 'woodcutterHut' ? 0.22 : 0.27;
  const len = b.kind === 'woodcutterHut' ? 0.5 : 0.76;
  const wallH = 0.38;
  const z0 = b.kind === 'house' ? -0.06 : 0;
  const s = new THREE.Group();
  s.position.z = z0;
  g.add(s);
  // Foundation stones.
  const stone = mat(PLINTH, { map: 'stone' });
  part(s, box(hw * 2 + 0.02, 0.06, 0.05), stone, 0, 0.03, -len / 2);
  part(s, box(hw * 2 + 0.02, 0.06, 0.05), stone, 0, 0.03, len / 2);
  part(s, box(0.05, 0.06, len), stone, -hw, 0.03, 0);
  part(s, box(0.05, 0.06, len), stone, hw, 0.03, 0);
  // Materials waiting to be used.
  for (let i = 0; i < 3; i++) part(s, cyl(0.025, 0.025, 0.4, 6), mat('#9a7048'), hw + 0.16, 0.025 + i * 0.045, 0, [Math.PI / 2, 0, 0]);
  part(s, cyl(0.06, 0.06, 0.3, 8), mat('#c9a463', { map: 'thatch' }), -hw - 0.15, 0.06, 0.1, [Math.PI / 2, 0, 0]);
  if (stage === 'foundation') {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) part(s, box(0.02, 0.14, 0.02), mat('#c8b28a'), x * (hw + 0.04), 0.07, z * (len / 2 + 0.04));
    return;
  }
  // Timber frame posts.
  const post = mat('#7a5232');
  for (const x of [-1, 1]) for (const z of [-1, 0, 1]) part(s, box(0.035, wallH, 0.035), post, x * hw, wallH / 2, z * (len / 2));
  const wallFill = stage === 'walls' ? (f - 0.25) / 0.25 : 1;
  const wallH2 = Math.max(0.04, (wallH - 0.06) * wallFill);
  part(s, box(hw * 2 - 0.02, wallH2, len - 0.02), mat(RAW_CLAY), 0, 0.06 + wallH2 / 2, 0);
  if (stage === 'whitewash') {
    const ww = (f - 0.75) / 0.25;
    const h = Math.max(0.02, (wallH - 0.06) * ww);
    part(s, box(hw * 2, h, len), mat(PLASTER, { map: 'plaster' }), 0, 0.06 + h / 2, 0);
  }
  // Scaffolding on one side.
  const pole = mat('#a8875c');
  for (const z of [-len / 2, len / 2]) part(s, cyl(0.01, 0.01, wallH + 0.25, 5), pole, -hw - 0.1, (wallH + 0.25) / 2, z);
  part(s, box(0.08, 0.012, len), mat(WOOD, { map: 'planks' }), -hw - 0.07, wallH * 0.6, 0);
  if (stage === 'walls') return;
  // Rafters, then roof covering.
  const rise = 0.4;
  const angle = Math.atan2(rise, hw);
  const rl = Math.hypot(hw + 0.05, rise);
  for (let i = 0; i < 5; i++) {
    const z = -len / 2 + (i * len) / 4;
    for (const side of [-1, 1])
      part(s, box(rl, 0.02, 0.02), post, side * (Math.cos(angle) * rl / 2), wallH + rise - (Math.sin(angle) * rl) / 2, z, [0, 0, -side * angle]);
  }
  const cover = stage === 'roof' ? Math.max(0.05, (f - 0.5) / 0.25) : 1;
  gableRoof(s, hw, len, wallH, rise, roofMaterial(b.house?.roof ?? 'shingle', look.season), mat('#8a6040', { map: 'planks', side: THREE.DoubleSide }), 0.07, cover);
}

function patchSite(g: THREE.Group, b: Building): void {
  // Pegs and a string mark out the ground.
  const hw = b.w / 2 - 0.08;
  const hd = b.h / 2 - 0.08;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) part(g, box(0.025, 0.12, 0.025), mat('#c8b28a'), x * hw, 0.06, z * hd);
  const rope = mat('#efe4c8');
  part(g, box(hw * 2, 0.008, 0.008), rope, 0, 0.1, -hd);
  part(g, box(hw * 2, 0.008, 0.008), rope, 0, 0.1, hd);
  part(g, box(0.008, 0.008, hd * 2), rope, -hw, 0.1, 0);
  part(g, box(0.008, 0.008, hd * 2), rope, hw, 0.1, 0);
}

export function buildingKey(b: Building, look: BuildingLook): string {
  const f = b.done ? 1 : Math.floor((b.progress / b.required) * 20) / 20;
  return [b.kind, f, look.season, look.familyColor, look.inhabited, look.festive, JSON.stringify(b.house)].join('|');
}

export function buildingModel(s: GameState, b: Building, look: BuildingLook): THREE.Group {
  const g = new THREE.Group();
  g.position.set(b.x + b.w / 2, 0, b.y + b.h / 2);
  g.userData = { buildingId: b.id };
  const fill = b.done ? 1 : Math.min(1, b.progress / b.required);
  const patch = b.kind === 'field' || b.kind === 'reedBed' || b.kind === 'clayPit' || b.kind === 'green';
  if (patch) {
    if (!b.done) patchSite(g, b);
    if (b.kind === 'field') field(g, b, look, fill);
    else if (b.kind === 'reedBed') reedBed(g, b, look, fill);
    else if (b.kind === 'clayPit') clayPit(g, look, fill);
    else green(g, b, look, fill);
    return g;
  }
  g.rotation.y = facing(s, b);
  if (!b.done) site(g, b, look);
  else if (b.kind === 'house') house(g, b, look);
  else if (b.kind === 'woodcutterHut') woodcutterHut(g, look);
  else storehouse(g, look);
  if (!look.inhabited) delete g.userData.smoke;
  return g;
}

/** Wattle fences around the sides and back of each plot. */
export function plotFences(s: GameState): THREE.Group {
  const g = new THREE.Group();
  const segs: { x: number; z: number; alongX: boolean }[] = [];
  for (const p of s.plots) {
    const inPlot = (x: number, y: number) => p.tiles.some(([tx, ty]) => tx === x && ty === y);
    for (const [x, y] of p.tiles) {
      if (x === p.front[0] && y === p.front[1]) continue;
      for (const [dx, dy] of NEIGHBOURS) {
        if (inPlot(x + dx, y + dy)) continue;
        const nb = tileAt(s.map, x + dx, y + dy);
        if (nb?.street) continue;
        // Neighbouring plots share one fence.
        if (nb?.plotId !== undefined && dx + dy < 0) continue;
        if (dx !== 0) segs.push({ x: x + 0.5 + dx * 0.5, z: y + 0.5, alongX: false });
        else segs.push({ x: x + 0.5, z: y + 0.5 + dy * 0.5, alongX: true });
      }
    }
  }
  if (!segs.length) return g;
  const posts = new THREE.InstancedMesh(box(0.03, 0.2, 0.03), mat('#6b4a2e'), segs.length * 3);
  const rails = new THREE.InstancedMesh(box(1, 0.05, 0.02), mat('#8a6a42', { map: 'logs' }), segs.length * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  segs.forEach((sg, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), sg.alongX ? 0 : Math.PI / 2);
    for (let k = 0; k < 3; k++) {
      const o = -0.5 + k * 0.5;
      m.compose(new THREE.Vector3(sg.x + (sg.alongX ? o : 0), 0.1, sg.z + (sg.alongX ? 0 : o)), q, one);
      posts.setMatrixAt(i * 3 + k, m);
    }
    for (let k = 0; k < 2; k++) {
      m.compose(new THREE.Vector3(sg.x, 0.07 + k * 0.08, sg.z), q, one);
      rails.setMatrixAt(i * 2 + k, m);
    }
  });
  posts.castShadow = rails.castShadow = true;
  posts.receiveShadow = rails.receiveShadow = true;
  g.add(posts, rails);
  return g;
}
