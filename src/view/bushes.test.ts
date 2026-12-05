import balance from '../sim/balance.json';
import { bushLaden, bushKey, bushModel } from './bushes';

const D = balance.daysPerSeason;
const bush = (amount: number) => ({ id: 1, kind: 'bush' as const, x: 3, y: 4, amount });

describe('bush look', () => {
  it('shows berries only on a full-enough bush in summer and autumn', () => {
    expect(bushLaden(D, bush(5))).toBe(true);
    expect(bushLaden(2 * D, bush(5))).toBe(true);
    expect(bushLaden(0, bush(5))).toBe(false); // spring
    expect(bushLaden(3 * D, bush(5))).toBe(false); // winter
    expect(bushLaden(D, bush(0))).toBe(false); // picked clean
  });

  it('redraws when berries come, go or are picked down', () => {
    expect(bushKey(D, bush(5))).not.toBe(bushKey(0, bush(5)));
    expect(bushKey(D, bush(5))).not.toBe(bushKey(D, bush(0)));
    expect(bushKey(D, bush(10))).not.toBe(bushKey(D, bush(2)));
    expect(bushKey(D, bush(5))).toBe(bushKey(D + 3, bush(5)));
  });

  it('builds a model tagged with its node, with berries only when laden', () => {
    const berries = (g: ReturnType<typeof bushModel>) => g.getObjectByName('berries');
    const laden = bushModel(bush(5), true);
    expect(laden.userData.nodeId).toBe(1);
    expect(berries(laden)).toBeDefined();
    expect(berries(bushModel(bush(5), false))).toBeUndefined();
  });
  it('puts its berries in the shade of whatever stands between them and the sun', () => {
    for (const b of bushModel(bush(5), true).getObjectByName('berries')!.children) expect(b.receiveShadow).toBe(true);
  });
});
