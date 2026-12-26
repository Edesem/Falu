// @vitest-environment jsdom
import * as THREE from 'three';
import balance from '../../sim/balance.json';
import { addBuilding } from '../../sim/building';
import { houseDoor } from '../../sim/doors';
import { houseLayout, PLOT_FRONT } from '../../sim/houseLayout';
import type { Building, HouseOptions } from '../../sim/map';
import { createInitialState } from '../../sim/state';
import { buildingModel, buildingModelUnmerged, type BuildingLook } from '../buildings';
import { STYLE_SAMPLES, type Home } from '../houseStyles';
import { ADULT_HEIGHT } from '../scale';
import { partBox, partsOf } from './parts';
import { SURFACES, surface } from './surfaces';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const state = createInitialState(1, 'x');
const look = (home?: Home, more: Partial<BuildingLook> = {}): BuildingLook => ({ season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5', home, ...more });
const common: HouseOptions = { size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' };
/** A house at the `i`th spot of a street, unturned. */
function houseAt(i: number, options: Partial<HouseOptions> = {}): Building {
  const b = addBuilding(state, 'house', { x: 20 + i * 2.3, y: 30, rot: 0 }, { done: true });
  state.buildings.pop();
  return { ...b, house: { ...common, ...options } };
}
const build = (b: Building, home?: Home, more?: Partial<BuildingLook>) => {
  const g = buildingModelUnmerged(state, b, look(home, more));
  g.position.set(0, 0, 0);
  g.updateMatrixWorld(true);
  return g;
};
const meshes = (g: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  g.traverse((o) => void ((o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh)));
  return out;
};
const triangles = (g: THREE.Object3D) => meshes(g).reduce((n, m) => n + (m.geometry.index ?? m.geometry.getAttribute('position')).count / 3, 0);
const surfacesOf = (g: THREE.Object3D) => new Set(meshes(g).map((m) => (m.material as THREE.Material).name).filter(Boolean));
const homes = STYLE_SAMPLES.map((s) => [s.label, s.home] as const);
const variants: Partial<HouseOptions>[] = [{}, { roof: 'shingle', gate: true }, { porch: true, gate: true }, { size: 'large', roof: 'shingle', porch: true, gate: true }];

describe.each(homes)('a %s house', (_label, home) => {
  it('has its gate on the street fence, with open ground between it and the house', () => {
    for (const options of variants)
      for (let i = 0; i < 4; i++) {
        const g = build(houseAt(i, options), home);
        const gate = partBox(g, 'gatePost');
        expect(Math.abs((gate.min.z + gate.max.z) / 2 - PLOT_FRONT)).toBeLessThan(0.06);
        expect(partBox(g, 'wall').min.z - gate.max.z).toBeGreaterThan(0.25);
      }
  });

  it('lets a grown-up walk in through the gate and up to the door', () => {
    const ray = new THREE.Raycaster();
    for (const options of variants)
      for (let i = 0; i < 4; i++) {
        const b = houseAt(i, options);
        const g = build(b, home);
        const l = houseLayout(b);
        for (const dx of [-0.06, 0, 0.06])
          for (const y of [0.12, 0.22, ADULT_HEIGHT]) {
            const from = new THREE.Vector3(l.gate + dx, y, PLOT_FRONT - 0.25);
            ray.set(from, new THREE.Vector3(0, 0, 1));
            ray.far = l.door - from.z;
            expect(ray.intersectObject(g, true), `${JSON.stringify(options)} ${i}`).toEqual([]);
          }
      }
  });

  it('has a door where the villagers go in, tall enough for them', () => {
    for (const options of variants)
      for (let i = 0; i < 4; i++) {
        const b = houseAt(i, options);
        const door = partBox(build(b, home), 'door');
        const [x, y] = houseDoor(b);
        const at = door.getCenter(new THREE.Vector3());
        expect(Math.hypot(at.x - (x - b.x), at.z - (y - b.y))).toBeLessThan(0.06);
        expect(door.max.y - door.min.y).toBeGreaterThan(ADULT_HEIGHT * 1.1);
      }
  });

  it('cannot be seen through at its windows, from whichever side', () => {
    const ray = new THREE.Raycaster();
    for (let i = 0; i < 4; i++) {
      const g = build(houseAt(i), home);
      for (const w of partsOf(g).window.filter((box) => box.max.z - box.min.z < 0.06 && box.min.z < 0.1)) {
        for (const [dx, dy] of [[-1.5, 0], [1.5, 0], [0, -0.8], [0, 0.8]]) {
          const dir = new THREE.Vector3(dx, dy, 1).normalize();
          // Aimed at the edge of the opening the look slants towards.
          const at = new THREE.Vector3(dx ? (dx > 0 ? w.max.x - 0.004 : w.min.x + 0.004) : (w.min.x + w.max.x) / 2 + 0.01, dy ? (dy > 0 ? w.max.y - 0.004 : w.min.y + 0.004) : (w.min.y + w.max.y) / 2 + 0.01, houseLayout(houseAt(i)).front);
          ray.set(at.addScaledVector(dir, -0.012), dir);
          ray.far = 0.1;
          expect(ray.intersectObject(g, true).length, `house ${i} ${dx} ${dy}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('stays on its plot and faces outwards, whichever side its yard is on', () => {
    const [a, b2, c, n, e] = Array.from({ length: 5 }, () => new THREE.Vector3());
    const sides = new Set<number>();
    for (let i = 0; i < 6; i++) {
      const b = houseAt(i, { porch: i % 2 === 0, gate: i % 3 === 0, size: i % 4 ? 'small' : 'large' });
      sides.add(houseLayout(b).side);
      const g = build(b, home);
      const box = new THREE.Box3().setFromObject(g, true);
      const half = balance.placement.plot.width / 2;
      expect(box.min.x).toBeGreaterThan(-half - 0.1);
      expect(box.max.x).toBeLessThan(half + 0.1);
      expect(box.max.z).toBeLessThan(PLOT_FRONT + balance.map.plotDepth);
      expect(box.min.z).toBeGreaterThan(PLOT_FRONT - 0.3);
      for (const m of meshes(g)) {
        if (!(m.material as THREE.Material).name) continue;
        const [pos, nor, index] = [m.geometry.getAttribute('position'), m.geometry.getAttribute('normal'), m.geometry.index!];
        let wrong = 0;
        for (let t = 0; t < index.count; t += 3) {
          const [p, q, r] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
          a.fromBufferAttribute(pos, p);
          n.subVectors(b2.fromBufferAttribute(pos, q), a).cross(e.subVectors(c.fromBufferAttribute(pos, r), a));
          if (n.length() > 1e-9 && n.dot(e.fromBufferAttribute(nor, p)) < 0) wrong++;
        }
        expect(wrong, `${(m.material as THREE.Material).name}, house ${i}`).toBe(0);
      }
    }
    expect(sides.size).toBe(2);
  });

  it('is no carbon copy of its neighbours', () => {
    const shapes = Array.from({ length: 8 }, (_, i) => {
      const size = partBox(build(houseAt(i), home), 'roof').getSize(new THREE.Vector3());
      return size.toArray().map((v) => v.toFixed(2)).join();
    });
    expect(new Set(shapes).size).toBeGreaterThan(6);
  });

  it('can be drawn many times over', () => {
    for (const options of variants) {
      const b = houseAt(1, options);
      const g = buildingModel(state, b, look(home));
      expect(meshes(g).length).toBeLessThanOrEqual(24);
      expect(triangles(g)).toBeLessThan(26000);
    }
  });
});

describe('what houses are made of', () => {
  it('is surfaces with a colour, a normal and a roughness map, none of them shiny', () => {
    for (const name of SURFACES) {
      const m = surface(name, false);
      expect(m.map, name).toBeTruthy();
      expect(m.normalMap, name).toBeTruthy();
      expect(m.roughnessMap, name).toBeTruthy();
      expect(m.roughness, name).toBeGreaterThanOrEqual(0.9);
      expect(m.metalness, name).toBe(0);
    }
  });

  it('is shared between houses, and other in winter for the snow on it', () => {
    expect(surface('thatch', false)).toBe(surface('thatch', false));
    expect(surface('thatch', true)).not.toBe(surface('thatch', false));
  });

  it('is thatch for a new house, but never for a Saxon one, which has tiles', () => {
    expect(surfacesOf(build(houseAt(0)))).toContain('thatch');
    const saxon = surfacesOf(build(houseAt(0), { culture: 'saxon' }));
    expect(saxon).not.toContain('thatch');
    expect(saxon).toContain('clay');
  });

  it('is brick on some houses and logs on others', () => {
    const walls = (home: Home) => new Set(Array.from({ length: 16 }, (_, i) => build(houseAt(i), home).userData.walls as string));
    expect(walls({ culture: 'saxon' })).toContain('brick');
    expect(walls({ culture: 'hungarian', style: 'szekely' })).toContain('log');
    expect(walls({ culture: 'hungarian' })).toContain('plaster');
  });

  it('is plaster once a family has paid for a wash', () => {
    for (let i = 0; i < 16; i++) expect(build(houseAt(i, { wash: 'ochre' }), { culture: 'saxon' }).userData.walls).toBe('plaster');
  });
});

describe('a thatched roof', () => {
  it('is laid in courses of bundles, bound down along the ridge', () => {
    const parts = partsOf(build(houseAt(2)));
    expect(parts.bundle.length).toBeGreaterThan(150);
    // Laid from the eaves up: the bundles' feet lie at many heights.
    expect(new Set(parts.bundle.map((b) => b.min.y.toFixed(1))).size).toBeGreaterThan(5);
    expect(parts.binding.length).toBeGreaterThan(8);
  });
});

describe('a Székely house', () => {
  const szekely: Home = { culture: 'hungarian', style: 'szekely' };

  it('has a great gate from the start: a wide way for carts and a walkers’ door beside it, under one roof', () => {
    const parts = partsOf(build(houseAt(0), szekely));
    expect(parts.gatePost).toHaveLength(3);
    expect(parts.gateRoof).toBeDefined();
    const [way] = parts.gateWay;
    expect(way.max.x - way.min.x).toBeGreaterThan(0.38); // about 2 m: a cart
    expect(way.max.y).toBeGreaterThan(ADULT_HEIGHT * 1.4);
    const [walkers] = parts.gateDoor;
    expect(walkers.max.y - walkers.min.y).toBeGreaterThan(ADULT_HEIGHT);
  });

  it('has it carved, with a dovecote on top, once the family has paid for a carved gate', () => {
    const [plain, carved] = [{}, { gate: true }].map((o) => partsOf(build(houseAt(0, o), szekely)));
    expect(plain.gateCarving).toBeUndefined();
    expect(plain.gateDovecote).toBeUndefined();
    expect(carved.gateCarving.length).toBeGreaterThan(6);
    expect(carved.gateDovecote).toBeDefined();
  });
});

describe('a Roma house', () => {
  it('has a small gate about as high as its fence, with one door, and still a low one when a carved gate was paid for', () => {
    for (const gate of [false, true])
      for (let i = 0; i < 6; i++) {
        const g = build(houseAt(i, { gate }), { culture: 'roma' });
        const parts = partsOf(g);
        const top = partBox(g, 'gatePost').max.y;
        expect(top).toBeGreaterThan(partBox(g, 'fence').max.y - 0.02);
        expect(top).toBeLessThan(partBox(g, 'fence').max.y * 1.35);
        expect(parts.gateRoof).toBeUndefined();
        expect(parts.gateDoor).toHaveLength(1);
        expect(!!parts.gateCarving).toBe(gate);
      }
  });

  /** How much of its paint and plaster has come off, on average over a street. */
  const wear = (home: Home, worn = false) => {
    let [sum, n] = [0, 0];
    for (let i = 0; i < 6; i++)
      for (const m of meshes(build(houseAt(i, { wash: 'ochre' }), home, { worn }))) {
        if ((m.material as THREE.Material).name !== 'plaster') continue;
        const c = m.geometry.getAttribute('color');
        for (let k = 0; k < c.count; k++) {
          sum += c.getW(k);
          n++;
        }
      }
    return sum / n;
  };

  it('has seen more weather than others from the start, though not as much as one that needs mending', () => {
    const [common, roma, broken] = [wear({ culture: 'hungarian' }), wear({ culture: 'roma' }), wear({ culture: 'roma' }, true)];
    expect(roma).toBeGreaterThan(common + 0.08);
    expect(broken).toBeGreaterThan(roma + 0.08);
  });
});
