import balance from '../sim/balance.json';
import { stoneScale, stoneKey } from './stones';

const { small, boulder } = balance.nodes.stone;

describe('stone size', () => {
  it('a boulder is bigger than a loose stone', () => {
    expect(stoneScale(boulder)).toBeGreaterThan(stoneScale(small));
  });

  it('a stone shrinks as it is harvested but stays visible until it is gone', () => {
    expect(stoneScale(small / 2)).toBeLessThan(stoneScale(small));
    expect(stoneScale(1)).toBeGreaterThan(0);
  });

  it('the mesh key changes when the stone shrinks, so the view redraws it', () => {
    expect(stoneKey({ id: 1, kind: 'stone', x: 0, y: 0, amount: small })).not.toBe(
      stoneKey({ id: 1, kind: 'stone', x: 0, y: 0, amount: small - 4 }),
    );
  });
});
