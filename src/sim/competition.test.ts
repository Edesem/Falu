import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { applyCommand } from './commands';
import { ambitious, competes } from './competition';
import { deserialize, serialize } from './save';
import { createFullVillage, createInitialState, type Competition, type GameState } from './state';
import { knownNeighbours } from './testing/knownNeighbours';
import { advanceDay } from './tick';

/** A village on the eve of the second autumn's judging, with a neighbour to be judged against. */
function eveOfJudging(competition: Competition): GameState {
  const s = knownNeighbours(createFullVillage());
  s.settings.competition = competition;
  s.day = YEAR_DAYS + 2 * balance.daysPerSeason - 1;
  advanceDay(s);
  return s;
}

describe('the competition setting', () => {
  it('starts friendly, or as the new game asks', () => {
    expect(createInitialState(1).settings.competition).toBe('friendly');
    expect(createInitialState(1, 'Falu', 'bare', { competition: 'off' }).settings.competition).toBe('off');
  });

  it('can be changed at any time', () => {
    const s = createInitialState(1);
    expect(applyCommand(s, { type: 'setCompetition', competition: 'ambitious' })).toBeNull();
    expect(s.settings.competition).toBe('ambitious');
  });

  it('says what each setting allows', () => {
    const s = createInitialState(1);
    const reads = (c: Competition) => {
      s.settings.competition = c;
      return [competes(s), ambitious(s)];
    };
    expect(reads('off')).toEqual([false, false]);
    expect(reads('friendly')).toEqual([true, false]);
    expect(reads('ambitious')).toEqual([true, true]);
  });

  it('loads an older save as friendly', () => {
    const old = JSON.parse(serialize(createInitialState(1)));
    delete old.state.settings.competition;
    expect(deserialize(JSON.stringify(old)).settings.competition).toBe('friendly');
  });

  it('judges no prettiest village when off', () => {
    const off = eveOfJudging('off');
    expect(off.prize).toBeUndefined();
    expect(off.summary?.prize).toBeUndefined();
    expect(eveOfJudging('friendly').prize).toBeDefined();
  });
});
