import balance from './balance.json';
import { applyCommand } from './commands';
import { leaveWorkOn } from './dayHours';
import { isGone, isLent, triggerEvent } from './events';
import { homeDoor } from './orders';
import { familyAtFono, fonoAttendees } from './fonoAttendance';
import { campTonight } from './positions';
import { revealWalkedDay } from './sight';
import { wearWalkedDay } from './wear';
import { DUSK_REFUSAL, GameStore } from './store';
import { friendsGift, offerHelpAsk, settleHelpers } from './helpers';
import { storageCap } from './building';
import { regionalOf } from './regional';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

const H = balance.regional.help;
const D = balance.daysPerSeason;

const village = () => {
  const s = knownNeighbours(createFullVillage());
  s.neighbours.forEach((n) => (n.personality = 'quiet'));
  return s;
};
/** A village that is asked for hands by the first neighbour. */
function asked(): GameState {
  const s = village();
  regionalOf(s).ask = { neighbour: 0, what: 'barn', until: D };
  return s;
}
const send = (s: GameState, count: number) => applyCommand(s, { type: 'sendHelpers', count });
const sentIds = (s: GameState) => regionalOf(s).help!.villagers;
const jobsOf = (s: GameState) => s.villagers.map((v) => v.job);
const run = (s: GameState, days: number) => {
  for (let i = 0; i < days; i++) {
    advanceDay(s);
    s.summary = undefined;
    s.events.pending = undefined;
  }
};

describe('asking for hands', () => {
  /** How the asks fall over many season starts. */
  function seasons(s: GameState, season: number, years = 100) {
    let asks = 0;
    for (let year = 0; year < years; year++) {
      s.day = (year * 4 + season) * D;
      delete s.regional;
      offerHelpAsk(s);
      if (regionalOf(s).ask) asks++;
    }
    return asks / years;
  }

  it('comes at the start of spring, summer and autumn, more often than not, and never in winter', () => {
    const s = village();
    for (const season of [0, 1, 2]) expect(seasons(s, season, 400)).toBeCloseTo(H.askChance, 1);
    expect(seasons(s, 3)).toBe(0);
  });

  it('needs a neighbour found', () => {
    const s = village();
    s.neighbours.forEach((n) => delete n.foundOn);
    expect(seasons(s, 0)).toBe(0);
  });

  it('is one at a time, told in the news, and lapses when the season ends at no cost', () => {
    const s = asked();
    s.day = 3;
    offerHelpAsk(s);
    expect(regionalOf(s).ask).toEqual({ neighbour: 0, what: 'barn', until: D });
    s.day = D - 1;
    const friendship = s.neighbours[0].friendship;
    run(s, 1);
    expect(regionalOf(s).ask?.until).not.toBe(D);
    expect(s.neighbours[0].friendship).toBe(friendship);
  });

  it('is told when it comes', () => {
    const s = village();
    for (let year = 0; !regionalOf(s).ask; year++) {
      s.day = year * 4 * D;
      offerHelpAsk(s);
    }
    const name = s.neighbours[regionalOf(s).ask!.neighbour].name;
    expect(s.news.join(' ')).toContain(name);
  });
});

describe('sending helpers', () => {
  it('is refused with no ask, a wrong number, nobody free or helpers already out', () => {
    expect(send(village(), 1)).not.toBeNull();
    const s = asked();
    for (const count of [0, 4, 1.5]) expect(send(s, count)).not.toBeNull();
    const nobody = asked();
    nobody.villagers.forEach((v) => (v.age = 5));
    expect(send(nobody, 1)).not.toBeNull();
    expect(send(s, 1)).toBeNull();
    regionalOf(s).ask = { neighbour: 1, what: 'mill', until: D };
    expect(send(s, 1)).not.toBeNull();
  });

  it('sends them off for four days, then gives them their jobs back and pays once', () => {
    const s = asked();
    const jobs = jobsOf(s);
    expect(send(s, 3)).toBeNull();
    const ids = sentIds(s);
    expect(ids).toHaveLength(3);
    expect(ids.every((id) => isLent(s, id))).toBe(true);
    expect(regionalOf(s).ask).toBeUndefined();
    const renown = s.renown;
    run(s, H.days - 1);
    expect(regionalOf(s).help).toBeDefined();
    run(s, 1);
    expect(regionalOf(s).help).toBeUndefined();
    expect(ids.some((id) => isLent(s, id))).toBe(false);
    expect(jobsOf(s)).toEqual(jobs);
    expect(s.neighbours[0].friendship).toBe(3 * H.days * H.perHelperDay);
    expect(s.neighbours[0].memory).toHaveLength(1);
    expect(s.renown).toBeGreaterThanOrEqual(renown + H.renown);
    expect(s.helped).toEqual([expect.objectContaining({ name: s.neighbours[0].name, culture: s.neighbours[0].culture })]);
    expect(s.log.some((l) => l.chronicle && l.text.includes(s.neighbours[0].name))).toBe(true);
    const friendship = s.neighbours[0].friendship;
    settleHelpers(s);
    expect(s.neighbours[0].friendship).toBe(friendship);
  });

  it('can be called home early, for nothing, at a cost in friendship', () => {
    const s = asked();
    s.neighbours[0].friendship = 30;
    const jobs = jobsOf(s);
    expect(applyCommand(s, { type: 'recallHelpers' })).not.toBeNull();
    send(s, 2);
    const ids = sentIds(s);
    const renown = s.renown;
    expect(applyCommand(s, { type: 'recallHelpers' })).toBeNull();
    expect(ids.some((id) => isLent(s, id))).toBe(false);
    expect(jobsOf(s)).toEqual(jobs);
    expect(s.neighbours[0].friendship).toBe(30 - H.recallPenalty);
    expect(s.renown).toBe(renown);
    expect(s.helped).toBeUndefined();
    expect(regionalOf(s).help).toBeUndefined();
    const low = asked();
    send(low, 1);
    applyCommand(low, { type: 'recallHelpers' });
    expect(low.neighbours[0].friendship).toBe(0);
  });

  it('survives a save while they are away', () => {
    const s = asked();
    send(s, 2);
    const back = deserialize(serialize(s));
    expect(back.regional).toEqual(s.regional);
    run(back, H.days);
    expect(back.neighbours[0].friendship).toBe(2 * H.days);
  });
});

describe('helpers who do not all come home', () => {
  const remove = (s: GameState, ids: number[]) => (s.villagers = s.villagers.filter((v) => !ids.includes(v.id)));

  it('are rewarded for those still in the village only', () => {
    const s = asked();
    send(s, 3);
    remove(s, sentIds(s).slice(0, 1));
    s.day = H.days;
    settleHelpers(s);
    expect(s.neighbours[0].friendship).toBe(2 * H.days * H.perHelperDay);
  });

  it('bring nothing when none of them is left', () => {
    const s = asked();
    send(s, 2);
    remove(s, sentIds(s));
    const renown = s.renown;
    const news = s.news.length;
    s.day = H.days;
    settleHelpers(s);
    expect(regionalOf(s).help).toBeUndefined();
    expect([s.neighbours[0].friendship, s.renown, s.helped, s.news.length]).toEqual([undefined, renown, undefined, news]);
  });
});

describe('errands that leave the village', () => {
  it('take the helpers out of sight, with no tent left where they stood', () => {
    const s = asked();
    for (const v of s.villagers) {
      v.stay = { x: 500, y: 500 };
      v.tent = { x: 500, y: 500 };
    }
    send(s, 1);
    const v = s.villagers.find((x) => x.id === sentIds(s)[0])!;
    expect(isGone(s, v.id)).toBe(true);
    expect([v.stay, v.tent]).toEqual([undefined, undefined]);
    expect(isGone(s, s.villagers.find((x) => x.id !== v.id)!.id)).toBe(false);
  });

  it('pitch no tent at dusk, however far off they were working', () => {
    const s = asked();
    const who = s.villagers.find((v) => v.age >= 16 && v.age < 60)!;
    const [x, y] = homeDoor(s, who);
    who.job = 'idle';
    who.task = undefined;
    who.stay = { x: x + 300, y };
    expect(campTonight(s, who)).toBeDefined();
    s.events.away.push({ villagerId: who.id, job: 'idle', until: 4, gone: true });
    expect(campTonight(s, who)).toBeUndefined();
  });

  it('are not at the spinning house while away', () => {
    const s = asked();
    send(s, 2);
    const ids = sentIds(s);
    expect(fonoAttendees(s).some((v) => ids.includes(v.id))).toBe(false);
    const family = s.villagers.find((v) => v.id === ids[0])!.familyId;
    s.villagers = s.villagers.filter((v) => v.familyId !== family || ids.includes(v.id));
    expect(familyAtFono(s, family)).toBe(false);
  });

  it('wear no path and open no ground while away', () => {
    const walked = (gone: boolean) => {
      const s = asked();
      const who = s.villagers.find((v) => v.age >= 16 && v.age < 60)!;
      s.villagers = [who];
      s.buildings = s.buildings.filter((b) => b.kind !== 'spinningHouse');
      const [x, y] = homeDoor(s, who);
      who.job = 'idle';
      who.lead = { x: x + 30, y, day: s.day, at: 0.1 };
      if (gone) s.events.away.push({ villagerId: who.id, job: 'idle', until: 4, gone: true });
      s.wear = {};
      s.explored = s.explored.map(() => 0);
      wearWalkedDay(s, 0, 1);
      revealWalkedDay(s, 0, 1);
      return Object.keys(s.wear).length + s.explored.filter(Boolean).length;
    };
    expect(walked(false)).toBeGreaterThan(0);
    expect(walked(true)).toBe(0);
  });

  it('are those to a neighbour, not the ones about the village', () => {
    for (const [event, gone] of [['kalaka', true], ['hay-before-rain', true], ['sick-child', false]] as const) {
      const s = village();
      expect(triggerEvent(s, event)).toBeNull();
      expect(applyCommand(s, { type: 'answerEvent', option: 0 })).toBeNull();
      expect(s.events.away.length).toBeGreaterThan(0);
      expect(s.events.away.every((a) => isGone(s, a.villagerId) === gone), event).toBe(true);
    }
  });
});

describe('calling helpers home in the middle of the day', () => {
  /** One grown-up to send, at work on the order or job given to them before they go. */
  function one() {
    const s = asked();
    const who = s.villagers.find((v) => v.age >= 16 && v.age < 60)!;
    for (const v of s.villagers) if (v !== who) v.age = 5;
    return { s, who };
  }

  it('starts them on their old order from their own door, at this hour', () => {
    const { s, who } = one();
    const tree = s.nodes.find((n) => n.kind === 'tree')!;
    expect(applyCommand(s, { type: 'orderVillager', villagerId: who.id, target: { type: 'node', id: tree.id } })).toBeNull();
    send(s, 1);
    s.dayClock = 0.4;
    applyCommand(s, { type: 'recallHelpers' });
    const [x, y] = homeDoor(s, who);
    expect(who.task).toMatchObject({ type: 'gather', from: { x, y } });
  });

  it('gives a returning builder the walk to the site', () => {
    const { s, who } = one();
    who.job = 'builder';
    const [x, y] = homeDoor(s, who);
    s.buildings.push({ id: 9010, kind: 'storehouse', x: x + 30, y, rot: 0, w: 1, h: 1, progress: 0, required: 100000, done: false });
    send(s, 1);
    s.dayClock = 0.4;
    applyCommand(s, { type: 'recallHelpers' });
    expect(who.job).toBe('builder');
    expect(who.lead).toMatchObject({ day: s.day, at: 0.4 });
  });

  it('waits for morning once everyone has started home', () => {
    const store = new GameStore(asked());
    expect(store.dispatch({ type: 'sendHelpers', count: 1 })).toBeNull();
    store.setDayFraction(leaveWorkOn(store.state.day) + 0.01);
    expect(store.dispatch({ type: 'recallHelpers' })).toBe(DUSK_REFUSAL);
  });
});

describe('a friend’s gift', () => {
  const hungry = () => {
    const s = village();
    s.families[0].hungry = true;
    s.resources.food = 0;
    s.neighbours[1].friendship = H.giftFrom;
    return s;
  };

  it('comes to a hungry village from a friend, once a year from each', () => {
    const s = hungry();
    friendsGift(s);
    expect(s.resources.food).toBe(H.giftFood);
    expect(s.news.join(' ')).toContain(s.neighbours[1].name);
    s.day = H.giftEveryDays - 1;
    friendsGift(s);
    expect(s.resources.food).toBe(H.giftFood);
    s.day = H.giftEveryDays;
    friendsGift(s);
    expect(s.resources.food).toBe(2 * H.giftFood);
  });

  it('needs hunger, friendship, a found village and room in the store', () => {
    const fed = hungry();
    fed.families[0].hungry = false;
    const cool = hungry();
    cool.neighbours[1].friendship = H.giftFrom - 1;
    const unknown = hungry();
    delete unknown.neighbours[1].foundOn;
    const full = hungry();
    full.resources.food = storageCap(full);
    for (const s of [fed, cool, unknown, full]) {
      const before = s.resources.food;
      friendsGift(s);
      expect(s.resources.food).toBe(before);
      expect(s.neighbours[1].lastGiftOn).toBeUndefined();
    }
    const nearly = hungry();
    nearly.resources.food = storageCap(nearly) - 5;
    friendsGift(nearly);
    expect(nearly.resources.food).toBe(storageCap(nearly));
  });
});
