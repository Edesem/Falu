import balance from './balance.json';
import { createFullVillage } from './state';
import { GameStore } from './store';
import * as sight from './sight';

vi.mock('./sight', async (importOriginal) => {
  const real = await importOriginal<typeof import('./sight')>();
  return { ...real, revealWalkedDay: vi.fn(real.revealWalkedDay) };
});

const DAY_MS = balance.secondsPerDay * 1000;
const reveals = vi.mocked(sight.revealWalkedDay);

beforeEach(() => {
  reveals.mockClear();
});

describe('following sight as the day runs (#260)', () => {
  it('looks again only once the clock has moved on a step, not every frame', () => {
    const g = new GameStore(createFullVillage(1));
    g.setSpeed('normal');
    const frames = 200;
    for (let i = 0; i < frames; i++) g.elapse(16);
    const covered = g.dayFraction;
    expect(reveals.mock.calls.length).toBeLessThanOrEqual(Math.ceil(covered / balance.fog.sightStep) + 1);
    expect(reveals.mock.calls.length).toBeLessThan(frames / 4);
  });

  it('still covers the whole stretch: each look starts where the last one ended', () => {
    const g = new GameStore(createFullVillage(1));
    g.setSpeed('normal');
    for (let i = 0; i < 400; i++) g.elapse(16);
    const calls = reveals.mock.calls.map(([, from, to]) => [from ?? 0, to ?? 1]);
    for (let i = 1; i < calls.length; i++) expect(calls[i][0]).toBe(calls[i - 1][1]);
  });
});

describe('a frame that crosses midnight (#259)', () => {
  it('lets the day change follow only the part of the day not yet looked at', () => {
    const g = new GameStore(createFullVillage(1));
    g.setSpeed('normal');
    g.elapse(DAY_MS / 2);
    g.elapse(16);
    const lastTo = reveals.mock.calls.at(-1)![2]!;
    expect(lastTo).toBeGreaterThan(0.3);
    reveals.mockClear();
    g.elapse(DAY_MS / 2);
    // The first look is advanceDay's, for the rest of the old day.
    expect(reveals.mock.calls[0][1]).toBe(lastTo);
  });
});
