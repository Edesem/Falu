import balance from '../sim/balance.json';
import { ambienceLevels, nextChirpDelay } from './ambience';

describe('ambience levels', () => {
  it('has birdsong by day and none at night', () => {
    expect(ambienceLevels('spring', 0.1).birds).toBeGreaterThan(0.3);
    expect(ambienceLevels('spring', 0.95).birds).toBe(0);
  });

  it('is busiest with birds in the morning of spring and thin in winter', () => {
    const morning = ambienceLevels('spring', 0.08).birds;
    const afternoon = ambienceLevels('spring', 0.6).birds;
    expect(morning).toBeGreaterThan(afternoon);
    expect(ambienceLevels('winter', 0.08).birds).toBeLessThan(morning / 2);
  });

  it('keeps a wind bed through the night, stronger in winter', () => {
    expect(ambienceLevels('summer', 0.95).wind).toBeGreaterThan(0);
    expect(ambienceLevels('winter', 0.5).wind).toBeGreaterThan(ambienceLevels('summer', 0.5).wind);
  });

  it('rustles grass only when there are leaves and grass: not in winter', () => {
    expect(ambienceLevels('summer', 0.5).grass).toBeGreaterThan(0);
    expect(ambienceLevels('winter', 0.5).grass).toBe(0);
  });

  it('keeps every level between 0 and 1', () => {
    for (const s of ['spring', 'summer', 'autumn', 'winter'] as const) {
      for (let f = 0; f < 1; f += 0.05) {
        for (const v of Object.values(ambienceLevels(s, f))) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('nightfall', () => {
  afterEach(() => {
    vi.doUnmock('../sim/balance.json');
    vi.resetModules();
  });

  it.each([0.7, balance.nightStartsAt, 0.9])('silences the birds when night starts in the game (%s)', async (nightStartsAt) => {
    vi.resetModules();
    vi.doMock('../sim/balance.json', () => ({ default: { ...balance, nightStartsAt } }));
    const { ambienceLevels: levels } = await import('./ambience');
    expect(levels('spring', nightStartsAt).birds).toBe(0);
    expect(levels('spring', nightStartsAt - 0.02).birds).toBeGreaterThan(0);
    expect(levels('spring', nightStartsAt - 0.02).birds).toBeLessThan(levels('spring', nightStartsAt - 0.15).birds / 2);
  });
});

describe('chirp timing', () => {
  it('chirps more often when birds are louder', () => {
    expect(nextChirpDelay(1, 0.5)).toBeLessThan(nextChirpDelay(0.2, 0.5));
  });
  it('never chirps for silent birds', () => {
    expect(nextChirpDelay(0, 0.5)).toBe(Infinity);
  });
});
