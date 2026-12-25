import * as THREE from 'three';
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
