import balance from './balance.json';
import { DECOR_KINDS, decorationsOf, familyHouse, updateDecor } from './decor';
import { deserialize, serialize } from './save';
import { createFullVillage, type GameState } from './state';

const D = balance.decor;

function village(): GameState {
  const s = createFullVillage();
  s.day = 20; // spring/summer, no winter fuss
  for (const f of s.families) {
    f.cold = false;
    f.hungry = false;
    f.hardshipDays = 0;
  }
  return s;
}
const house = (s: GameState) => s.buildings.find((b) => b.kind === 'house' && b.done && b.familyId !== undefined)!;
const days = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) updateDecor(s);
};

describe('houses decorated by content families', () => {
  it('start bare and gain one decoration per stretch of content days', () => {
    const s = village();
    const h = house(s);
    expect(decorationsOf(s, h)).toEqual([]);
    days(s, D.daysPerItem);
    expect(decorationsOf(s, h)).toHaveLength(1);
    days(s, D.daysPerItem);
    expect(decorationsOf(s, h)).toHaveLength(2);
  });

  it('a full house loses nothing on one bad day', () => {
    const s = village();
    const h = house(s);
    days(s, D.daysPerItem * (DECOR_KINDS.length + 4));
    s.families.find((f) => f.id === h.familyId)!.cold = true;
    updateDecor(s);
    expect(decorationsOf(s, h)).toHaveLength(DECOR_KINDS.length);
  });

  it('stop at the last decoration', () => {
    const s = village();
    days(s, D.daysPerItem * (DECOR_KINDS.length + 5));
    expect(decorationsOf(s, house(s))).toHaveLength(DECOR_KINDS.length);
  });

  it('come in the order of the family culture', () => {
    const s = village();
    const h = house(s);
    const fam = s.families.find((f) => f.id === h.familyId)!;
    days(s, D.daysPerItem * DECOR_KINDS.length);
    expect(decorationsOf(s, h)).toEqual(D.order[fam.culture as keyof typeof D.order]);
    expect([...decorationsOf(s, h)].sort()).toEqual([...DECOR_KINDS].sort());
  });

  it('fade slowly when the family is unhappy, never all at once', () => {
    const s = village();
    const h = house(s);
    days(s, D.daysPerItem * 3 + 2);
    expect(decorationsOf(s, h)).toHaveLength(3);
    const fam = s.families.find((f) => f.id === h.familyId)!;
    fam.cold = true;
    updateDecor(s);
    expect(decorationsOf(s, h)).toHaveLength(3); // one bad day takes nothing
    const lost: number[] = [];
    for (let i = 0; i < D.daysPerItem * 6; i++) {
      updateDecor(s);
      lost.push(decorationsOf(s, h).length);
    }
    for (let i = 1; i < lost.length; i++) expect(lost[i - 1] - lost[i]).toBeLessThanOrEqual(1);
    expect(lost[lost.length - 1]).toBe(0);
    expect(lost.findIndex((n) => n === 0)).toBeGreaterThan(D.daysPerItem * 3); // the house empties slower than it filled
  });

  it('are left alone on a house with nobody home', () => {
    const s = village();
    const h = house(s);
    days(s, D.daysPerItem * 2);
    h.familyId = undefined;
    days(s, D.daysPerItem * 4);
    expect(decorationsOf(s, h)).toHaveLength(2);
    expect(h.prideCulture).toBeDefined(); // the house keeps its look, so the view can draw it
  });

  it('are not inherited: a new family starts the house bare, in its own culture', () => {
    const s = village();
    const h = house(s);
    days(s, D.daysPerItem * 3);
    const other = s.families.find((f) => f.id !== h.familyId && f.leftOnDay === undefined);
    if (!other) throw new Error('needs a second family');
    for (const b of s.buildings) if (b.familyId === other.id) b.familyId = undefined;
    h.familyId = other.id;
    updateDecor(s);
    expect(decorationsOf(s, h)).toEqual([]);
    expect(h.prideCulture).toBe(other.culture);
  });

  it('are found by family through the family house', () => {
    const s = village();
    const h = house(s);
    expect(familyHouse(s, h.familyId!)).toBe(h);
  });

  it('survive a save, and an old save without any loads bare', () => {
    const s = village();
    days(s, D.daysPerItem * 2);
    const back = deserialize(serialize(s));
    expect(decorationsOf(back, back.buildings.find((b) => b.id === house(s).id)!)).toHaveLength(2);
    const old = JSON.parse(serialize(s));
    for (const b of old.state.buildings) delete b.pride;
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.buildings.every((b) => decorationsOf(loaded, b).length === 0)).toBe(true);
  });

  it('remembers the regional style its Hungarian family brought, for when they are gone', () => {
    const s = createFullVillage(1, 'x');
    const h = house(s);
    const f = s.families.find((x) => x.id === h.familyId)!;
    f.culture = 'hungarian';
    f.style = 'szekely';
    days(s, 1);
    expect(h.prideStyle).toBe('szekely');
    f.culture = 'saxon';
    delete f.style;
    days(s, 1);
    expect(h.prideStyle).toBeUndefined();
  });
});
