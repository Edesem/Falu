/*
 * The first year's food from the bare start (see "The first winter" in docs/game-design.md). The starting store is small: a family
 * that lays a field at once never goes hungry, and one that puts food off goes short, though nobody has to leave.
 */
import balance from './balance.json';
import start from './start.json';
import { plotBuilt, plotHousePose, placementProblem, resolvePose } from './building';
import { calendarOf } from './calendar';
import { applyCommand } from './commands';
import { activeFamilies, createInitialState } from './state';
import { poseFor } from './testing/testPose';
import { advanceDay } from './tick';
import { winterWoodNeed } from './winter';
import { hints } from './hints';

const D = balance.daysPerSeason;

/** A first year by a simple player: a second house, wood and stone by hand, berries in season, and a field laid from day `fieldFrom`. */
function firstYear(seed: number, fieldFrom: number) {
  const s = createInitialState(seed);
  const home = s.buildings[0];
  const nearest = (kind: 'tree' | 'bush' | 'stone') =>
    s.nodes.filter((n) => n.kind === kind && n.amount > 0).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
  let house = false;
  let field = false;
  const hungry = { spring: 0, summer: 0, autumn: 0, winter: 0 };
  while (s.day < 4 * D) {
    if (!house) {
      const pose = plotHousePose(s.plots.find((p) => !plotBuilt(s, p))!, 'house');
      house = !applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot });
    }
    if (!field && s.day >= fieldFrom) {
      const p = poseFor(s, 'field', { near: [home.x, home.y], not: (q) => placementProblem(s, 'field', resolvePose(s, 'field', q.x, q.y, q.rot)) !== null });
      field = !applyCommand(s, { type: 'placeBuilding', kind: 'field', x: p.x, y: p.y, rot: p.rot });
    }
    if (s.buildings.some((b) => b.kind === 'field' && b.done))
      while (s.villagers.filter((v) => v.job === 'farmer').length < (fieldFrom === 0 ? 2 : 1) && !applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 }));
    if (s.settlers) applyCommand(s, { type: 'answerSettlers', accept: true });
    if (s.events.pending) applyCommand(s, { type: 'answerEvent', option: 1 });
    s.summary = undefined;
    const { season } = calendarOf(s.day);
    const berries = (season === 'summer' || season === 'autumn') && s.resources.food < 60 * activeFamilies(s).length;
    const site = s.buildings.find((b) => !b.done);
    for (const [i, v] of s.villagers.filter((x) => x.age >= 15 && !x.task && x.job === 'idle').entries()) {
      const node = (berries ? nearest('bush') : undefined) ?? (s.resources.wood < winterWoodNeed(s) + 60 ? nearest('tree') : (nearest('stone') ?? nearest('tree')));
      const target = site && i === 0 ? ({ type: 'building', id: site.id } as const) : ({ type: 'node', id: node.id } as const);
      applyCommand(s, { type: 'orderVillager', villagerId: v.id, target });
    }
    const day = calendarOf(s.day).season;
    advanceDay(s);
    if (s.families.some((f) => f.hungry)) hungry[day]++;
  }
  return { hungry, left: s.families.filter((f) => f.leftOnDay !== undefined), families: activeFamilies(s).length };
}

const SEEDS = [1, 2, 3, 5, 22];

describe('the first year’s food', () => {
  it('starts with less than the two families eat in a spring', () => {
    expect(start.resources.food).toBeLessThan(6 * D);
    expect(start.resources.food).toBeGreaterThan(3 * D);
  });

  it.each(SEEDS)('a field laid on the first day keeps everyone fed all year (seed %i)', (seed) => {
    const run = firstYear(seed, 0);
    expect(run.hungry).toEqual({ spring: 0, summer: 0, autumn: 0, winter: 0 });
    expect(run.families).toBe(2);
  });

  it.each(SEEDS)('a field put off until summer leaves the first spring short, and nobody leaves (seed %i)', (seed) => {
    const run = firstYear(seed, D);
    expect(run.hungry.spring).toBeGreaterThan(0);
    expect(run.left).toEqual([]);
  });
});

describe('the field hint', () => {
  it('tells a new village to grow food before the store runs out', () => {
    const s = createInitialState(1);
    expect(hints(s).join(' ')).toMatch(/field/i);
    s.buildings.push({ ...s.buildings[0], id: 999, kind: 'field' });
    expect(hints(s).join(' ')).not.toMatch(/berries ripen/i);
  });
});
