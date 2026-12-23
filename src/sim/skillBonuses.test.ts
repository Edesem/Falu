import balance from './balance.json';
import { skillBonuses } from './jobs';
import { createInitialState, familyOf } from './state';

function adult() {
  const s = createInitialState(1, 'Test');
  const v = s.villagers.find((x) => x.age >= 20)!;
  familyOf(s, v).trade = ['fisher'];
  v.job = 'idle';
  return { s, v };
}

describe('skillBonuses', () => {
  it('lists the biggest bonus first, counting the family trade on top of skill', () => {
    const { s, v } = adult();
    v.skills = { farmer: 0.1, miner: 0.3, fisher: 0.2 };
    const list = skillBonuses(s, v);
    expect(list.map((b) => b.job)).toEqual(['fisher', 'miner', 'farmer']);
    expect(list[0]).toMatchObject({ skill: 0.2, family: true });
    expect(list[0].total).toBeCloseTo(1.2 * (1 + balance.work.familyTradeBonus) - 1);
    expect(list[1]).toMatchObject({ family: false, total: expect.closeTo(0.3) });
  });

  it('includes the family trade before any practice, and leaves out jobs with no bonus', () => {
    const { s, v } = adult();
    v.skills = { farmer: 0 };
    expect(skillBonuses(s, v).map((b) => b.job)).toEqual(['fisher']);
  });

  it('caps skill at the most that counts', () => {
    const { s, v } = adult();
    v.skills = { miner: balance.work.maxSkill + 1 };
    expect(skillBonuses(s, v).find((b) => b.job === 'miner')!.total).toBeCloseTo(balance.work.maxSkill);
  });

  it('gives a child no family trade bonus until they can work', () => {
    const { s, v } = adult();
    v.age = 3;
    v.skills = {};
    expect(skillBonuses(s, v)).toEqual([]);
  });

  it('puts the job they hold first among equal bonuses', () => {
    const { s, v } = adult();
    familyOf(s, v).trade = [];
    v.skills = { farmer: 0.2, miner: 0.2 };
    v.job = 'miner';
    expect(skillBonuses(s, v).map((b) => b.job)).toEqual(['miner', 'farmer']);
  });
});
