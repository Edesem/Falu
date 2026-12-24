import balance from './balance.json';
import { applyBuilderWork, addBuilding } from './building';
import { creditLine } from './credit';
import { finishSite, stepWork } from './orders';
import { applyCommand } from './commands';
import { deserialize, serialize } from './save';
import type { Building } from './map';
import type { GameState, Villager } from './state';
import { createOpenFullVillage } from './testing/openMap';
import { advanceDay } from './tick';

function village() {
  const s = createOpenFullVillage(1, 'T');
  s.nodes = []; // open meadow: no tree or stone in the way
  s.day = 30; // Year 1, autumn
  return s;
}

/** One builder of each of the first two families. */
function twoHands(s: GameState): [Villager, Villager] {
  const [a, b] = s.families.map((f) => s.villagers.find((v) => v.familyId === f.id && v.age >= 16)!);
  return [a, b];
}

const site = (s: GameState, kind: Building['kind'] = 'storehouse') => addBuilding(s, kind, { x: 12, y: 26, rot: 0 });
const chronicle = (s: GameState) => s.log.filter((e) => e.chronicle && e.text.includes('built by')).map((e) => e.text);
const surname = (s: GameState, v: Villager) => s.families.find((f) => f.id === v.familyId)!.surname;

describe('builders’ credit', () => {
  it('goes to the family that did most of the work, with the day it was finished', () => {
    const s = village();
    const [a, b] = twoHands(s);
    const barn = site(s);
    applyBuilderWork(s, barn.required * 0.2, [a]);
    applyBuilderWork(s, barn.required, [b]);
    expect(barn.done).toBe(true);
    expect(barn.built).toEqual({ day: 30, familyId: b.familyId });
    expect(barn.crew).toBeUndefined();
    expect(creditLine(s, barn)).toBe(`Built by the ${surname(s, b)} family, Year 1`);
    expect(chronicle(s)).toEqual([`Storehouse built by the ${surname(s, b)} family.`]);
  });

  it('shares each stretch of work between everyone on the site', () => {
    const s = village();
    const [a, b] = twoHands(s);
    const barn = site(s);
    applyBuilderWork(s, barn.required * 0.6, [a, b]);
    applyBuilderWork(s, barn.required, [b]);
    expect(barn.built?.familyId).toBe(b.familyId);
  });

  it('counts a quicker builder’s work for more than a slower one’s', () => {
    const s = village();
    const [a, b] = twoHands(s);
    a.job = b.job = 'builder';
    b.skills.builder = 1; // twice the hands of a beginner, at least
    a.skills.builder = 0;
    const barn = site(s);
    applyBuilderWork(s, barn.required, [a, b]);
    expect(barn.built?.familyId).toBe(b.familyId);
  });

  it('names no family when most of the work went unrecorded, as on a site from an older save', () => {
    const s = village();
    const [a] = twoHands(s);
    const barn = site(s);
    barn.progress = barn.required * 0.95;
    applyBuilderWork(s, barn.required, [a]);
    expect(barn.built).toEqual({ day: 30 });
    expect(chronicle(s)).toEqual([]);
  });

  it('follows the builders’ spare work on to the next site, so a small one still has its maker', () => {
    const s = village();
    const [a] = twoHands(s);
    const barn = site(s);
    const next = addBuilding(s, 'bench', { x: 18, y: 26, rot: 0 });
    applyBuilderWork(s, barn.required + next.required, [a]);
    expect(next.done).toBe(true);
    expect(next.built?.familyId).toBe(a.familyId);
  });

  it('is earned by a villager sent to the site by order', () => {
    const s = village();
    for (const v of s.villagers) v.job = 'idle'; // no other builders
    const [a] = twoHands(s);
    const barn = site(s);
    expect(applyCommand(s, { type: 'orderVillager', villagerId: a.id, target: { type: 'building', id: barn.id, dayFraction: 0 } })).toBeNull();
    for (let i = 0; i < 20 && !barn.done; i++) advanceDay(s);
    expect(barn.built?.familyId).toBe(a.familyId);
  });

  it('is earned by the village’s builders as they work through the day', () => {
    const s = village();
    for (const v of s.villagers) v.job = 'idle';
    const [a] = twoHands(s);
    a.job = 'builder';
    const barn = site(s);
    for (let i = 0; i < 40 && !barn.done; i++) {
      stepWork(s, 0.6);
      advanceDay(s);
    }
    expect(barn.built?.familyId).toBe(a.familyId);
  });

  it('keeps only the date when nobody worked on it', () => {
    const s = village();
    const barn = site(s);
    finishSite(s, barn.id, () => [0, 0]);
    expect(barn.built).toEqual({ day: 30 });
    expect(creditLine(s, barn)).toBe('Built in Year 1');
    expect(chronicle(s)).toEqual([]);
  });

  it('has nothing to say of what the village started with', () => {
    const s = village();
    expect(creditLine(s, s.buildings[0])).toBeNull();
  });

  it('leaves small decorations out of the chronicle, though their card says who made them', () => {
    const s = village();
    const [a] = twoHands(s);
    const bench = site(s, 'bench');
    applyBuilderWork(s, bench.required, [a]);
    expect(bench.built?.familyId).toBe(a.familyId);
    expect(chronicle(s)).toEqual([]);
  });

  it('is kept by a save, finished or half built', () => {
    const s = village();
    const [a] = twoHands(s);
    const barn = site(s);
    applyBuilderWork(s, barn.required / 2, [a]);
    const half = deserialize(serialize(s));
    applyBuilderWork(half, barn.required, []);
    expect(half.buildings.find((b) => b.id === barn.id)!.built?.familyId).toBe(a.familyId);
  });
});

describe('the on-record share', () => {
  const before = balance.credit.onRecord;
  afterEach(() => {
    balance.credit.onRecord = before;
  });

  it('is read from balance.json', () => {
    balance.credit.onRecord = 0.9;
    const s = village();
    const [a] = twoHands(s);
    const barn = site(s);
    barn.progress = barn.required * 0.2; // that much was built with no record
    applyBuilderWork(s, barn.required, [a]);
    expect(barn.built).toEqual({ day: 30 });
  });
});
