// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import type { HouseOptions } from '../sim/map';
import { createInitialState, type GameState } from '../sim/state';
import { buildingKey, buildingModelUnmerged, type BuildingLook } from './buildings';
import { ADULT_HEIGHT } from './scale';
import { partBox, partsOf } from './house/parts';
import { HOUSE_STYLES, STYLE_SAMPLES, houseHome, houseStyleFor, houseStyleProblems, type Home, type HouseStyle } from './houseStyles';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const state = createInitialState(1, 'x');
const house = addBuilding(state, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
const upgraded: HouseOptions = { size: 'small', roof: 'shingle', porch: true, gate: true, shutters: '#3b6ea5' };
const look = (home?: Home): BuildingLook => ({ season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5', home });
/** The house at the `i`th place of a row: no two places give the same one. */
const build = (home?: Home, opts: HouseOptions = upgraded, i = 0) => buildingModelUnmerged(state, { ...house, id: -1, x: 30 + i * 2.3, house: opts }, look(home));
const count = (g: THREE.Object3D, name: string) => partsOf(g)[name]?.length ?? 0;
const size = (g: THREE.Object3D, name: string) => partBox(g, name).getSize(new THREE.Vector3());
const places = Array.from({ length: 10 }, (_, i) => i);
const szekely: Home = { culture: 'hungarian', style: 'szekely' };
const kalotaszeg: Home = { culture: 'hungarian', style: 'kalotaszeg' };
const romanian: Home = { culture: 'romanian' };
const saxon: Home = { culture: 'saxon' };

describe('the sources of the house styles', () => {
  const good: HouseStyle = { roof: { hip: 1 }, source: 'A book, page 1', checked: false };
  const problems = (change: object) => houseStyleProblems({ ...good, ...change } as HouseStyle);

  it.each(Object.keys(HOUSE_STYLES))('are written down for %s', (name) => {
    expect(houseStyleProblems(HOUSE_STYLES[name])).toEqual([]);
  });

  it('are refused when an entry is not sound', () => {
    expect(problems({})).toEqual([]);
    expect(problems({ source: undefined })).not.toEqual([]);
    expect(problems({ source: ' ' })).not.toEqual([]);
    expect(problems({ checked: undefined })).not.toEqual([]);
    expect(problems({ checked: 'yes' })).not.toEqual([]);
    expect(problems({ chimney: 'tall' })).not.toEqual([]);
    expect(problems({ gate: 'iron' })).not.toEqual([]);
    expect(problems({ porch: 'none' })).not.toEqual([]);
    expect(problems({ facade: 'brick' })).not.toEqual([]);
    expect(problems({ shutters: 'plain' })).not.toEqual([]);
    expect(problems({ fence: 'iron' })).not.toEqual([]);
    expect(problems({ weathered: 2 })).not.toEqual([]);
    expect(problems({ roof: { hip: 1.5 } })).not.toEqual([]);
    expect(problems({ roof: { hip: -0.1 } })).not.toEqual([]);
    expect(problems({ roof: {} })).not.toEqual([]);
    expect(problems({ roof: { hip: '1' } })).not.toEqual([]);
    expect(problems({ roof: { hip: 1, thatchPitch: 0 } })).not.toEqual([]);
    expect(problems({ roof: { hip: 1, slope: 2 } })).not.toEqual([]);
  });

  it('no longer use the Székely gate page that does not exist', () => {
    const files = ['houseStyles.json', ...readdirSync('src/view/costumes').map((f) => `costumes/${f}`)];
    for (const file of files) expect(readFileSync(`src/view/${file}`, 'utf8'), file).not.toContain('wiki/Sz%C3%A9kely_gate');
  });
});

describe('house styles by culture', () => {
  it('come from data: a regional style first, else the people’s own', () => {
    expect(houseStyleFor(szekely)).toBe(HOUSE_STYLES['hungarian-szekely']);
    expect(houseStyleFor({ culture: 'hungarian', style: 'szek' })).toBe(HOUSE_STYLES.hungarian);
    expect(houseStyleFor(saxon)).toBe(HOUSE_STYLES.saxon);
    // A house with no family yet is drawn as the common one, so it keeps its shape when one moves in.
    expect(houseStyleFor(undefined)).toBe(HOUSE_STYLES.hungarian);
  });

  it('give a Kalotaszeg family a carved walkers’ gate and embroidered shutters', () => {
    const g = build(kalotaszeg);
    expect(count(g, 'gateFinial')).toBeGreaterThan(0);
    expect(count(g, 'gateBrace')).toBeGreaterThan(1);
    expect(count(g, 'embroidery')).toBeGreaterThan(0);
    expect(count(build(undefined), 'embroidery')).toBe(0);
  });

  it('keep the gate a family has paid for plainly grander than the free one', () => {
    for (const home of [undefined, kalotaszeg, romanian]) expect(partBox(build(home), 'gateRoof').max.y).toBeGreaterThan(partBox(build(home, { ...upgraded, gate: false }), 'gatePost').max.y * 1.1);
  });

  it('give a Romanian porch carved posts with a sill and no rail', () => {
    const g = build(romanian);
    expect(count(g, 'porchNotch')).toBeGreaterThanOrEqual(count(g, 'porchPost'));
    expect(count(g, 'porchSill')).toBeGreaterThan(0);
    expect(count(g, 'balustrade')).toBe(0);
    expect(count(build(szekely), 'balustrade')).toBeGreaterThan(0);
  });

  it('give a Saxon house a plastered gable to the street, and tiles whatever was built', () => {
    for (const roof of ['thatch', 'shingle'] as const) {
      const g = build(saxon, { ...upgraded, roof });
      expect(count(g, 'gable')).toBeGreaterThan(0);
      expect(count(g, 'medallion')).toBeGreaterThan(0);
      expect(count(g, 'bundle')).toBe(0);
    }
  });

  it('stitch no shutters and carve no gate of one people on the houses of another', () => {
    for (const home of [undefined, romanian, saxon]) expect(count(build(home), 'gateDovecote')).toBe(0);
  });

  it('redraw the house when another family’s style moves in', () => {
    const b = { ...house, house: upgraded };
    expect(buildingKey(b, look(szekely))).not.toBe(buildingKey(b, look(saxon)));
  });
});

describe.each(STYLE_SAMPLES)('a $label house', ({ home }) => {
  it('has a gate that runs through no roof, porch or post', () => {
    for (const roof of ['thatch', 'shingle'] as const)
      for (const porch of [false, true])
        for (const large of [false, true])
          for (const i of places.slice(0, 4)) {
            const g = build(home, { ...upgraded, roof, porch, size: large ? 'large' : 'small' }, i);
            const gate = partsOf(g).gatePost.concat(partsOf(g).gateBeam ?? []);
            const near = [...(partsOf(g).porchPost ?? []), ...(partsOf(g).porch ?? []), ...partsOf(g).wall];
            for (const a of gate) for (const b of near) expect(a.intersectsBox(b), `${roof} ${porch} ${large} ${i}`).toBe(false);
          }
  });

  it('has its porch posts on the porch, spread out, none before the door', () => {
    for (const large of [false, true])
      for (const i of places.slice(0, 5)) {
        const g = build(home, { ...upgraded, size: large ? 'large' : 'small' }, i);
        const [floor, door] = [partBox(g, 'porch'), partBox(g, 'door')];
        const posts = partsOf(g).porchPost.map((p) => [p.min.z, p.max.z]).sort((a, b) => a[0] - b[0]);
        for (const [from, to] of posts) {
          expect(from).toBeGreaterThan(floor.min.z - 0.01);
          expect(to).toBeLessThan(floor.max.z + 0.01);
          expect(to < door.min.z + 1e-3 || from > door.max.z - 1e-3).toBe(true);
        }
        for (let k = 1; k < posts.length; k++) expect(posts[k][0] - posts[k - 1][0]).toBeGreaterThan(0.06);
      }
  });

  it('has eaves a grown-up walks under, and a chimney above its ridge', () => {
    for (const i of places) {
      const g = build(home, { ...upgraded, roof: 'thatch' }, i);
      expect(partBox(g, 'roof').min.y).toBeGreaterThanOrEqual(ADULT_HEIGHT);
      expect(partBox(g, 'chimney').max.y).toBeGreaterThan(partBox(g, 'roof').max.y);
    }
  });

  it('carries an inscription that stays on its gate, however long', () => {
    const g = build(home, { ...upgraded, inscription: 'W'.repeat(40) });
    g.updateMatrixWorld(true);
    const board = g.getObjectByName('gateInscription')!;
    expect(board).toBeDefined();
    const wide = new THREE.Box3().setFromObject(board).getSize(new THREE.Vector3()).x;
    expect(wide).toBeLessThanOrEqual(partBox(g, 'gate').getSize(new THREE.Vector3()).x + 0.01);
  });
});

describe('the Székely gate', () => {
  it('has a cart way far wider than its walkers’ door, over which a panel is pierced', () => {
    const g = build(szekely);
    expect(size(g, 'gateWay').x).toBeGreaterThan(size(g, 'gateDoor').x * 1.6);
    expect(partBox(g, 'gatePanel').min.y).toBeGreaterThanOrEqual(partBox(g, 'gateDoor').max.y - 0.03);
  });
});

describe('the screenshot sheet’s columns', () => {
  it('include every style that changes how a house looks', () => {
    // Where a look comes from is not part of the look.
    const parts = (style: HouseStyle): HouseStyle => ({ ...style, source: undefined, checked: undefined });
    const shown = STYLE_SAMPLES.map((s) => parts(houseStyleFor(s.home)));
    for (const [key, style] of Object.entries(HOUSE_STYLES)) expect(shown, key).toContainEqual(parts(style));
  });
});

describe('whose house it is', () => {
  const village = () => createInitialState(1, 'x');
  const first = (s: GameState) => s.buildings.find((b) => b.kind === 'house')!;

  it('is the family’s own', () => {
    const s = village();
    s.families[0].culture = 'saxon';
    expect(houseHome(s, first(s))?.culture).toBe('saxon');
  });

  it('is Saxon for every house of a Saxon village, lived in or not', () => {
    const s = village();
    s.identity = 'saxon';
    s.families[0].culture = 'romanian';
    expect(houseHome(s, first(s))).toEqual(saxon);
    expect(houseHome(s, { ...first(s), familyId: undefined })).toEqual(saxon);
  });

  it('is nobody’s while no family has moved in', () => {
    const s = village();
    expect(houseHome(s, { ...first(s), familyId: undefined })).toBeUndefined();
  });
});
