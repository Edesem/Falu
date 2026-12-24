// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged, HOUSE_SCALE, type BuildingLook } from './buildings';
import { ADULT_HEIGHT } from './scale';
import { turnSails } from './mill';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };
const adult = ADULT_HEIGHT;
const KINDS = ['house', 'woodcutterHut', 'quarry', 'gatherersHut', 'spinningHouse', 'mill', 'bakery', 'cowshed', 'dairy', 'pressHouse', 'sheepfold', 'embroideryWorkshop', 'storehouse', 'saltWorks', 'carverWorkshop', 'still'] as const;

function model(kind: (typeof KINDS)[number]): THREE.Group {
  const s = createInitialState(1, 'x');
  const b = addBuilding(s, kind, { x: 30, y: 30, rot: 0.4 }, { done: true });
  const g = buildingModelUnmerged(s, b, look);
  g.updateMatrixWorld(true);
  return g;
}

describe('buildings are sized for the people who use them', () => {
  for (const kind of KINDS) {
    it(`${kind} has a door a grown-up can walk through`, () => {
      const door = model(kind).getObjectByName('door');
      expect(door, 'a mesh named "door"').toBeDefined();
      const size = new THREE.Box3().setFromObject(door!).getSize(new THREE.Vector3());
      expect(size.y).toBeGreaterThan(adult * 1.1);
      expect(Math.max(size.x, size.z)).toBeGreaterThan(adult * 0.4);
    });
  }

  it('the dairy shelf hangs beside the door, not across it', () => {
    const g = model('dairy');
    g.rotation.set(0, 0, 0);
    g.updateMatrix();
    g.updateMatrixWorld(true);
    const range = (name: string) => new THREE.Box3().setFromObject(g.getObjectByName(name)!);
    expect(range('shelf').min.x).toBeGreaterThan(range('door').max.x);
  });

  it('young vines stand lower than old ones', () => {
    const height = (young: boolean) => {
      const s = createInitialState(1, 'x');
      const b = addBuilding(s, 'vineyard', { x: 30, y: 30, rot: 0 }, { done: true });
      const g = buildingModelUnmerged(s, b, { ...look, young });
      g.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(g.getObjectByName('vines')!).getSize(new THREE.Vector3()).y;
    };
    expect(height(true)).toBeLessThan(height(false));
    expect(height(false)).toBeLessThan(adult * 1.2);
  });

  it('the mill is a tall tower, many grown-ups high', () => {
    const size = new THREE.Box3().setFromObject(model('mill')).getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(adult * 6);
  });

  it('the mill\'s sails turn with time', () => {
    const g = model('mill');
    const sails = g.getObjectByName('sails');
    expect(sails).toBeDefined();
    turnSails(g, 0);
    const a = sails!.rotation.z;
    turnSails(g, 2);
    expect(sails!.rotation.z).not.toBe(a);
  });
});

describe('the fish pond', () => {
  it('stays within its footprint, finished and in winter', () => {
    for (const season of ['summer', 'winter'] as const) {
      const s = createInitialState(1, 'x');
      const b = addBuilding(s, 'fishPond', { x: 30, y: 30, rot: 0 }, { done: true });
      const g = buildingModelUnmerged(s, b, { ...look, season });
      g.updateMatrixWorld(true);
      const pond = g.getObjectByName('pond')!;
      const size = new THREE.Box3().setFromObject(pond).getSize(new THREE.Vector3());
      expect(size.x).toBeGreaterThan(b.w * 0.7);
      expect(size.x).toBeLessThanOrEqual(b.w);
      expect(size.z).toBeLessThanOrEqual(b.h);
    }
  });
});

describe('a house stays behind its street fence', () => {
  for (const size of ['small', 'large'] as const) {
    it(`a ${size} house's front wall and eaves stay within the yard's street fence`, () => {
      const s = createInitialState(1, 'x');
      for (let id = 0; id < 12; id++) {
        const b = addBuilding(s, 'house', { x: 30 + id * 3, y: 30, rot: 0 }, { done: true });
        b.house = { size, roof: 'shingle', porch: false, shutters: '#3b6ea5' };
        const g = buildingModelUnmerged(s, b, look);
        g.updateMatrixWorld(true);
        const body = g.getObjectByName('body')!;
        const box = new THREE.Box3().setFromObject(body, true);
        // The fence runs along z = -0.49 (house coordinates).
        expect(box.min.z - g.position.z).toBeGreaterThan(-0.6);
      }
    });
  }

  it('the house site is drawn at the same scale as the finished house', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: false });
    b.progress = b.required * 0.9;
    const g = buildingModelUnmerged(s, b, look);
    g.updateMatrixWorld(true);
    const site = g.getObjectByName('site')!;
    expect(site.scale.x).toBe(HOUSE_SCALE);
  });
});

describe('a building saved with a smaller footprint than its kind has now', () => {
  // Footprints from before buildings were scaled up (#640).
  const OLD = { woodcutterHut: [1, 1], mill: [1.4, 1.4], sheepfold: [1.4, 1] } as const;
  for (const [kind, [w, h]] of Object.entries(OLD) as [keyof typeof OLD, readonly [number, number]][]) {
    it(`${kind} is drawn no bigger than the box it was saved with`, () => {
      const s = createInitialState(1, 'x');
      const b = addBuilding(s, kind, { x: 30, y: 30, rot: 0 }, { done: true });
      const reach = () => {
        const g = buildingModelUnmerged(s, b, look);
        g.updateMatrixWorld(true);
        return new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
      };
      const now = reach();
      const fit = Math.min(w / b.w, h / b.h);
      b.w = w;
      b.h = h;
      const old = reach();
      expect(old.x).toBeCloseTo(now.x * fit);
      expect(old.z).toBeCloseTo(now.z * fit);
    });
  }
});
