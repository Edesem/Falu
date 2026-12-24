// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import { createInitialState, type Culture, type Family } from '../sim/state';
import { localStyle, type HungarianStyle } from '../sim/regionalStyles';
import { buildGhost, ghostKey } from './buildingGhost';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { COSTUMES } from './costume';
import { pillowEnd, villageStitchers } from './embroideredGoods';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false };

/** A village whose families are these, in the order they came. */
function villageOf(...peoples: (Culture | HungarianStyle)[]) {
  const s = createInitialState(1, 'x');
  const founder = s.families[0];
  s.families = peoples.map((p, i): Family => {
    const culture: Culture = p === 'romanian' || p === 'saxon' || p === 'roma' || p === 'hungarian' ? p : 'hungarian';
    return { ...founder, id: i + 1, culture, style: culture === 'hungarian' && p !== 'hungarian' ? (p as HungarianStyle) : undefined, joinedOnDay: i };
  });
  return s;
}

function workshop(stitchers?: string) {
  const s = createInitialState(1, 'x');
  const b = addBuilding(s, 'embroideryWorkshop', { x: 30, y: 30, rot: 0 }, { done: true });
  return { s, b, g: buildingModelUnmerged(s, b, { ...look, stitchers }) };
}

/** The colours of the stitches on one kind of piece. */
function threadsOn(g: THREE.Object3D, piece: 'cloth' | 'pillow'): string[] {
  const found = new Set<string>();
  g.traverse((o) => {
    if (o.name === 'embroidery' && o.userData.piece === piece) found.add(`#${((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()}`);
  });
  return [...found].sort();
}

const positions = (g: THREE.Object3D) => {
  const out: string[] = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (o.name === 'embroidery') out.push(new THREE.Box3().setFromObject(o, true).getCenter(new THREE.Vector3()).toArray().map((n) => n.toFixed(5)).join());
  });
  return out;
};

describe('whose patterns the workshop stitches', () => {
  it('takes the people with the most families', () => {
    expect(villageStitchers(villageOf('hungarian', 'saxon', 'saxon'))).toBe('saxon');
    expect(villageStitchers(villageOf('romanian', 'saxon', 'romanian'))).toBe('romanian');
  });

  it('counts the Hungarians as one people, then takes their commonest style', () => {
    expect(villageStitchers(villageOf('saxon', 'saxon', 'szekely', 'kalotaszeg', 'kalotaszeg'))).toBe('hungarian-kalotaszeg');
  });

  it('gives a tie to the founders’ people', () => {
    expect(villageStitchers(villageOf('saxon', 'romanian', 'romanian', 'saxon'))).toBe('saxon');
    expect(villageStitchers(villageOf('szekely', 'kalotaszeg'))).toBe('hungarian-szekely');
  });

  it('gives a tie between Hungarian styles to whoever came first, though that family has left', () => {
    const s = villageOf('szekely', 'kalotaszeg', 'szekely');
    s.families[0].leftOnDay = 3;
    expect(villageStitchers(s)).toBe('hungarian-szekely');
  });

  it('does not let departed families add to a Hungarian style', () => {
    const s = villageOf('szekely', 'szekely', 'szekely', 'szekely', 'szekely', 'kalotaszeg', 'kalotaszeg');
    for (const f of s.families.slice(0, 4)) f.leftOnDay = 3;
    expect(villageStitchers(s)).toBe('hungarian-kalotaszeg');
  });

  it('counts only the families still there', () => {
    const s = villageOf('saxon', 'saxon', 'romanian');
    s.families[0].leftOnDay = s.families[1].leftOnDay = 3;
    expect(villageStitchers(s)).toBe('romanian');
  });

  it('uses the land’s style for a Hungarian family that brought none', () => {
    const s = villageOf('hungarian');
    expect(villageStitchers(s)).toBe(COSTUMES[`hungarian-${localStyle(s)}`].patterns.length ? `hungarian-${localStyle(s)}` : 'hungarian');
  });

  it('falls back to the plain Hungarian patterns for a people without any', () => {
    expect(villageStitchers(villageOf('roma'))).toBe('hungarian');
    expect(villageStitchers(villageOf('marosKukullo'))).toBe('hungarian');
  });
});

describe('the embroidery workshop’s goods', () => {
  it('stitches cloths and a pillow end in the costume’s threads only', () => {
    for (const key of ['hungarian', 'romanian', 'saxon', 'hungarian-szekely']) {
      const { g } = workshop(key);
      const palette = COSTUMES[key].palettes!.stitch;
      for (const piece of ['cloth', 'pillow'] as const) {
        expect(threadsOn(g, piece).length).toBeGreaterThan(0);
        for (const c of threadsOn(g, piece)) expect(palette).toContain(c);
      }
    }
  });

  it('stitches a Kalotaszeg pillow end in one of red, blue or black, with no bird', () => {
    const end = pillowEnd('hungarian-kalotaszeg');
    expect(end.threads).toHaveLength(1);
    expect(COSTUMES['hungarian-kalotaszeg'].palettes!.stitch).toContain(end.threads[0]);
    expect(['pomegranate', 'tulip', 'rosette']).toContain(end.motif);
    const { g } = workshop('hungarian-kalotaszeg');
    expect(threadsOn(g, 'pillow')).toEqual(end.threads);
  });

  it('works each Kalotaszeg cloth in a single colour too', () => {
    const { g } = workshop('hungarian-kalotaszeg');
    const byCloth = new Map<string, Set<THREE.Material>>();
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (o.name !== 'embroidery' || o.userData.piece !== 'cloth') return;
      const at = o.parent!.uuid;
      byCloth.set(at, (byCloth.get(at) ?? new Set()).add((o as THREE.Mesh).material as THREE.Material));
    });
    expect(byCloth.size).toBeGreaterThanOrEqual(6);
    // Red or black: not the yellow the costume also lists.
    expect(threadsOn(g, 'cloth')).toEqual(['#1c1a19', '#b3261e']);
    for (const used of byCloth.values()) expect(used.size).toBe(1);
  });

  it('shows the village’s own goods on the ghost while placing', () => {
    const s = villageOf('saxon');
    const ghost = buildGhost(s, 'embroideryWorkshop');
    const colours = new Set<string>();
    ghost.traverse((o) => void (o.name === 'embroidery' && colours.add(`#${((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()}`)));
    expect(colours).toContain('#24456e');
    const key = (stitchers: string) => ghostKey('embroideryWorkshop', undefined, 'summer', undefined, undefined, stitchers);
    expect(key('saxon')).not.toBe(key('romanian'));
  });

  it('looks the same every time it is built', () => {
    expect(positions(workshop('saxon').g)).toEqual(positions(workshop('saxon').g));
  });

  it('stands a bench with the pillow by the door, clear of it and of the wall', () => {
    const { g } = workshop('saxon');
    g.updateMatrixWorld(true);
    const boxOf = (name: string) => new THREE.Box3().setFromObject(g.getObjectByName(name)!, true);
    const [door, bench, pillow] = ['door', 'bench', 'pillow'].map(boxOf);
    expect(bench.intersectsBox(door)).toBe(false);
    expect(pillow.intersectsBox(door)).toBe(false);
    // The workshop faces -z: the bench stands before the wall the door is in.
    expect(bench.max.z).toBeLessThanOrEqual(door.max.z + 1e-6);
    // The pillow rests on the seat.
    expect(pillow.min.y).toBeCloseTo(boxOf('seat').max.y, 5);
  });

  it('stays few meshes once merged', () => {
    const { s, b } = workshop();
    for (const stitchers of ['hungarian-kalotaszeg', 'romanian', 'saxon']) {
      let n = 0;
      buildingModel(s, b, { ...look, stitchers }).traverse((o) => void ((o as THREE.Mesh).isMesh && n++));
      expect(n).toBeLessThanOrEqual(20);
    }
  });

  it('redraws the workshop when the leading people changes, and no other building', () => {
    const { s, b } = workshop();
    const with_ = (stitchers: string) => ({ ...look, stitchers });
    expect(buildingKey(b, with_('saxon'))).not.toBe(buildingKey(b, with_('romanian')));
    const house = addBuilding(s, 'house', { x: 40, y: 30, rot: 0 }, { done: true });
    expect(buildingKey(house, with_('saxon'))).toBe(buildingKey(house, with_('romanian')));
  });
});
