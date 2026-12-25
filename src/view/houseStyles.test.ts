// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addBuilding } from '../sim/building';
import type { HouseOptions } from '../sim/map';
import { createInitialState, type GameState } from '../sim/state';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { longHouseSpot, parseLongHouse, setLongHouseModel } from './longHouse';
import { ADULT_HEIGHT } from './scale';
import { houseDoor } from '../sim/doors';
import { HOUSE_STYLES, STYLE_SAMPLES, houseHome, houseStyleFor, houseStyleProblems, type Home, type HouseStyle } from './houseStyles';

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
const meshesNamed = (g: THREE.Object3D, name: string) => {
  const out: THREE.Object3D[] = [];
  g.traverse((o) => void (o.name === name && out.push(o)));
  return out;
};
const boxOfName = (g: THREE.Object3D, name: string) => {
  g.updateMatrixWorld(true);
  const box = new THREE.Box3();
  g.traverse((o) => void (o.name === name && box.expandByObject(o, true)));
  return box;
};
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
    expect(problems({ longHouse: 'no' })).not.toEqual([]);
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

  it('give a Székely family a great carved gate with a dovecote', () => {
    expect(named(build(szekely), 'gateDovecote')).toBeGreaterThan(0);
    expect(named(build(kalotaszeg), 'gateDovecote')).toBe(0);
  });

  it('give a Kalotaszeg family a carved walkers’ gate and embroidered shutters', () => {
    const g = build(kalotaszeg);
    expect(named(g, 'gateCap')).toBe(0);
    expect(named(g, 'gateLeaf')).toBe(0);
    expect(named(g, 'gateDoor')).toBe(1);
    expect(named(g, 'gateFinial')).toBe(1);
    expect(named(g, 'gateBrace')).toBeGreaterThanOrEqual(4);
    expect(named(g, 'gateCarving')).toBeGreaterThanOrEqual(8);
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
    expect(named(owned, 'gateBrace')).toBeGreaterThanOrEqual(4);
  });

  it('give a Romanian house a painted band, a full hip and carved porch posts with no rail', () => {
    const g = build(romanian);
    expect(named(g, 'facadeBand')).toBeGreaterThan(0);
    expect(named(g, 'porchNotch')).toBeGreaterThanOrEqual(named(g, 'porchPost') * 2);
    expect(named(g, 'porchSill')).toBe(1);
    expect(named(g, 'balustrade')).toBe(0);
    expect(named(build(saxon), 'facadeBand')).toBe(0);
    expect(named(build(saxon), 'porchNotch')).toBe(0);
    // No gable shows at the street end.
    const ridge = (home?: Home) => boxOfName(build(home), 'ridge').getSize(new THREE.Vector3()).z;
    expect(ridge(romanian)).toBeLessThan(ridge(saxon) - 0.15);
  });

  it('give a Romanian thatch a taller roof than its shingles', () => {
    const top = (roof: 'thatch' | 'shingle') => boxOfName(build(romanian, { ...upgraded, porch: false, roof }), 'roofSlope').max.y;
    expect(top('thatch')).toBeGreaterThan(top('shingle') + 0.05);
  });

  it('still know how to rail a porch, for a style that asks', () => {
    const was = HOUSE_STYLES.romanian;
    HOUSE_STYLES.romanian = { porch: 'balustrade' };
    try {
      expect(named(build(romanian), 'balustrade')).toBeGreaterThan(0);
    } finally {
      HOUSE_STYLES.romanian = was;
    }
  });

  it('give a Saxon house a plastered gable under a half-hipped roof, over thatch too', () => {
    for (const opts of [upgraded, { ...upgraded, roof: 'thatch' as const, porch: false }, { ...upgraded, roof: 'thatch' as const }]) {
      const g = build(saxon, opts);
      expect(named(g, 'plasterGable')).toBeGreaterThan(0);
      expect(named(g, 'medallion')).toBe(1);
      expect(named(g, 'ledge')).toBe(1);
      expect(named(g, 'ridge')).toBe(1);
      expect(named(g, 'steppedGable')).toBe(0);
    }
    expect(named(build(romanian), 'plasterGable')).toBe(0);
  });

  it('still know how to step a gable, for a style that asks', () => {
    const was = HOUSE_STYLES.saxon;
    HOUSE_STYLES.saxon = { facade: 'stepped' };
    try {
      expect(named(build(saxon), 'steppedGable')).toBeGreaterThan(0);
    } finally {
      HOUSE_STYLES.saxon = was;
    }
  });

  const boxOf = (g: THREE.Object3D, name: string) => {
    g.updateMatrixWorld(true);
    const box = new THREE.Box3();
    g.traverse((o) => void (o.name === name && box.expandByObject(o)));
    return box;
  };

  it('plaster a Saxon gable like the walls, hard against them and across the whole end', () => {
    const g = build(saxon, { ...upgraded, wash: 'ochre' });
    const colour = (name: string) => ((g.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();
    expect(colour('plasterGable')).toBe(colour('wall'));
    const [gable, wall] = [boxOf(g, 'plasterGable'), boxOf(g, 'wall')];
    expect(gable.max.z).toBeGreaterThanOrEqual(wall.min.z - 1e-4);
    expect(gable.min.y).toBeLessThanOrEqual(wall.max.y + 1e-4);
    expect(gable.getSize(new THREE.Vector3()).x).toBeGreaterThanOrEqual(wall.getSize(new THREE.Vector3()).x - 1e-4);
  });

  it('build a Saxon house with a porch under thatch in code, its door where the game expects it', () => {
    setLongHouseModel({ parts: [], smoke: new THREE.Vector3(), wallH: 0.38, windows: [] });
    try {
      for (const size of ['small', 'large'] as const) {
        const b = { ...house, house: { ...upgraded, roof: 'thatch' as const, size } };
        const g = buildingModelUnmerged(state, b, look(saxon));
        expect(g.userData.model).toBeUndefined();
        g.position.set(b.x, 0, b.y);
        g.updateMatrixWorld(true);
        const door = boxOf(g, 'door').getCenter(new THREE.Vector3());
        const [x, y] = houseDoor(b);
        expect(Math.hypot(door.x - x, door.z - y)).toBeLessThan(0.02);
        expect(buildingKey(b, look(saxon))).not.toContain('longhouse');
        expect(buildingKey(b, look(szekely))).toContain('longhouse');
      }
    } finally {
      setLongHouseModel(undefined);
    }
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
    // Where a look comes from is not part of the look.
    const parts = (style: HouseStyle): HouseStyle => ({ ...style, source: undefined, checked: undefined });
    const shown = STYLE_SAMPLES.map((s) => parts(houseStyleFor(s.home)));
    for (const [key, style] of Object.entries(HOUSE_STYLES)) expect(shown, key).toContainEqual(parts(style));
  });
});

describe('a gate stands clear of its house', () => {
  beforeAll(async () => {
    // Under jsdom GLTFLoader wants an ArrayBuffer of this realm.
    const bytes = readFileSync(`${process.cwd()}/public/models/longhouse.glb`);
    const buffer = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice().buffer;
    setLongHouseModel(parseLongHouse((await new GLTFLoader().parseAsync(buffer, '')).scene));
  });
  afterAll(() => setLongHouseModel(undefined));

  const meshesOf = (o: THREE.Object3D) => {
    const out: THREE.Mesh[] = [];
    o.traverse((c) => void ((c as THREE.Mesh).isMesh && out.push(c as THREE.Mesh)));
    return out;
  };
  const PARTS = ['roofSlope', 'roofReturn', 'porchSill', 'porchNotch', 'plasterGable', 'medallion', 'ledge', 'steppedGable', 'eaveSnow', 'porch', 'porchPost', 'balustrade', 'picket'];

  it.each(STYLE_SAMPLES)('$label: no part of the gate runs through a roof, porch or post', ({ home }) => {
    for (const roof of ['thatch', 'shingle'] as const)
      for (const porch of [false, true])
        for (const size of ['small', 'large'] as const)
          for (const season of ['summer', 'winter'] as const) {
            const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, roof, porch, size } }, { ...look(home), season });
            g.updateMatrixWorld(true);
            const gate = meshesOf(g.getObjectByName('gate')!);
            const long = g.userData.model === 'longhouse';
            const body = g.getObjectByName('body')!;
            // The long house's posts, porch and roof are all in the model's own meshes.
            const parts = long ? meshesOf(body.children[0]) : meshesOf(body).filter((m) => PARTS.includes(m.name));
            parts.push(...meshesOf(g).filter((m) => m.name === 'picket'));
            expect(parts.length).toBeGreaterThan(0);
            for (const a of gate) {
              const box = new THREE.Box3().setFromObject(a, true);
              for (const b of parts) {
                expect(box.intersectsBox(new THREE.Box3().setFromObject(b, true)), `${roof} ${porch ? 'porch ' : ''}${size} ${season} ${b.name}`).toBe(false);
              }
            }
          }
  });
});

describe('the Romanian band', () => {
  const boxOfAll = (g: THREE.Object3D, name: string) => {
    g.updateMatrixWorld(true);
    const box = new THREE.Box3();
    g.traverse((o) => void (o.name === name && box.expandByObject(o, true)));
    return box;
  };

  it.each(['small', 'large'] as const)('clears the windows of a %s house', (size) => {
    const g = build(romanian, { ...upgraded, porch: false, size });
    expect(boxOfAll(g, 'facadeBand').min.y).toBeGreaterThanOrEqual(boxOfAll(g, 'window').max.y - 1e-4);
  });

  it('weathers with the walls of a worn house', () => {
    const colour = (worn: boolean) => {
      const g = buildingModelUnmerged(state, { ...house, house: upgraded }, { ...look(romanian), worn });
      return ((g.getObjectByName('facadeBand') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHSL({ h: 0, s: 0, l: 0 }).l;
    };
    expect(colour(true)).toBeLessThan(colour(false));
  });
});

describe('porch posts', () => {
  it.each(STYLE_SAMPLES)('$label: stop under the roof', ({ home }) => {
    for (const size of ['small', 'large'] as const) {
      const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, size } }, look(home));
      g.updateMatrixWorld(true);
      const roof = g.getObjectByName('body')!.children.filter((o) => o.name === 'roofSlope');
      for (const post of meshesNamed(g, 'porchPost')) {
        const box = new THREE.Box3().setFromObject(post, true);
        // Straight down onto the post's top from above, the roof is met no lower than the post ends.
        const from = box.getCenter(new THREE.Vector3()).setY(5);
        const hits = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObjects(roof);
        expect(hits.length).toBeGreaterThan(0);
        expect(box.max.y).toBeLessThanOrEqual(Math.max(...hits.map((h) => h.point.y)) + 1e-3);
      }
    }
  });
});

describe('snow on the eaves', () => {
  it.each([false, true])('lies on the roof’s edge (porch: %s)', (porch) => {
    for (const home of [romanian, saxon]) {
      const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, porch } }, { ...look(home), season: 'winter' });
      g.updateMatrixWorld(true);
      const roof = g.getObjectByName('body')!.children.filter((o) => o.name === 'roofSlope');
      const strips = meshesNamed(g, 'eaveSnow');
      // Along the two sides, and along both ends where they are hipped down to the eaves.
      expect(strips).toHaveLength(home === romanian ? 4 : 2);
      for (const strip of strips) {
        const box = new THREE.Box3().setFromObject(strip, true);
        const mid = box.getCenter(new THREE.Vector3());
        const hits = new THREE.Raycaster(mid.clone().setY(5), new THREE.Vector3(0, -1, 0)).intersectObjects(roof);
        const top = Math.max(...hits.map((h) => h.point.y));
        expect(box.min.y).toBeLessThanOrEqual(top + 1e-3);
        expect(box.max.y).toBeGreaterThan(top);
      }
    }
  });
});

describe('the porch of a house built in code', () => {
  it.each(STYLE_SAMPLES)('$label: has its posts on its floor, spread out, and reaches past the door of a long-shaped house', ({ home }) => {
    for (const size of ['small', 'large'] as const)
      for (const roof of ['shingle', 'thatch'] as const) {
        const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, size, roof } }, look(home));
        g.updateMatrixWorld(true);
        const floor = new THREE.Box3().setFromObject(meshesNamed(g, 'porch')[0], true);
        const posts = meshesNamed(g, 'porchPost').map((p) => new THREE.Box3().setFromObject(p, true).getCenter(new THREE.Vector3()).z).sort((a, b) => a - b);
        for (const z of posts) {
          expect(z).toBeGreaterThan(floor.min.z);
          expect(z).toBeLessThan(floor.max.z);
        }
        for (let i = 1; i < posts.length; i++) expect(posts[i] - posts[i - 1]).toBeGreaterThan((floor.max.z - floor.min.z) / 12); // no two bunched together
        const door = new THREE.Box3().setFromObject(meshesNamed(g, 'door')[0], true);
        // Nothing on the porch side, the door's, is behind a post.
        const openings = [...meshesNamed(g, 'door'), ...meshesNamed(g, 'window')].map((o) => new THREE.Box3().setFromObject(o, true)).filter((o) => o.getCenter(new THREE.Vector3()).x > door.getCenter(new THREE.Vector3()).x - 0.05);
        expect(openings.length).toBeGreaterThan(1);
        for (const post of meshesNamed(g, 'porchPost')) {
          const { min, max } = new THREE.Box3().setFromObject(post, true);
          for (const o of openings) expect(max.z < o.min.z || min.z > o.max.z, `${size} ${roof} post at ${min.z} before ${o.min.z}..${o.max.z}`).toBe(true);
        }
        if (roof === 'thatch' && HOUSE_STYLES[home.culture]?.longHouse === false) {
          expect(door.min.z).toBeGreaterThanOrEqual(floor.min.z - 1e-4);
          expect(door.max.z).toBeLessThanOrEqual(floor.max.z + 1e-4);
        }
      }
  });
});

describe('the eaves of a long-shaped house built in code', () => {
  it.each([romanian, saxon])('clear a grown-up’s head ($culture)', (home) => {
    for (let id = 1; id <= 30; id++)
      for (const size of ['small', 'large'] as const) {
        const g = buildingModelUnmerged(state, { ...house, id, house: { ...upgraded, size, roof: 'thatch' } }, look(home));
        g.updateMatrixWorld(true);
        const roof = g.getObjectByName('body')!.children.find((o) => o.name === 'roofSlope')!;
        expect(new THREE.Box3().setFromObject(roof, true).min.y - g.position.y).toBeGreaterThanOrEqual(ADULT_HEIGHT);
      }
  });
});

describe('a roof hipped down at the street end', () => {
  it('stops at the wall, gate or none, so it does not hang before the windows', () => {
    const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, gate: false } }, { ...look(romanian), familyColor: undefined });
    expect(boxOfName(g, 'roofSlope').min.z).toBeGreaterThanOrEqual(boxOfName(g, 'wall').min.z - 1e-3);
  });
});

describe('the Székely gate', () => {
  const meshesOfGate = () => {
    const out: THREE.Mesh[] = [];
    build(szekely).getObjectByName('gate')!.traverse((o) => void ((o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh)));
    return out;
  };
  const width = (g: THREE.Object3D, name: string) => boxOfName(g, name).getSize(new THREE.Vector3()).x;

  it('has braces at the post tops, a boarded panel over the walkers’ door and carved posts', () => {
    const g = build(szekely);
    expect(named(g, 'gateBrace')).toBeGreaterThanOrEqual(4);
    expect(named(g, 'gatePanel')).toBe(1);
    expect(named(g, 'gateCarving')).toBeGreaterThanOrEqual(9);
    const [panel, door] = [boxOfName(g, 'gatePanel'), boxOfName(g, 'gateDoor')];
    expect(panel.min.y).toBeGreaterThanOrEqual(door.max.y - 1e-4);
    expect(panel.getCenter(new THREE.Vector3()).x).toBeCloseTo(door.getCenter(new THREE.Vector3()).x, 3);
  });

  it('keeps the inscription clear of the panel over the walkers’ door', () => {
    const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, inscription: 'BÉKE A BEJÖVŐNEK' } }, look(szekely));
    g.updateMatrixWorld(true);
    expect(boxOfName(g, 'gateInscription').intersectsBox(boxOfName(g, 'gatePanel'))).toBe(false);
    expect(boxOfName(g, 'gateInscription').min.y).toBeGreaterThanOrEqual(boxOfName(g, 'gatePanel').max.y - 1e-4);
    expect(boxOfName(g, 'gateInscription').max.y).toBeLessThan(boxOfName(g, 'gateRoof').min.y);
  });

  it('has a cart way far wider than its walkers’ door', () => {
    const g = build(szekely);
    expect(named(g, 'gateLeaf')).toBe(2);
    expect(width(g, 'gateLeaf')).toBeGreaterThan(width(g, 'gateDoor') * 2.2);
  });

  it('has cart leaves boarded below and latticed above', () => {
    const g = build(szekely);
    expect(named(g, 'gateLattice')).toBeGreaterThanOrEqual(6);
    expect(boxOfName(g, 'gateLattice').getCenter(new THREE.Vector3()).y).toBeGreaterThan(boxOfName(g, 'gateLeaf').max.y);
  });

  it('keeps each leaf’s lattice within the leaf', () => {
    const g = build(szekely);
    const leaves = meshesNamed(g, 'gateLeaf').map((o) => new THREE.Box3().setFromObject(o, true));
    for (const lath of meshesNamed(g, 'gateLattice')) {
      const box = new THREE.Box3().setFromObject(lath, true);
      expect(leaves.some((l) => box.min.x >= l.min.x - 1e-4 && box.max.x <= l.max.x + 1e-4)).toBe(true);
    }
  });

  it('is bare timber, with the family’s colour only in the carving', () => {
    const painted = meshesOfGate().filter((m) => (m.material as THREE.MeshStandardMaterial).color?.getHexString() === '3b6ea5');
    expect(painted.length).toBeGreaterThan(0);
    for (const m of painted) expect(m.name).toBe('gateCarving');
  });
});

describe('the Kalotaszeg walkers’ gate', () => {
  it('is bare timber, with the family’s colour only in the carving', () => {
    const painted: string[] = [];
    build(kalotaszeg).getObjectByName('gate')!.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.MeshStandardMaterial).color?.getHexString() === '3b6ea5') painted.push(m.name);
    });
    expect(painted.length).toBeGreaterThan(0);
    expect(new Set(painted)).toEqual(new Set(['gateCarving']));
  });

  it('has a hipped roof built as the houses’ are, so its shingles lie level', () => {
    const roof = meshesNamed(build(kalotaszeg).getObjectByName('gate')!, 'gateRoof')[0] as THREE.Mesh;
    const normals = roof.geometry.getAttribute('normal') as THREE.BufferAttribute;
    // Flat faces: every corner of a triangle faces the same way.
    const flat = roof.geometry.index === null && [...Array(normals.count / 3).keys()].every((t) => [1, 2].every((i) => new THREE.Vector3().fromBufferAttribute(normals, 3 * t).distanceTo(new THREE.Vector3().fromBufferAttribute(normals, 3 * t + i)) < 1e-4));
    expect(flat).toBe(true);
  });

  it('can still be drawn as the plain timber gate, by one word in the data', () => {
    const style = HOUSE_STYLES['hungarian-kalotaszeg'];
    const gate = style.gate;
    style.gate = 'timber';
    try {
      const g = build(kalotaszeg);
      expect(named(g, 'gateFinial')).toBe(0);
      expect(named(g, 'gateBeam')).toBe(1);
    } finally {
      style.gate = gate;
    }
  });
});

describe('a gate’s inscription', () => {
  it.each([szekely, kalotaszeg])('stays on the beam, however long (%o)', (home) => {
    const g = buildingModelUnmerged(state, { ...house, house: { ...upgraded, inscription: 'W'.repeat(40) } }, look(home));
    g.updateMatrixWorld(true);
    const [board, beam] = [boxOfName(g, 'gateInscription'), boxOfName(g, 'gateBeam')];
    expect(board.min.x).toBeGreaterThanOrEqual(beam.min.x);
    expect(board.max.x).toBeLessThanOrEqual(beam.max.x);
    expect(board.getCenter(new THREE.Vector3()).y).toBeGreaterThanOrEqual(beam.min.y);
    expect(board.getCenter(new THREE.Vector3()).y).toBeLessThanOrEqual(beam.max.y);
  });
});

describe('a Kalotaszeg long house', () => {
  it.each(['small', 'large'] as const)('has stitched shutters at the windows of the model (%s)', async (size) => {
    const bytes = readFileSync(`${process.cwd()}/public/models/longhouse.glb`);
    const buffer = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice().buffer;
    const model = parseLongHouse((await new GLTFLoader().parseAsync(buffer, '')).scene);
    setLongHouseModel(model);
    try {
      const opts: HouseOptions = { ...upgraded, roof: 'thatch', size };
      const g = buildingModelUnmerged(state, { ...house, house: opts }, look(kalotaszeg));
      expect(g.userData.model).toBe('longhouse');
      g.updateMatrixWorld(true);
      const body = g.getObjectByName('body')!;
      const stitches = meshesNamed(g, 'embroidery').map((o) => new THREE.Box3().setFromObject(o, true));
      // Each side wall's stitches stand just outside it, not buried in it.
      for (const w of model.windows.filter((w) => w.face === 'left' || w.face === 'right')) {
        const at = body.localToWorld(longHouseSpot(w.position, size === 'large'));
        const near = stitches.filter((b) => b.getCenter(new THREE.Vector3()).distanceTo(at) < 0.11);
        expect(near.length).toBeGreaterThanOrEqual(2);
        // The marker is 3 cm off the wall and the shutters' faces 1 cm off it.
        const inward = 0.02 * (size === 'large' ? 1.1 : 1) * body.getWorldScale(new THREE.Vector3()).x;
        const out = w.face === 'right' ? 1 : -1;
        for (const b of near) expect(out * (at.x - b.getCenter(new THREE.Vector3()).x)).toBeCloseTo(inward, 2);
      }
      for (const w of model.windows.filter((w) => w.face === 'front')) {
        const at = body.localToWorld(longHouseSpot(w.position, size === 'large'));
        // One on each shutter, just off the window, and flat against the wall.
        const near = stitches.filter((b) => b.getCenter(new THREE.Vector3()).distanceTo(at) < 0.11);
        expect(near.length).toBeGreaterThanOrEqual(2);
        for (const b of near) expect(Math.abs(b.getCenter(new THREE.Vector3()).z - at.z)).toBeLessThan(0.04);
        // The large house is stretched along its front, and its shutters with it.
        const apart = 0.054 * (size === 'large' ? 1.1 : 1) * body.getWorldScale(new THREE.Vector3()).x;
        for (const b of near) expect(Math.abs(b.getCenter(new THREE.Vector3()).x - at.x)).toBeCloseTo(apart, 2.7);
      }
      expect(named(buildingModelUnmerged(state, { ...house, house: opts }, look(romanian)), 'embroidery')).toBe(0);
    } finally {
      setLongHouseModel(undefined);
    }
  });
});

describe('the hipped roofs of Transylvania', () => {
  const roma: Home = { culture: 'roma' };
  const common: Home = { culture: 'hungarian' };
  const plain: HouseOptions = { size: 'small', roof: 'shingle', porch: false, gate: false, shutters: '#3b6ea5' };
  const roofBox = (home: Home | undefined, opts: HouseOptions = plain) => boxOfName(build(home, opts), 'roofSlope');

  it('are every people’s but the Saxons’, whose plastered gable is half hipped', () => {
    for (const [key, style] of Object.entries(HOUSE_STYLES)) expect(style.roof?.hip, key).toBe(key === 'saxon' ? 0.45 : 1);
  });

  it.each([undefined, common, szekely, kalotaszeg, romanian, roma])('cover a house with one skin and no boarded gable (%o)', (home) => {
    for (const size of ['small', 'large'] as const) {
      const g = build(home, { ...plain, size });
      expect(named(g, 'roofSlope')).toBe(1);
      expect(named(g, 'ridge')).toBe(1);
    }
  });

  it('carry the eave round the street corners, outside the walls', () => {
    const open = buildingModelUnmerged(state, { ...house, house: plain }, { ...look(common), familyColor: undefined });
    open.updateMatrixWorld(true);
    const g = open;
    const wall = boxOfName(g, 'wall');
    const returns = meshesNamed(g, 'roofReturn').map((o) => new THREE.Box3().setFromObject(o, true));
    expect(returns).toHaveLength(2);
    for (const corner of returns) {
      expect(corner.min.z).toBeLessThan(wall.min.z - 0.02);
      expect(corner.min.x >= wall.max.x - 1e-3 || corner.max.x <= wall.min.x + 1e-3).toBe(true);
      expect(corner.min.y).toBeCloseTo(boxOfName(g, 'roofSlope').min.y, 2);
    }
  });

  it('leave the corner the gate hides as it is', () => {
    const g = build(common);
    const corners = meshesNamed(g, 'roofReturn');
    expect(corners).toHaveLength(1);
    expect(boxOfName(g, 'roofReturn').max.x).toBeLessThan(boxOfName(g, 'gate').min.x);
  });

  it('have a line of snow along all four eaves', () => {
    const g = buildingModelUnmerged(state, { ...house, house: plain }, { ...look(common), season: 'winter' });
    g.updateMatrixWorld(true);
    const lines = meshesNamed(g, 'eaveSnow').map((o) => new THREE.Box3().setFromObject(o, true));
    expect(lines).toHaveLength(4);
    const across = lines.filter((b) => b.max.x - b.min.x > b.max.z - b.min.z);
    const wall = boxOfName(g, 'wall');
    expect(across.some((b) => b.min.z < wall.min.z + 0.05)).toBe(true);
    expect(across.some((b) => b.max.z > wall.max.z)).toBe(true);
  });

  it('are steeper for a Székely family under shingle, whose porch is railed', () => {
    const [theirs, ours] = [roofBox(szekely), roofBox(common)];
    expect(theirs.max.y - theirs.min.y).toBeGreaterThan((ours.max.y - ours.min.y) * 1.1);
    expect(named(build(szekely), 'balustrade')).toBeGreaterThan(0);
    expect(named(build(common), 'balustrade')).toBe(0);
  });

  it('have the chimney through them, however long the house', () => {
    for (let id = 1; id <= 60; id++)
      for (const size of ['small', 'large'] as const) {
        const g = buildingModelUnmerged(state, { ...house, id, house: { ...plain, size } }, look(common));
        g.updateMatrixWorld(true);
        const chimney = new THREE.Box3().setFromObject(meshesNamed(g, 'chimney')[0], true);
        const at = chimney.getCenter(new THREE.Vector3());
        const hit = new THREE.Raycaster(new THREE.Vector3(at.x, 10, at.z), new THREE.Vector3(0, -1, 0)).intersectObject(meshesNamed(g, 'roofSlope')[0])[0];
        expect(hit, `${id} ${size}`).toBeDefined();
        expect(chimney.min.y, `${id} ${size}`).toBeLessThan(hit.point.y);
        expect(chimney.max.y, `${id} ${size}`).toBeGreaterThan(hit.point.y);
      }
  });

  it('keep a Székely porch rail under the steeper roof, and its posts as tall as anyone’s', () => {
    for (let id = 1; id <= 60; id++)
      for (const size of ['small', 'large'] as const) {
        const porched = (home: Home) => {
          const g = buildingModelUnmerged(state, { ...house, id, house: { ...plain, size, porch: true } }, look(home));
          g.updateMatrixWorld(true);
          return g;
        };
        const top = (g: THREE.Object3D, name: string) => boxOfName(g, name).max.y;
        const theirs = porched(szekely);
        expect(top(theirs, 'porchPost'), `${id} ${size}`).toBeCloseTo(top(porched(common), 'porchPost'), 2);
        expect(top(theirs, 'porch'), `${id} ${size}`).toBeLessThanOrEqual(top(theirs, 'porchPost'));
      }
  });

  it('carry the snow out to the end of the street corners', () => {
    const g = buildingModelUnmerged(state, { ...house, house: plain }, { ...look(common), season: 'winter', familyColor: undefined });
    g.updateMatrixWorld(true);
    const snow = boxOfName(g, 'eaveSnow');
    expect(snow.min.z).toBeLessThanOrEqual(boxOfName(g, 'roofReturn').min.z + 0.02);
  });
});

describe('the roof and walls of a Saxon house', () => {
  const material = (g: THREE.Object3D, name: string) => (g.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
  const hsl = (g: THREE.Object3D, name: string) => material(g, name).color.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  const stored: HouseOptions[] = [
    { ...upgraded, roof: 'thatch', porch: false },
    { ...upgraded, roof: 'thatch' },
    upgraded,
  ];

  it('is red shingle, whatever was built or paid for', () => {
    const asShingle = material(build(romanian), 'roofSlope').map;
    for (const opts of stored) {
      const g = build(saxon, opts);
      const roof = hsl(g, 'roofSlope');
      expect(roof.h * 360).toBeLessThan(25);
      expect(roof.s).toBeGreaterThan(0.4);
      expect(material(g, 'roofSlope').map).toBe(asShingle);
    }
  });

  it('stands on clear white walls, the gable too', () => {
    for (let id = 1; id <= 12; id++) {
      const g = buildingModelUnmerged(state, { ...house, id, house: upgraded }, look(saxon));
      for (const name of ['wall', 'plasterGable']) expect(hsl(g, name).l).toBeGreaterThan(0.96);
    }
  });

  it('keeps a whitewash colour the family paid for', () => {
    const colour = (wash?: string) => material(build(saxon, { ...upgraded, wash }), 'wall').color.getHexString();
    expect(colour('ochre')).not.toBe(colour());
  });

  it('is red shingle while the builders are still at it', () => {
    const site = { ...house, done: false, progress: 0.7, required: 1, house: { ...upgraded, roof: 'thatch' as const } };
    const g = buildingModelUnmerged(state, site, look(saxon));
    expect(hsl(g, 'roofSlope').h * 360).toBeLessThan(25);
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

describe('Saxon whitewash', () => {
  const light = (home: Home, id: number, extra: Partial<BuildingLook> = {}) => {
    const g = buildingModelUnmerged(state, { ...house, id, house: upgraded }, { ...look(home), ...extra });
    const m = (g.getObjectByName('wall') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    return 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b;
  };

  it('is clearly whiter than any other people’s', () => {
    const others = Array.from({ length: 12 }, (_, id) => light(romanian, id + 1));
    expect(light(saxon, 1)).toBeGreaterThan(Math.max(...others) * 1.2);
  });

  it('greys like any wall once the house is worn', () => {
    expect(light(saxon, 1, { worn: true })).toBeLessThan(light(romanian, 1));
  });
});
