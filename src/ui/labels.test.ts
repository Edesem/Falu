import { deltaClass, fmtDelta } from './labels';

describe('fmtDelta', () => {
  it('shows zero without a plus sign', () => {
    expect(fmtDelta(0)).toBe('0/day');
  });

  it('treats a change that rounds to zero as zero', () => {
    expect(fmtDelta(0.04)).toBe('0/day');
    expect(fmtDelta(-0.04)).toBe('0/day');
  });

  it('keeps the sign on real gains and losses', () => {
    expect(fmtDelta(2.5)).toBe('+2.5/day');
    expect(fmtDelta(-3)).toBe('−3/day');
  });
});

describe('deltaClass', () => {
  it('is neutral for zero, positive for gains, negative for losses', () => {
    expect(deltaClass(0)).toBe('zero');
    expect(deltaClass(0.04)).toBe('zero');
    expect(deltaClass(1)).toBe('pos');
    expect(deltaClass(-1)).toBe('neg');
  });
});
