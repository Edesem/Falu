// @vitest-environment jsdom
import * as THREE from 'three';
import { FESTIVALS } from '../sim/festival';
import { companySpot, GREEN, stageSpot } from '../sim/greenLayout';
import { dressGreen, dressGreenUnmerged } from './greenDress';
import { animateFestivalDecor, bonfireLevel } from './greenFire';
import { buildGreen } from './greenModel';
import { isShared } from './materials';

const allOf = (id: string) => FESTIVALS.find((f) => f.id === id)?.choices?.map((c) => c.id) ?? [];
const plain = (id: string, choices: string[] = [], households = 4) => {
  const g = dressGreenUnmerged(id, { choices, households });
  g.updateMatrixWorld(true);
  return g;
};
const drawn = (o: THREE.Object3D) => {
  const found: THREE.Mesh[] = [];
  o.traverse((m) => ((m as THREE.Mesh).isMesh || (m as unknown as THREE.Sprite).isSprite || (m as unknown as THREE.Points).isPoints) && found.push(m as THREE.Mesh));
  return found;
};
const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());

/** What each choice puts on the green, by the names of its groups. */
const BOUGHT: [string, string, string[]][] = [
  ['harvest', 'table', ['longTable']],
  ['easter', 'garlands', ['eggTree', 'ringGarlands']],
  ['orthodoxEaster', 'garlands', ['eggTree', 'ringGarlands']],
  ['easter', 'eggs', ['longTable']],
  ['orthodoxEaster', 'eggs', ['longTable']],
  ['greenGeorge', 'willow', ['willow']],
  ['midsummer', 'wreaths', ['wreathBasket']],
  ['farsang', 'doughnuts', ['longTable']],
  ['farsang', 'masks', ['mask']],
  ['farsang', 'workshopMasks', ['mask']],
  ['szuret', 'wine', ['barrels']],
  ['szuret', 'parade', ['paradeCart']],
  ['stMartin', 'geese', ['geese']],
  ['stMartin', 'ownGeese', ['geese']],
  ['stMartin', 'cheese', ['cheese']],
  ['stMartin', 'wine', ['wine']],
  ['stMartin', 'bread', ['bread']],
];

describe('what was bought shows on the green, and only then', () => {
  it.each(BOUGHT)('%s: %s', (festival, choice, names) => {
    expect(allOf(festival)).toContain(choice);
    for (const name of names) {
      expect(plain(festival).getObjectByName(name), name).toBeUndefined();
      expect(plain(festival, [choice]).getObjectByName(name), name).toBeDefined();
    }
  });

  it('burns the bigger bonfire half as high again', () => {
    const [small, big] = [plain('midsummer'), plain('midsummer', ['bonfire'])].map((g) => size(g.getObjectByName('wood')!));
    expect(big.y).toBeCloseTo(small.y * 1.5, 2);
    expect(big.x).toBeGreaterThan(small.x);
  });
});

describe('every festival', () => {
  it('has a look of its own, and one added with data has bunting', () => {
    for (const { id } of FESTIVALS) expect(plain(id).getObjectByName('bunting'), id).toBeUndefined();
    expect(plain('unknown').getObjectByName('bunting')).toBeDefined();
    expect(plain('constructor').getObjectByName('bunting')).toBeDefined();
  });

  it('dresses the stage for the carollers with a few lanterns and their star', () => {
    expect(plain('carolling').getObjectByName('star')).toBeDefined();
  });

  it('raises the May tree only in May', () => {
    expect(plain('may').getObjectByName('mayTree')).toBeDefined();
    for (const { id } of FESTIVALS) expect(plain(id, allOf(id)).getObjectByName('mayTree'), id).toBeUndefined();
  });

  it('keeps on the green, but for the parade’s cart', () => {
    for (const id of [...FESTIVALS.map((f) => f.id), 'may', 'unknown']) {
      const g = plain(id, allOf(id), 12);
      for (const o of [...g.children]) if (o.userData.outside) g.remove(o);
      const box = new THREE.Box3();
      for (const m of drawn(g)) if ((m as THREE.Mesh).isMesh && !m.userData.glow) box.expandByObject(m);
      expect(Math.max(-box.min.x, -box.min.z, box.max.x, box.max.z), id).toBeLessThan(GREEN.size / 2 + 0.15);
    }
  });

  it('stands nothing where the company does', () => {
    const green = { x: 0, y: 0, rot: 0, w: 3, h: 3 };
    for (const id of FESTIVALS.map((f) => f.id)) {
      const spots = [...Array(24).keys()].flatMap((i) => [companySpot(green, i, true, id), companySpot(green, i, false, id)]);
      const players = [0, 1, 2, 3, 4].map((i) => stageSpot(green, i)!);
      const g = plain(id, allOf(id), 12);
      for (const o of g.children.filter((c) => c.userData.outside)) g.remove(o);
      g.add(buildGreen('summer'));
      g.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      for (const m of drawn(g)) {
        if (!(m as THREE.Mesh).isMesh || m.userData.glow) continue;
        const at = m.geometry.getAttribute('position');
        for (let i = 0; i < at.count; i++) {
          p.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld);
          // Flowers may brush their feet; garlands hang over their heads.
          if (p.y > 0.1 && p.y < 0.32) for (const [x, z] of spots) if (Math.hypot(p.x - x, p.z - z) < 0.05) throw new Error(`${id}: ${m.parent?.name} ${p.toArray().map((n) => n.toFixed(2))} runs into someone at ${x.toFixed(2)}, ${z.toFixed(2)}`);
          if (p.y > GREEN.stage.top + 0.02 && p.y < GREEN.stage.top + 0.32) for (const [x, z] of players) if (Math.hypot(p.x - x, p.z - z) < 0.045) throw new Error(`${id}: ${m.parent?.name} ${p.toArray().map((n) => n.toFixed(2))} runs into a player at ${x.toFixed(2)}, ${z.toFixed(2)}`);
        }
      }
    }
  });

  it('is drawn in few calls with every choice made', () => {
    for (const id of [...FESTIVALS.map((f) => f.id), 'may', 'unknown']) expect(drawn(dressGreen(id, { choices: allOf(id), households: 12 })).length, id).toBeLessThanOrEqual(40);
  });

  it('makes no material that would have to be built again next year', () => {
    for (const id of [...FESTIVALS.map((f) => f.id), 'may', 'unknown']) for (const m of drawn(dressGreen(id, { choices: allOf(id) }))) expect(isShared(m.material as THREE.Material), id).toBe(true);
  });
});

describe("St Martin's table", () => {
  const count = (choices: string[], households: number) => plain('stMartin', choices, households).getObjectByName('geese')!.children.length;
  const top = (choices: string[], households: number) => size(plain('stMartin', choices, households).getObjectByName('top')!);

  it('has two geese, or four for a big village or from its own pen', () => {
    expect(count(['geese'], 5)).toBe(2);
    expect(count(['geese'], 6)).toBe(4);
    expect(count(['ownGeese'], 1)).toBe(4);
    expect(count(['geese', 'ownGeese'], 1)).toBe(4);
  });

  it('grows with the families, and by a third when the longer one was built', () => {
    expect(top([], 4).x).toBeGreaterThan(top([], 1).x);
    expect(top(['table'], 4).x).toBeCloseTo(top([], 4).x * 1.3, 2);
    expect(top(['table'], 60).x).toBeLessThan(2.01);
  });

  it('sets every dish in a place of its own', () => {
    const table = plain('stMartin', ['geese', 'cheese', 'wine', 'bread', 'table'], 12);
    const at = ['geese', 'cheese', 'wine', 'bread'].flatMap((n) => table.getObjectByName(n)!.children.map((d) => d.position.x)).sort((a, b) => a - b);
    expect(at).toHaveLength(10);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(0.15);
  });
});

describe('fire and lanterns', () => {
  it('burn brighter after dark', () => {
    expect(bonfireLevel(0.4)).toBeLessThan(bonfireLevel(0.85));
    const g = dressGreen('midsummer', { choices: ['bonfire'] });
    const flames: THREE.Object3D[] = [];
    g.traverse((o) => o.name === 'flame' && flames.push(o));
    expect(flames.length).toBeGreaterThanOrEqual(3);
    const glow = drawn(g).find((m) => m.userData.glow)!.material as THREE.Material;
    animateFestivalDecor(g, 1, 0.4);
    const [low, dim] = [flames[0].scale.y, glow.opacity];
    animateFestivalDecor(g, 1, 0.85);
    expect(flames[0].scale.y).toBeGreaterThan(low);
    expect(glow.opacity).toBeGreaterThan(dim);
  });

  it('throw sparks that rise and start over, so they stay near the fire', () => {
    const g = dressGreen('midsummer', {});
    const sparks = g.getObjectByName('sparks') as THREE.Points;
    for (const t of [0, 1.3, 7.9, 40]) {
      animateFestivalDecor(g, t, 0.85);
      const pos = sparks.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        expect(pos.getY(i)).toBeGreaterThanOrEqual(0);
        expect(pos.getY(i)).toBeLessThan(3);
      }
    }
  });

  it('do nothing to a festival without them', () => {
    expect(() => animateFestivalDecor(dressGreen('harvest', {}), 3, 0.9)).not.toThrow();
  });
});
