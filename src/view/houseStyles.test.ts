// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import type { HouseOptions } from '../sim/map';
import { createInitialState } from '../sim/state';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { HOUSE_STYLES, STYLE_SAMPLES, houseStyleFor, type Home } from './houseStyles';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const state = createInitialState(1, 'x');
const house = addBuilding(state, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
const upgraded: HouseOptions = { size: 'small', roof: 'shingle', porch: true, gate: true, shutters: '#3b6ea5' };
const look = (home?: Home): BuildingLook => ({ season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5', home });
const build = (home?: Home, opts: HouseOptions = upgraded) => buildingModelUnmerged(state, { ...house, house: opts }, look(home));
const named = (g: THREE.Object3D, name: string) => {
  let n = 0;
  g.traverse((o) => void (o.name === name && n++));
  return n;
};
const szekely: Home = { culture: 'hungarian', style: 'szekely' };
const kalotaszeg: Home = { culture: 'hungarian', style: 'kalotaszeg' };
const romanian: Home = { culture: 'romanian' };
const saxon: Home = { culture: 'saxon' };

describe('house styles by culture', () => {
  it('come from data: a regional style first, else the people’s own', () => {
    expect(houseStyleFor(szekely)).toBe(HOUSE_STYLES['hungarian-szekely']);
    expect(houseStyleFor({ culture: 'hungarian', style: 'szek' })).toBe(HOUSE_STYLES.hungarian);
    expect(houseStyleFor(saxon)).toBe(HOUSE_STYLES.saxon);
    expect(houseStyleFor(undefined)).toEqual({});
  });

  it('give a Székely family a great carved gate with a dovecote', () => {
    expect(named(build(szekely), 'gateDovecote')).toBeGreaterThan(0);
    expect(named(build(kalotaszeg), 'gateDovecote')).toBe(0);
  });

  it('give a Kalotaszeg family a plain timber gate and embroidered shutters', () => {
    const g = build(kalotaszeg);
    expect(named(g, 'gateCap')).toBe(0);
    expect(named(g, 'gateBeam')).toBe(1);
    expect(named(g, 'embroidery')).toBeGreaterThan(0);
    expect(named(build(undefined), 'gateCap')).toBeGreaterThan(0);
    expect(named(build(undefined), 'embroidery')).toBe(0);
  });

  it('keep the Kalotaszeg gate a family owns plainly grander than the free one', () => {
    const size = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g.getObjectByName('gate')!).getSize(new THREE.Vector3());
    const free = build(kalotaszeg, { ...upgraded, gate: false });
    const owned = build(kalotaszeg);
    expect(size(owned).y).toBeGreaterThan(size(free).y * 1.1);
    expect(named(owned, 'gateBrace')).toBe(2);
    const beam = owned.getObjectByName('gateBeam') as THREE.Mesh;
    expect((beam.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('3b6ea5'); // still the family’s colour
  });

  it('paint a Romanian house’s facade band and rail its porch', () => {
    expect(named(build(romanian), 'facadeBand')).toBeGreaterThan(0);
    expect(named(build(romanian), 'balustrade')).toBeGreaterThan(0);
    expect(named(build(saxon), 'facadeBand')).toBe(0);
    expect(named(build(saxon), 'balustrade')).toBe(0);
  });

  it('step a Saxon house’s gable, except over thatch', () => {
    expect(named(build(saxon), 'steppedGable')).toBeGreaterThan(0);
    expect(named(build(saxon, { ...upgraded, porch: false, roof: 'thatch' }), 'steppedGable')).toBe(0);
    expect(named(build(romanian), 'steppedGable')).toBe(0);
  });

  const boxOf = (g: THREE.Object3D, name: string) => {
    g.updateMatrixWorld(true);
    const box = new THREE.Box3();
    g.traverse((o) => void (o.name === name && box.expandByObject(o)));
    return box;
  };

  it('keep a Saxon porch under the roof, and stop it only behind the stepped front', () => {
    const [sax, rom] = [boxOf(build(saxon), 'roofSlope'), boxOf(build(romanian), 'roofSlope')];
    expect(sax.max.x).toBeCloseTo(rom.max.x, 5);
    expect(sax.max.z).toBeCloseTo(rom.max.z, 5);
    expect(sax.min.z).toBeGreaterThan(rom.min.z);
  });

  it('plaster the stepped front like the walls, hard against them', () => {
    const g = build(saxon, { ...upgraded, wash: 'ochre' });
    const colour = (name: string) => ((g.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();
    expect(colour('steppedGable')).toBe(colour('wall'));
    expect(boxOf(g, 'steppedGable').max.z).toBeGreaterThanOrEqual(boxOf(g, 'wall').min.z - 1e-4);
  });

  it('keep the Székely gate no wider than the carved one', () => {
    const size = boxOf(build(szekely), 'gateRoof').getSize(new THREE.Vector3());
    expect(size.x).toBeLessThanOrEqual(0.38 * 1.3 + 1e-3);
  });

  it('redraw the house when another family’s style moves in, and keep it cheap to draw', () => {
    const b = { ...house, house: upgraded };
    expect(buildingKey(b, look(szekely))).not.toBe(buildingKey(b, look(saxon)));
    for (const home of [szekely, kalotaszeg, romanian, saxon]) {
      let meshes = 0;
      buildingModel(state, b, look(home)).traverse((o) => void ((o as THREE.Mesh).isMesh && meshes++));
      expect(meshes).toBeLessThanOrEqual(18);
    }
  });
});

describe('the screenshot sheet’s columns', () => {
  it('include every style that changes how a house looks', () => {
    const shown = STYLE_SAMPLES.map((s) => houseStyleFor(s.home));
    for (const [key, style] of Object.entries(HOUSE_STYLES)) {
      const changesTheLook = Object.keys(style).some((field) => field !== 'source' && field !== 'checked');
      if (changesTheLook) expect(shown, key).toContain(style);
    }
    expect(shown, 'the common house').toContain(HOUSE_STYLES.hungarian);
  });
});
