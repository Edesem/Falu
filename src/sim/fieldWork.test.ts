import balance from './balance.json';
import { addBuilding, jobCapacity } from './building';
import { applyCommand } from './commands';
import { fieldArea, fieldPlaces } from './fields';
import { planCut, planField } from './fieldWork';
import { inShape } from './fieldShape';
import type { Pt } from './geom';
import type { Building } from './map';
import { finishSite } from './orders';
import { plotBuilt } from './building';
import { goalProgress, startGoal } from './goals';
import { plantProblem, sheepSpotProblem } from './nodes';
import { deedProgress } from './progression';
import { createRng } from './rng';
import { deserialize, serialize } from './save';
import type { GameState } from './state';
import { advanceDay } from './tick';
import { findPath } from './pathfinding';
import { sharedPlace } from './workShare';
import { bareWorld } from './testing/testPose';
import { workplaceOf } from './positions';

const REFUND = balance.placement.cancelRefund;
const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function world(): GameState {
  const s = bareWorld();
  s.resources.wood = 10000;
  return s;
}
const draw = (s: GameState, points: Pt[]) => applyCommand(s, { type: 'drawField', points });
const cut = (s: GameState, points: Pt[]) => applyCommand(s, { type: 'cutField', points });
const fields = (s: GameState) => s.buildings.filter((b) => b.kind === 'field');
const finishAll = (s: GameState, order: (a: Building, b: Building) => number = (a, b) => a.id - b.id) => {
  for (const b of fields(s).filter((b) => !b.done).sort(order)) finishSite(s, b.id, () => [0, 0]);
};
/** Draws and builds. */
function sow(s: GameState, ...parts: Pt[][]): void {
  for (const p of parts) {
    expect(draw(s, p)).toBeNull();
    finishAll(s);
  }
}
/** The one field there is, as one ring of the given area. */
function whole(s: GameState, area: number, rings = 1): Building {
  expect(fields(s)).toHaveLength(1);
  const [f] = fields(s);
  expect(f.done).toBe(true);
  expect(f.shape).toHaveLength(rings);
  expect(fieldArea(f)).toBeCloseTo(area, 1);
  return f;
}

describe('drawing a field', () => {
  it('a standard square costs and yields as a placed field does', () => {
    const s = world();
    const placed = bareWorld();
    placed.resources.wood = 10000;
    expect(applyCommand(placed, { type: 'placeBuilding', kind: 'field', x: 11.5, y: 11.5, rot: 0 })).toBeNull();
    expect(draw(s, rect(10, 10, 3, 3))).toBeNull();
    const [a] = fields(s);
    const [b] = fields(placed);
    expect(s.resources.wood).toBe(placed.resources.wood);
    expect(a.required).toBeCloseTo(b.required);
    expect(a.paid).toEqual(b.paid);
    expect(a).toMatchObject({ x: 11.5, y: 11.5, w: 3, h: 3, done: false });
    finishAll(s);
    expect(fieldPlaces(a)).toBe(2);
    expect(jobCapacity(s, 'farmer')).toBe(2);
    expect(s.map.pads).toEqual([]);
  });

  it('costs wood and work by the size', () => {
    const s = world();
    expect(draw(s, rect(10, 10, 6, 3))).toBeNull();
    expect(s.resources.wood).toBe(10000 - 60);
    expect(fields(s)[0].required).toBeCloseTo(120);
  });

  it('refuses what is too small, crossed, already a field or cannot be paid', () => {
    const s = world();
    expect(draw(s, rect(10, 10, 1, 1))).toMatch(/at least 113 m²/);
    expect(draw(s, [[10, 10], [13, 13], [13, 10], [10, 13]])).toMatch(/cross/);
    sow(s, rect(10, 10, 4, 4));
    expect(draw(s, rect(11, 11, 2, 2))).toBe('That is a field already');
    s.resources.wood = 0;
    expect(draw(s, rect(20, 10, 3, 3))).toBe('Not enough materials');
    expect(fields(s)).toHaveLength(1);
  });

  it('makes one field, the largest keeping its place, of parts sharing all or part of an edge, a slanted edge, or ground', () => {
    const cases: [Pt[], Pt[], number][] = [
      [rect(10, 10, 4, 3), rect(14, 10, 3, 3), 21],
      [rect(10, 10, 4, 3), rect(14, 11, 3, 3), 21],
      [[[10, 10], [14, 10], [15, 13], [10, 13]], [[14, 10], [18, 10], [18, 13], [15, 13]], 24],
      [rect(10, 10, 4, 3), rect(12, 10, 5, 3), 21],
    ];
    for (const [first, second, area] of cases) {
      const s = world();
      sow(s, first);
      const [big] = fields(s);
      const { id, rot, built } = big;
      sow(s, second);
      const f = whole(s, area);
      expect(f).toMatchObject({ id, rot });
      expect(f.built).toEqual(built);
      expect(f.required).toBeGreaterThan(0);
    }
  });

  it('joins a part to both the fields it touches', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3), rect(16, 10, 3, 3));
    expect(fields(s)).toHaveLength(2);
    sow(s, rect(13, 10, 3, 3));
    whole(s, 27);
  });

  it('joins parts that only touch an unfinished site once both are done, in either order', () => {
    for (const order of [(a: Building, b: Building) => a.id - b.id, (a: Building, b: Building) => b.id - a.id]) {
      const s = world();
      expect(draw(s, rect(10, 10, 3, 3))).toBeNull();
      expect(draw(s, rect(13, 10, 3, 3))).toBeNull();
      expect(fields(s)).toHaveLength(2);
      finishAll(s, order);
      whole(s, 18);
    }
  });

  it('keeps the old field farmed while the new part is built, and keeps the pads under a placed field', () => {
    const s = world();
    const placed = addBuilding(s, 'field', { x: 11.5, y: 11.5, rot: 0 }, { done: true });
    expect(draw(s, rect(13, 10, 3, 3))).toBeNull();
    expect(jobCapacity(s, 'farmer')).toBe(2);
    finishAll(s);
    const f = whole(s, 18);
    expect(f.id).toBe(placed.id);
    expect(s.map.pads.map((p) => p.ownerId)).toEqual([placed.id]);
  });

  it('turns a new part the way the field it touches runs', () => {
    const s = world();
    sow(s, rect(10, 10, 6, 3));
    expect(draw(s, rect(16, 8, 2, 7))).toBeNull();
    expect(fields(s)[1].rot).toBe(fields(s)[0].rot);
  });

  it('fills a hole', () => {
    const s = world();
    sow(s, rect(10, 10, 6, 6));
    expect(cut(s, rect(12, 12, 2, 2))).toBeNull();
    whole(s, 32, 2);
    sow(s, rect(11, 11, 4, 4));
    whole(s, 36);
  });

  it('counts land for the deed, not fields', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3), rect(13, 10, 3, 3), rect(16, 10, 3, 3));
    expect(s.built.field).toBe(3);
    cut(s, rect(16, 9, 4, 5));
    sow(s, rect(16, 10, 3, 3));
    expect(s.built.field).toBe(3);
  });

  it('says what a drawing would do before it is done', () => {
    const s = world();
    const alone = planField(s, rect(10, 10, 4, 2.9));
    expect(alone).toMatchObject({ cost: { wood: 39 }, total: { places: 3 } });
    sow(s, rect(10, 10, 3, 3));
    const more = planField(s, rect(13, 10, 3, 3));
    expect(more).toMatchObject({ cost: { wood: 30 }, total: { places: 4 }, joins: true });
  });
});

describe('the ground a field may take', () => {
  const refusal = (s: GameState, points: Pt[]) => {
    const before = s.buildings.length;
    const result = draw(s, points);
    expect(s.buildings.length).toBe(before);
    return result;
  };

  it('refuses a tree inside it, a house inside it, a path across it and water', () => {
    const s = world();
    s.nodes.push({ id: 999, kind: 'tree', x: 12, y: 12, amount: 10 });
    expect(refusal(s, rect(8, 8, 8, 8))).toBe('A tree is in the way');
    s.nodes = [];
    s.buildings.push({ id: 998, kind: 'well', x: 12, y: 12, rot: 0, w: 1, h: 1, progress: 1, required: 1, done: true });
    expect(refusal(s, rect(8, 8, 8, 8))).toBe('Needs free open land');
    s.buildings = [];
    s.map.paths = [{ id: 997, points: [[9, 12], [15, 12]], width: 0.8 }];
    expect(refusal(s, rect(10, 8, 3, 8))).toBe('Too close to the path');
    s.map.paths = [];
    expect(refusal(s, rect(1, 1, 8, 8))).toBe('Cannot build on the water');
    expect(refusal(s, rect(-1, 10, 5, 5))).toBe('Must stay on the map');
  });

  it('lets a house stand in the corner of an L, and refuses one in the way of its arms', () => {
    const s = world();
    s.buildings.push({ id: 998, kind: 'well', x: 17, y: 14, rot: 0, w: 1.5, h: 1.5, progress: 1, required: 1, done: true });
    const L: Pt[] = [[10, 10], [20, 10], [20, 12], [12, 12], [12, 18], [10, 18]];
    expect(draw(s, L)).toBeNull();
    expect(draw(s, rect(16, 13, 3, 3))).toBe('Needs free open land');
  });

  it('lets nothing else be built on a field', () => {
    const s = world();
    sow(s, rect(10, 10, 8, 8));
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'well', x: 14, y: 14, rot: 0 })).not.toBeNull();
    expect(applyCommand(s, { type: 'plantTree', x: 14, y: 14 })).not.toBeNull();
  });
});

describe('cutting a field', () => {
  it('takes an edge or a corner off and gives its wood back', () => {
    const s = world();
    sow(s, rect(10, 10, 6, 3));
    const wood = s.resources.wood;
    expect(cut(s, rect(14, 9, 4, 5))).toBeNull();
    whole(s, 12);
    expect(s.resources.wood).toBe(wood + Math.floor(20 * REFUND));
    expect(cut(s, rect(13, 12, 3, 3))).toBeNull();
    expect(whole(s, 11).shape![0]).toHaveLength(6);
  });

  it('splits a field cut right across, the largest part keeping the field', () => {
    const s = world();
    sow(s, rect(10, 10, 12, 3));
    const [{ id }] = fields(s);
    expect(cut(s, rect(14, 9, 3, 5))).toBeNull();
    const parts = fields(s);
    expect(parts.map(fieldArea).map(Math.round).sort((a, b) => a - b)).toEqual([12, 15]);
    expect(parts.find((b) => b.id === id)).toBeDefined();
    expect(fieldArea(parts.find((b) => b.id === id)!)).toBeCloseTo(15, 1);
  });

  it('takes everything, and the pads under it', () => {
    const s = world();
    addBuilding(s, 'field', { x: 11.5, y: 11.5, rot: 0 }, { done: true });
    expect(cut(s, rect(8, 8, 8, 8))).toBeNull();
    expect(fields(s)).toEqual([]);
    expect(s.map.pads).toEqual([]);
    expect(s.resources.wood).toBe(10000 + Math.floor(30 * REFUND));
  });

  it('says when there is no field there', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3));
    expect(cut(s, rect(20, 10, 3, 3))).toBe('There is no field there');
    expect(cut(s, rect(13, 10, 3, 3))).toBe('There is no field there');
  });

  it('shrinks the work left on a site with its size', () => {
    const s = world();
    expect(draw(s, rect(10, 10, 6, 3))).toBeNull();
    fields(s)[0].progress = 60;
    expect(cut(s, rect(13, 9, 4, 5))).toBeNull();
    const [f] = fields(s);
    expect(f.done).toBe(false);
    expect(f.required).toBeCloseTo(60);
    expect(f.progress).toBeCloseTo(30);
  });

  it('never makes wood, however often it is drawn, cut and redrawn', () => {
    const s = world();
    s.resources.wood = 500;
    for (let i = 0; i < 12; i++) {
      draw(s, rect(10, 10, 3 + (i % 3), 3));
      if (i % 2) finishAll(s);
      cut(s, rect(11 + (i % 2), 9, 8, 5));
    }
    for (const b of [...fields(s)]) applyCommand(s, { type: 'removeField', buildingId: b.id });
    expect(fields(s)).toEqual([]);
    expect(s.resources.wood).toBeLessThanOrEqual(500);
  });

  it('removes a whole field, or cancels its site', () => {
    const s = world();
    sow(s, rect(10, 10, 6, 3));
    const wood = s.resources.wood;
    expect(applyCommand(s, { type: 'removeField', buildingId: fields(s)[0].id })).toBeNull();
    expect(s.resources.wood).toBe(wood + Math.floor(60 * REFUND));
    expect(applyCommand(s, { type: 'removeField', buildingId: 12345 })).toBe('There is no field there');
    draw(s, rect(10, 10, 3, 3));
    expect(applyCommand(s, { type: 'removeField', buildingId: fields(s)[0].id })).toBeNull();
    expect(fields(s)).toEqual([]);
  });

  it('leaves idle the farmers there is no more room for, the least productive first, and says so once', () => {
    const s = world();
    sow(s, rect(10, 10, 6, 6));
    const hands = [...s.villagers];
    expect(hands).toHaveLength(3);
    for (const v of hands) Object.assign(v, { job: 'farmer', skills: {}, age: 30 });
    hands[1].skills.farmer = 0.5;
    expect(cut(s, rect(10, 11, 6, 5))).toBeNull(); // 6 units left: one place
    expect(hands.map((v) => v.job)).toEqual(['idle', 'farmer', 'idle']);
    expect(s.log.filter((l) => l.text === '2 farmers have no field left and are idle.')).toHaveLength(1);
    expect(planCut(s, rect(9, 9, 9, 9))).toMatchObject({ idle: 1 });
  });

  it('cannot move or turn a field', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3));
    const [{ id }] = fields(s);
    expect(applyCommand(s, { type: 'moveBuilding', buildingId: id, x: 20, y: 12, rot: 0 })).toBe('Redraw the field instead');
    expect(applyCommand(s, { type: 'rotateBuilding', buildingId: id, steps: 1 })).toBe('Redraw the field instead');
  });
});

describe('the goal to sow more land', () => {
  const have = (s: GameState) => goalProgress(s, s.goals.active.at(-1)!).have;

  it('counts land sown since it began, whatever was cut away before or after', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3), rect(13, 10, 3, 3), rect(16, 10, 3, 3));
    expect(cut(s, rect(13, 9, 7, 5))).toBeNull();
    startGoal(s, 'buildField');
    expect(have(s)).toBe(0);
    sow(s, rect(13, 10, 3, 3));
    expect(have(s)).toBe(1);
  });

  it('wants a whole field’s worth, not a strip that tips the total over', () => {
    const s = world();
    sow(s, rect(10, 10, 4, 4.4)); // 17.6 units: just short of two fields' worth
    startGoal(s, 'buildField');
    sow(s, rect(14, 10, 0.2, 4));
    expect(have(s)).toBe(0);
    sow(s, rect(14.2, 10, 2, 4.4));
    expect(have(s)).toBe(1);
  });

  it('keeps the count and the goal in progress of an older save', () => {
    const s = world();
    s.built.field = 3;
    s.goals.active.push({ id: 'buildField', kind: 'build', text: '', target: 2, reward: 1, startDay: 0, baseline: 2 });
    delete s.sownFields;
    expect(have(s)).toBe(1);
    sow(s, rect(10, 10, 3, 3));
    expect(have(s)).toBe(2);
    expect(s.built.field).toBe(3);
  });
});

describe('the ground beside a field’s shape', () => {
  /** An L of 3-wide arms: its box's upper right, around (16, 13), is open meadow. */
  const L: Pt[] = [[10, 10], [20, 10], [20, 12], [12, 12], [12, 18], [10, 18]];

  it('takes a sapling and a sheep in the notch of an L and in a hole', () => {
    const s = world();
    sow(s, L, rect(22, 10, 8, 8));
    expect(cut(s, rect(24, 12, 4, 4))).toBeNull();
    for (const [x, y] of [[16, 15], [26, 14]]) {
      expect(plantProblem(s, x, y)).toBeNull();
      expect(sheepSpotProblem(s, -1, x, y)).toBeNull();
    }
    expect(plantProblem(s, 11, 15)).not.toBeNull();
    expect(sheepSpotProblem(s, -1, 11, 15)).not.toBeNull();
  });

  it('does not call a plot built because a field’s box is centred on it', () => {
    const s = world();
    sow(s, L);
    const [f] = fields(s);
    expect(plotBuilt(s, { id: 500, pathId: 1, x: f.x, y: f.y, rot: 0, w: 2, h: 2 })).toBe(false);
  });
});

describe('farmers when fields join', () => {
  it('idles those the one field has no place for, as a cut does', () => {
    const s = world();
    sow(s, rect(10, 10, 2.4, 3), rect(12.6, 10, 2.4, 3));
    s.villagers.push({ ...structuredClone(s.villagers[0]), id: 900 });
    for (const v of s.villagers) Object.assign(v, { job: 'farmer', age: 30 });
    expect(jobCapacity(s, 'farmer')).toBe(4);
    sow(s, rect(12.4, 10, 0.2, 3));
    whole(s, 15);
    expect(s.villagers.filter((v) => v.job === 'farmer')).toHaveLength(3);
    expect(s.log.filter((l) => l.text === 'A farmer has no field left and is idle.')).toHaveLength(1);
  });
});

describe('small parts and sites', () => {
  it('takes a part that meets a field only at a corner as a field of its own', () => {
    const s = world();
    sow(s, rect(10, 10, 3, 3));
    expect(planField(s, rect(13, 13, 3, 3))).toMatchObject({ joins: false, total: { places: 2 } });
    expect(draw(s, rect(13, 13, 1, 1))).toBe('Too small: a new field needs at least 113 m²');
  });

  it('takes no strip too small to stand alone against a field still being sown', () => {
    const s = world();
    expect(draw(s, rect(10, 10, 3, 3))).toBeNull();
    expect(draw(s, rect(13, 10, 0.3, 3))).toBe('Too small to stand alone: sow the field beside it first');
    expect(fields(s)).toHaveLength(1);
  });

  it.each([
    ['cut away', (s: GameState) => cut(s, rect(8, 8, 8, 8))],
    ['removed', (s: GameState) => applyCommand(s, { type: 'removeField', buildingId: fields(s)[0].id })],
  ])('puts back the bushes a site cleared when it is %s', (_, takeAway) => {
    const s = world();
    s.nodes.push({ id: 999, kind: 'bush', x: 11, y: 11, amount: 0, full: 10 });
    expect(draw(s, rect(10, 10, 3, 3))).toBeNull();
    expect(s.nodes.map((n) => n.id)).not.toContain(999);
    expect(takeAway(s)).toBeNull();
    expect(s.nodes.map((n) => n.id)).toContain(999);
  });
});

describe('the level ground under a placed field that is cut', () => {
  const placed = () => {
    const s = world();
    addBuilding(s, 'field', { x: 11.5, y: 11.5, rot: 0 }, { done: true });
    return s;
  };

  it('goes where the field no longer is', () => {
    const s = placed();
    expect(cut(s, rect(12, 9, 4, 6))).toBeNull();
    expect(s.map.pads).toEqual([]);
  });

  it('stays under a part that is still all field, and belongs to it', () => {
    const s = placed();
    sow(s, rect(13, 10, 8, 3));
    expect(cut(s, rect(15, 9, 2, 5))).toBeNull();
    expect(s.map.pads).toHaveLength(1);
    const left = fields(s).find((b) => inShape([11.5, 11.5], b.shape!))!;
    expect(s.map.pads[0].ownerId).toBe(left.id);
  });
});

describe('a field in the village', () => {
  it('can be walked across but not stood in', () => {
    const s = world();
    sow(s, rect(10, 6, 3, 12));
    const path = findPath(s, [8, 12], [15, 12])!;
    expect(path).toEqual([[8, 12], [15, 12]]);
    const v = s.villagers[0];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x: 11.5, y: 12 } })).toBe("They can't walk there");
  });

  it('puts its farmers inside its shape, clear of the edge and each in their own spot', () => {
    const s = world();
    sow(s, [[10, 10], [20, 10], [20, 12], [12, 12], [12, 18], [10, 18]]);
    s.day = balance.daysPerSeason;
    const [f] = fields(s);
    const hands = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge).slice(0, fieldPlaces(f));
    for (const v of s.villagers) v.job = 'idle';
    for (const v of hands) v.job = 'farmer';
    const spots = hands.map((v) => workplaceOf(s, v));
    for (const p of spots) expect(inShape(p as Pt, f.shape!)).toBe(true);
    expect(new Set(spots.map(String)).size).toBe(spots.length);
    expect(hands.map((v) => workplaceOf(s, v))).toEqual(spots);
    expect(sharedPlace(s, hands[0], 'farmer', 'field')!.building).toBe(f);
  });

  it('keeps its shape through a save, and an old square field can be extended', () => {
    const s = world();
    addBuilding(s, 'field', { x: 11.5, y: 11.5, rot: 0 }, { done: true });
    sow(s, rect(20, 10, 6, 6));
    cut(s, rect(22, 12, 2, 2));
    const loaded = deserialize(serialize(s))!;
    expect(fields(loaded).map((b) => b.shape)).toEqual(fields(s).map((b) => b.shape));
    sow(loaded, rect(13, 10, 3, 3));
    expect(fields(loaded)).toHaveLength(2);
    expect(Math.max(...fields(loaded).map(fieldArea))).toBeCloseTo(32);
  });

  it('survives many random drawings and cuts', () => {
    const rng = createRng(7);
    const s = world();
    s.nodes = [];
    for (let i = 0; i < 200; i++) {
      const [cx, cy] = [8 + rng() * 16, 8 + rng() * 9];
      const n = 3 + Math.floor(rng() * 5);
      const turn = rng() * Math.PI;
      const points: Pt[] = Array.from({ length: n }, (_, k) => {
        const a = turn + (k / n) * Math.PI * 2;
        const r = 0.8 + rng() * 4;
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      });
      if (rng() < 0.6) draw(s, points);
      else cut(s, points);
      if (rng() < 0.5) finishAll(s);
      for (const b of fields(s)) {
        expect(fieldArea(b)).toBeGreaterThan(0);
        for (const ring of b.shape!) {
          expect(ring.length).toBeGreaterThanOrEqual(3);
          for (let a = 0; a < ring.length; a++) {
            for (let c = a + 2; c < ring.length; c++) {
              if ((c + 1) % ring.length === a) continue;
              expect(properCross(ring[a], ring[(a + 1) % ring.length], ring[c], ring[(c + 1) % ring.length])).toBe(false);
            }
          }
        }
      }
    }
    advanceDay(s);
    expect(fields(s).length).toBeGreaterThan(0);
  });
});

/** Whether two edges cross through each other (not merely touch), beyond what rounding to a thousandth can do. */
function properCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]);
  const s = [side(c, d, a), side(c, d, b), side(a, b, c), side(a, b, d)];
  return s.every((v) => Math.abs(v) > 0.003) && s[0] * s[1] < 0 && s[2] * s[3] < 0;
}

describe('the deeds and goals that ask for fields', () => {
  it('ask for land, since fields join', () => {
    const deed = deedProgress(world(), 'mill');
    expect(deed.map((p) => p.text)).toEqual(['Sow 3 fields’ worth of land (225 m² each)']);
  });
});
