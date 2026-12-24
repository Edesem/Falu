import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { applyCommand } from './commands';
import { askToSettle } from './festival';
import { eventById, optionProblem, triggerEvent } from './events';
import { openMarket } from './market';
import { hireableTrades, hireProblem } from './purchases';
import { courtNewcomers, hireFirst, hiredAway, rival } from './rivals';
import { deserialize, serialize } from './save';
import { createFullVillage, type Competition, type FamilyCandidate, type GameState } from './state';
import { takenSurnames } from './surnames';
import { knownNeighbours } from './testing/knownNeighbours';

const R = balance.regional.rivals;

function village(competition: Competition = 'ambitious', year = 2): GameState {
  const s = knownNeighbours(createFullVillage());
  s.settings.competition = competition;
  s.day = (year - 1) * YEAR_DAYS + 2;
  Object.assign(s.neighbours[0], { size: 'large' });
  Object.assign(s.neighbours[1], { size: 'small' });
  Object.assign(s.neighbours[2], { size: 'small' });
  const house = s.buildings.find((b) => b.kind === 'house')!;
  if (!s.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined)) s.buildings.push({ ...house, id: s.nextId++, familyId: undefined });
  return s;
}
const family = (surname: string): FamilyCandidate => ({ surname, culture: 'romanian', trade: ['farmer'], tradeSkill: 0.1, color: '#000', members: [{ name: 'Ana', age: 30 }] });
/** A surname the rival does (or does not) also invite. */
function surname(invited: boolean): string {
  for (let i = 0; ; i++) {
    const s = village();
    s.settlers = family(`N${i}`);
    courtNewcomers(s);
    if (Boolean(s.regional?.courted) === invited) return `N${i}`;
  }
}
const courted = () => {
  const s = village();
  s.settlers = family(surname(true));
  courtNewcomers(s);
  return s;
};

describe('the rival', () => {
  it('is the strongest known neighbour, in Ambitious from year 2 only', () => {
    expect(rival(village())).toBe(0);
    expect(rival(village('friendly'))).toBeUndefined();
    expect(rival(village('off'))).toBeUndefined();
    expect(rival(village('ambitious', 1))).toBeUndefined();
    const alone = village();
    alone.neighbours.forEach((n) => delete n.foundOn);
    expect(rival(alone)).toBeUndefined();
  });

  it('does not compete with a sworn friend', () => {
    const s = village();
    s.neighbours[0].friendship = R.friendFrom;
    expect(rival(s)).toBeUndefined();
  });
});

describe('courting newcomers', () => {
  it('gives a deadline for about half of them, once each', () => {
    const s = courted();
    expect(s.regional!.courted).toEqual({ surname: s.settlers!.surname, neighbour: 0, until: s.day + R.days });
    s.day += 1;
    courtNewcomers(s);
    expect(s.regional!.courted!.until).toBe(s.day - 1 + R.days);
    let invited = 0;
    for (let i = 0; i < 200; i++) {
      const t = village();
      t.settlers = family(`M${i}`);
      courtNewcomers(t);
      if (t.regional?.courted) invited++;
    }
    expect(invited / 200).toBeGreaterThan(R.courtChance - 0.15);
    expect(invited / 200).toBeLessThan(R.courtChance + 0.15);
  });

  it('can be answered in time', () => {
    const s = courted();
    s.day += R.days - 1;
    courtNewcomers(s);
    const families = s.families.length;
    expect(applyCommand(s, { type: 'answerSettlers', accept: true })).toBeNull();
    courtNewcomers(s);
    expect(s.families.length).toBe(families + 1);
    expect(s.regional!.courted).toBeUndefined();
    expect(s.regional!.quietUntil).toBeUndefined();
  });

  it('loses the family after that, and nobody else asks for a while', () => {
    const s = courted();
    const name = s.settlers!.surname;
    s.day += R.days;
    courtNewcomers(s);
    expect(s.settlers).toBeUndefined();
    expect(takenSurnames(s).has(name)).toBe(false);
    expect(s.log.at(-1)!.text).toContain(name);
    askToSettle(s);
    expect(s.settlers).toBeUndefined();
    s.day += R.quietDays;
    askToSettle(s);
    expect(s.settlers).toBeDefined();
  });

  it('starts a new deadline for a surname drawn again', () => {
    const s = courted();
    const name = s.settlers!.surname;
    s.day += R.days - 1;
    applyCommand(s, { type: 'answerSettlers', accept: false });
    expect(s.regional!.courted).toBeUndefined();
    s.settlers = family(name);
    courtNewcomers(s);
    expect(s.regional!.courted!.until).toBe(s.day + R.days);
  });

  it('is withdrawn by a neighbour who has become a sworn friend', () => {
    const s = courted();
    s.neighbours[0].friendship = R.friendFrom;
    s.day += R.days;
    courtNewcomers(s);
    expect(s.settlers).toBeDefined();
    expect(s.regional!.courted).toBeUndefined();
  });

  it('brings no family by an event either while it is quiet', () => {
    const s = village();
    s.regional = { quietUntil: s.day + 2 };
    const option = { label: 'x', effects: [{ kind: 'newcomer' as const }] };
    expect(optionProblem(s, option as never)).toMatch(/so soon/);
  });

  it('invites a family an event brings, the moment it asks', () => {
    let tries = 0;
    for (;;) {
      const s = village();
      s.rngSeed += tries++;
      expect(triggerEvent(s, 'wandering-craftsman')).toBeNull();
      const option = eventById('wandering-craftsman')!.options.findIndex((o) => o.effects.some((e) => e.kind === 'newcomer'));
      s.resources = { ...s.resources, food: 500, wood: 500, stone: 500, coins: 500 };
      expect(applyCommand(s, { type: 'answerEvent', option: option as 0 | 1 })).toBeNull();
      const t = structuredClone(s);
      t.regional = {};
      courtNewcomers(t);
      if (!t.regional.courted) continue; // this family is not invited: try another
      expect(s.regional?.courted?.surname).toBe(s.settlers!.surname);
      return;
    }
  });

  it('is called off when Ambitious is left, and survives a save', () => {
    const s = courted();
    expect(deserialize(serialize(s)).regional).toEqual(s.regional);
    s.regional!.quietUntil = s.day + 3;
    applyCommand(s, { type: 'setCompetition', competition: 'friendly' });
    expect(s.regional!.courted).toBeUndefined();
    expect(s.regional!.quietUntil).toBeUndefined();
  });
});

describe('hiring', () => {
  /** A market day on which the rival has, or has not, got there first. */
  function market(taken: boolean): GameState {
    const s = village();
    s.progression.taken.push('bakery', 'dairy', 'embroidery', 'carving');
    s.resources.coins = 1000;
    for (;;) {
      openMarket(s);
      hireFirst(s);
      if (Boolean(hireableTrades(s).find((t) => hiredAway(s, t) !== undefined)) === taken) return s;
      s.day += 1;
    }
  }

  it('sometimes finds one craftsperson already taken, the same all day', () => {
    const s = market(true);
    const gone = hireableTrades(s).filter((t) => hiredAway(s, t) !== undefined);
    expect(gone).toHaveLength(1);
    expect(hiredAway(s, gone[0])).toBe(0);
    expect(hireProblem(s, gone[0])).toContain(s.neighbours[0].name.replace(/^The /, ''));
    s.resources.coins = 0;
    expect(hiredAway(s, gone[0])).toBe(0);
    for (const t of hireableTrades(s).filter((t) => t !== gone[0])) expect(hiredAway(s, t)).toBeUndefined();
  });

  it('keeps the same one taken when a craft is learned mid-market', () => {
    const s = village();
    s.progression.taken.push('bakery');
    for (;;) {
      openMarket(s);
      hireFirst(s);
      if (hiredAway(s, 'baker') === 0) break;
      s.day += 1;
    }
    s.progression.taken.push('dairy', 'embroidery', 'carving');
    expect(hireableTrades(s).filter((t) => hiredAway(s, t) !== undefined)).toEqual(['baker']);
  });

  it('is untouched outside Ambitious', () => {
    const s = market(true);
    s.settings.competition = 'friendly';
    expect(hireableTrades(s).filter((t) => hiredAway(s, t) !== undefined)).toEqual([]);
  });
});
