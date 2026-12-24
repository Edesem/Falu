import balance from './balance.json';
import { applyCommand } from './commands';
import { isLent } from './events';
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
