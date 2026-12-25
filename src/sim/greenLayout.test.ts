import balance from './balance.json';
import { addBuilding, moveProblem, placementProblem, rotateBuilding } from './building';
import { applyCommand } from './commands';
import { calendarOf } from './calendar';
import { FESTIVALS, holdFestival } from './festival';
import { BUILDING_SPECS } from './map';
import { festivalDancing, villagerPosition } from './positions';
import { findPath, pointAlong, routeBetween } from './pathfinding';
import { aside } from './solid';
import { pointInObb } from './geom';
import { deserialize, serialize } from './save';
import { companySpot, GREEN, greenScale, mayTreeUp, onGreen, stageLift, stageSpot } from './greenLayout';
import { bareWorld } from './testing/testPose';
import { createFullVillage, type GameState } from './state';

const EVENING = 0.85;
const box = (w = 3, rot = 0) => ({ x: 10, y: 20, rot, w, h: w });
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the size of a village green', () => {
  it('is fifteen metres square when built today', () => {
    expect(BUILDING_SPECS.green.size).toEqual([3, 3]);
  });

  it('stays as it was in an older village', () => {
    const s = createFullVillage();
    Object.assign(addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true }), { w: 2, h: 2 });
    const back = deserialize(serialize(s)).buildings.find((b) => b.kind === 'green')!;
    expect([back.w, back.h]).toEqual([2, 2]);
    expect(greenScale(back)).toBeCloseTo(2 / 3);
  });
});

describe('moving a green from an older village', () => {
  /** An old green on open ground with a well a little past where its small footprint would end at `to`: a green of today's size does not fit there. */
  const tight = (gapToWell = 0.3) => {
    const s = bareWorld(1);
    const b = addBuilding(s, 'green', { x: 20, y: 20, rot: 0 }, { done: true });
    Object.assign(b, { w: 2, h: 2 });
    s.resources.wood = s.resources.clay = 500;
    expect(applyCommand(s, { type: 'drawPath', points: [[10, 22], [34, 22]] })).toBeNull();
    const to = { x: 26, y: 20, rot: 0 };
    const [ww] = BUILDING_SPECS.well.size;
    addBuilding(s, 'well', { x: to.x + 1 + gapToWell + ww / 2, y: to.y, rot: 0 }, { done: true });
    return { s, b, to };
  };

  it('needs room for the green it is, not for a new one', () => {
    const { s, b, to } = tight();
    expect(placementProblem({ ...s, buildings: s.buildings.filter((o) => o !== b) }, 'green', to)).not.toBeNull();
    expect(moveProblem(s, b.id, to)).toBeNull();
  });

  it('turns where a new one would not', () => {
    const { s, b, to } = tight(0.75);
    Object.assign(b, to);
    const eighth = 45 / balance.placement.rotationStep;
    expect(rotateBuilding(s, b.id, eighth)).toBeNull();
    Object.assign(b, { rot: 0, w: 3, h: 3 });
    expect(rotateBuilding(s, b.id, eighth)).not.toBeNull();
  });
});

describe('places on the green', () => {
  it('turn and shrink with it', () => {
    expect(onGreen(box(), 1, 0.5)).toEqual([11, 20.5]);
    const [x, y] = onGreen(box(1.5, Math.PI / 2), 1, 0);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(20.5);
  });

  it('put the players on the stage, each in a place of their own', () => {
    for (const w of [2, 3]) {
      const at = [0, 1, 2, 3, 4].map((i) => stageSpot(box(w, 0.7), i)!);
      for (const p of at) expect(stageLift([{ kind: 'green', done: true, ...box(w, 0.7) } as never], ...p)).toBeCloseTo((GREEN.stage.top * w) / 3);
      for (const [i, p] of at.entries()) for (const q of at.slice(i + 1)) expect(gap(p, q)).toBeGreaterThan(0.1);
    }
    expect(stageSpot(box(), 5)).toBeUndefined();
  });

  it('lift nobody who is off the stage, or on one not yet built', () => {
    const green = { kind: 'green', done: true, ...box() } as never;
    expect(stageLift([green], ...onGreen(box(), GREEN.ring.x, GREEN.ring.z))).toBe(0);
    expect(stageLift([{ ...(green as object), done: false } as never], ...stageSpot(box(), 0)!)).toBe(0);
  });

  it('keep the dancers inside the ring and the others out of it', () => {
    const middle = onGreen(box(), GREEN.ring.x, GREEN.ring.z);
    for (const { id } of FESTIVALS) for (let v = 0; v < 60; v++) {
      expect(gap(companySpot(box(), v, true, id), middle)).toBeLessThan(GREEN.ring.r);
      expect(gap(companySpot(box(), v, false, id), middle)).toBeGreaterThan(GREEN.ring.r);
    }
  });

  it('spread the company out', () => {
    for (const w of [2, 3]) for (const { id } of FESTIVALS) {
      const at = Array.from({ length: 36 }, (_, i) => companySpot(box(w), Math.floor(i / 3) + (i % 3 ? 12 * ((i % 3) - 1) : 0), i % 3 === 0, id));
      for (const [i, p] of at.entries()) for (const q of at.slice(i + 1)) expect(gap(p, q), `${w} ${id}`).toBeGreaterThan(0.05);
    }
  });
});

describe('a festival evening on the green', () => {
  const evening = (): { s: GameState } => {
    const s = createFullVillage();
    s.day = 2 * balance.daysPerSeason;
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0.4 }, { done: true });
    applyCommand(s, { type: 'setFeast', amount: 50 });
    holdFestival(s, 'harvest');
    return { s };
  };

  it('has the musicians on the stage', () => {
    const { s } = evening();
    const players = s.villagers.filter((v) => v.age >= 17).slice(0, 2);
    for (const v of players) v.job = 'musician';
    for (const v of players) {
      expect(festivalDancing(s, v, EVENING)).toBe(true);
      expect(stageLift(s.buildings, ...villagerPosition(s, v, EVENING))).toBeGreaterThan(0);
    }
  });

  it('gives musicians the stage has no room for a place of their own among the dancers', () => {
    const { s } = evening();
    const grown = s.villagers.filter((v) => v.age >= 17);
    s.villagers = Array.from({ length: 16 }, (_, i) => ({ ...grown[0], id: 500 + i, age: 20, spouseId: undefined, betrothedId: undefined, job: i < 8 ? 'musician' : 'idle' }) as (typeof grown)[0]);
    const at = s.villagers.map((v) => villagerPosition(s, v, EVENING));
    for (const [i, p] of at.entries()) for (const q of at.slice(i + 1)) expect(gap(p, q)).toBeGreaterThan(0.05);
  });

  it('puts nobody inside a building or a plot that stands right beside the green', () => {
    for (const w of [2, 3]) for (const beside of ['storehouse', 'plot'] as const) {
      const { s } = evening();
      const green = s.buildings.find((b) => b.kind === 'green')!;
      Object.assign(green, { x: 30, y: 30, rot: 0, w, h: w });
      const grown = s.villagers.find((v) => v.age >= 17)!;
      s.villagers = Array.from({ length: 40 }, (_, i) => ({ ...grown, id: 500 + i, age: 60, job: 'idle' }) as typeof grown);
      s.nodes = [];
      s.plots = [];
      s.map.paths = [];
      s.buildings = s.buildings.filter((b) => b === green || b.kind === 'villageHall');
      const [bw, bh] = BUILDING_SPECS.storehouse.size;
      const at = { x: 30, y: 30 + w / 2 + 0.1 + bh / 2, rot: 0 };
      if (beside === 'plot') s.plots.push({ id: 900, ...at, w: bw, h: bh } as never);
      else addBuilding(s, 'storehouse', at, { done: true });
      const box = { ...at, w: bw, h: bh };
      expect(s.villagers.filter((v) => pointInObb(villagerPosition(s, v, EVENING), box)).length, `${w} ${beside}`).toBe(0);
    }
  });

  it('keeps whoever practises on the stage on it, however they are nudged aside', () => {
    for (const w of [2, 3]) for (const rot of [0, Math.PI / 4]) {
      const green = { kind: 'green', done: true, ...box(w, rot) } as never;
      for (let i = 0; i < 5; i++) for (let j = -3; j <= 3; j++) {
        const at = aside([green], stageSpot(box(w, rot), i)!, [j / 20, -j / 20]);
        expect(stageLift([green], ...at), `${w} ${rot} ${i} ${j}`).toBeGreaterThan(0);
      }
    }
  });

  it('has them practise there by day', () => {
    const s = createFullVillage();
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    const v = s.villagers.find((o) => o.age >= 17)!;
    v.job = 'musician';
    expect(stageLift(s.buildings, ...villagerPosition(s, v, 0.5))).toBeGreaterThan(0);
  });
});

describe('walking over the green', () => {
  const world = (w = 3, rot = 0) => {
    const s = bareWorld(1);
    const b = addBuilding(s, 'green', { x: 20, y: 20, rot }, { done: true });
    Object.assign(b, { w, h: w });
    return { s, b };
  };
  const onWay = (way: readonly (readonly [number, number])[]) => Array.from({ length: 401 }, (_, i) => pointAlong(way as [number, number][], i / 400));

  it('goes round the stage, not over it, and round the tree', () => {
    for (const [w, rot] of [[3, 0], [3, 0.6], [2, 0]]) {
      const { s, b } = world(w, rot);
      const { stage, tree } = GREEN;
      for (const [x, z] of [[stage.x, stage.z], tree]) {
        for (const [dx, dz] of [[0, 1], [1, 0]]) {
          const way = findPath(s, onGreen(b, x - 3 * dx, z - 3 * dz), onGreen(b, x + 3 * dx, z + 3 * dz))!;
          for (const p of onWay(way)) {
            expect(stageLift(s.buildings, ...p)).toBe(0);
            expect(gap(p, onGreen(b, ...tree))).toBeGreaterThan(0.38 * greenScale(b));
          }
        }
      }
    }
  });

  it('steps onto the stage from its front', () => {
    for (const w of [2, 3]) {
      const { s, b } = world(w);
      const [x, y] = stageSpot(b, 4)!;
      const way = findPath(s, [x, y - 4], [x, y])!;
      const on = onWay(way).filter((p) => stageLift(s.buildings, ...p) > 0);
      const front = onGreen(b, 0, GREEN.stage.z + GREEN.stage.d / 2)[1];
      expect(on.length).toBeGreaterThan(0);
      expect(on[0][1]).toBeGreaterThan(front - 0.05);
    }
  });

  it('goes round the bonfire on the day of it, and straight over the ring on any other', () => {
    const { s, b } = world();
    const [from, to] = [onGreen(b, GREEN.ring.x - 0.8, GREEN.ring.z), onGreen(b, GREEN.ring.x + 0.8, GREEN.ring.z)];
    const middle = onGreen(b, GREEN.ring.x, GREEN.ring.z);
    expect(routeBetween(s, from, to)).toHaveLength(2);
    s.festival.history = [{ id: 'midsummer', day: s.day, held: true, score: 1 }];
    for (const p of onWay(routeBetween(s, from, to) as [number, number][])) expect(gap(p, middle)).toBeGreaterThan(0.4);
    s.day++;
    expect(routeBetween(s, from, to)).toHaveLength(2);
  });

  it('lets everyone reach their place at every festival', () => {
    for (const w of [2, 3]) for (const { id } of FESTIVALS) {
      const { s, b } = world(w);
      s.festival.history = [{ id, day: s.day, held: true, score: 1 }];
      const spots = [...Array.from({ length: 5 }, (_, i) => stageSpot(b, i)!), ...Array.from({ length: 12 }, (_, i) => companySpot(b, i, i % 2 === 0, id))];
      for (const at of spots) expect(findPath(s, [20, 26], at), `${id} ${w} ${at}`).not.toBeNull();
    }
  });
});

describe('the May tree', () => {
  it('stands for the last three days of spring only', () => {
    const up = Array.from({ length: 4 * balance.daysPerSeason }, (_, day) => day).filter(mayTreeUp).map(calendarOf);
    expect(up.map((d) => `${d.season} ${d.dayOfSeason}`)).toEqual(['spring 13', 'spring 14', 'spring 15']);
  });

  it('is never up on the day of a festival', () => {
    for (const f of FESTIVALS) expect(f.season === 'spring' && f.day > balance.daysPerSeason - balance.festival.mayTreeDays).toBe(false);
  });
});
