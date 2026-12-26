import { ringRiver } from './testing/ringRiver';
import balance from './balance.json';
import { applyCommand } from './commands';
import { emptyExplored, isExplored, reveal } from './fog';
import { answerEvent, eventById, optionProblem, type EventEffect } from './events';
import { PASSING_PLACES, PLACES, arriveAtPlaces, bearing, dailyPlaces, giveRumours, isKnown, noticePlaces, openPlaces, passingFor, placeDef } from './places';
import { villageCentre } from './orders';
import { blockedAt } from './pathfinding';
import { deserialize, serialize } from './save';
import { addBuilding } from './building';
import { createInitialState, type GameState, type Place } from './state';
import { GameStore } from './store';
import { advanceDay } from './tick';
import { calendarOf } from './calendar';
import { generateCandidate } from './festival';

const SEEDS = [1, 3, 6, 22];
const fresh = (seed = 3): GameState => createInitialState(seed);
const home = (s: GameState) => s.buildings.find((b) => b.kind === 'house')!;
const flat = (es: EventEffect[]): EventEffect[] => es.flatMap((e) => (e.kind === 'chance' ? [e, ...flat(e.win.effects), ...flat(e.lose.effects)] : [e]));

/** Opens the card of the place with this id, as if the first villager had just got there. */
function openCard(s: GameState, kind: string) {
  const p = s.places[0];
  p.kind = kind;
  p.seenOn = s.day;
  s.events.pending = { id: kind, day: s.day, placeId: p.id, villagerId: s.villagers[0].id };
  return p;
}

describe('the hidden places of a new game', () => {
  it.each(SEEDS)('scatters them over the fog, apart from each other, on ground one can stand on (seed %i)', (seed) => {
    const s = fresh(seed);
    expect(s.places.length).toBeGreaterThanOrEqual(8);
    expect(new Set(s.places.map((p) => p.kind)).size).toBe(s.places.length);
    for (const p of s.places) {
      expect(isExplored(s, p.x, p.y)).toBe(false);
      expect(blockedAt(s, p.x, p.y)).toBe(false);
      for (const q of s.places) if (q !== p) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(balance.places.spacing);
    }
  });

  it('comes from the seed', () => {
    expect(fresh(3).places).toEqual(fresh(3).places);
    expect(fresh(3).places.map((p) => [p.x, p.y])).not.toEqual(fresh(6).places.map((p) => [p.x, p.y]));
  });

  it('starts with two rumours, about places a villager can walk to', () => {
    for (const seed of SEEDS) {
      const s = fresh(seed);
      const open = openPlaces(s);
      expect(open).toHaveLength(2);
      for (const p of open) expect(applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: p.id } })).toBeNull();
    }
  });
});

describe('the place cards', () => {
  const all = [...PLACES, ...PASSING_PLACES];
  it('have two options, one of them always open, and a result to tell for each', () => {
    const s = fresh();
    for (const d of all) {
      expect(d.options).toHaveLength(2);
      expect(d.options.some((o) => !o.cost && !o.needs)).toBe(true);
      for (const o of d.options) {
        expect(o.effects.length).toBeGreaterThan(0);
        expect(o.result || o.effects.some((e) => e.kind === 'chance')).toBeTruthy();
      }
      expect(eventById(d.id)).toBe(d);
      expect(d.options.some((o) => optionProblem(s, o) === null)).toBe(true);
    }
    expect(new Set(all.map((d) => d.id)).size).toBe(all.length);
  });

  it('tell the numbers they give', () => {
    for (const d of all)
      for (const o of d.options) {
        const told = [{ text: o.result ?? '', effects: o.effects }, ...o.effects.flatMap((e) => (e.kind === 'chance' ? [e.win, e.lose] : []))];
        for (const t of told)
          for (const e of t.effects) if (e.kind === 'resource' || e.kind === 'renown') expect(t.text).toContain(`+${e.amount} ${e.kind === 'renown' ? 'Renown' : e.resource}`);
      }
  });

  it('never take anything away', () => {
    for (const e of all.flatMap((d) => d.options.flatMap((o) => flat(o.effects)))) if (e.kind === 'resource') expect(e.amount).toBeGreaterThan(0);
  });
});

describe('finding a place', () => {
  it('is told once, when a villager first sees it', () => {
    const s = fresh();
    s.news = [];
    const p = s.places.find((q) => !isKnown(q))!;
    expect(noticePlaces(s)).toBe(false);
    reveal(s, p.x, p.y, 5);
    expect(noticePlaces(s)).toBe(true);
    expect(p.seenOn).toBe(s.day);
    expect(s.news.join()).toContain(placeDef(p.kind)!.name.toLowerCase());
    expect(s.log.at(-1)!.chronicle).toBe(true);
    expect(noticePlaces(s)).toBe(false);
  });

  it('refuses to send anyone to a place nobody has heard of', () => {
    const s = fresh();
    const p = s.places.find((q) => !isKnown(q))!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: p.id } })).toMatch(/heard/);
  });
});

describe('visiting a place', () => {
  it('opens its card when the villager gets there, not before, and pauses without losing the day', () => {
    const store = new GameStore(fresh());
    const s = store.state;
    const p = openPlaces(s)[0];
    const v = s.villagers[2];
    store.setSpeed('normal');
    store.elapse(5000);
    expect(store.dispatch({ type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id, dayFraction: store.dayFraction } })).toBeNull();
    store.elapse(1000);
    expect(s.events.pending).toBeUndefined();
    let ms = 6000;
    while (!s.events.pending && ms < 400_000) {
      store.elapse(500);
      ms += 500;
    }
    expect(s.events.pending).toMatchObject({ id: p.kind, placeId: p.id, villagerId: v.id });
    expect(p.seenOn).toBe(0);
    expect(store.speed).toBe('paused');
    const at = store.dayFraction;
    expect(at).toBeGreaterThan(0);
    store.elapse(1000);
    expect(store.dayFraction).toBe(at);
    expect(v.task).toBeUndefined();
    expect(store.dispatch({ type: 'answerEvent', option: 0 })).toBeNull();
    expect(p.visitedOn).toBe(0);
    expect(openPlaces(s)).not.toContain(p);
  });

  it('puts the villager back on the job they left', () => {
    const s = fresh();
    addBuilding(s, 'clayPit', { x: 1, y: 1, rot: 0 }, { done: true });
    const v = s.villagers[0];
    v.job = 'clayDigger';
    const p = openPlaces(s)[0];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id } })).toBeNull();
    expect(v.job).toBe('idle');
    expect(arriveAtPlaces(s, 1)).toBe(true);
    expect(v.job).toBe('clayDigger');
  });

  it('waits its turn while another card is open', () => {
    const s = fresh();
    const v = s.villagers[0];
    applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: openPlaces(s)[0].id } });
    s.events.pending = { id: 'lost-goose', day: 0 };
    expect(arriveAtPlaces(s, 1)).toBe(false);
    expect(s.events.pending.id).toBe('lost-goose');
    expect(v.task).toBeDefined();
  });

  it('is only done once: anyone else on the way turns back', () => {
    const s = fresh();
    const p = openPlaces(s)[0];
    for (const v of s.villagers) applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id } });
    arriveAtPlaces(s, 1);
    expect(answerEvent(s, 1)).toBeNull();
    expect(s.villagers.every((v) => !v.task)).toBe(true);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: p.id } })).toMatch(/already/);
  });

  it('is not used up by a card that was never answered', () => {
    const s = fresh();
    const p = openPlaces(s)[0];
    applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: p.id } });
    arriveAtPlaces(s, 1);
    s.events.pending = undefined; // what a dev time skip does
    expect(p.visitedOn).toBeUndefined();
    expect(applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: p.id } })).toBeNull();
  });

  it('happens on a day nobody watches too', () => {
    const s = fresh();
    applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: openPlaces(s)[0].id } });
    advanceDay(s);
    expect(s.events.pending?.placeId).toBeDefined();
  });
});

describe('a walk that ends overnight', () => {
  it('waits until market day or a season summary is dealt with before its card opens', () => {
    for (const day of [balance.market.daysOfSeason[0], balance.daysPerSeason]) {
      const store = new GameStore(fresh());
      const s = store.state;
      s.neighbours[0].foundOn = 0; // so that there is a market day
      s.day = day;
      while (calendarOf(s.day + 1).dayOfSeason !== (day === balance.daysPerSeason ? 1 : balance.market.daysOfSeason[0])) s.day++;
      if (day !== balance.daysPerSeason) s.families.push({ ...s.families[0], id: 99 }, { ...s.families[0], id: 98 });
      const p = openPlaces(s)[0];
      const v = s.villagers[0];
      applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id } });
      advanceDay(s);
      expect(Boolean(s.summary) || s.market?.day === s.day).toBe(true);
      expect(s.events.pending).toBeUndefined();
      s.summary = undefined;
      store.setSpeed('normal');
      store.elapse(100);
      expect(s.events.pending).toMatchObject({ placeId: p.id, villagerId: v.id });
    }
  });
});

describe('what a place gives', () => {
  it('tells the result', () => {
    const s = fresh();
    openCard(s, 'charcoal-camp');
    const wood = s.resources.wood;
    s.news = [];
    answerEvent(s, 0);
    expect(s.resources.wood).toBe(wood + 80);
    expect(s.news[0]).toContain('+80 wood');
  });

  it('teaches the villager who went', () => {
    const s = fresh();
    openCard(s, 'charcoal-camp');
    const before = s.villagers[0].skills.woodcutter ?? 0;
    answerEvent(s, 1);
    expect(s.villagers[0].skills.woodcutter).toBeCloseTo(Math.min(balance.work.maxSkill, before + 0.2));
  });

  it('opens the land around a lookout', () => {
    const s = fresh();
    const p = openCard(s, 'lookout-rock');
    const before = s.explored.reduce((t, c) => t + c, 0);
    answerEvent(s, 0);
    expect(isExplored(s, p.x, p.y)).toBe(true);
    expect(s.explored.reduce((t, c) => t + c, 0)).toBeGreaterThan(before + 20);
  });

  it('brings sheep and bushes to the village, on free ground', () => {
    const s = fresh();
    for (const [kind, option, node, count] of [['shepherd-hut', 0, 'sheep', 3], ['old-orchard', 1, 'bush', 3]] as const) {
      openCard(s, kind);
      const had = new Set(s.nodes.map((n) => n.id));
      answerEvent(s, option);
      const added = s.nodes.filter((n) => !had.has(n.id));
      expect(added).toHaveLength(count);
      for (const n of added) {
        expect(n.kind).toBe(node);
        expect(n.amount).toBeGreaterThan(0);
        expect(isExplored(s, n.x, n.y)).toBe(true);
        expect(Math.hypot(n.x - home(s).x, n.y - home(s).y)).toBeLessThan(balance.places.homeReach[1] + 0.01);
      }
      expect(new Set(s.nodes.map((n) => n.id)).size).toBe(s.nodes.length);
    }
  });

  it('may go well or badly, the same way each time from the same save', () => {
    const outcomes = new Set<string>();
    for (let day = 0; day < 20; day++) {
      const run = () => {
        const s = fresh();
        s.day = day;
        openCard(s, 'old-cellar');
        s.news = [];
        answerEvent(s, 0);
        return s.news[0];
      };
      expect(run()).toBe(run());
      outcomes.add(run());
    }
    expect(outcomes.size).toBe(2);
  });

  it('only asks a family to settle when a house stands empty', () => {
    const s = fresh();
    openCard(s, 'travellers-fire');
    expect(answerEvent(s, 0)).toMatch(/empty house/);
    expect(s.events.pending).toBeDefined();
    addBuilding(s, 'house', { x: home(s).x + 3, y: home(s).y, rot: 0 }, { done: true });
    s.settlers = generateCandidate(s)!;
    expect(answerEvent(s, 0)).toMatch(/already asking/);
    s.settlers = undefined;
    expect(answerEvent(s, 0)).toBeNull();
    expect(s.settlers).toBeDefined();
  });

  it('only promises a rumour while there is a place nobody has heard of', () => {
    const s = fresh();
    openCard(s, 'lookout-rock');
    for (const p of s.places) p.rumouredOn ??= 0;
    expect(answerEvent(s, 1)).toMatch(/nothing new/i);
    expect(s.events.pending).toBeDefined();
    const all = [...PLACES, ...PASSING_PLACES].flatMap((d) => d.options);
    for (const o of all) if (o.effects.some((e) => e.kind === 'rumours')) expect(o.needs).toBe('unheardPlace');
  });
});

describe('rumours', () => {
  it('are made up to two again in the morning, once one has been followed', () => {
    const s = fresh();
    const [first, second] = openPlaces(s);
    s.day = 1;
    dailyPlaces(s);
    expect(openPlaces(s)).toEqual([first, second]);
    first.visitedOn = 1;
    s.day = 2;
    s.news = [];
    dailyPlaces(s);
    const open = openPlaces(s);
    expect(open).toHaveLength(2);
    expect(open).toContain(second);
    expect(s.news).toHaveLength(1);
    expect(s.news[0]).toContain(placeDef(open.find((p) => p !== second)!.kind)!.rumour);
  });

  it('lead to the nearest place not yet known, and stop when all in reach are', () => {
    const s = fresh();
    const [hx, hy] = villageCentre(s);
    const d = (p: Place) => Math.hypot(p.x - hx, p.y - hy);
    const next = structuredClone(s);
    const old = openPlaces(next).map((p) => p.id);
    expect(giveRumours(next, 1)).toBe(1);
    const first = openPlaces(next).find((p) => !old.includes(p.id))!;
    const given = giveRumours(s, 99);
    expect(given).toBeGreaterThanOrEqual(s.places.length - 4);
    const others = openPlaces(s).filter((p) => !old.includes(p.id));
    expect(d(first)).toBe(Math.min(...others.map(d)));
    expect(giveRumours(s, 1)).toBe(0);
  });

  it('do not look again for a way to a cut-off place until a path is drawn', () => {
    const s = fresh();
    const far = s.places.find((p) => !isKnown(p))!;
    ringRiver(s, far.x, far.y);
    giveRumours(s, 99);
    const cut = s.places.filter((p) => !isKnown(p));
    expect(cut.length).toBeGreaterThan(0);
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) expect(giveRumours(s, 1)).toBe(0);
    const looked = cut.map((p) => p.cutOff);
    expect(looked.every((c) => c !== undefined)).toBe(true);
    expect(performance.now() - t0).toBeLessThan(500); // one search for a way that is not there takes longer than this
    s.map.paths[s.map.paths.length - 1] = { ...s.map.paths[0], id: 999 }; // one taken away, one drawn: as many as before
    giveRumours(s, 1);
    expect(cut.every((p, i) => isKnown(p) || p.cutOff !== looked[i])).toBe(true);
  });

  it('look again at a cut-off place when one bridge has gone and another stands: as many as before', () => {
    const s = fresh();
    const far = s.places.find((p) => !isKnown(p))!;
    ringRiver(s, far.x, far.y);
    const deck = { ownerId: 501, x: 1, y: 1, rot: 0, w: 1, h: 1 };
    s.map.bridges = [deck];
    giveRumours(s, 99);
    const cut = s.places.filter((p) => !isKnown(p));
    expect(cut.length).toBeGreaterThan(0);
    const looked = cut.map((p) => p.cutOff);
    s.map.bridges = [{ ...deck, ownerId: 502 }];
    giveRumours(s, 1);
    expect(cut.every((p, i) => isKnown(p) || p.cutOff !== looked[i])).toBe(true);
  });

  it('look again at a cut-off place when a new season starts, in case the forest was cleared', () => {
    const s = fresh();
    const known = openPlaces(s).map((p) => p.id);
    const probe = structuredClone(s);
    giveRumours(probe, 1);
    const nearest = openPlaces(probe).find((p) => !known.includes(p.id))!.id;
    const place = () => s.places.find((p) => p.id === nearest)!;
    place().cutOff = s.map.paths.at(-1)?.id ?? 0; // walled in when last looked at; nothing stands in the way now
    openPlaces(s)[0].visitedOn = 1;

    s.day = balance.daysPerSeason - 1;
    dailyPlaces(s);
    expect(isKnown(place())).toBe(false);

    openPlaces(s).find((p) => p.leavesOn === undefined && p.visitedOn === undefined)!.visitedOn = s.day;
    s.day = balance.daysPerSeason;
    dailyPlaces(s);
    expect(isKnown(place())).toBe(true);
  });

  it('say which way to go', () => {
    expect(bearing([10, 10], [10, 0])).toBe('north');
    expect(bearing([10, 10], [20, 20])).toBe('south-east');
    expect(bearing([10, 10], [0, 10])).toBe('west');
  });
});

describe('passing places', () => {
  it('turn up at the start of a season and are gone when it ends', () => {
    const s = fresh();
    const D = balance.daysPerSeason;
    s.day = D;
    dailyPlaces(s);
    const passing = s.places.filter((p) => p.leavesOn !== undefined);
    expect(passing).toHaveLength(1);
    expect(isKnown(passing[0])).toBe(true);
    expect(passingFor(s.day).map((d) => d.id)).toContain(passing[0].kind);
    applyCommand(s, { type: 'orderVillager', villagerId: s.villagers[0].id, target: { type: 'place', id: passing[0].id } });
    s.day = 2 * D;
    dailyPlaces(s);
    expect(s.places).toContain(passing[0]); // somebody is on the way
    s.villagers[0].task = undefined;
    s.events.pending = { id: passing[0].kind, day: s.day, placeId: passing[0].id };
    s.day++;
    dailyPlaces(s);
    expect(s.places).toContain(passing[0]); // its card is open
    s.events.pending = undefined;
    s.day++;
    dailyPlaces(s);
    expect(s.places).not.toContain(passing[0]);
    expect(s.places.filter((p) => p.leavesOn !== undefined)).toHaveLength(1);
  });

  it('turn up only where somebody can walk to', () => {
    for (const seed of [19, 29]) { // dense woods: without a look for a way, these two had one out of reach
      const s = fresh(seed);
      for (let q = 1; q <= 3; q++) {
        s.day = q * balance.daysPerSeason;
        dailyPlaces(s);
        const p = s.places.find((x) => x.leavesOn !== undefined && x.rumouredOn === s.day);
        if (!p) continue;
        const v = s.villagers[0];
        expect([seed, q, applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'place', id: p.id } })]).toEqual([seed, q, null]);
        v.task = undefined;
      }
    }
  });

  it('each season has some to draw from', () => {
    for (let q = 0; q < 4; q++) expect(passingFor(q * balance.daysPerSeason).length).toBeGreaterThan(0);
  });
});

describe('saves', () => {
  it('keep the places', () => {
    const s = fresh();
    expect(deserialize(serialize(s)).places).toEqual(s.places);
  });

  it('from before the places get their own, only where nobody has looked', () => {
    const s = fresh();
    const old = JSON.parse(serialize(s));
    delete old.state.places;
    delete old.state.news;
    const back = deserialize(JSON.stringify(old));
    expect(back.places.length).toBeGreaterThanOrEqual(8);
    expect(openPlaces(back)).toHaveLength(2);
    expect(back.news).toEqual([]);

    old.state.explored = emptyExplored(s.map).fill(1);
    expect(deserialize(JSON.stringify(old)).places).toEqual([]);
  });
});

describe('building', () => {
  it('leaves a place standing free', () => {
    const s = fresh();
    const p = openPlaces(s)[0];
    reveal(s, p.x, p.y, 8);
    s.resources.wood = 500;
    s.progression.taken.push('field');
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'field', x: p.x, y: p.y, rot: 0 })).toMatch(new RegExp(`${placeDef(p.kind)!.name.toLowerCase()} is in the way`));
  });
});
