// @vitest-environment jsdom
import { partBox } from './house/parts';
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { deserialize, serialize } from '../sim/save';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged } from './buildings';
import { CAMERA_FOV, START_CAMERA_DISTANCE } from './cameraLimits';
import { dressGreenUnmerged } from './greenDress';
import { figureScale } from './people';
import { ADULT_HEIGHT, METRES_PER_UNIT } from './scale';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

describe('the scale of the world', () => {
  it('draws a grown man 1.7 m tall', () => {
    expect(ADULT_HEIGHT * METRES_PER_UNIT).toBeCloseTo(1.7, 1);
    // The model is 0.345 tall at figure scale 1 (see people.ts).
    expect(0.345 * figureScale(30)).toBeCloseTo(ADULT_HEIGHT);
  });

  it('makes a road a cart lane, 3 to 4 m wide', () => {
    expect(balance.paths.width * METRES_PER_UNIT).toBeGreaterThanOrEqual(3);
    expect(balance.paths.width * METRES_PER_UNIT).toBeLessThanOrEqual(4);
  });

  it('opens close enough that a grown-up is at least 24 pixels tall on an 800 pixel screen', () => {
    const pixelsPerUnit = 800 / (2 * START_CAMERA_DISTANCE * Math.tan((CAMERA_FOV * Math.PI) / 360));
    expect(ADULT_HEIGHT * pixelsPerUnit).toBeGreaterThanOrEqual(24);
  });

  it('lets a grown-up walk under the beam of a house gate', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    b.house = { ...b.house!, gate: true };
    const g = buildingModelUnmerged(s, b, { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' });
    g.updateMatrixWorld(true);
    expect(partBox(g, 'gateBeam').min.y).toBeGreaterThan(ADULT_HEIGHT);
  });

  it('sets the feast table at waist height, with benches to sit on', () => {
    const g = dressGreenUnmerged('stMartin', { households: 3 });
    g.updateMatrixWorld(true);
    const top = (name: string) => new THREE.Box3().setFromObject(g.getObjectByName(name)!).max.y;
    expect(top('top')).toBeLessThan(ADULT_HEIGHT * 0.6);
    expect(top('top')).toBeGreaterThan(ADULT_HEIGHT * 0.4);
    expect(top('bench')).toBeLessThan(ADULT_HEIGHT * 0.4);
  });

  it('narrows the roads of an older save to the same width', () => {
    const s = createInitialState(1, 'x');
    for (const p of s.map.paths) p.width = 1.1;
    // From version 16 the width is the player's own choice with the path brush.
    const loaded = deserialize(JSON.stringify({ ...JSON.parse(serialize(s)), version: 15 }));
    expect(loaded.map.paths.length).toBeGreaterThan(0);
    for (const p of loaded.map.paths) expect(p.width).toBe(balance.paths.width);
  });
});
