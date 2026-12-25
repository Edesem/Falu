import { applyCommand } from './commands';
import { addBuilding, applyBuilderWork } from './building';
import { HOUSE_UPGRADES, upgradeCost, upgradeProblem } from './houseUpgrades';
import { lockAll, unlockAll } from './unlocks';
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { advanceDay } from './tick';
import { stepWork } from './orders';
import type { Building } from './map';
import type { GameState } from './state';

function setup(): { s: GameState; h: Building } {
  const s = createFullVillage(1, 'T');
  unlockAll(s);
  Object.assign(s.resources, { wood: 500, reed: 500, clay: 500, stone: 500, coins: 500 });
  const h = s.buildings.find((b) => b.kind === 'house' && b.done)!;
  return { s, h };
}
const up = (s: GameState, h: Building, upgrade: string, value?: string, inscription?: string) =>
  applyCommand(s, { type: 'upgradeHouse', buildingId: h.id, upgrade: upgrade as never, value, inscription });

describe('house upgrades', () => {
  it('has at least four upgrades, each tied to a Know-how node', () => {
    expect(HOUSE_UPGRADES.length).toBeGreaterThanOrEqual(4);
    for (const u of HOUSE_UPGRADES) expect(u.node).toBeTruthy();
  });

  it('refuses without the Know-how node', () => {
    const { s, h } = setup();
    lockAll(s);
    expect(up(s, h, 'porch')).toMatch(/Learn Porches/);
  });

  it('refuses an unknown house, a site, a repeat and a second job at once', () => {
    const { s, h } = setup();
    expect(applyCommand(s, { type: 'upgradeHouse', buildingId: 99999, upgrade: 'porch' })).toMatch(/No such/);
    const store = s.buildings.find((b) => b.kind !== 'house' && b.done)!;
    expect(applyCommand(s, { type: 'upgradeHouse', buildingId: store.id, upgrade: 'porch' })).toMatch(/only houses/i);
    const site = addBuilding(s, 'house', { x: h.x + 5, y: h.y + 5, rot: 0 });
    expect(applyCommand(s, { type: 'upgradeHouse', buildingId: site.id, upgrade: 'porch' })).toMatch(/finished/i);
    expect(up(s, h, 'porch')).toBeNull();
    expect(up(s, h, 'carvedGate')).toMatch(/already raising/i);
  });

  it('can be called off: the materials come back in full and nothing changes', () => {
    const { s, h } = setup();
    const before = { ...s.resources };
    up(s, h, 'largerHouse');
    expect(applyCommand(s, { type: 'cancelHouseUpgrade', buildingId: h.id })).toBeNull();
    expect(h.upgrade).toBeUndefined();
    expect(s.resources).toEqual(before);
    expect(applyCommand(s, { type: 'cancelHouseUpgrade', buildingId: h.id })).toMatch(/nothing/i);
  });

  it('refuses without materials and spends nothing', () => {
    const { s, h } = setup();
    s.resources.wood = 0;
    s.resources.clay = 0;
    const before = { ...s.resources };
    expect(up(s, h, 'largerHouse')).toBe('Not enough materials');
    expect(s.resources).toEqual(before);
  });

  it('pays up front, then builders raise it in stages and it shows on the house', () => {
    const { s, h } = setup();
    const cost = upgradeCost('porch');
    const wood = s.resources.wood;
    expect(up(s, h, 'porch')).toBeNull();
    expect(s.resources.wood).toBe(wood - (cost.wood ?? 0));
    expect(h.upgrade?.id).toBe('porch');
    expect(h.house?.porch).toBeFalsy(); // not yet
    applyBuilderWork(s, h.upgrade!.required / 2);
    expect(h.upgrade!.progress).toBeCloseTo(h.upgrade!.required / 2);
    expect(h.house?.porch).toBeFalsy();
    applyBuilderWork(s, h.upgrade!.required);
    expect(h.upgrade).toBeUndefined();
    expect(h.house?.porch).toBe(true);
    expect(up(s, h, 'porch')).toMatch(/already/i);
  });

  it('larger house gives room for more people', () => {
    const { s, h } = setup();
    expect(up(s, h, 'largerHouse')).toBeNull();
    applyBuilderWork(s, 1000);
    expect(h.house?.size).toBe('large');
    expect(up(s, h, 'largerHouse')).toMatch(/already/i);
  });

  it('whitewash takes a listed colour, the roof flips, the gate keeps the inscription', () => {
    const { s, h } = setup();
    expect(up(s, h, 'whitewash', 'purple')).toMatch(/colour/i);
    expect(up(s, h, 'whitewash', 'constructor')).toMatch(/colour/i);
    expect(up(s, h, 'whitewash', 'ochre')).toBeNull();
    applyBuilderWork(s, 1000);
    expect(h.house?.wash).toBe('ochre');
    h.house!.roof = 'thatch';
    expect(up(s, h, 'shingleRoof')).toBeNull();
    applyBuilderWork(s, 1000);
    expect(h.house?.roof).toBe('shingle');
    expect(up(s, h, 'shingleRoof')).toMatch(/already/i);
    expect(up(s, h, 'carvedGate', undefined, 'x'.repeat(41))).toMatch(/too long/i);
    expect(up(s, h, 'carvedGate', undefined, '  Isten hozott!  ')).toBeNull();
    applyBuilderWork(s, 1000);
    expect(h.house?.gate).toBe(true);
    expect(h.house?.inscription).toBe('Isten hozott!');
  });

  it('a villager with the builder job raises it second by second', () => {
    const { s, h } = setup();
    for (const v of s.villagers) v.job = 'idle';
    const w = s.villagers.find((v) => v.age >= 18)!;
    w.skills = {};
    w.job = 'builder';
    up(s, h, 'porch');
    stepWork(s, 0.6);
    stepWork(s, 1);
    expect(h.upgrade).toBeUndefined();
    expect(h.house?.porch).toBe(true);
  });

  it('is worked by builders in the daily tick and survives a save round trip', () => {
    const { s, h } = setup();
    up(s, h, 'porch');
    const copy = JSON.parse(JSON.stringify(s)) as GameState;
    expect(copy.buildings.find((b) => b.id === h.id)!.upgrade?.id).toBe('porch');
    for (const v of s.villagers) v.job = 'idle';
    advanceDay(s);
    expect(h.upgrade!.progress).toBe(0); // nobody builds: nothing moves
    expect(up(s, h, 'whitewash', 'constructor')).toMatch(/already raising/);
  });
});

describe('upgradeProblem', () => {
  it('gives the reason the order would be refused, and changes nothing', () => {
    const { s, h } = setup();
    const wood = s.resources.wood;
    expect(upgradeProblem(s, h.id, 'porch')).toBeNull();
    expect(s.resources.wood).toBe(wood);
    expect(h.upgrade).toBeUndefined();
    h.house = { ...h.house!, roof: 'shingle' };
    expect(upgradeProblem(s, h.id, 'shingleRoof')).toBe(up(s, h, 'shingleRoof'));
    expect(upgradeProblem(s, h.id, 'shingleRoof')).toMatch(/already has/);
    lockAll(s);
    expect(upgradeProblem(s, h.id, 'porch')).toMatch(/Learn Porches/);
  });
});

describe('the roof of a Saxon house', () => {
  it.each(['thatchRoof', 'shingleRoof'] as const)('is not for sale: no %s upgrade', (upgrade) => {
    const { s, h } = setup();
    s.families.find((f) => f.id === h.familyId)!.culture = 'saxon';
    expect(up(s, h, upgrade)).toBe('A Saxon house always has a red shingle roof');
  });
});

describe('a house that turns Saxon', () => {
  it('has a roof upgrade under way called off and paid back', () => {
    const { s, h } = setup();
    h.house = { ...h.house!, roof: 'shingle' };
    const reed = s.resources.reed;
    expect(up(s, h, 'thatchRoof')).toBeNull();
    s.identity = 'saxon';
    applyBuilderWork(s, 10);
    expect(h.upgrade).toBeUndefined();
    expect(s.resources.reed).toBe(reed);
    expect(h.house!.roof).toBe('shingle');
  });
});
