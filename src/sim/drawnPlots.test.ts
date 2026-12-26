/** Vineyards, orchards and reed beds are drawn like fields: any shape, priced and staffed by size, joined and cut. */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { jobCapacity, moveProblem } from './building';
import { applyCommand } from './commands';
import { fieldArea, fieldPlaces } from './fields';
import type { Pt } from './geom';
import type { Building, DrawnKind } from './map';
import { finishSite } from './orders';
import { findPath } from './pathfinding';
import { workplaceOf } from './positions';
import { inShape } from './fieldShape';
import { deedProgress } from './progression';
import { deserialize, serialize } from './save';
import type { GameState, Job } from './state';
import { bareWorld } from './testing/testPose';
import { advanceDay } from './tick';
import { isMature } from './vintage';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function world(): GameState {
  const s = bareWorld();
  s.resources.wood = 10000;
  s.resources.reed = 1000;
  return s;
}
const draw = (s: GameState, kind: DrawnKind, points: Pt[]) => applyCommand(s, { type: 'drawField', kind, points });
const cut = (s: GameState, kind: DrawnKind, points: Pt[]) => applyCommand(s, { type: 'cutField', kind, points });
const of = (s: GameState, kind: DrawnKind) => s.buildings.filter((b) => b.kind === kind);
const finishAll = (s: GameState) => {
  for (const b of s.buildings.filter((b) => !b.done)) finishSite(s, b.id, () => [0, 0]);
};
/** Draws and builds. */
function make(s: GameState, kind: DrawnKind, points: Pt[]): void {
  expect(draw(s, kind, points)).toBeNull();
  finishAll(s);
}
const old = (b: Building) => delete b.built; // as if the village had always had it
const employ = (s: GameState, job: Job, n: number) => s.villagers.slice(0, n).forEach((v) => Object.assign(v, { job, age: 30 }));
const working = (s: GameState, job: Job) => s.villagers.filter((v) => v.job === job).length;

describe.each([
  { kind: 'orchard', job: 'fruitGrower', per: 4.5, cost: { wood: 70 } },
  { kind: 'vineyard', job: 'vintner', per: 4.5, cost: { wood: 80, reed: 10 } },
  { kind: 'reedBed', job: 'reedCutter', per: 2, cost: { wood: 30 } },
] as const)('drawing a $kind', ({ kind, job, per, cost }) => {
  const standard = balance.buildings[kind].size[0] * balance.buildings[kind].size[1];
  // Beside the lake at (2..6, 2..6), where reed will grow; open ground for the others.
  const x = 7;
  const side = Math.sqrt(standard);

  it('costs and takes workers as the standard square does', () => {
    const s = world();
    const before = { ...s.resources };
    make(s, kind, rect(x, 2, side, side));
    const [b] = of(s, kind);
    for (const [r, n] of Object.entries(cost)) expect(s.resources[r as 'wood']).toBe(before[r as 'wood'] - n);
    expect(b.shape).toHaveLength(1);
    expect(fieldPlaces(b)).toBe(2);
    expect(jobCapacity(s, job)).toBe(2);
    expect(s.map.pads).toEqual([]);
  });

  it('takes more workers the larger it is', () => {
    const s = world();
    make(s, kind, rect(x, 2, per * 5, 1));
    expect(jobCapacity(s, job)).toBe(5);
  });

  it('is added to by drawing beside it, and only the new ground is paid for', () => {
    const s = world();
    make(s, kind, rect(x, 2, side, side));
    old(of(s, kind)[0]);
    const wood = s.resources.wood;
    make(s, kind, rect(x + 1, 2, side + side - 1, side));
    expect(wood - s.resources.wood).toBe(cost.wood);
    // New vines and trees join the old once they have grown.
    s.day += balance.vineyard.matureYears * YEAR_DAYS;
    advanceDay(s);
    expect(of(s, kind)).toHaveLength(1);
    expect(fieldArea(of(s, kind)[0])).toBeCloseTo(standard * 2, 1);
  });

  it('refuses one that is too small, and one over a field', () => {
    const s = world();
    expect(draw(s, kind, rect(x, 2, 0.5, 0.5))).toMatch(/Too small/);
    expect(applyCommand(s, { type: 'drawField', points: rect(x, 2, 3, 3) })).toBeNull();
    expect(draw(s, kind, rect(x + 1, 3, 3, 3))).toBe('Needs free open land');
    expect(draw(s, kind, rect(x - 0.5, 1.5, 5, 5))).toBe('Needs free open land');
  });

  it('keeps fields off it', () => {
    const s = world();
    make(s, kind, rect(x, 2, 3, 3));
    expect(applyCommand(s, { type: 'drawField', points: rect(x + 1, 3, 3, 3) })).toBe('Needs free open land');
  });

  it('can be cut down, letting go of those left without a place', () => {
    const s = world();
    make(s, kind, rect(x, 2, per * 4, 1));
    employ(s, job, 4);
    const wood = s.resources.wood;
    expect(cut(s, kind, rect(x + per, 1, per * 4, 3))).toBeNull();
    expect(fieldArea(of(s, kind)[0])).toBeCloseTo(per, 1);
    expect(s.resources.wood).toBeGreaterThan(wood);
    expect(working(s, job)).toBe(1);
  });

  it('can be removed', () => {
    const s = world();
    make(s, kind, rect(x, 2, side, side));
    employ(s, job, 2);
    expect(applyCommand(s, { type: 'removeField', buildingId: of(s, kind)[0].id })).toBeNull();
    expect(of(s, kind)).toEqual([]);
    expect(working(s, job)).toBe(0);
  });

  it('is redrawn, not moved', () => {
    const s = world();
    make(s, kind, rect(x, 2, side, side));
    expect(moveProblem(s, of(s, kind)[0].id, { x: 15, y: 10, rot: 0 })).toMatch(/Redraw/);
  });

  it('gives its workers places inside the shape, and is walked across', () => {
    const s = world();
    const ell: Pt[] = [[x, 2], [x + 6, 2], [x + 6, 3], [x + 1, 3], [x + 1, 8], [x, 8]];
    make(s, kind, ell);
    employ(s, job, 2);
    s.day = balance.daysPerSeason * 2; // autumn: fruit is picked, and nothing has stopped for winter
    for (const v of s.villagers.slice(0, 2)) expect(inShape(workplaceOf(s, v)!, of(s, kind)[0].shape!)).toBe(true);
    expect(findPath(s, [x + 3, 1], [x + 3, 5])).toHaveLength(2);
  });

  it('survives saving', () => {
    const s = world();
    make(s, kind, rect(x, 2, side, side));
    expect(deserialize(serialize(s)).buildings).toEqual(s.buildings);
  });
});

describe('reed beds', () => {
  it('are drawn by the water', () => {
    const s = world();
    expect(draw(s, 'reedBed', rect(15, 10, 2, 2))).toBe('Must be next to the pond, a river or a creek');
    make(s, 'reedBed', rect(6.5, 2, 2, 2));
    // A long bed may run inland from the water, as may what is added to it.
    expect(draw(s, 'reedBed', rect(8.5, 2, 8, 2))).toBeNull();
  });
});

describe('new plantings beside old', () => {
  const YOUNG = balance.vineyard.matureYears * YEAR_DAYS;

  it('stay apart until grown, so the old vines stay old, then join', () => {
    const s = world();
    make(s, 'vineyard', rect(10, 10, 3, 3));
    old(of(s, 'vineyard')[0]);
    make(s, 'vineyard', rect(13, 10, 6, 3));
    const [a, b] = of(s, 'vineyard');
    expect(of(s, 'vineyard')).toHaveLength(2);
    expect(isMature(s, a)).toBe(true);
    expect(isMature(s, b)).toBe(false);
    s.day += YOUNG;
    advanceDay(s);
    expect(of(s, 'vineyard')).toHaveLength(1);
    expect(isMature(s, of(s, 'vineyard')[0])).toBe(true);
  });

  it('join at once when planted the same day', () => {
    const s = world();
    make(s, 'orchard', rect(10, 10, 3, 3));
    make(s, 'orchard', rect(13, 10, 3, 3));
    expect(of(s, 'orchard')).toHaveLength(1);
  });
});

describe('the deed of having built one', () => {
  it.each([
    ['orchard', 'still'],
    ['vineyard', 'pressHouse'],
  ] as const)('a small %s counts', (kind, node) => {
    const s = world();
    s.built = {};
    make(s, kind, rect(10, 10, 2.2, 2.2));
    expect(s.built[kind]).toBe(1);
    expect(deedProgress(s, node).every((p) => p.have >= p.need)).toBe(true);
  });
});

describe('workers when grown plantings join', () => {
  it('lets go those the joined one has no place for', () => {
    const s = world();
    make(s, 'vineyard', rect(10, 10, 4.5, 1.5));
    old(of(s, 'vineyard')[0]);
    make(s, 'vineyard', rect(14.5, 10, 4.5, 1.5));
    s.villagers.push({ ...s.villagers[0], id: s.nextId++ });
    employ(s, 'vintner', 4);
    expect(working(s, 'vintner')).toBe(4);
    s.day += balance.vineyard.matureYears * YEAR_DAYS;
    advanceDay(s);
    expect(of(s, 'vineyard')).toHaveLength(1);
    expect(working(s, 'vintner')).toBe(3);
  });
});

it('a planting added more than a season later does not put back the first', () => {
  const s = world();
  make(s, 'orchard', rect(10, 10, 3, 3));
  s.day += balance.daysPerSeason + 1;
  make(s, 'orchard', rect(13, 10, 3, 3));
  expect(of(s, 'orchard')).toHaveLength(2);
});
