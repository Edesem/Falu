// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged, HOUSE_SCALE, type BuildingLook } from './buildings';
import { LONG_HOUSE } from './longHouse';
import { figureScale } from './people';
import { turnSails } from './mill';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };
/** A grown man is 0.345 tall at figure scale 1 (see people.ts). */
const adult = 0.345 * figureScale(30);
const KINDS = ['house', 'woodcutterHut', 'quarry', 'gatherersHut', 'spinningHouse', 'mill', 'bakery', 'cowshed', 'dairy', 'sheepfold', 'embroideryWorkshop', 'storehouse'] as const;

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

describe('the long house model', () => {
  it('has a door a grown-up can walk through once it is drawn at house scale', () => {
    expect(LONG_HOUSE.doorH * HOUSE_SCALE).toBeGreaterThan(adult * 1.1);
  });
});
