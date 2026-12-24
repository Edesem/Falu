import { openMap } from './testing/openMap';
import balance from './balance.json';
import { buildingCost, hasSpot, placementProblem, plotBuilt, plotHousePose, resolvePose } from './building';
import { applyCommand } from './commands';
import { hints } from './hints';
import { openMarket } from './market';
import { deserialize, serialize } from './save';
import { activeFamilies, createInitialState, type GameState } from './state';
import { advanceDay } from './tick';
import { FESTIVALS, setFestivalCalendar } from './festival';
import { startSeason } from './seasons';
import { poseFor } from './testing/testPose';
import { pathSamples } from './paths';
import { polylineLength } from './spline';
import { BUILDING_KINDS, DEFAULT_HOUSE } from './map';
import { unlockBuilding } from './unlocks';

const D = balance.daysPerSeason;

function runTo(s: GameState, day: number) {
  while (s.day < day) advanceDay(s);
}

/** Houses for the village: finished and empty. */
function emptyHouse(s: GameState) {
  s.buildings.push({ id: s.nextId++, kind: 'house', x: 14.5, y: 12.5, rot: 0, w: 1, h: 1, progress: 40, required: 40, done: true });
}

/** The harvest festival alone: these tests were written before the calendar grew. */
const HARVEST_ONLY = FESTIVALS.filter((d) => d.id === 'harvest');
beforeEach(() => setFestivalCalendar(HARVEST_ONLY));
afterEach(() => setFestivalCalendar(FESTIVALS));

describe('the bare start', () => {
  const s = createInitialState(1);

  it('is one family of three: father, mother and an adult son, all without a job', () => {
    expect(activeFamilies(s)).toHaveLength(1);
    expect(s.villagers).toHaveLength(3);
    expect(s.villagers.filter((v) => v.age >= 15)).toHaveLength(3);
    expect(s.villagers.every((v) => v.job === 'idle')).toBe(true);
    expect(s.villagers.filter((v) => v.spouseId !== undefined)).toHaveLength(2);
  });

  it('has one house and the village barn on a short street with empty plots, and nothing else built but the name sign', () => {
    expect(s.buildings.map((b) => b.kind)).toEqual(['house', 'villageHall', 'villageSign']);
    expect(s.buildings[0].done).toBe(true);
    expect(s.buildings[0].familyId).toBe(s.families[0].id);
    expect(s.plots.length).toBeGreaterThanOrEqual(3);
    expect(s.map.paths.reduce((total, p) => total + polylineLength(pathSamples(p)), 0)).toBeLessThanOrEqual(12);
  });

  it('starts with a small store of food and wood', () => {
    expect(s.resources.food).toBeGreaterThan(0);
    expect(s.resources.food).toBeLessThan(250);
    expect(s.resources.wood).toBeGreaterThan(0);
    expect(s.resources.wood).toBeLessThan(250);
  });

  it('takes its culture from the seed, the same every time', () => {
    const cultures = [1, 2, 3].map((seed) => createInitialState(seed).families[0].culture);
    expect(new Set(cultures).size).toBe(3);
    expect(createInitialState(2).families[0].culture).toBe(cultures[1]);
    expect(createInitialState(4).families[0].culture).toBe(cultures[0]);
  });

  it('can be saved and loaded', () => {
    expect(deserialize(serialize(s)).villagers).toHaveLength(3);
  });
});

describe('never stuck', () => {
  it('can afford a second house at once, and later ones from wood, stone and clay alone', () => {
    const s = createInitialState(1);
    const cost = buildingCost('house', DEFAULT_HOUSE);
    for (const [r, n] of Object.entries(cost)) expect(s.resources[r as keyof typeof s.resources]).toBeGreaterThanOrEqual(n!);
    const shingle = buildingCost('house', { ...DEFAULT_HOUSE, roof: 'shingle' });
    expect(Object.keys(shingle).sort()).toEqual(['clay', 'stone', 'wood']);
    // Clay comes from a clay pit, which costs only wood and is learned in the Know-how tree.
    const pit = BUILDING_KINDS.find((k) => k === 'clayPit')!;
    expect(Object.keys(buildingCost(pit))).toEqual(['wood']);
    // The clay may lie far off in the fog: it is there to be found once someone has walked out to look.
    openMap(s);
    unlockBuilding(s, 'clayPit');
    expect(hasSpot(s, pit)).toBe(true);
  });

  it('keeps the last family in the village however hard it gets', () => {
    const s = createInitialState(1);
    s.resources.food = 0;
    s.resources.wood = 0;
    runTo(s, 3 * D + 40);
    expect(activeFamilies(s)).toHaveLength(1);
    expect(s.villagers.length).toBeGreaterThanOrEqual(3); // nobody leaves (a baby may be born)
    expect(s.log.some((l) => /thinking of leaving/.test(l.text))).toBe(false);
  });

  it('still lets one of two families go', () => {
    const s = createInitialState(1);
    s.families.push({ ...s.families[0], id: 99, surname: 'Other', hardshipDays: 0 });
    s.villagers.push({ ...s.villagers[0], id: 98, familyId: 99, spouseId: undefined });
    s.resources.food = 0;
    runTo(s, 20);
    expect(activeFamilies(s).length).toBeLessThan(2);
  });
});

describe('festival and market in a village of one family', () => {
  it('hold no harvest festival and tell nobody about it', () => {
    const s = createInitialState(1);
    s.resources.food = 500;
    runTo(s, 2 * D);
    expect(s.festival.result).toBeUndefined();
    expect(s.log.some((l) => /harvest festival/.test(l.text))).toBe(false);
  });

  it('hold the festival once there are two families', () => {
    const s = createInitialState(1);
    s.families.push({ ...s.families[0], id: 99, surname: 'Other' });
    s.day = 2 * D - 1;
    s.resources.food = 500;
    runTo(s, 2 * D);
    expect(s.festival.result).toBeDefined();
  });

  it('open no market day with one family, and open it with two', () => {
    const s = createInitialState(1);
    runTo(s, balance.market.daysOfSeason[0] - 1); // calendar days count from 1
    expect(s.market?.open).not.toBe(true);
    const t = createInitialState(1);
    t.families.push({ ...t.families[0], id: 99, surname: 'Other' });
    t.neighbours[0].foundOn = 0; // a market needs someone to trade with
    runTo(t, balance.market.daysOfSeason[0] - 1);
    expect(t.market?.open).toBe(true);
    expect(() => openMarket(t)).not.toThrow();
  });
});

describe('a family asks to settle', () => {
  it('only when there is a free house, and not in winter', () => {
    const s = createInitialState(1);
    startSeason(s);
    expect(s.settlers).toBeUndefined();
    emptyHouse(s);
    s.day = 3 * D; // winter
    startSeason(s);
    expect(s.settlers).toBeUndefined();
    s.day = 2 * D; // autumn
    startSeason(s);
    expect(s.settlers).toBeDefined();
    expect(s.log.some((l) => /asks to settle/.test(l.text))).toBe(true);
  });

  it('is welcomed into the empty house', () => {
    const s = createInitialState(1);
    emptyHouse(s);
    s.day = D;
    startSeason(s);
    const name = s.settlers!.surname;
    expect(applyCommand(s, { type: 'answerSettlers', accept: true })).toBeNull();
    expect(s.settlers).toBeUndefined();
    expect(activeFamilies(s)).toHaveLength(2);
    expect(s.families.find((f) => f.surname === name)).toBeDefined();
    expect(s.buildings.filter((b) => b.kind === 'house').every((b) => b.familyId !== undefined)).toBe(true);
  });

  it('can be turned away, and nobody is waiting afterwards', () => {
    const s = createInitialState(1);
    emptyHouse(s);
    s.day = D;
    startSeason(s);
    expect(applyCommand(s, { type: 'answerSettlers', accept: false })).toBeNull();
    expect(s.settlers).toBeUndefined();
    expect(activeFamilies(s)).toHaveLength(1);
  });

  it('refuses an answer when nobody asked', () => {
    expect(applyCommand(createInitialState(1), { type: 'answerSettlers', accept: true })).toBe('Nobody is asking to settle');
  });

  it('does not ask again while a request is waiting', () => {
    const s = createInitialState(1);
    emptyHouse(s);
    s.day = D;
    startSeason(s);
    const first = s.settlers;
    s.day = 2 * D;
    startSeason(s);
    expect(s.settlers).toBe(first);
  });
});

describe('first goals', () => {
  it('point at giving orders, gathering for a second house and storing for winter', () => {
    const h = hints(createInitialState(1)).join(' ');
    expect(h).toMatch(/click a villager/i);
    expect(h).toMatch(/second house/i);
    expect(h).toMatch(/winter/i);
    expect(h).not.toMatch(/job board/i);
  });
});

describe('a first year from the bare start', () => {
  it('a sensible family gathers, builds a second house, takes in a family and stays warm and fed', () => {
    const s = createInitialState(1);
    const [hx, hy] = (() => {
      const h = s.buildings[0];
      return [h.x, h.y];
    })();
    const nearest = (kind: 'tree' | 'bush' | 'stone') =>
      s.nodes
        .filter((n) => n.kind === kind && n.amount > 0 && (kind !== 'bush' || (s.day >= D && s.day < 3 * D)))
        .sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy))[0];
    // No fallback to trees: if the stone near the house ran out, the test says so instead of hiding it.
    const stone = () => {
      const n = nearest('stone');
      expect(n, `stone left to gather on day ${s.day}`).toBeDefined();
      return n;
    };
    let worstHardship = 0;
    while (s.day < 4 * D) {
      if (s.day === 0) {
        const plot = s.plots.find((p) => !plotBuilt(s, p))!;
        const pose = plotHousePose(plot, 'house');
        expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot })).toBeNull();
        // Fields are open from the start: food for more mouths than berries can feed.
        // A free spot beside the street can be blocked once it is turned to line up with it, so ask about the turned one.
        const field = poseFor(s, 'field', { near: [hx, hy], not: (p) => placementProblem(s, 'field', resolvePose(s, 'field', p.x, p.y, p.rot)) !== null });
        expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: field.x, y: field.y, rot: field.rot })).toBeNull();
      }
      for (const b of s.buildings)
        if (b.kind === 'field' && b.done) while (s.villagers.filter((v) => v.job === 'farmer').length < 2 && !applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 }));
      if (s.settlers) applyCommand(s, { type: 'answerSettlers', accept: true });
      s.summary = undefined;
      const idle = s.villagers.filter((v) => v.age >= 15 && !v.task && v.job === 'idle');
      const unfinished = s.buildings.find((b) => !b.done);
      for (const [i, v] of idle.entries()) {
        const berries = s.day >= D && s.day < 3 * D && s.resources.food < 250 ? nearest('bush') : undefined;
        const target =
          unfinished && i === 0
            ? ({ type: 'building', id: unfinished.id } as const)
            : berries
              ? ({ type: 'node', id: berries.id } as const)
              : s.resources.wood < 160
                ? ({ type: 'node', id: nearest('tree').id } as const)
                : ({ type: 'node', id: stone().id } as const);
        applyCommand(s, { type: 'orderVillager', villagerId: v.id, target });
      }
      advanceDay(s);
      for (const f of s.families) worstHardship = Math.max(worstHardship, f.hardshipDays);
    }
    expect(s.buildings.filter((b) => b.kind === 'house' && b.done)).toHaveLength(2);
    expect(activeFamilies(s).length).toBe(2);
    expect(s.families.filter((f) => f.leftOnDay !== undefined)).toEqual([]);
    expect(worstHardship).toBeLessThan(5);
    expect(s.resources.wood).toBeGreaterThan(0);
  });
});

describe('review fixes', () => {
  it('does not take in settlers once the free house has been given away', () => {
    const s = createInitialState(1);
    emptyHouse(s);
    s.day = D;
    startSeason(s);
    s.buildings.find((b) => b.kind === 'house' && b.familyId === undefined)!.familyId = s.families[0].id; // taken meanwhile
    expect(applyCommand(s, { type: 'answerSettlers', accept: true })).toBe('The empty house has been taken');
    expect(s.settlers).toBeUndefined();
    expect(activeFamilies(s)).toHaveLength(1);
  });

  it('does not let a family that suffered alone leave the moment a second family arrives', () => {
    const s = createInitialState(1);
    s.resources.food = 0;
    runTo(s, 25);
    expect(s.families[0].hungry).toBe(true);
    expect(s.families[0].hardshipDays).toBeLessThan(balance.hardship.warnAfterDays);
  });
});
