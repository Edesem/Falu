/** What the village made ready shows on the green: one prop for each preparation choice that can be seen. */
import * as THREE from 'three';
import { buildCart } from './departingCarts';
import { box, cyl, geo, mat, part } from './materials';
import { mergeStatic } from './mergeStatic';

const WOOD = '#8a6a45';
const DARK_WOOD = '#5a3a20';
const LEAF = '#4f8a35';
const STRAW = '#b89a5a';
const EGG_COLORS = ['#c0392b', '#2e86c1', '#f1c40f'];

/** The feast table is drawn this much of its modelled size, so people sit at it instead of under it. */
export const TABLE_SCALE = 0.42;

/**
 * A metre and a half of table per household, from a small table to one the whole green sits at. Capped so that, drawn at
 * `TABLE_SCALE` and made longer, it still ends short of where people stand (1.1 from the middle).
 */
export const tableLength = (households: number): number => Math.min(3.6, 1.4 + 0.7 * Math.max(1, households));

/** A longer table, when the wood for it was bought. */
const LONGER = 1.3;
export const longerTable = (households: number): number => tableLength(households) * LONGER;

/** A table with its benches and plates, modelled at full size (the caller scales it by `TABLE_SCALE`). It casts no shadows. */
export function addLongTable(g: THREE.Object3D, len: number): void {
  const add = (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number): THREE.Mesh => {
    const m = new THREE.Mesh(geometry, mat(color));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  add(box(len, 0.06, 0.5), WOOD, 0, 0.42, 0).name = 'top';
  for (const x of [-len / 2 + 0.1, 0, len / 2 - 0.1]) for (const z of [-0.18, 0.18]) add(box(0.05, 0.4, 0.05), '#6b4428', x, 0.2, z);
  for (const z of [-0.5, 0.5]) add(box(len, 0.05, 0.18), '#7a5a38', 0, 0.26, z).name = 'bench';
  const plates = Math.max(2, Math.floor(len / 0.5));
  for (let i = 0; i < plates; i++) add(cyl(0.07, 0.07, 0.015), '#e8e2d0', -len / 2 + (i + 0.5) * (len / plates), 0.46, i % 2 ? 0.14 : -0.14);
}

export interface PropContext {
  festival: string;
  households: number;
  /** The length of the table of the `table` look. */
  tableLength: number;
  /** Every choice made, so that what shares the table can share it out. */
  choices: readonly string[];
}

type Prop = (g: THREE.Group, ctx: PropContext) => void;

const ball = (r: number) => geo(`propBall${r}`, () => new THREE.SphereGeometry(r, 7, 5));
const ring = (r: number, tube: number) => geo(`propRing${r},${tube}`, () => new THREE.TorusGeometry(r, tube, 5, 14));

/** A prop: its parts built under one named group, then merged into as few meshes as can be. */
function prop(g: THREE.Object3D, name: string, x: number, z: number, make: (p: THREE.Group) => void): THREE.Group {
  const p = new THREE.Group();
  p.name = name;
  p.userData.prop = true;
  p.position.set(x, 0, z);
  make(p);
  mergeStatic(p);
  g.add(p);
  return p;
}

/** Where along the table the `i`th of `n` things stands. */
const along = (len: number, i: number, n: number) => -len / 2 + (i + 0.5) * (len / n);

const harvestTable: Prop = (g, { households }) => {
  // Beside the sheaves, outside the ring of people.
  const len = tableLength(households);
  const t = prop(g, 'harvestTable', 0, 2.2, (p) => {
    addLongTable(p, len);
    // Garlands hung along both edges, as the choice says.
    for (const z of [-0.26, 0.26]) for (let x = -len / 2; x <= len / 2; x += 0.12) part(p, ball(0.045), mat(LEAF), x, 0.41 - 0.05 * Math.abs(Math.sin(x * 4)), z);
  });
  t.scale.setScalar(TABLE_SCALE);
  t.userData.outside = true;
};

const eggColor = (festival: string, i: number) => (festival === 'orthodoxEaster' ? EGG_COLORS[0] : EGG_COLORS[i % EGG_COLORS.length]);

const garlands: Prop = (g, { festival }) => {
  prop(g, 'eggTree', -0.4, 0.4, (p) => {
    part(p, cyl(0.02, 0.03, 0.5, 6), mat(DARK_WOOD), 0, 0.25, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      part(p, cyl(0.008, 0.012, 0.3, 5), mat(DARK_WOOD), Math.cos(a) * 0.08, 0.52, Math.sin(a) * 0.08, [Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7]);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 0.1 + 0.07 * (i % 2);
      part(p, ball(0.03), mat(eggColor(festival, i)), Math.cos(a) * r, 0.5 + 0.07 * (i % 3), Math.sin(a) * r);
    }
  });
  prop(g, 'garlands', 0, 0, (p) => {
    const corners: [number, number][] = [[-0.95, -0.95], [0.95, -0.95], [0.95, 0.95], [-0.95, 0.95]];
    for (const [i, [ax, az]] of corners.entries()) {
      part(p, cyl(0.015, 0.02, 0.8, 5), mat(DARK_WOOD), ax, 0.4, az);
      const [bx, bz] = corners[(i + 1) % 4];
      // Sagging above the heads of those who stand beneath.
      for (let t = 0.04; t < 1; t += 0.04) part(p, ball(0.045), mat(LEAF), ax + (bx - ax) * t, 0.78 - Math.sin(t * Math.PI) * 0.1, az + (bz - az) * t);
    }
  });
};

const eggBasket: Prop = (g, { festival }) => {
  prop(g, 'eggBasket', 0.35, 0.05, (p) => {
    part(p, cyl(0.13, 0.09, 0.1, 9), mat(STRAW), 0, 0.05, 0);
    for (let i = 0; i < 6; i++) part(p, ball(0.035), mat(eggColor(festival, i)), Math.cos(i * 1.05) * 0.065, 0.11, Math.sin(i * 1.05) * 0.065);
  });
};

const willow: Prop = (g) => {
  prop(g, 'willow', 0.05, 0.15, (p) => {
    part(p, cyl(0.02, 0.045, 1.2, 7), mat(DARK_WOOD), 0, 0.6, 0);
    part(p, ball(0.22), mat('#8fb35a'), 0, 1.35, 0);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      part(p, cyl(0.02, 0.005, 0.55, 5), mat('#8fb35a'), Math.cos(a) * 0.24, 1.08, Math.sin(a) * 0.24);
    }
    part(p, ring(0.16, 0.022), mat(LEAF), 0, 0.85, 0, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) part(p, ball(0.025), mat(EGG_COLORS[i % 3]), Math.cos(i * 1.05) * 0.17, 0.85, Math.sin(i * 1.05) * 0.17);
  });
};

/** The same fire, half as high again; only a little wider, so it stays clear of the linden and the maypole. */
const bigFire: Prop = (g) => {
  const fire = new THREE.Group();
  fire.name = 'bigFire';
  fire.userData.prop = true;
  fire.scale.set(1.15, 1.5, 1.15);
  for (const child of [...g.children]) if (!child.userData.prop) fire.add(child);
  g.add(fire);
};

const doughnuts: Prop = (g) => {
  prop(g, 'doughnuts', 0, 0.1, (p) => {
    part(p, box(0.36, 0.03, 0.24), mat(WOOD), 0, 0.18, 0);
    for (const x of [-0.14, 0.14]) part(p, box(0.03, 0.17, 0.18), mat(DARK_WOOD), x, 0.085, 0);
    part(p, box(0.3, 0.012, 0.18), mat('#7a5a38'), 0, 0.2, 0);
    for (let i = 0; i < 8; i++) part(p, ring(0.025, 0.014), mat('#d9a04a'), -0.1 + (i % 4) * 0.066, 0.215, i < 4 ? -0.045 : 0.045, [Math.PI / 2, 0, 0]);
  });
};

const wineBarrel: Prop = (g) => {
  prop(g, 'wineBarrel', 0, 0.15, (p) => {
    part(p, cyl(0.12, 0.12, 0.28, 10), mat(WOOD), 0, 0.14, 0);
    for (const y of [0.06, 0.22]) part(p, ring(0.122, 0.01), mat('#3a3a3a'), 0, y, 0, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) part(p, cyl(0.028, 0.022, 0.06), mat('#c9b48a'), -0.09 + i * 0.06, 0.31, i % 2 ? 0.03 : -0.03);
  });
};

/** The cart dressed with garlands and grape baskets, parked at the edge of the green. */
export function buildParadeCart(): THREE.Group {
  return buildCart('#b3213b', (load) => {
    for (const z of [-0.14, 0.14]) for (let i = 0; i < 6; i++) part(load, ball(0.03), mat(LEAF), -0.22 + i * 0.09, 0.27 + 0.015 * (i % 2), z);
    for (const x of [-0.19, 0.02]) {
      part(load, cyl(0.07, 0.055, 0.07, 9), mat(STRAW), x, 0.37, -0.04);
      for (let i = 0; i < 4; i++) part(load, ball(0.028), mat('#5b2a6e'), x + Math.cos(i * 1.6) * 0.032, 0.42, -0.04 + Math.sin(i * 1.6) * 0.032);
    }
    part(load, ring(0.07, 0.014), mat(LEAF), 0.81, 0.27, 0, [0, Math.PI / 2, 0]); // a wreath for the ox
  });
}

const paradeCart: Prop = (g) => {
  const cart = buildParadeCart();
  cart.name = 'paradeCart';
  cart.userData.prop = true;
  cart.position.set(-0.3, 0, 2);
  cart.userData.outside = true;
  g.add(cart);
};

/** How many of each dish stand on St Martin's table. */
const DISHES: Record<string, (households: number) => number> = { geese: (h) => (h >= 6 ? 4 : 2), cheese: () => 2, wine: () => 2, bread: () => 2 };

/** Where along the table the dishes of this choice stand: all that was bought shares the table, taken in turns. */
function places({ choices, households, tableLength: len }: PropContext, choice: string): number[] {
  // Geese of the village's own are the same dish as bought ones: all four that were set aside.
  const own = choices.includes('ownGeese');
  const bought = Object.keys(DISHES).filter((d) => choices.includes(d) || (d === 'geese' && own));
  const turns: string[] = [];
  for (let i = 0; i < 4; i++) for (const d of bought) if (i < (d === 'geese' && own ? 4 : DISHES[d](households))) turns.push(d);
  return turns.flatMap((d, i) => (d === choice ? [along(len, i, turns.length)] : []));
}

/** A dish on the table, one `make` for each of its places. */
const dish = (name: string, choice: string, make: (p: THREE.Group, x: number) => void): Prop => (g, ctx) => {
  const at = places(ctx, choice);
  const d = prop(g, name, 0, 0, (p) => at.forEach((x) => make(p, x)));
  d.userData.places = at;
  d.userData.count = at.length;
};

const geese = dish('geese', 'geese', (p, x) => {
  // A roast goose: a brown body and a small head.
  // Small enough that four of them and the other dishes keep apart on a small village's table.
  part(p, ball(0.09), mat('#a8662c'), x - 0.02, 0.51, 0);
  part(p, ball(0.038), mat('#a8662c'), x + 0.072, 0.56, 0);
});
const cheese = dish('cheese', 'cheese', (p, x) => part(p, cyl(0.09, 0.09, 0.06, 10), mat('#e8b84a'), x, 0.48, 0));
const jugs = dish('jugs', 'wine', (p, x) => {
  part(p, cyl(0.04, 0.065, 0.13, 8), mat('#7a3b2a'), x, 0.515, 0);
  part(p, ring(0.035, 0.008), mat('#7a3b2a'), x + 0.06, 0.52, 0);
});
const loaves = dish('loaves', 'bread', (p, x) => part(p, ball(0.07), mat('#c98a3e'), x, 0.49, 0));

/** What each `festival:choice` puts on the green; a choice that is not here shows nothing. */
export const FESTIVAL_PROPS: Record<string, Prop> = {
  'harvest:table': harvestTable,
  'easter:garlands': garlands,
  'orthodoxEaster:garlands': garlands,
  'easter:eggs': eggBasket,
  'orthodoxEaster:eggs': eggBasket,
  'greenGeorge:willow': willow,
  'midsummer:bonfire': bigFire,
  'farsang:doughnuts': doughnuts,
  'szuret:wine': wineBarrel,
  'szuret:parade': paradeCart,
  'stMartin:geese': geese,
  'stMartin:ownGeese': geese,
  'stMartin:cheese': cheese,
  'stMartin:wine': jugs,
  'stMartin:bread': loaves,
};
