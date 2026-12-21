import { createInitialState } from '../sim/state';
import { fullName } from '../sim/names';
import { allBadges, badgeText, houseBadges } from './nameBadge';

describe('badgeText', () => {
  it('names the villager under the pointer', () => {
    const s = createInitialState(1);
    const v = s.villagers[0];
    expect(badgeText(s, { villagerId: v.id })).toBe(fullName(s, v));
  });
  it('shows nothing for buildings, nodes, empty ground or unknown people', () => {
    const s = createInitialState(1);
    expect(badgeText(s, { buildingId: 1 })).toBeNull();
    expect(badgeText(s, { nodeId: 1 })).toBeNull();
    expect(badgeText(s, null)).toBeNull();
    expect(badgeText(s, { villagerId: 99999 })).toBeNull();
  });
  it('shows nothing for a villager who is not drawn (fog, indoors)', () => {
    const s = createInitialState(1);
    const v = s.villagers[0];
    expect(badgeText(s, { villagerId: v.id }, () => false)).toBeNull();
    expect(badgeText(s, { villagerId: v.id }, () => true)).toBe(fullName(s, v));
  });
});

describe('allBadges', () => {
  it('names every drawn villager', () => {
    const s = createInitialState(1);
    const all = allBadges(s);
    expect(all.length).toBe(s.villagers.length);
    expect(all[0]).toEqual({ id: s.villagers[0].id, text: fullName(s, s.villagers[0]) });
  });
  it('leaves out villagers who are not drawn', () => {
    const s = createInitialState(1);
    const hidden = s.villagers[0].id;
    const all = allBadges(s, (id) => id !== hidden);
    expect(all.some((b) => b.id === hidden)).toBe(false);
    expect(all.length).toBe(s.villagers.length - 1);
  });
});

describe('houseBadges', () => {
  const home = () => {
    const s = createInitialState(1);
    const house = s.buildings.find((b) => b.kind === 'house' && b.familyId !== undefined)!;
    const family = s.families.find((f) => f.id === house.familyId)!;
    return { s, house, family };
  };
  const ids = (s: ReturnType<typeof home>['s']) => houseBadges(s, () => true).map((b) => b.id);

  it('names each family house after the family', () => {
    const { s, house, family } = home();
    expect(houseBadges(s, () => true)).toContainEqual({ id: house.id, text: `${family.surname} family` });
  });
  it('leaves out a house with no family, an unfinished one and one whose family has left', () => {
    const { s, house, family } = home();
    house.done = false;
    expect(ids(s)).not.toContain(house.id);
    house.done = true;
    family.leftOnDay = s.day;
    expect(ids(s)).not.toContain(house.id);
    delete family.leftOnDay;
    delete house.familyId;
    expect(ids(s)).not.toContain(house.id);
  });
  it('leaves out other buildings and houses still under fog', () => {
    const { s, house } = home();
    expect(houseBadges(s, (x, y) => x !== house.x || y !== house.y).map((b) => b.id)).not.toContain(house.id);
    house.kind = 'woodshed' as typeof house.kind;
    expect(ids(s)).not.toContain(house.id);
  });
});
