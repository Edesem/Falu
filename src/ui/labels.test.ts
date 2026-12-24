import { deltaClass, fmtDelta, peopleLabel, runwayText } from './labels';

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

describe('runwayText', () => {
  it('says how many days a shrinking stock lasts', () => {
    expect(runwayText(30, -10)).toBe('3 days left');
    expect(runwayText(5, -10)).toBe('1 day left');
  });
  it('says nothing when the stock is steady, growing or already empty', () => {
    expect(runwayText(30, 0)).toBeNull();
    expect(runwayText(30, 4)).toBeNull();
    expect(runwayText(0, -3)).toBeNull();
  });
});

describe('peopleLabel', () => {
  it('names the regional style of a Hungarian family, and where newcomers come from', () => {
    expect(peopleLabel('hungarian', 'szek')).toBe('Hungarian (Szék)');
    expect(peopleLabel('hungarian', 'kalotaszeg', 'Nyírfalva')).toBe('Hungarian (Kalotaszeg), from Nyírfalva');
    expect(peopleLabel('saxon')).toBe('Saxon');
    // A village saved before neighbours had names of their own.
    expect(peopleLabel('saxon', undefined, 'The Saxon market town')).toBe('Saxon, from the Saxon market town');
  });
});
