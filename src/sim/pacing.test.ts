/*
 * Milestone timing test (Fun 1). A scripted player (`testing/pacingPlayer.ts`) plays a sensible opening from the bare start on seeds 3, 6 and 22 and
 * records the day of every reward: an unlock, a finished building, a family joining, a festival, a season survived. Day gaps are turned into real
 * minutes at 1x (`secondsPerDay`), and none may be longer than `pacing.maxMinutesBetweenRewards` in `balance.json`.
 *
 * On failure the readable timeline (day, real minute, event) is in the assertion message, so tuning is a matter of reading it.
 */
import balance from './balance.json';
import { gapsInMinutes, minuteOf, playOpening, timelineText } from './testing/pacingPlayer';

const SEEDS = [3, 6, 22];

describe('pacing helpers', () => {
  it('turns days into real minutes at 1x from secondsPerDay', () => {
    expect(minuteOf(0)).toBe(0);
    expect(minuteOf(2)).toBeCloseTo((2 * balance.secondsPerDay) / 60);
  });

  it('measures the gaps between rewards, from the start of the game', () => {
    const gaps = gapsInMinutes([
      { day: 1, event: 'a' },
      { day: 4, event: 'b' },
    ]);
    expect(gaps.map((g) => g.after)).toEqual(['start', 'a']);
    expect(gaps.map((g) => g.minutes)).toEqual([minuteOf(1), minuteOf(3)]);
  });

  it('prints one line per reward with its day and minute', () => {
    const text = timelineText([{ day: 2, event: 'First unlock' }]);
    expect(text).toContain('First unlock');
    expect(text).toMatch(/day\s+2/);
  });
});

const P = balance.pacing;
const firstMinute = (timeline: ReturnType<typeof playOpening>['timeline'], match: RegExp) => {
  const e = timeline.find((x) => match.test(x.event));
  return e ? minuteOf(e.day) : Infinity;
};

describe.each(SEEDS)('the opening on seed %i', (seed) => {
  const run = playOpening(seed, P.checkYears);
  const shown = timelineText(run.timeline);

  it('has every kind of early reward: an unlock, a second house, a family, a festival, a season and a market', () => {
    const kinds = new Set(run.timeline.map((e) => e.kind));
    for (const k of ['unlock', 'built', 'family', 'festival', 'season', 'market']) expect(kinds.has(k as never), `${k}\n${shown}`).toBe(true);
  });

  it('counts finished goals as rewards', () => {
    expect(run.timeline.filter((e) => e.kind === 'goal').length, shown).toBeGreaterThan(0);
  });

  it("holds St Martin's Day, not only the harvest festival", () => {
    const history = (run.state.festival.history ?? []).filter((h) => h.id === 'stMartin');
    expect(history.some((h) => h.held), JSON.stringify(history)).toBe(true);
  });

  it('keeps the village alive and warm through the first winters', () => {
    expect(run.survived).toBe(true);
    expect(run.coldDays, 'days a family was cold').toBe(0);
  });

  // The first half hour (see "The first hour" in docs/game-design.md): orders, a first unlock, a second house, a family.
  it('hits the beats of the first half hour on time', () => {
    expect(firstMinute(run.timeline, /Learned to build/), `first unlock\n${shown}`).toBeLessThanOrEqual(P.firstUnlockMinutes);
    expect(firstMinute(run.timeline, /Finished house/), `second house\n${shown}`).toBeLessThanOrEqual(P.secondHouseMinutes);
    expect(firstMinute(run.timeline, /family joined/), `first family\n${shown}`).toBeLessThanOrEqual(P.firstFamilyMinutes);
  });

  it('has no stretch in the first half hour longer than the target between rewards', () => {
    const early = run.timeline.filter((e) => minuteOf(e.day) <= P.openingMinutes);
    const worst = gapsInMinutes(early).reduce((a, b) => (b.minutes > a.minutes ? b : a));
    expect(worst.minutes, `longest gap after "${worst.after}"\n${shown}`).toBeLessThanOrEqual(P.maxMinutesBetweenRewards);
  });

  // The 15-minute target holds for the first half hour; later stretches are held to `laterMaxMinutes`, which the later Fun milestones lower
  // (goals, know-how, a festival every season...) until it meets the target. Lower it in `balance.json` as each lands.
  it('never goes longer than the later budget without a reward', () => {
    const worst = gapsInMinutes(run.timeline).reduce((a, b) => (b.minutes > a.minutes ? b : a));
    expect(worst.minutes, `longest gap after "${worst.after}"\n${shown}`).toBeLessThanOrEqual(P.laterMaxMinutes);
  });
});
