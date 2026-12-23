import balance from './balance.json';
import { grantRenown } from './renown';
import { createFullVillage } from './state';
import { deserialize, serialize } from './save';
import fixtureV5 from './fixtures/save-v5.json';

describe('renown', () => {
  it('a new game starts with none', () => {
    expect(createFullVillage().renown).toBe(0);
  });

  it('grantRenown adds it and writes a chronicle line', () => {
    const s = createFullVillage();
    grantRenown(s, 5, 'the harvest festival');
    expect(s.renown).toBe(5);
    const line = s.log[s.log.length - 1];
    expect(line.chronicle).toBe(true);
    expect(line.text).toContain('5 Renown');
    expect(line.text).toContain('The harvest festival');
  });

  it('ignores zero, negative and non-finite amounts, and rounds down fractions', () => {
    const s = createFullVillage();
    const logs = s.log.length;
    grantRenown(s, 0, 'nothing');
    grantRenown(s, -3, 'nothing');
    grantRenown(s, Infinity, 'nothing');
    grantRenown(s, NaN, 'nothing');
    grantRenown(s, 0.5, 'nothing');
    expect(s.renown).toBe(0);
    expect(s.log.length).toBe(logs);
  });

  it('is saved and loaded', () => {
    const s = createFullVillage();
    grantRenown(s, 12, 'a test');
    expect(deserialize(serialize(s)).renown).toBe(12);
  });

  it('an old save loads with the legacy grant (0 by default)', () => {
    expect(deserialize(JSON.stringify(fixtureV5)).renown).toBe(balance.renown.legacyGrant);
    expect(balance.renown.legacyGrant).toBe(0);
  });
});

describe('whole numbers', () => {
  it('floors a fraction of at least one', () => {
    const s = createFullVillage();
    grantRenown(s, 2.7, 'a test');
    expect(s.renown).toBe(2);
  });
});
