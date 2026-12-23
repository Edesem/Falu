import { WITH_LAKE } from './testing/lakeGame';
import { createFullVillage, type GameState } from './state';
import { wanderFlock } from './flock';
import { advanceDay } from './tick';
import { applyCommand } from './commands';
import { sheepSpotProblem } from './nodes';
import { isOpenGround } from './world';

const sheepOf = (s: GameState) => s.nodes.filter((n) => n.kind === 'sheep');
const centre = (s: GameState) => {
  const f = sheepOf(s);
  return [f.reduce((a, n) => a + n.x, 0) / f.length, f.reduce((a, n) => a + n.y, 0) / f.length];
};
const spread = (s: GameState) => {
  const [cx, cy] = centre(s);
  return Math.max(...sheepOf(s).map((n) => Math.hypot(n.x - cx, n.y - cy)));
};
const exploreAll = (s: GameState) => s.explored.fill(1);
const fresh = () => {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  exploreAll(s);
  return s;
};

describe('the flock', () => {
  it('stays together for a whole season: no sheep is left far behind', () => {
    const s = fresh();
    const start = spread(s);
    for (let d = 0; d < 90; d++) {
      s.day = d;
      wanderFlock(s);
    }
    expect(spread(s)).toBeLessThan(start + 3);
  });

  it('heads differently in villages with different seeds', () => {
    const a = fresh();
    const b = fresh();
    b.rngSeed = a.rngSeed + 1;
    wanderFlock(a);
    wanderFlock(b);
    expect(centre(a)).not.toEqual(centre(b));
  });

  it('starts as one group, not scattered over the whole map', () => {
    const s = fresh();
    expect(spread(s)).toBeLessThan(8);
  });

  it('walks a little each day, together, and remembers where it was', () => {
    const s = fresh();
    const before = sheepOf(s).map((n) => [n.x, n.y]);
    const [cx0, cy0] = centre(s);
    wanderFlock(s);
    const moved = sheepOf(s).filter((n, i) => Math.hypot(n.x - before[i][0], n.y - before[i][1]) > 0.01);
    expect(moved.length).toBeGreaterThan(sheepOf(s).length / 2);
    const [cx1, cy1] = centre(s);
    expect(Math.hypot(cx1 - cx0, cy1 - cy0)).toBeGreaterThan(0.05);
    for (const [i, n] of sheepOf(s).entries()) {
      expect([n.fromX, n.fromY]).toEqual(before[i]);
      if (moved.includes(n)) expect(n.heading).toBeTypeOf('number');
    }
  });

  it('roams around the map over a season, staying together on open, explored ground', () => {
    const s = fresh();
    const start = centre(s);
    let far = 0;
    let walked = 0;
    let last = start;
    for (let d = 0; d < 90; d++) {
      s.day = d;
      wanderFlock(s);
      const c = centre(s);
      far = Math.max(far, Math.hypot(c[0] - start[0], c[1] - start[1]));
      walked += Math.hypot(c[0] - last[0], c[1] - last[1]);
      last = c;
    }
    expect(far).toBeGreaterThan(1.5);
    expect(walked).toBeGreaterThan(20);
    expect(spread(s)).toBeLessThan(6);
    const trees = { ...s, nodes: s.nodes.filter((n) => n.kind === 'tree') };
    for (const n of sheepOf(s)) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(s.map.width);
      expect(isOpenGround(trees, n.x, n.y)).toBe(true);
      expect(sheepSpotProblem(s, n.id, n.x, n.y)).toBeNull();
    }
  });

  it('never wanders into unexplored land', () => {
    const s = fresh();
    s.explored.fill(0);
    const before = sheepOf(s).map((n) => [n.x, n.y]);
    for (let d = 0; d < 10; d++) wanderFlock(s);
    expect(sheepOf(s).map((n) => [n.x, n.y])).toEqual(before);
  });

  it('sheep walking one behind another all take the full step: none is blocked by where the one ahead stood (#657)', () => {
    const s = fresh();
    const [cx, cy] = centre(s);
    const flock = sheepOf(s).slice(0, 4);
    s.nodes = [flock[0]];
    // One sheep alone shows which way the day leads.
    [flock[0].x, flock[0].y] = [cx, cy];
    wanderFlock(s);
    const [dx, dy] = [flock[0].x - cx, flock[0].y - cy];
    const len = Math.hypot(dx, dy);
    // Now a file of them along that way, the hindmost first in the list.
    s.nodes = flock;
    flock.forEach((n, i) => {
      n.x = cx + (dx / len) * 0.7 * (i - 1.5);
      n.y = cy + (dy / len) * 0.7 * (i - 1.5);
    });
    const before = flock.map((n) => [n.x, n.y]);
    wanderFlock(s);
    flock.forEach((n, i) => {
      expect(n.x - before[i][0]).toBeCloseTo(dx);
      expect(n.y - before[i][1]).toBeCloseTo(dy);
    });
  });

  it('is the same for the same village and day', () => {
    const a = fresh();
    const b = fresh();
    for (let d = 0; d < 5; d++) {
      a.day = b.day = d;
      wanderFlock(a);
      wanderFlock(b);
    }
    expect(sheepOf(a)).toEqual(sheepOf(b));
  });

  it('leaves a sheep alone while someone is working it', () => {
    const s = fresh();
    const sheep = sheepOf(s)[0];
    const who = s.villagers.find((v) => v.age >= 20)!;
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: sheep.id, dayFraction: 0 } });
    const at = [sheep.x, sheep.y];
    for (let d = 0; d < 5; d++) wanderFlock(s);
    expect([sheep.x, sheep.y]).toEqual(at);
  });

  it('moves with the days in the game', () => {
    const s = fresh();
    const [x0, y0] = centre(s);
    for (let d = 0; d < 6; d++) advanceDay(s);
    const [x1, y1] = centre(s);
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(0.1);
  });

  it('a dragged sheep does not glide from where it was', () => {
    const s = fresh();
    const sheep = sheepOf(s)[0];
    wanderFlock(s);
    const [hx, hy] = [sheep.x + 0.3, sheep.y];
    if (applyCommand(s, { type: 'moveSheep', id: sheep.id, x: hx, y: hy }) === null) expect([sheep.fromX, sheep.fromY]).toEqual([hx, hy]);
  });
});
