import * as THREE from 'three';
import { festivalOrHarvest } from '../sim/festival';
import type { Season } from '../sim/calendar';
import { texture } from './materials';
import { markOverlay } from './aoLayer';
import { stream } from './noise';

const PUFFS = 7;

/** Chimney smoke: a few soft puffs rising and fading from every lived-in house. */
export class Smoke {
  readonly group = new THREE.Group();
  private sources: THREE.Vector3[] = [];
  private sprites: THREE.Sprite[] = [];
  private material = new THREE.SpriteMaterial({ map: texture('soft'), color: '#d9d6d2', transparent: true, depthWrite: false, opacity: 0.6 });
  private strength = 1;

  setSources(points: THREE.Vector3[], season: Season): void {
    this.sources = points;
    this.strength = season === 'winter' ? 1.4 : season === 'autumn' ? 1 : 0.6;
    const need = points.length * PUFFS;
    while (this.sprites.length < need) {
      // Drawn with the overlays, after the occlusion, so the puffs sort with them (they write no depth).
      const s = markOverlay(new THREE.Sprite(this.material.clone()));
      this.sprites.push(s);
      this.group.add(s);
    }
    this.sprites.forEach((s, i) => (s.visible = i < need));
  }

  animate(t: number): void {
    this.sources.forEach((src, si) => {
      for (let k = 0; k < PUFFS; k++) {
        const s = this.sprites[si * PUFFS + k];
        const life = (t * 0.25 + k / PUFFS + si * 0.137) % 1;
        const rise = life * 1.1 * this.strength;
        s.position.set(src.x + life * 0.35 + Math.sin(t + k) * 0.03, src.y + rise, src.z - life * 0.15);
        const size = 0.08 + life * 0.35 * this.strength;
        s.scale.set(size, size, size);
        (s.material as THREE.SpriteMaterial).opacity = Math.sin(life * Math.PI) * 0.5 * Math.min(1, this.strength);
      }
    });
  }
}

/** Falling snow in winter, drifting leaves in autumn. */
export class Weather {
  readonly points: THREE.Points;
  private base: Float32Array;
  private speed: Float32Array;
  private mode: 'snow' | 'leaves' | 'none' = 'none';
  private readonly count = 3000;

  constructor(private width: number, height: number) {
    const rnd = stream(99);
    const pos = new Float32Array(this.count * 3);
    this.base = new Float32Array(this.count * 3);
    this.speed = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      this.base[i * 3] = -6 + rnd() * (width + 12);
      this.base[i * 3 + 1] = rnd() * 10;
      this.base[i * 3 + 2] = -6 + rnd() * (height + 12);
      this.speed[i] = 0.6 + rnd() * 0.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = markOverlay(
      new THREE.Points(geo, new THREE.PointsMaterial({ map: texture('soft'), size: 0.09, transparent: true, depthWrite: false, color: '#ffffff' })),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  setSeason(season: Season): void {
    this.mode = season === 'winter' ? 'snow' : season === 'autumn' ? 'leaves' : 'none';
    const m = this.points.material as THREE.PointsMaterial;
    this.points.visible = this.mode !== 'none';
    m.color.set(this.mode === 'leaves' ? '#c97a2e' : '#ffffff');
    m.size = this.mode === 'leaves' ? 0.07 : 0.09;
    this.points.geometry.setDrawRange(0, this.mode === 'leaves' ? 260 : this.count);
  }

  animate(t: number): void {
    if (this.mode === 'none') return;
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const fall = this.mode === 'snow' ? 0.7 : 0.35;
    for (let i = 0; i < this.count; i++) {
      const sp = this.speed[i];
      const y = (((this.base[i * 3 + 1] - t * fall * sp) % 10) + 10) % 10;
      arr[i * 3] = this.base[i * 3] + Math.sin(t * 0.7 * sp + i) * (this.mode === 'leaves' ? 0.5 : 0.2) + t * 0.08;
      arr[i * 3] = ((((arr[i * 3] + 6) % (this.width + 12)) + this.width + 12) % (this.width + 12)) - 6;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = this.base[i * 3 + 2] + Math.cos(t * 0.5 * sp + i) * 0.2;
    }
    pos.needsUpdate = true;
  }
}

/** A few birds wheeling over the village in the warm months. */
export class Birds {
  readonly group = new THREE.Group();
  private birds: { g: THREE.Group; wings: THREE.Group[]; r: number; h: number; speed: number; phase: number }[] = [];

  constructor(private cx: number, private cz: number) {
    const rnd = stream(5);
    const m = new THREE.MeshBasicMaterial({ color: '#4a4540', side: THREE.DoubleSide, fog: true });
    const wingGeo = new THREE.PlaneGeometry(0.15, 0.05).translate(0.075, 0, 0);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const wings = [-1, 1].map((side) => {
        const pivot = new THREE.Group();
        // Drawn after the occlusion: a passing bird neither casts it nor takes the shade of what is behind it.
        const w = markOverlay(new THREE.Mesh(wingGeo, m));
        w.rotation.x = -Math.PI / 2;
        pivot.add(w);
        pivot.scale.x = side;
        g.add(pivot);
        return pivot;
      });
      this.group.add(g);
      this.birds.push({ g, wings, r: 14 + rnd() * 8, h: 7 + rnd() * 3, speed: 0.15 + rnd() * 0.08, phase: rnd() * 6 });
    }
  }

  setSeason(season: Season): void {
    this.group.visible = season !== 'winter';
  }

  animate(t: number): void {
    for (const b of this.birds) {
      const a = t * b.speed + b.phase;
      b.g.position.set(this.cx + Math.cos(a) * b.r, b.h + Math.sin(t * 0.7 + b.phase) * 0.4, this.cz + Math.sin(a) * b.r * 0.7);
      b.g.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a) * 0.7);
      const flap = Math.sin(t * 9 + b.phase) * 0.6;
      b.wings[0].rotation.z = -flap;
      b.wings[1].rotation.z = flap;
    }
  }
}

export type FestivalLook = 'sheaves' | 'bonfire' | 'table' | 'eggs' | 'bunting';

const LOOKS: Record<string, FestivalLook> = { harvest: 'sheaves', midsummer: 'bonfire', stMartin: 'table', easter: 'eggs', orthodoxEaster: 'eggs' };

/**
 * How the green is dressed for a festival; a festival added with data only gets bunting. One that walks from house to
 * house leaves the green bare: nobody gathers there.
 */
export function festivalLookFor(id: string): FestivalLook | undefined {
  if (festivalOrHarvest(id).walk === 'houses') return undefined;
  return Object.hasOwn(LOOKS, id) ? LOOKS[id] : 'bunting';
}

const SPARKS = 24;

/** How strongly the bonfire burns: low in the day, full after dark (`dayFraction` from the store). */
export function bonfireLevel(dayFraction: number): number {
  return 0.35 + 0.65 * Math.min(1, Math.max(0, (dayFraction - 0.6) / 0.2));
}

/** Flickers a bonfire's flames and lifts its sparks; the other looks stand still. Call once a frame. */
export function animateFestivalDecor(group: THREE.Group, time: number, dayFraction: number): void {
  const sparks = group.getObjectByName('sparks') as THREE.Points | undefined;
  if (!sparks) return;
  const level = bonfireLevel(dayFraction);
  const flames = (group.userData.flames ??= group.children.filter((c) => c.name === 'flame')) as THREE.Object3D[];
  for (let i = 0; i < flames.length; i++) {
    const flame = flames[i];
    const flicker = 1 + 0.18 * Math.sin(time * 9 + i * 2.3) + 0.1 * Math.sin(time * 17 + i);
    flame.scale.set(1, level * flicker, 1);
    flame.position.y = 0.5 + ((flame.userData.height as number) * level * flicker) / 2;
  }
  const pos = sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const age = (time * (0.35 + (i % 5) * 0.08) + i / pos.count) % 1; // each spark rises, then starts over at the fire
    pos.setXYZ(i, Math.sin(i * 12.9 + time * 0.7) * 0.25 * age, 0.7 + age * 1.8, Math.cos(i * 7.3 + time * 0.6) * 0.25 * age);
  }
  pos.needsUpdate = true;
  (sparks.material as THREE.PointsMaterial).opacity = 0.15 + 0.85 * ((level - 0.35) / 0.65); // fades in with the dusk
}

/** The feast table is drawn this much of its modelled size, so people sit at it instead of under it. */
const TABLE_SCALE = 0.42;

/** The decorations for a festival, centred on the origin (put the group on the green). Procedural, from a few shared parts. */
export function buildFestivalDecor(look: FestivalLook, opts: { households?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, emissive = false): THREE.Mesh => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...(emissive ? { emissive: color, emissiveIntensity: 1.2 } : {}) }));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  const ring = (n: number, r: number, f: (x: number, z: number, i: number) => void) => {
    for (let i = 0; i < n; i++) f(Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, i);
  };
  switch (look) {
    case 'sheaves':
      ring(6, 1.7, (x, z) => add(new THREE.ConeGeometry(0.14, 0.45, 6), '#d8b45a', x, 0.22, z));
      break;
    case 'bonfire': {
      add(new THREE.ConeGeometry(0.4, 0.5, 7), '#5a3a20', 0, 0.25, 0); // the stacked wood
      // Three flames of different height and colour; `animateFestivalDecor` flickers them.
      for (const [i, [r, h, color]] of ([[0.26, 0.8, '#ff8a2a'], [0.2, 0.65, '#ffb43a'], [0.14, 0.9, '#ff5a1a']] as const).entries()) {
        const flame = add(new THREE.ConeGeometry(r, h, 7), color, Math.cos(i * 2.1) * 0.1, 0.5 + h / 2, Math.sin(i * 2.1) * 0.1, true);
        flame.name = 'flame';
        flame.userData.height = h;
      }
      const positions = new Float32Array(SPARKS * 3);
      const sparks = new THREE.Points(
        new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3)),
        new THREE.PointsMaterial({ color: '#ffc060', size: 0.05, transparent: true, depthWrite: false }),
      );
      sparks.name = 'sparks';
      sparks.frustumCulled = false;
      g.add(sparks);
      break;
    }
    case 'table': {
      // A metre and a half of table per household, from a small table to a long one the whole village sits at.
      // The parts are modelled bigger; the scale brings the top to waist height.
      g.scale.setScalar(TABLE_SCALE);
      const len = Math.min(8, 1.4 + 0.7 * Math.max(1, opts.households ?? 3));
      add(new THREE.BoxGeometry(len, 0.06, 0.5), '#8a6a45', 0, 0.42, 0).name = 'top';
      for (const x of [-len / 2 + 0.1, 0, len / 2 - 0.1]) for (const z of [-0.18, 0.18]) add(new THREE.BoxGeometry(0.05, 0.4, 0.05), '#6b4428', x, 0.2, z);
      for (const z of [-0.5, 0.5]) add(new THREE.BoxGeometry(len, 0.05, 0.18), '#7a5a38', 0, 0.26, z).name = 'bench';
      const plates = Math.max(2, Math.floor(len / 0.5));
      for (let i = 0; i < plates; i++) add(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 8), '#e8e2d0', -len / 2 + (i + 0.5) * (len / plates), 0.46, i % 2 ? 0.14 : -0.14);
      for (const x of [-len / 6, len / 6]) {
        // A roast goose: a brown body and a small head.
        add(new THREE.SphereGeometry(0.11, 8, 6), '#a8662c', x, 0.52, 0).name = 'goose';
        add(new THREE.SphereGeometry(0.045, 6, 5), '#a8662c', x + 0.12, 0.58, 0);
      }
      break;
    }
    case 'eggs':
      ring(7, 1.6, (x, z, i) => add(new THREE.SphereGeometry(0.07, 6, 5), ['#c0392b', '#2e86c1', '#f1c40f'][i % 3], x, 0.07, z));
      break;
    default:
      ring(8, 1.7, (x, z, i) => add(new THREE.BoxGeometry(0.2, 0.2, 0.01), ['#c0392b', '#f1c40f', '#2e86c1'][i % 3], x, 0.5, z));
  }
  return g;
}

/** The lanterns' parts, shared by every caroller's, so none is ever disposed of (a material's shader would go with it). */
const LANTERN = {
  pole: new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4),
  glow: new THREE.SphereGeometry(0.06, 6, 5),
  wood: new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 0.9 }),
  light: new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffd27a', emissiveIntensity: 1.4 }),
};

/** How much bigger the lanterns burn when the village bought lanterns and candles for the evening. */
const BOUGHT_GLOW = 1.8;

/** The lantern a caroller carries on a pole, held out beside them. */
export function buildCarolLantern(bright = false): THREE.Group {
  const g = new THREE.Group();
  g.userData.carolLantern = true;
  g.userData.bright = bright;
  const pole = new THREE.Mesh(LANTERN.pole, LANTERN.wood);
  pole.position.y = 0.28;
  const glow = new THREE.Mesh(LANTERN.glow, LANTERN.light);
  glow.position.y = 0.58;
  if (bright) glow.scale.setScalar(BOUGHT_GLOW);
  g.add(pole, glow);
  g.position.set(0.18, 0, 0.05);
  return g;
}

/** Puts a lantern in a villager's hand while they are out carolling, and takes it away after. */
export function carryCarolLantern(villager: THREE.Object3D, out: boolean, bright: boolean): void {
  const held = villager.children.find((c) => c.userData.carolLantern);
  if (held && (!out || held.userData.bright !== bright)) villager.remove(held);
  else if (held) return;
  if (out) villager.add(buildCarolLantern(bright));
}
