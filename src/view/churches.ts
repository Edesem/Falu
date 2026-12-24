import * as THREE from 'three';
import balance from '../sim/balance.json';
import { constructionStage } from '../sim/building';
import type { Season } from '../sim/calendar';
import type { Building } from '../sim/map';
import { loft, polygon, square, type Ring } from './loft';
import { box, cyl, geo, mat, part } from './materials';
import { DARK_WOOD, SNOW } from './roofs';

/**
 * The six village churches, drawn from the outside. All stand along z with the tower and door at the front (-z) and a
 * five-sided chancel at the back. The Reformed one follows Magyargyerőmonostor (Mănăstireni), the Lutheran one Viscri
 * (Deutschweisskirch), the wooden ones Iara and Târlișua.
 */

const STONE = '#8d8478';
const QUOIN = '#c9ac74';
const WHITE = '#f6f1e6';
const SHINGLE = '#75675a';
const GREY_WOOD = '#8b7a68';
const LOGS = '#9a7450';
const TILE = '#b05a3a';
const COPPER = '#6f9a86';
const TIN = '#a9b0b2';
const GILT = '#d6a93c';

type Make = (g: THREE.Object3D) => void;

interface Church {
  /** Half the nave's width, its front and the start of the chancel along z, the chancel's depth, wall height and roof rise. */
  hw: number;
  front: number;
  back: number;
  apse: number;
  wallH: number;
  rise: number;
  walls: THREE.Material;
  roof: THREE.Material;
  /** The roof slopes down over the front too, instead of ending in a gable. */
  hipped?: boolean;
  /** The roof reaches this much further than the front wall. */
  porch?: number;
  tower: { z: number; half: number; from: number; to: number; walls: THREE.Material };
  /** Doors, windows, the top of the tower and everything else that comes last. */
  finish: Make;
}

/** Steep roofs and spires: bare in summer, white in winter. */
const roofing = (colour: string, season: Season) => (season === 'winter' ? mat(SNOW, { map: 'shingle', rough: 0.8 }) : mat(colour, { map: 'shingle' }));
const plaster = (colour: string) => mat(colour, { map: 'plaster' });

/** The church's outline: straight sides and a five-sided chancel, from the front right corner round to the front left. */
function outline(c: Pick<Church, 'hw' | 'front' | 'back' | 'apse'>, y: number, grow = 0, front = c.front): Ring {
  const w = c.hw + grow;
  const tip = c.hw * 0.45 + grow * 0.5;
  const end = c.back + c.apse + grow;
  return { y, at: [[w, front - grow], [w, c.back], [tip, end], [-tip, end], [-w, c.back], [-w, front - grow]] };
}

const EAVES = 0.09;

function roofShell(g: THREE.Object3D, c: Church): THREE.Mesh {
  const front = c.front - (c.porch ?? 0);
  const eaves = outline(c, c.wallH - 0.05, EAVES, front);
  const ridgeFront = c.hipped ? front + c.hw * 0.9 : front - EAVES;
  const ridge: Ring = { y: c.wallH + c.rise, at: [[0, ridgeFront], [0, c.back], [0, c.back], [0, c.back], [0, c.back], [0, ridgeFront]] };
  const key = [c.hw, front, c.back, c.apse, c.wallH, c.rise, c.hipped].join();
  // A last flatter course throws the rain clear of the walls, as shingled and tiled roofs here do.
  const knee: Ring = { y: c.wallH + c.rise * 0.13, at: eaves.at.map(([x, z], i) => [x * 0.8 + ridge.at[i][0] * 0.2, z * 0.8 + ridge.at[i][1] * 0.2] as const) };
  const m = part(g, loft(`roof${key}`, [eaves, knee, ridge], 'roof', !c.hipped), c.roof);
  m.name = 'roof';
  // The underside of the eaves, dark boards.
  part(g, loft(`eaves${key}`, [outline(c, c.wallH - 0.051, 0, front), eaves], 'wall', !c.hipped), mat(DARK_WOOD, { side: THREE.DoubleSide }));
  if (!c.hipped) {
    const gable = geo(`churchGable${key}`, () => {
      const [w, r] = [c.hw + EAVES * 0.6, c.rise + 0.02];
      return new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-w, -0.03), new THREE.Vector2(w, -0.03), new THREE.Vector2(w * 0.8, r * 0.13), new THREE.Vector2(0, r), new THREE.Vector2(-w * 0.8, r * 0.13)]));
    });
    part(g, gable, c.walls, 0, c.wallH, front - 0.002, [0, Math.PI, 0]);
  }
  return m;
}

/** A round-headed opening `w` by `h`, seen from +z before turning. */
const arch = (w: number, h: number) =>
  geo(`arch${w},${h}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, h - w / 2);
    s.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
    return new THREE.ShapeGeometry(s, 6);
  });

/** A round-headed window or belfry opening whose sill is at y, with a pale or stone surround. */
function opening(g: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, turn: number, surround: string | null, inside = '#2b3642'): void {
  const o = new THREE.Group();
  o.position.set(x, y, z);
  o.rotation.y = turn;
  g.add(o);
  if (surround) part(o, arch(+(w + 0.05).toFixed(3), +(h + 0.045).toFixed(3)), mat(surround), 0, -0.02, 0.004);
  part(o, arch(w, h), mat(inside, { rough: 0.3 }), 0, 0, 0.008);
}

/** The same opening on all four sides of a tower standing at z. */
function belfry(g: THREE.Object3D, half: number, z: number, y: number, w: number, h: number, surround: string | null, xs: number[] = [0], inside?: string): void {
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    side.position.z = z;
    side.rotation.y = (i * Math.PI) / 2;
    g.add(side);
    for (const x of xs) opening(side, w, h, x, y, half, 0, surround, inside);
  }
}

/** Windows along both sides of the nave and in the chancel's end. */
function naveWindows(g: THREE.Object3D, c: Church, zs: number[], w: number, h: number, sill: number, surround: string | null): void {
  for (const z of zs) for (const s of [-1, 1]) opening(g, w, h, s * c.hw, sill, z, (s * Math.PI) / 2, surround);
  opening(g, w, h, 0, sill, c.back + c.apse, 0, surround);
}

/** Leaning stone supports along the nave and at the chancel's corners. */
function buttresses(g: THREE.Object3D, c: Church, zs: number[], colour: string): void {
  const h = c.wallH * 0.82;
  const at: [number, number, number][] = zs.flatMap((z): [number, number, number][] => [[c.hw, z, 0], [-c.hw, z, Math.PI]]);
  at.push([c.hw * 0.45, c.back + c.apse, -Math.PI / 3], [-c.hw * 0.45, c.back + c.apse, (-2 * Math.PI) / 3]);
  const shape = loft(`buttress${h}`, [
    { y: 0, at: [[0.13, -0.05], [0.13, 0.05], [-0.03, 0.05], [-0.03, -0.05]] },
    { y: h * 0.7, at: [[0.1, -0.05], [0.1, 0.05], [-0.03, 0.05], [-0.03, -0.05]] },
    { y: h, at: [[0, -0.05], [0, 0.05], [-0.03, 0.05], [-0.03, -0.05]] },
  ]);
  for (const [x, z, turn] of at) part(g, shape, mat(colour, { map: 'stone' }), x, 0, z, [0, turn, 0]);
}

/** Alternating cut stones up a tower's corners. */
function quoins(g: THREE.Object3D, half: number, z: number, top: number, colour: string): void {
  let long = true;
  for (let y = 0.12; y < top - 0.05; y += 0.13) {
    const [a, b] = long ? [0.13, 0.08] : [0.08, 0.13];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(g, box(a, 0.1, b), mat(colour), sx * (half + 0.006 - a / 2), y, z + sz * (half + 0.006 - b / 2));
    long = !long;
  }
}

function door(g: THREE.Object3D, z: number, surround: string, colour: string, w = 0.24): void {
  part(g, arch(+(w + 0.09).toFixed(3), 0.53), mat(surround), 0, 0.05, z - 0.004, [0, Math.PI, 0]);
  part(g, arch(w, 0.47), mat(colour, { map: 'planks' }), 0, 0.05, z - 0.01, [0, Math.PI, 0]).name = 'door';
  part(g, box(w + 0.16, 0.05, 0.14), mat(STONE, { map: 'stone' }), 0, 0.025, z - 0.07);
}

/** A gilt ball on a rod at the top of a roof; what stands on it is the caller's. */
function finial(g: THREE.Object3D, y: number, z: number, colour = GILT, r = 0.032): void {
  part(g, cyl(0.008, 0.012, 0.12, 5), mat('#4d4a46'), 0, y + 0.04, z);
  part(g, geo(`ball${r}`, () => new THREE.SphereGeometry(r, 8, 6)), mat(colour, { rough: 0.4 }), 0, y + 0.08, z);
}

function cross(g: THREE.Object3D, y: number, z: number, h = 0.24): void {
  const c = new THREE.Group();
  c.name = 'cross';
  c.position.set(0, y, z);
  g.add(c);
  const iron = mat('#3a3733', { rough: 0.5 });
  part(c, box(0.02, h, 0.02), iron, 0, h / 2, 0);
  part(c, box(+(h * 0.6).toFixed(3), 0.02, 0.02), iron, 0, h * 0.66, 0);
}

/** The tin rooster of the Reformed churches, turned with the wind. */
function rooster(g: THREE.Object3D, y: number, z: number): void {
  const shape = geo('rooster', () => {
    const s = new THREE.Shape(([[-0.1, 0.1], [-0.12, 0.16], [-0.07, 0.17], [-0.03, 0.1], [0.03, 0.1], [0.05, 0.17], [0.08, 0.18], [0.12, 0.145], [0.085, 0.135], [0.07, 0.05], [0.01, 0], [-0.04, 0.02]] as const).map(([a, b]) => new THREE.Vector2(a, b)));
    return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false });
  });
  part(g, shape, mat(GILT, { rough: 0.4 }), 0, y, z, [0, 0.6, 0]).name = 'rooster';
}

const at = (g: THREE.Object3D, z: number): THREE.Group => {
  const o = new THREE.Group();
  o.position.z = z;
  g.add(o);
  return o;
};

/** Kalotaszeg: a white tower with a dark timber gallery, four corner turrets and a needle of a shingled spire. */
function reformed(season: Season): Church {
  const roof = roofing(SHINGLE, season);
  const c: Church = { hw: 0.56, front: -0.92, back: 0.95, apse: 0.55, wallH: 0.72, rise: 0.78, walls: plaster(WHITE), roof, tower: { z: -1.25, half: 0.36, from: 0, to: 1.95, walls: plaster(WHITE) }, finish: () => {} };
  c.finish = (g) => {
    const t = at(g, c.tower.z);
    const { half, to } = c.tower;
    quoins(g, half, c.tower.z, to, QUOIN);
    buttresses(g, c, [-0.5, 0.1, 0.7], QUOIN);
    naveWindows(g, c, [-0.2, 0.4], 0.11, 0.36, 0.24, QUOIN);
    door(g, c.tower.z - half, QUOIN, '#5b3a22');
    belfry(g, half, c.tower.z, 1.42, 0.08, 0.26, QUOIN, [-0.07, 0.07]);
    belfry(g, half, c.tower.z, 0.85, 0.06, 0.2, null);
    // The gallery: a dark boarded breast hanging out over the walls, open arches above it.
    const out = half + 0.08;
    const boards = mat('#4b3a2d', { map: 'planks' });
    part(t, loft('refUnder', [square(half, to - 0.05), square(out, to + 0.02)]), mat(DARK_WOOD));
    part(t, loft('refBreast', [square(out, to + 0.02), square(out, to + 0.2)]), boards);
    part(t, loft('refCore', [square(half - 0.05, to), square(half - 0.05, to + 0.42)]), mat('#2e2620'));
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group();
      side.rotation.y = (i * Math.PI) / 2;
      t.add(side);
      for (let k = -3; k <= 3; k++) part(side, box(0.025, 0.22, 0.025), mat('#6a5440'), (k / 3) * (out - 0.015), to + 0.3, out - 0.015);
      // The carved fringe under the breast.
      for (let k = -5; k <= 5; k++) part(side, geo('fringe', () => new THREE.ConeGeometry(0.03, 0.08, 4)), mat('#5d4836'), k * 0.078, to - 0.005, out - 0.005, [Math.PI, 0, 0]);
    }
    const eave = to + 0.4;
    part(t, loft('refSkirt', [square(out + 0.07, eave), square(0.27, eave + 0.17)], 'roof'), roof);
    part(t, loft('refSoffit', [square(0.1, eave - 0.001), square(out + 0.07, eave)]), mat(DARK_WOOD, { side: THREE.DoubleSide }));
    const needle = [polygon(8, 0.25, eave + 0.12), polygon(8, 0.18, eave + 0.36), polygon(8, 0.004, eave + 1.5)];
    part(t, loft('refSpire', needle, 'roof'), season === 'winter' ? mat('#8f8a86', { map: 'shingle' }) : roof);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const turret = new THREE.Group();
        turret.name = 'turret';
        turret.position.set(sx * (out - 0.06), eave + 0.02, sz * (out - 0.06));
        t.add(turret);
        part(turret, loft('refTurret', [square(0.055, 0), square(0.055, 0.13)]), boards);
        part(turret, loft('refTurretCap', [square(0.085, 0.12), square(0.04, 0.2), square(0.003, 0.48)], 'roof'), roof);
        finial(turret, 0.45, 0, TIN, 0.018);
      }
    finial(t, eave + 1.46, 0);
    rooster(t, eave + 1.58, 0);
  };
  return c;
}

/** Csík: a cream baroque church, white pilasters, red tiles and a copper onion dome over the clock. */
function catholic(season: Season): Church {
  const cream = '#ecd79c';
  const c: Church = { hw: 0.58, front: -0.95, back: 0.95, apse: 0.55, wallH: 0.85, rise: 0.62, walls: plaster(cream), roof: roofing(TILE, season), tower: { z: -1.27, half: 0.36, from: 0, to: 2.15, walls: plaster(cream) }, finish: () => {} };
  c.finish = (g) => {
    const t = at(g, c.tower.z);
    const { half, to } = c.tower;
    const trim = mat(WHITE);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) part(t, box(0.09, to, 0.09), trim, sx * (half - 0.033), to / 2, sz * (half - 0.033));
      for (const z of [-0.6, 0.0, 0.6]) part(g, box(0.03, c.wallH, 0.1), trim, sx * (c.hw + 0.005), c.wallH / 2, z);
    }
    for (const y of [0.95, 1.5, to]) {
      const w = +((half + (y === to ? 0.07 : 0.035)) * 2).toFixed(3);
      part(t, box(w, 0.05, w), trim, 0, y, 0);
    }
    naveWindows(g, c, [-0.3, 0.3, 0.83], 0.13, 0.4, 0.28, WHITE);
    door(g, c.tower.z - half, WHITE, '#6b3f24');
    opening(g, 0.12, 0.28, 0, 1.08, c.tower.z - half, Math.PI, WHITE);
    belfry(g, half, c.tower.z, 1.6, 0.16, 0.36, WHITE, [0], '#4a3a2c');
    // The clock under the cornice, where the front rises in a small gable.
    part(t, cyl(0.075, 0.075, 0.015, 16), mat('#f8f4e8'), 0, to - 0.085, -half - 0.01, [Math.PI / 2, 0, 0]).name = 'clock';
    part(t, box(0.01, 0.055, 0.006), mat('#26221e'), 0, to - 0.065, -half - 0.02);
    part(t, box(0.04, 0.01, 0.006), mat('#26221e'), 0.018, to - 0.085, -half - 0.02);
    const profile: [number, number][] = [[0.42, 0.02], [0.37, 0.08], [0.24, 0.15], [0.2, 0.2], [0.26, 0.28], [0.28, 0.36], [0.25, 0.45], [0.16, 0.55], [0.08, 0.63], [0.075, 0.7]];
    const dome = mat(season === 'winter' ? '#c9dbd6' : COPPER, { rough: 0.6 });
    part(t, loft('catDome', profile.map(([r, y]) => polygon(8, r, to + y))), dome);
    // The lantern and its own little onion.
    part(t, loft('catLantern', [polygon(8, 0.07, to + 0.68), polygon(8, 0.07, to + 0.84)]), trim);
    part(t, loft('catOnion', ([[0.1, 0.83], [0.06, 0.88], [0.095, 0.96], [0.05, 1.05], [0.004, 1.22]] as const).map(([r, y]) => polygon(8, r, to + y))), dome);
    finial(t, to + 1.18, 0);
    cross(t, to + 1.28, 0);
  };
  return c;
}

/** Székelyföld: a plain white church with a shingled bell-shaped helmet and a ball at the top, no cross. */
function unitarian(season: Season): Church {
  const roof = roofing('#8a4f38', season);
  const c: Church = { hw: 0.56, front: -0.92, back: 0.95, apse: 0.5, wallH: 0.78, rise: 0.66, walls: plaster(WHITE), roof, tower: { z: -1.24, half: 0.37, from: 0, to: 1.75, walls: plaster(WHITE) }, finish: () => {} };
  c.finish = (g) => {
    const t = at(g, c.tower.z);
    const { half, to } = c.tower;
    const band = mat('#d9d6cc');
    for (const y of [0.92, to - 0.02]) {
      const w = +((half + 0.04) * 2).toFixed(3);
      part(t, box(w, 0.045, w), band, 0, y, 0);
    }
    naveWindows(g, c, [-0.35, 0.2, 0.75], 0.13, 0.38, 0.26, '#d9d6cc');
    door(g, c.tower.z - half, '#d9d6cc', '#3f5f4c');
    belfry(g, half, c.tower.z, 1.2, 0.17, 0.36, '#d9d6cc', [0], '#51402f');
    opening(g, 0.1, 0.18, 0, 0.66, c.tower.z - half, Math.PI, '#d9d6cc');
    const helmet = season === 'winter' ? mat(SNOW, { map: 'shingle', rough: 0.8 }) : mat('#5f5b57', { map: 'shingle' });
    const profile: [number, number][] = [[0.45, 0], [0.38, 0.07], [0.33, 0.2], [0.27, 0.32], [0.17, 0.42], [0.11, 0.48]];
    part(t, loft('uniHelmet', profile.map(([r, y]) => square(r, to + y)), 'roof'), helmet);
    part(t, loft('uniLantern', [square(0.1, to + 0.46), square(0.1, to + 0.62)]), mat(WHITE));
    part(t, loft('uniCap', [square(0.15, to + 0.61), square(0.07, to + 0.72), square(0.004, to + 1.08)], 'roof'), helmet);
    finial(t, to + 1.04, 0, GILT, 0.05);
  };
  return c;
}

/** A Saxon fortified church: plank defence storeys, red tiles and a ring wall with a gate. */
function lutheran(season: Season): Church {
  const roof = roofing(TILE, season);
  const white = plaster('#efe9da');
  const c: Church = { hw: 0.6, front: -0.72, back: 0.95, apse: 0.6, wallH: 0.95, rise: 0.95, walls: white, roof, hipped: true, tower: { z: -1.1, half: 0.44, from: 0, to: 1.85, walls: white }, finish: () => {} };
  c.finish = (g) => {
    const t = at(g, c.tower.z);
    const { half, to } = c.tower;
    const planks = mat('#5a4534', { map: 'planks' });
    buttresses(g, c, [-0.3, 0.3, 0.9], '#b9ae9b');
    naveWindows(g, c, [0, 0.6], 0.12, 0.4, 0.34, '#cfc4ae');
    door(g, c.tower.z - half, '#b9ae9b', '#4d3524');
    belfry(g, half, c.tower.z, 0.95, 0.06, 0.18, null);
    belfry(g, half, c.tower.z, 1.42, 0.09, 0.24, '#cfc4ae', [-0.1, 0.1]);
    // Boarded defence storeys: under the chancel's eaves and round the head of the tower.
    part(g, loft('lutBand', [outline(c, c.wallH - 0.2, 0.05), outline(c, c.wallH - 0.03, 0.05)]), planks);
    const out = half + 0.07;
    part(t, loft('lutUnder', [square(half, to - 0.06), square(out, to)]), mat(DARK_WOOD));
    part(t, loft('lutStorey', [square(out, to), square(out, to + 0.26)]), planks);
    for (let i = 0; i < 4; i++) {
      const side = new THREE.Group();
      side.rotation.y = (i * Math.PI) / 2;
      t.add(side);
      for (const x of [-0.3, -0.1, 0.1, 0.3]) part(side, box(0.09, 0.07, 0.01), mat('#1f1a16'), x, to + 0.17, out + 0.003);
      for (const x of [-0.5, -0.2, 0, 0.2, 0.5]) part(side, box(0.022, 0.27, 0.02), mat('#7a6048'), x, to + 0.13, out);
    }
    const eave = to + 0.24;
    part(t, loft('lutCap', [square(out + 0.1, eave), square(0.38, eave + 0.2), square(0.004, eave + 1.05)], 'roof'), roof);
    part(t, loft('lutSoffit', [square(0.1, eave - 0.001), square(out + 0.1, eave)]), mat(DARK_WOOD, { side: THREE.DoubleSide }));
    finial(t, eave + 1.0, 0, TIN, 0.04);
    ringWall(g, white, roof);
  };
  return c;
}

/** The defensive wall round the Lutheran churchyard: eight straight lengths under tiles, with a roofed gate in front. */
function ringWall(g: THREE.Object3D, walls: THREE.Material, tiles: THREE.Material): void {
  const [x, z, cut, gap] = [1.45, 2.25, 0.55, 0.24];
  const corners: [number, number][] = [[gap, -z], [x - cut, -z], [x, -z + cut], [x, z - cut], [x - cut, z], [-x + cut, z], [-x, z - cut], [-x, -z + cut], [-x + cut, -z], [-gap, -z]];
  for (let i = 0; i + 1 < corners.length; i++) {
    const [[ax, az], [bx, bz]] = [corners[i], corners[i + 1]];
    const len = +(Math.hypot(bx - ax, bz - az) + 0.05).toFixed(3);
    const piece = new THREE.Group();
    piece.name = 'ringWall';
    piece.position.set((ax + bx) / 2, 0, (az + bz) / 2);
    piece.rotation.y = -Math.atan2(bz - az, bx - ax);
    g.add(piece);
    part(piece, box(len, 0.42, 0.1), walls, 0, 0.21, 0);
    const h = len / 2;
    part(piece, loft(`coping${len}`, [{ y: 0.4, at: [[h, -0.1], [h, 0.1], [-h, 0.1], [-h, -0.1]] }, { y: 0.51, at: [[h, 0], [h, 0], [-h, 0], [-h, 0]] }], 'roof'), tiles);
  }
  const gate = new THREE.Group();
  gate.position.z = -z + 0.02;
  g.add(gate);
  for (const s of [-1, 1]) part(gate, box(0.13, 0.62, 0.17), walls, s * (gap + 0.03), 0.31, 0);
  part(gate, box(0.62, 0.12, 0.17), walls, 0, 0.62, 0);
  part(gate, loft('gateRoof', [{ y: 0.67, at: [[0.38, -0.15], [0.38, 0.15], [-0.38, 0.15], [-0.38, -0.15]] }, { y: 0.95, at: [[0.2, 0], [0.2, 0], [-0.2, 0], [-0.2, 0]] }], 'roof'), tiles);
}

/** What the two log churches share: low walls under a great shingled roof, a porch in front and a belfry on the ridge. */
function wooden(season: Season, colours: { logs: string; shingle: string; tower: string }, shape: { rise: number; half: number; to: number; porch: number }): Church {
  const c: Church = {
    hw: 0.5, front: -0.98, back: 0.72, apse: 0.45, wallH: 0.6, rise: shape.rise, hipped: true, porch: shape.porch,
    walls: mat(colours.logs, { map: 'logs' }), roof: roofing(colours.shingle, season),
    tower: { z: -0.84, half: shape.half, from: 0.6 + shape.rise * 0.45, to: shape.to, walls: mat(colours.tower, { map: 'planks' }) },
    finish: () => {},
  };
  c.finish = (g) => {
    // Notched log ends at the corners, and the carved rope that runs round the walls.
    for (const s of [-1, 1]) part(g, box(0.07, c.wallH - 0.06, 0.07), c.walls, s * c.hw, c.wallH / 2 + 0.03, c.front);
    part(g, loft('rope', [outline(c, 0.3, 0.012), outline(c, 0.33, 0.012)]), mat('#c49a62'));
    for (const z of [-0.45, 0.1, 0.55]) for (const s of [-1, 1]) {
      part(g, box(0.02, 0.14, 0.11), mat('#d8c39a'), s * c.hw, 0.42, z);
      part(g, box(0.03, 0.1, 0.07), mat('#28303a', { rough: 0.3 }), s * c.hw, 0.42, z);
    }
    door(g, c.front, '#7d5a39', '#4f3521', 0.2);
    // The porch: posts with braces under the roof's front, and a low rail.
    const z = c.front - shape.porch + 0.03;
    const post = mat('#7a5a3c');
    for (const x of [-0.46, -0.17, 0.17, 0.46]) {
      part(g, box(0.045, c.wallH - 0.04, 0.045), post, x, c.wallH / 2, z);
      for (const s of [-1, 1]) if (Math.abs(x + s * 0.1) < 0.46) part(g, box(0.025, 0.15, 0.025), post, x + s * 0.045, c.wallH - 0.11, z, [0, 0, -s * 0.7]);
    }
    for (const s of [-1, 1]) part(g, box(0.29, 0.035, 0.03), post, s * 0.315, 0.24, z);
  };
  return c;
}

/** An open belfry round the top of a wooden tower: posts and arches over a dark inside, with a bell. */
function openBelfry(t: THREE.Object3D, half: number, y: number, h: number, colour: string): void {
  const post = mat(colour);
  for (let i = 0; i < 4; i++) {
    const side = new THREE.Group();
    side.rotation.y = (i * Math.PI) / 2;
    t.add(side);
    for (const k of [-1, 0, 1]) part(side, box(0.035, h, 0.035), post, k * (half - 0.018), y + h / 2, half - 0.018);
    part(side, box(+(half * 2).toFixed(3), 0.05, 0.03), post, 0, y + h - 0.025, half - 0.018);
    part(side, box(+(half * 2 + 0.03).toFixed(3), 0.03, 0.045), post, 0, y + 0.015, half - 0.018);
  }
  part(t, cyl(0.03, 0.07, 0.1, 10), mat('#8a6a34', { rough: 0.4 }), 0, y + h * 0.55, 0);
}

/** The Orthodox log church: warm brown logs, a tall roof and a slender needle on a jettied belfry, four small turrets round it. */
function orthodox(season: Season): Church {
  const colours = { logs: LOGS, shingle: '#6d5a49', tower: '#87674a' };
  const c = wooden(season, colours, { rise: 0.98, half: 0.21, to: 1.85, porch: 0.36 });
  const base = c.finish;
  c.finish = (g) => {
    base(g);
    const t = at(g, c.tower.z);
    const { to, half } = c.tower;
    const out = half + 0.07;
    part(t, loft('ortUnder', [square(half, to - 0.07), square(out, to)]), mat(DARK_WOOD));
    part(t, loft('ortFloor', [square(out, to), square(0, to + 0.001)]), mat(DARK_WOOD));
    part(t, loft('ortBreast', [square(out, to), square(out, to + 0.1)]), c.tower.walls);
    openBelfry(t, out, to + 0.08, 0.26, '#7a5a3c');
    const eave = to + 0.32;
    part(t, loft('ortSkirt', [square(out + 0.08, eave), square(0.17, eave + 0.18)], 'roof'), c.roof);
    part(t, loft('ortSoffit', [square(0.05, eave - 0.001), square(out + 0.08, eave)]), mat(DARK_WOOD, { side: THREE.DoubleSide }));
    part(t, loft('ortSpire', [polygon(8, 0.16, eave + 0.13), polygon(8, 0.115, eave + 0.4), polygon(8, 0.004, eave + 1.45)], 'roof'), season === 'winter' ? mat('#8f8a86', { map: 'shingle' }) : c.roof);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(t, loft('ortTurret', [square(0.045, 0), square(0.035, 0.08), square(0.003, 0.3)], 'roof'), c.roof, sx * (out - 0.03), eave + 0.05, sz * (out - 0.03));
    cross(t, eave + 1.42, 0);
    cross(g, c.wallH + c.rise - 0.02, c.back - 0.03, 0.18);
  };
  return c;
}

/** The Greek Catholic log church: silver-grey old wood, a broad boarded tower with an open belfry and a flared, two-step spire. */
function greekCatholic(season: Season): Church {
  const c = wooden(season, { logs: '#a08a70', shingle: '#8b8580', tower: GREY_WOOD }, { rise: 0.8, half: 0.27, to: 1.72, porch: 0.36 });
  const base = c.finish;
  c.finish = (g) => {
    base(g);
    const t = at(g, c.tower.z);
    const { to, half } = c.tower;
    part(t, loft('gcFloor', [square(half, to), square(0, to + 0.001)]), mat(DARK_WOOD));
    openBelfry(t, half, to, 0.24, '#6d5b4a');
    const eave = to + 0.23;
    part(t, loft('gcSoffit', [square(0.05, eave - 0.001), square(half + 0.09, eave)]), mat(DARK_WOOD, { side: THREE.DoubleSide }));
    part(t, loft('gcSpire', [square(half + 0.09, eave), square(0.2, eave + 0.17), square(0.17, eave + 0.24)], 'roof'), c.roof);
    part(t, loft('gcSpire2', [square(0.22, eave + 0.23), square(0.13, eave + 0.36), square(0.004, eave + 1.05)], 'roof'), c.roof);
    cross(t, eave + 1.02, 0);
    cross(g, c.wallH + c.rise - 0.02, c.back - 0.03, 0.18);
  };
  return c;
}

const CHURCHES: Partial<Record<Building['kind'], (season: Season) => Church>> = {
  catholicChurch: catholic,
  reformedChurch: reformed,
  unitarianChurch: unitarian,
  lutheranChurch: lutheran,
  orthodoxChurch: orthodox,
  greekCatholicChurch: greekCatholic,
};

/** Poles and planks round a tower the masons are still raising. */
/** The height of a roof at a spot, or `otherwise` where it does not reach. */
function heightOn(roof: THREE.Mesh, x: number, z: number, otherwise: number): number {
  // A bare copy of the shape: the building's own position is not part of the question.
  const hit = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0)).intersectObject(new THREE.Mesh(roof.geometry))[0];
  return hit ? hit.point.y : otherwise;
}

/** Poles and plank walks round a tower from `from` up. Over a roof the poles stand on it, not at `from`. */
function scaffold(g: THREE.Object3D, half: number, z: number, from: number, top: number, roof?: THREE.Mesh): void {
  const r = half + 0.09;
  const pole = mat('#a8875c');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const foot = roof ? heightOn(roof, sx * r, z + sz * r, from) : from;
    const p = part(g, cyl(0.012, 0.012, 1, 5), pole, sx * r, (foot + top) / 2, z + sz * r);
    p.scale.y = top - foot;
    p.name = 'scaffoldPole';
  }
  for (let y = from + 0.35; y < top; y += 0.4) for (const s of [-1, 1]) {
    part(g, box(1, 0.014, 0.07), mat('#8a6a42', { map: 'planks' }), 0, y, z + s * r).scale.x = r * 2;
    part(g, box(0.07, 0.014, 1), mat('#8a6a42', { map: 'planks' }), s * r, y, z).scale.z = r * 2;
  }
}

/** How much the village's great tower adds to a church's own (see `sim/tower.ts`). */
const RAISE = 0.9;

/** A church as far as the builders have got: footing, walls, rafters, the tower in scaffolding, then the finished church. */
export function buildChurch(g: THREE.Group, b: Building, season: Season): void {
  const c = CHURCHES[b.kind]!(season);
  const f = b.done ? 1 : b.progress / b.required;
  const stage = constructionStage(b);
  const key = [c.hw, c.front, c.back, c.apse].join();
  const { tower } = c;
  part(g, loft(`footing${key}`, [outline(c, 0, 0.03), outline(c, 0.07, 0.03)]), mat(STONE, { map: 'stone' }));
  if (tower.from === 0) part(g, loft(`towerFooting${tower.half}`, [square(tower.half + 0.03, 0), square(tower.half + 0.03, 0.08)]), mat(STONE, { map: 'stone' }), 0, 0, tower.z);
  if (stage === 'foundation') {
    for (const x of [-1, 1]) for (const z of [c.front - 0.1, c.back + c.apse]) part(g, box(0.025, 0.16, 0.025), mat('#c8b28a'), x * (c.hw + 0.1), 0.08, z);
    for (let i = 0; i < 5; i++) part(g, box(0.14, 0.08, 0.1), mat('#9b958a', { map: 'stone' }), -0.2 + (i % 3) * 0.17, 0.11 + Math.floor(i / 3) * 0.08, 0.1);
    return;
  }
  const wood = tower.from > 0;
  // Stone walls stand bare until the plaster goes on, last of all.
  const raw = wood ? c.walls : mat('#b3aa9b', { map: 'stone' });
  const up = stage === 'walls' ? Math.max(0.15, (f - 0.25) / 0.25) : 1;
  part(g, loft(`walls${key},${c.wallH}`, [outline(c, 0), outline(c, c.wallH)]), b.done ? c.walls : raw).scale.y = up;
  const shaft = (to: number, material: THREE.Material) => {
    part(g, loft(`shaft${tower.half}`, [square(tower.half, 0), square(tower.half, 1)]), material, 0, tower.from, tower.z).scale.y = to - tower.from;
  };
  if (stage === 'walls') {
    if (!wood) shaft(c.wallH * up, raw);
    return;
  }
  if (stage === 'roof') {
    // Rafters first; the tower's walls rise beside them.
    const n = 6;
    const slope = Math.hypot(c.hw, c.rise);
    const angle = Math.atan2(c.rise, c.hw);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) part(g, box(+slope.toFixed(3), 0.03, 0.03), mat('#9a7048'), (s * c.hw) / 2, c.wallH + c.rise / 2, c.front + ((c.back - c.front) * i) / n, [0, 0, -s * angle]);
    part(g, box(0.035, 0.035, +(c.back - c.front).toFixed(3)), mat('#9a7048'), 0, c.wallH + c.rise, (c.front + c.back) / 2);
    if (!wood) shaft(c.wallH + (tower.to - c.wallH) * 0.35 * ((f - 0.5) / 0.25), raw);
    return;
  }
  const roof = roofShell(g, c);
  if (!b.done) {
    const top = tower.from + (tower.to - tower.from) * (0.55 + 0.45 * ((f - 0.75) / 0.25));
    shaft(top, wood ? tower.walls : raw);
    scaffold(g, tower.half, tower.z, wood ? tower.from : 0, top + 0.35, wood ? roof : undefined);
    if (c.porch) for (const x of [-0.46, 0.46]) part(g, box(0.045, c.wallH - 0.04, 0.045), mat('#7a5a3c'), x, c.wallH / 2, c.front - c.porch + 0.03);
    return;
  }
  const raised = b.tower?.builtOn !== undefined;
  const oldTop = tower.to;
  if (raised) tower.to += RAISE;
  shaft(tower.to, tower.walls);
  c.finish(g);
  if (raised) {
    // Where the old tower ended: a band, and a new storey of openings above it.
    const band = +((tower.half + 0.04) * 2).toFixed(3);
    part(g, box(band, 0.05, band), mat(DARK_WOOD), 0, oldTop + 0.03, tower.z);
    belfry(g, tower.half, tower.z, oldTop + 0.2, +(tower.half * 0.45).toFixed(3), 0.3, null);
  } else if (b.tower) {
    // Still going up: the masons' scaffolding climbs round the old tower towards the new height.
    const works = new THREE.Group();
    works.name = 'towerScaffold';
    g.add(works);
    // Stood off a little further than the masons' first, to clear the galleries and eaves.
    scaffold(works, tower.half + 0.1, tower.z, tower.from, oldTop + 0.3 + RAISE * (b.tower.progress / balance.tower.points), wood ? roof : undefined);
  }
}
