import families from './families.json';
import { beforeAll } from 'vitest';
import { addBuilding } from './building';
import { addHouseOnNewPlot } from './testing/testPose';
import { applyCommand } from './commands';
import { answerEvent, optionProblem, triggerEvent } from './events';
import eventData from './events.json';
import { askToSettle, FESTIVALS, generateCandidate, holdFestival, setFestivalCalendar } from './festival';
import { createFullVillage, type Family, type FamilyCandidate, type GameState } from './state';

const all = Object.values(families.surnames).flat() as { surname: string; trade: string[]; fame?: boolean }[];

/** Departed families bearing every surname `which` picks. */
function takeNames(s: GameState, which: (x: (typeof all)[number]) => boolean): void {
  const borne = new Set(s.families.map((f) => f.surname));
  for (const x of all.filter((y) => which(y) && !borne.has(y.surname))) {
    s.families.push({ ...s.families[0], id: s.nextId++, surname: x.surname, leftOnDay: 0 });
  }
}

const candidate = (s: GameState, surname: string): FamilyCandidate => ({ ...generateCandidate(s)!, surname });
const surnames = (s: GameState) => s.families.map((f: Family) => f.surname);

function village(): GameState {
  const s = createFullVillage();
  addHouseOnNewPlot(s);
  return s;
}

describe('no surname left to draw (#786)', () => {
  it('draws nobody instead of throwing', () => {
    const s = village();
    takeNames(s, (x) => !x.fame);
    expect(generateCandidate(s)).toBeUndefined();
    expect(() => askToSettle(s)).not.toThrow();
    expect(s.settlers).toBeUndefined();
  });

  it('does not borrow the name of a family still waiting', () => {
    const s = village();
    s.settlers = candidate(s, 'Olaru');
    takeNames(s, (x) => !x.fame && x.surname !== 'Olaru');
    expect(generateCandidate(s)).toBeUndefined();
  });

  it('greys out the event option that would bring a family', () => {
    const s = village();
    takeNames(s, (x) => !x.fame);
    const def = eventData.events.find((e) => e.options.some((o) => o.effects.some((f) => f.kind === 'newcomer')))!;
    const index = def.options.findIndex((o) => o.effects.some((f) => f.kind === 'newcomer'));
    triggerEvent(s, def.id);
    expect(optionProblem(s, def.options[index] as never)).toBe('There is no family left to come');
    expect(answerEvent(s, index)).toBe('There is no family left to come');
  });

  describe('at the harvest festival', () => {
    beforeAll(() => setFestivalCalendar(FESTIVALS.filter((d) => d.id === 'harvest')));
    afterAll(() => setFestivalCalendar(FESTIVALS));

    it('makes no offer', () => {
      const s = village();
      addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
      s.resources.food = 500;
      s.festival.feast = 400;
      takeNames(s, () => true);
      expect(() => holdFestival(s)).not.toThrow();
      expect(s.festival.result?.held).toBe(true);
      expect(s.festival.offer).toBeUndefined();
    });
  });
});

describe('colours of waiting families (#787)', () => {
  it('a new family wears none of them', () => {
    const s = village();
    const first = generateCandidate(s)!;
    s.settlers = first;
    expect(generateCandidate(s)!.color).not.toBe(first.color);
    s.settlers = undefined;
    s.festival.offer = { candidates: [first], picks: 1 };
    expect(generateCandidate(s)!.color).not.toBe(first.color);
  });
});

describe('a waiting family from an old save whose surname is taken (#788)', () => {
  it('is not welcomed from the free house, and can still be turned away', () => {
    const s = village();
    s.settlers = candidate(s, s.families[0].surname);
    const before = s.families.length;
    expect(applyCommand(s, { type: 'answerSettlers', accept: true })).toMatch(/already/);
    expect(s.families).toHaveLength(before);
    expect(applyCommand(s, { type: 'answerSettlers', accept: false })).toBeNull();
    expect(s.settlers).toBeUndefined();
  });

  it('is not welcomed from a festival offer, while the others are', () => {
    const s = village();
    const clash = candidate(s, s.families[0].surname);
    const fine = candidate(s, 'Olaru');
    s.festival.offer = { candidates: [clash, fine], picks: 2 };
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [1, 0] })).toMatch(/already/);
    expect(surnames(s)).not.toContain('Olaru');
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [1] })).toBeNull();
    expect(surnames(s)).toContain('Olaru');
  });

  it('nor two offered families of one name', () => {
    const s = village();
    s.festival.offer = { candidates: [candidate(s, 'Olaru'), candidate(s, 'Olaru')], picks: 2 };
    expect(applyCommand(s, { type: 'chooseNewcomers', picks: [0, 1] })).toMatch(/already/);
    expect(surnames(s)).not.toContain('Olaru');
  });
});

