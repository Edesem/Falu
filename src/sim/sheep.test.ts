import { WITH_LAKE } from './testing/lakeGame';
import { applyCommand } from './commands';
import { generateMap } from './map';
import { addSheep, gatherable, takeFromNode, type GameNode } from './nodes';
import { createFullVillage, type GameState } from './state';
import { isOpenGround } from './world';
import { isExplored } from './fog';
import { homePoint, villageCentre } from './orders';
import balance from './balance.json';

const sheepOf = (s: GameState) => s.nodes.filter((n) => n.kind === 'sheep');

describe('sheep placement', () => {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  const flock = sheepOf(s);

  it('scatters a flock on open meadow, the same for the same seed', () => {
    expect(flock.length).toBeGreaterThanOrEqual(balance.nodes.sheep.count[0]);
    expect(flock.length).toBeLessThanOrEqual(balance.nodes.sheep.count[1]);
    expect(sheepOf(createFullVillage(1, 'T', WITH_LAKE))).toEqual(flock);
    expect(sheepOf(createFullVillage(2))).not.toEqual(flock);
    for (const n of flock) expect(isOpenGround({ ...s, nodes: s.nodes.filter((o) => o.kind === 'tree') }, n.x, n.y)).toBe(true);
  });

  it('gives each sheep 10 to 30 food', () => {
    for (const n of flock) {
      expect(n.amount).toBeGreaterThanOrEqual(10);
      expect(n.amount).toBeLessThanOrEqual(30);
      expect(Number.isInteger(n.amount)).toBe(true);
    }
    expect(new Set(flock.map((n) => n.amount)).size).toBeGreaterThan(1);
  });
});

describe('looking for a meadow', () => {
  it('keeps clear of trees without looking at every tree on the map for each spot it tries', () => {
    const map = generateMap(1);
    let looks = 0;
    // A wood over the whole map, open enough for a sheep only here and there, that counts how often its trees are looked at.
    const wood: GameNode[] = [];
    for (let gx = 1; gx < map.width; gx += 2)
      for (let gy = 1; gy < map.height; gy += 2) {
        const x = gx + ((gx * 7 + gy * 3) % 5) * 0.2;
        wood.push({ id: wood.length + 1, kind: 'tree', y: gy, amount: 10, get x() { looks++; return x; } });
      }
    const nodes = [...wood];
    addSheep(map, 1, nodes);
    const flock = nodes.filter((n) => n.kind === 'sheep');
    // Room is scarce, so thousands of spots are tried: scanning the wood for each looks at every tree about 1,500 times, looking nearby about 14.
    expect(looks / wood.length).toBeLessThan(50);
    expect(flock.length).toBeGreaterThan(0);
    const { nodeRadius } = balance.placement;
    const gap = nodeRadius.sheep + nodeRadius.tree + balance.nodes.sheep.spacing;
    for (const a of flock) for (const t of wood) expect(Math.hypot(t.x - a.x, t.y - a.y)).toBeGreaterThanOrEqual(gap);
  });
});

describe('where the flock starts', () => {
  it('grazes within sight of the village, not at the far end of the map', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const s = createFullVillage(seed, 'T', WITH_LAKE);
      const f = sheepOf(s);
      const [vx, vy] = villageCentre(s);
      const cx = f.reduce((a, n) => a + n.x, 0) / f.length;
      const cy = f.reduce((a, n) => a + n.y, 0) / f.length;
      expect(Math.hypot(cx - vx, cy - vy)).toBeLessThan(balance.nodes.sheep.homeReach[1] + balance.nodes.sheep.flockRadius + 4);
    }
  }, 60000);
});

describe('flock size over many seeds', () => {
  // One test a seed: building a village is the slow part, and each gets the whole time limit to itself.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('always has at least the minimum number of sheep (seed %i)', (seed) => {
    expect(sheepOf(createFullVillage(seed, 'T', WITH_LAKE)).length).toBeGreaterThanOrEqual(balance.nodes.sheep.count[0]);
  });
});

describe('killing sheep', () => {
  it('is possible all year round, and a used-up sheep is gone', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    const sheep = sheepOf(s)[0];
    s.day = 3 * balance.daysPerSeason; // winter
    expect(gatherable(s, sheep)).toBe(true);
    const got = takeFromNode(s, sheep.id, 1000);
    expect(got).toBeGreaterThanOrEqual(10);
    expect(s.nodes.some((n) => n.id === sheep.id)).toBe(false);
  });

  it('can be ordered by an adult villager and yields food', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    const sheep = sheepOf(s)[0];
    const who = s.villagers.find((v) => v.age >= 20)!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: sheep.id, dayFraction: 0 } })).toBeNull();
    expect(who.task).toMatchObject({ type: 'gather', kind: 'sheep', nodeId: sheep.id });
    const child = s.villagers.find((v) => v.age < 12);
    if (child) expect(applyCommand(s, { type: 'orderVillager', villagerId: child.id, target: { type: 'node', id: sheep.id } })).not.toBeNull();
  });
});

describe('moving sheep', () => {
  it('drags a sheep to open ground and lets a gatherer follow it', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    const sheep = sheepOf(s)[0];
    const who = s.villagers.find((v) => v.age >= 20)!;
    applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: sheep.id, dayFraction: 0 } });
    const [hx, hy] = homePoint(s, who);
    const spot: [number, number] = [hx + 6, hy + 6];
    const free = isOpenGround(s, spot[0], spot[1]) && isExplored(s, spot[0], spot[1]);
    const err = applyCommand(s, { type: 'moveSheep', id: sheep.id, x: spot[0], y: spot[1] });
    if (free) {
      expect(err).toBeNull();
      expect([sheep.x, sheep.y]).toEqual(spot);
      expect(who.task).toMatchObject({ x: spot[0], y: spot[1] });
    } else expect(err).not.toBeNull();
  });

  it('refuses the pond, buildings, other kinds of node and unknown ids', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    const sheep = sheepOf(s)[0];
    const before = [sheep.x, sheep.y];
    const pond = s.map.regions.find((r) => r.kind === 'pond')!;
    const [px, py] = pond.points[0];
    expect(applyCommand(s, { type: 'moveSheep', id: sheep.id, x: px, y: py })).not.toBeNull();
    const b = s.buildings[0];
    expect(applyCommand(s, { type: 'moveSheep', id: sheep.id, x: b.x, y: b.y })).not.toBeNull();
    expect(applyCommand(s, { type: 'moveSheep', id: sheep.id, x: -5, y: 2 })).not.toBeNull();
    expect([sheep.x, sheep.y]).toEqual(before);
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    expect(applyCommand(s, { type: 'moveSheep', id: tree.id, x: 10, y: 10 })).not.toBeNull();
    expect(applyCommand(s, { type: 'moveSheep', id: 99999, x: 10, y: 10 })).not.toBeNull();
  });
});

describe('moving sheep under the fog', () => {
  it('refuses a spot on unexplored land', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    const sheep = sheepOf(s)[0];
    s.explored.fill(0);
    expect(applyCommand(s, { type: 'moveSheep', id: sheep.id, x: 10, y: 10 })).toMatch(/unexplored/);
  });
});
