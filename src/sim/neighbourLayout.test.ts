import balance from './balance.json';
import { obbCorners, obbOverlap, obbPolylineDistance, type Obb } from './geom';
import { BUILDING_KINDS } from './map';
import { villageLayout, PLANS, type VillageLayout } from './neighbourLayout';
import { laidSamples } from './paths';
import { createInitialState, type Culture, type GameState, type NeighbourSize } from './state';
import { CHURCH_KINDS } from './churches';
import { inRegion, inWater } from './world';

const CULTURES: Culture[] = ['hungarian', 'romanian', 'saxon', 'roma'];
const SIZES: NeighbourSize[] = ['small', 'middling', 'large'];
const worlds = [1, 2, 3, 4, 5, 9].map((seed) => createInitialState(seed));

/** A flat, dry, empty land, where nothing gets in the way of a plan. */
function meadow(): GameState {
  const s = createInitialState(9);
  s.nodes = [];
  s.map.regions = [];
  s.map.streams = [];
  Object.assign(s.neighbours[0], { x: 60, y: 40 });
  s.map.heights = s.map.heights?.map(() => 0);
  return s;
}
const flat = meadow();
/** The same village as another people's, of another size or name. */
function village(culture: Culture, size: NeighbourSize, name = 'Almásfalva'): VillageLayout {
  Object.assign(flat.neighbours[0], { culture, size, name, radius: balance.neighbours.radius[size] });
  return villageLayout(flat, 0);
}
const count = (l: VillageLayout, kind: string) => l.pieces.filter((p) => p.kind === kind).length;
const all = (): [GameState, number, VillageLayout][] => worlds.flatMap((s) => s.neighbours.map((_, i) => [s, i, villageLayout(s, i)] as [GameState, number, VillageLayout]));
/** What stands for itself: a churchyard holds its church and a plot its house and yard. */
const outer = (l: VillageLayout): Obb[] => [...l.plots, ...l.pieces.filter((p) => !p.inside)];

const isChurch = (kind: string) => (CHURCH_KINDS as readonly string[]).includes(kind);

describe('the layout of a neighbouring village', () => {
  it('has lanes, a church, houses on fenced plots, and more of them the bigger it is', () => {
    for (const culture of CULTURES) {
      const [small, middling, large] = SIZES.map((size) => village(culture, size));
      for (const l of [small, middling, large]) {
        expect(l.lanes.length).toBeGreaterThan(1);
        expect(l.pieces.filter((p) => isChurch(p.kind))).toHaveLength(1);
        expect(count(l, 'churchyard')).toBe(1);
        expect(count(l, 'house')).toBe(l.plots.length);
      }
      expect(small.plots.length).toBeGreaterThanOrEqual(4);
      expect(middling.plots.length).toBeGreaterThan(small.plots.length);
      expect(large.plots.length).toBeGreaterThan(middling.plots.length);
    }
  });

  it('has what a village needs and what makes it pretty', () => {
    for (const culture of CULTURES)
      for (const size of SIZES) {
        const l = village(culture, size);
        const what = `${culture} ${size}`;
        for (const kind of ['well', 'noticeBoard', 'villageSign', 'waysideCross', 'bench', 'flowerBed', 'field']) expect(count(l, kind), `${what} ${kind}`).toBeGreaterThan(0);
        expect(count(l, 'linden'), what).toBeGreaterThan(1);
      }
  });

  it('shows what the village is known for', () => {
    const l = (specialty: GameState['neighbours'][0]['specialty']) => {
      flat.neighbours[0].specialty = specialty;
      return village('hungarian', 'middling');
    };
    expect(count(l('wood'), 'logPile')).toBeGreaterThan(0);
    expect(count(l('stone'), 'stoneBlocks')).toBeGreaterThan(0);
    expect(count(l('cloth'), 'sheepfold')).toBeGreaterThan(0);
    expect(count(l('clay'), 'brickStack')).toBeGreaterThan(0);
    expect(count(l('reed'), 'reedStack')).toBeGreaterThan(0);
    expect(count(l('food'), 'field')).toBeGreaterThan(1);
  });

  it('follows one of several plans, so neighbours do not look alike', () => {
    const plans = new Set(['Almásfalva', 'Csereháza', 'Bükkpatak', 'Hárstelke', 'Somosvölgy', 'Nyírmező', 'Kökényháza', 'Szilvásfalva'].map((name) => village('hungarian', 'large', name).plan));
    expect(plans.size).toBeGreaterThan(1);
    expect(Object.keys(PLANS)).toEqual(expect.arrayContaining([...plans]));
  });

  it('turns every house and church towards the lane', () => {
    const l = village('saxon', 'large');
    const lines = l.lanes.map(laidSamples);
    for (const b of [...l.plots, ...l.pieces.filter((p) => p.kind === 'churchyard')]) {
      // Local -y is the front.
      const front = (d: number): Obb => ({ x: b.x + Math.sin(b.rot) * d, y: b.y - Math.cos(b.rot) * d, rot: b.rot, w: 0.01, h: 0.01 });
      const to = (o: Obb) => Math.min(...lines.map((line) => obbPolylineDistance(o, line)));
      expect(to(front(b.h / 2))).toBeLessThan(to(front(-b.h / 2)));
      expect(to(front(b.h / 2))).toBeLessThan(1);
    }
  });

  it('keeps everything on its own ground, dry, apart and off the lanes', () => {
    for (const [s, i, l] of all()) {
      const n = s.neighbours[i];
      const at = `seed ${s.map.seed} ${n.name}`;
      const boxes = outer(l);
      const lines = l.lanes.map(laidSamples);
      boxes.forEach((o, k) => {
        for (const [x, y] of obbCorners(o)) {
          expect(Math.hypot(x - n.x, y - n.y), at).toBeLessThanOrEqual(n.radius + 1e-6);
          expect(inWater(s.map, x, y), at).toBe(false);
          expect(inRegion(s.map, 'clay', x, y), at).toBe(false);
        }
        for (const line of lines) expect(obbPolylineDistance(o, line), at).toBeGreaterThanOrEqual(balance.paths.width / 2);
        for (const other of boxes.slice(k + 1)) expect(obbOverlap(o, other), at).toBe(false);
      });
      for (const p of l.pieces.filter((q) => q.inside)) expect(boxes.some((o) => obbOverlap(o, p)), at).toBe(true);
      for (const line of lines) for (const [x, y] of line) expect(inWater(s.map, x, y), at).toBe(false);
    }
  });

  it('has a church and houses in every world, however rough its land', () => {
    for (const [s, i, l] of all()) {
      const at = `seed ${s.map.seed} ${s.neighbours[i].name} (${l.plan})`;
      expect(l.pieces.some((p) => isChurch(p.kind)), at).toBe(true);
      expect(l.plots.length, at).toBeGreaterThanOrEqual(3);
    }
  });

  it('is the same every time, with ids no building of yours has', () => {
    const [a, b] = [createInitialState(3), createInitialState(3)];
    a.neighbours.forEach((_, i) => expect(villageLayout(a, i)).toEqual(villageLayout(b, i)));
    const ids = a.neighbours.flatMap((_, i) => { const l = villageLayout(a, i); return [...l.pieces, ...l.plots, ...l.lanes].map((p) => p.id); });
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toBeLessThan(0);
  });

  it('stays put when you level a site beside it', () => {
    const s = createInitialState(3);
    const { x, y } = s.neighbours[0];
    const before = structuredClone(villageLayout(s, 0));
    s.map.pads.push({ x, y, rot: 0, w: 8, h: 8, level: 5, blend: 1, ownerId: 9999 });
    expect(villageLayout(s, 0)).toEqual(before);
  });
});

describe('the village plans', () => {
  it('stay inside the village and name buildings the game has', () => {
    for (const plan of Object.values(PLANS)) {
      expect(plan.lanes.length).toBeGreaterThan(1);
      for (const lane of plan.lanes) for (const [x, y] of lane) expect(Math.hypot(x, y)).toBeLessThanOrEqual(1);
      expect(Math.hypot(...(plan.green as [number, number]))).toBeLessThan(0.5);
    }
    expect(BUILDING_KINDS).toContain('villageSign');
  });
});
