import { createInitialState } from '../sim/state';
import { fullName } from '../sim/names';
import { allBadges, badgeText } from './nameBadge';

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
