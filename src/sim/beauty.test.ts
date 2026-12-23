import { describe, expect, it } from 'vitest';
import { addBuilding } from './building';
import balance from './balance.json';
import { beautyOf, newcomerBeauty, beautyScore, streetIsClean } from './beauty';
import { createFullVillage, createInitialState, type GameState } from './state';
import { festivalProblems, holdFestival } from './festival';
import { ambitionProgress, availableAmbitions } from './goals';
import type { GameNode } from './nodes';

const B = balance.beauty;

/** An empty village: one family, no houses, no trees, no paths. */
function bare(): GameState {
  const s = createInitialState(1);
  s.buildings = [];
  s.nodes = [];
  s.map.paths = [];
  return s;
}

let id = 9000;
const tree = (x: number, y: number, amount = balance.nodes.tree.matureStock): GameNode => ({ id: id++, kind: 'tree', x, y, amount });

function withHouse(s: GameState, x = 30, y = 30) {
  return addBuilding(s, 'house', { x, y, rot: 0 }, { done: true, familyId: s.families[0].id });
}

const part = (s: GameState, p: string) => beautyScore(s).parts.find((x) => x.id === p)?.points ?? 0;

describe('beauty score parts', () => {
  it('an empty village scores nothing', () => {
    expect(beautyScore(bare()).total).toBe(0);
  });

  it('trees near a house add points each, up to a cap per house; far trees, stumps and saplings add none', () => {
    const s = bare();
    const h = withHouse(s);
    s.nodes = [tree(h.x + 2, h.y), tree(h.x - 2, h.y), tree(h.x + 80, h.y + 80), { ...tree(h.x, h.y + 2), amount: 0.5 }];
    expect(part(s, 'trees')).toBe(2 * B.treePoints);
    s.nodes = Array.from({ length: B.treesPerHouseMax + 4 }, (_, i) => tree(h.x + 1 + i * 0.1, h.y + 2));
    expect(part(s, 'trees')).toBe(B.treesPerHouseMax * B.treePoints);
  });

  it('a tree counts once, however many houses stand near it', () => {
    const s = bare();
    const h = withHouse(s);
    withHouse(s, h.x + 4, h.y);
    s.nodes = [tree(h.x + 2, h.y), tree(h.x + 2, h.y + 1)];
    expect(part(s, 'trees')).toBe(2 * B.treePoints);
  });

  it('shared trees are dealt out so that a house with no other tree gets one', () => {
    const s = bare();
    const h = withHouse(s);
    withHouse(s, h.x + 6, h.y);
    // As many shared trees as one house can take, listed first, then as many that only the first house reaches.
    const shared = Array.from({ length: B.treesPerHouseMax }, (_, i) => tree(h.x + 3, h.y + i * 0.2));
    const own = Array.from({ length: B.treesPerHouseMax }, (_, i) => tree(h.x - 3, h.y + i * 0.2));
    s.nodes = [...shared, ...own];
    expect(part(s, 'trees')).toBe(2 * B.treesPerHouseMax * B.treePoints);
  });

  it('a house a path passes close by is tidy; one far from any path is not', () => {
    const s = bare();
    const h = withHouse(s);
    expect(part(s, 'paths')).toBe(0);
    s.map.paths.push({ id: 1, width: 1.2, points: [[h.x - 10, h.y + B.pathReach / 2], [h.x + 10, h.y + B.pathReach / 2]] });
    expect(part(s, 'paths')).toBe(B.pathPoints);
    s.map.paths = [{ id: 2, width: 1.2, points: [[h.x - 10, h.y + 60], [h.x + 10, h.y + 60]] }];
    expect(part(s, 'paths')).toBe(0);
  });

  it('each content family adds points; a hungry family does not', () => {
    const s = bare();
    withHouse(s);
    expect(part(s, 'families')).toBe(B.contentPoints);
    s.families[0].hungry = true;
    expect(part(s, 'families')).toBe(0);
  });

  it('the total is the sum of the parts, and every part is listed with a label', () => {
    const s = bare();
    const h = withHouse(s);
    s.nodes = [tree(h.x + 2, h.y)];
    const b = beautyScore(s);
    expect(b.total).toBe(Math.round(b.parts.reduce((t, p) => t + p.points, 0)));
    expect(b.parts.every((p) => p.label.length > 0)).toBe(true);
    expect(beautyOf(s)).toBe(b.total);
  });
});

describe('what beauty feeds', () => {
  it('the clean street needs a street that serves houses, not just any path', () => {
    const s = bare();
    const h = withHouse(s);
    for (let i = 1; i < B.cleanStreet; i++) withHouse(s, h.x + i * 6, h.y);
    s.map.paths.push({ id: 1, width: 1.2, points: [[h.x + 30, h.y + 60], [h.x + 40, h.y + 60]] });
    expect(festivalProblems(s, 'easter')).toContain(`Lay a street past at least ${B.cleanStreet} houses`);
    s.map.paths = [{ id: 2, width: 1.2, points: [[h.x - 10, h.y + 2], [h.x + 10 + B.cleanStreet * 6, h.y + 2]] }];
    expect(festivalProblems(s, 'easter')).not.toContain(`Lay a street past at least ${B.cleanStreet} houses`);
  });

  it('a village with one house can have a clean street', () => {
    const s = bare();
    const h = withHouse(s);
    expect(festivalProblems(s, 'easter')).toContain('Lay a street past your house');
    s.map.paths = [{ id: 2, width: 1.2, points: [[h.x - 10, h.y + 2], [h.x + 10, h.y + 2]] }];
    expect(streetIsClean(s)).toBe(true);
    expect(festivalProblems(s, 'easter')).not.toContain('Lay a street past your house');
  });

  it('a village with no house has no clean street', () => {
    const s = bare();
    s.map.paths = [{ id: 2, width: 1.2, points: [[20, 32], [40, 32]] }];
    expect(streetIsClean(s)).toBe(false);
  });

  it('checking the street and listing the ambitions do not work out the whole score', () => {
    const s = bare();
    withHouse(s);
    Object.defineProperty(s, 'nodes', {
      get: () => {
        throw new Error('the trees were read');
      },
    });
    expect(() => streetIsClean(s)).not.toThrow();
    expect(() => availableAmbitions(s)).not.toThrow();
  });

  it('the beauty ambition does not claim the village beat the region, as nothing judges it', () => {
    const a = availableAmbitions(bare()).find((x) => x.id === 'prettiestVillage')!;
    expect(`${a.text} ${a.done}`).not.toMatch(/region|prettiest/i);
  });

  it('the prettiest village ambition is offered, tracks the score and is met at its target', () => {
    const s = bare();
    expect(availableAmbitions(s).map((a) => a.id)).toContain('prettiestVillage');
    const p = ambitionProgress(s, 'prettiestVillage');
    expect(p.have).toBe(0);
    expect(p.need).toBeGreaterThan(1);
    const h = withHouse(s);
    s.nodes = [tree(h.x + 2, h.y)];
    expect(ambitionProgress(s, 'prettiestVillage').have).toBe(beautyOf(s));
    s.map.paths = [{ id: 3, width: 1.2, points: [[h.x - 10, h.y + 2], [h.x + 10, h.y + 2]] }];
    for (let i = 0; i < 40; i++) s.nodes.push(tree(h.x + 1 + i * 0.05, h.y + 2));
    s.families[0].hungry = false;
    for (let i = 0; i < 60; i++) withHouse(s, 30 + (i % 10) * 6, 60 + Math.floor(i / 10) * 6);
    const full = ambitionProgress(s, 'prettiestVillage');
    expect(full.have).toBe(Math.min(beautyOf(s), full.need));
  });

  it('a very pretty village brings one more family to a festival offer, and one more pick', () => {
    const great = (): GameState => {
      const s = createFullVillage();
      addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
      const adults = s.villagers.filter((v) => v.age >= balance.work.minWorkingAge && v.job === 'idle');
      adults[0].job = 'musician';
      adults[1].job = 'musician';
      s.day = 3 * balance.daysPerSeason;
      s.resources.food = 2000;
      s.festival.feast = 2000;
      return s;
    };
    const plain = great();
    plain.nodes = [];
    const pretty = great();
    pretty.nodes = [];
    for (const kind of ['reformedChurch', 'catholicChurch', 'unitarianChurch'] as const) addBuilding(pretty, kind, { x: 90, y: 90, rot: 0 }, { done: true });
    const houses = pretty.buildings.filter((b) => b.kind === 'house' && b.done);
    for (const h of houses) for (let i = 0; i < B.treesPerHouseMax; i++) pretty.nodes.push(tree(h.x + 1 + i * 0.3, h.y + 2));
    expect(beautyOf(plain)).toBeLessThan(newcomerBeauty(plain));
    holdFestival(plain, 'harvest');
    expect(beautyOf(pretty)).toBeGreaterThanOrEqual(newcomerBeauty(pretty));
    holdFestival(pretty, 'harvest');
    expect(plain.festival.offer).toBeDefined();
    expect(pretty.festival.offer!.candidates.length).toBe(plain.festival.offer!.candidates.length + 1);
    expect(pretty.festival.offer!.picks).toBe(plain.festival.offer!.picks + 1);
  });

  it('asks a bigger village for more beauty, and never less than the floor', () => {
    const s = createFullVillage();
    s.buildings = s.buildings.filter((b) => b.kind !== 'house');
    expect(newcomerBeauty(s)).toBe(B.newcomerFloor);
    for (let i = 0; i < 4; i++) withHouse(s, 10 + i * 6, 40);
    expect(newcomerBeauty(s)).toBe(B.newcomerFloor); // four houses with trees, a street and content families (32) are not enough
    expect(newcomerBeauty(s)).toBeGreaterThan(4 * (B.treesPerHouseMax * B.treePoints + B.pathPoints + B.contentPoints));
    for (let i = 0; i < 16; i++) withHouse(s, 10 + i * 6, 60);
    expect(newcomerBeauty(s)).toBe(20 * B.newcomerPerHouse);
  });
});
