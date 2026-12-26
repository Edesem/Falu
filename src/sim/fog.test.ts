import balance from './balance.json';
import { createInitialState } from './state';
import { placementProblem } from './building';
import { drawPath } from './paths';
import { deserialize, serialize } from './save';
import { exploredBounds, exploredFraction, fogGrid, isExplored, reveal } from './fog';

const F = balance.fog;

describe('fog of war', () => {
  it('a new game is explored only around the village', () => {
    const s = createInitialState(1);
    const home = s.buildings.find((b) => b.kind === 'house')!;
    expect(isExplored(s, home.x, home.y)).toBe(true);
    // Streams near the village are seen some way off, so not every spot that far out is dark: most are.
    const out = Array.from({ length: 24 }, (_, i) => [home.x + Math.cos((i * Math.PI) / 12) * (F.startRadius + 12), home.y + Math.sin((i * Math.PI) / 12) * (F.startRadius + 12)]).filter(([x, y]) => x > 0 && y > 0 && x < s.map.width && y < s.map.height);
    expect(out.filter(([x, y]) => !isExplored(s, x, y)).length).toBeGreaterThan(out.length * 0.7);
    const share = exploredFraction(s);
    expect(share).toBeGreaterThan(0.02);
    expect(share).toBeLessThan(0.4);
  });

  it('keeps one flag per cell of the grid', () => {
    const s = createInitialState(1);
    const { cols, rows } = fogGrid(s.map);
    expect(s.explored).toHaveLength(cols * rows);
  });

  it('reveal opens a disc, reports whether anything changed, and never closes again', () => {
    const s = createInitialState(1);
    const x = s.map.width - 3;
    const y = s.map.height - 3;
    expect(isExplored(s, x, y)).toBe(false);
    expect(reveal(s, x, y, F.sightRadius)).toBe(true);
    expect(isExplored(s, x, y)).toBe(true);
    expect(isExplored(s, x - F.sightRadius - 2 * F.cell, y)).toBe(false);
    expect(reveal(s, x, y, F.sightRadius)).toBe(false);
  });

  it('treats ground off the map as explored when its nearest map point is', () => {
    const s = createInitialState(1);
    reveal(s, 0, 0, F.sightRadius);
    expect(isExplored(s, -5, -5)).toBe(true);
    expect(isExplored(s, -5, s.map.height + 5)).toBe(false);
  });

  it('refuses to build or lay paths in unexplored ground', () => {
    const s = createInitialState(1);
    s.resources.wood = 999;
    s.resources.stone = 999;
    const far = { x: s.map.width - 4, y: s.map.height - 4, rot: 0 };
    expect(placementProblem(s, 'field', far)).toMatch(/unexplored/i);
    expect(drawPath(s, [[far.x, far.y], [far.x - 3, far.y]])).toMatch(/unexplored/i);
  });

  it('survives a save and load, and an old save without it opens around its buildings', () => {
    const s = createInitialState(2);
    reveal(s, 90, 60, 5);
    expect(deserialize(serialize(s)).explored).toEqual(s.explored);
    const old = JSON.parse(serialize(s));
    delete old.state.explored;
    const loaded = deserialize(JSON.stringify(old));
    const home = loaded.buildings.find((b) => b.kind === 'house')!;
    expect(isExplored(loaded, home.x, home.y)).toBe(true);
    expect(isExplored(loaded, 90, 60)).toBe(false);
  });

  it('an old save opens the ground around gather and go order targets', () => {
    const s = createInitialState(2);
    const [a, b] = s.villagers;
    a.task = { type: 'gather', nodeId: 1, kind: 'tree', x: 90, y: 60, leg: 'out', legT: 0.5, previousJob: a.job };
    b.task = { type: 'go', x: 20, y: 70, fromX: 25, fromY: 65, walked: 0, previousJob: b.job };
    const old = JSON.parse(serialize(s));
    delete old.state.explored;
    const loaded = deserialize(JSON.stringify(old));
    expect(isExplored(loaded, 90, 60)).toBe(true);
    expect(isExplored(loaded, 20, 70)).toBe(true);
  });

  it('knows the box around everything seen', () => {
    const s = createInitialState(2);
    s.explored.fill(0);
    const none = exploredBounds(s);
    expect(none.minX).toBeGreaterThan(none.maxX);
    reveal(s, 30, 40, 3);
    reveal(s, 60, 50, 3);
    const box = exploredBounds(s);
    const { cols, rows, cell } = fogGrid(s.map);
    for (let y = cell / 2; y < rows * cell; y += cell)
      for (let x = cell / 2; x < cols * cell; x += cell)
        if (isExplored(s, x, y)) expect(x > box.minX && x < box.maxX && y > box.minY && y < box.maxY).toBe(true);
    expect(box.minX).toBeGreaterThan(30 - 3 - cell);
    expect(box.maxX).toBeLessThan(60 + 3 + cell);
  });
});
