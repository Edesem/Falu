import { addBuilding } from './building';
import { applyCommand } from './commands';
import { festivalProblems, festivalScore } from './festival';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';
import { familyMood } from './winter';

const END_OF_SUMMER = 59;

function withGreen(s: GameState): GameState {
  addBuilding(s, 'green', 20, 15, { done: true });
  return s;
}

function runTo(s: GameState, day: number) {
  while (s.day < day) {
    advanceDay(s);
    s.summary = undefined;
  }
}

describe('festival needs', () => {
  it('a village green, a musician and feast food', () => {
    const s = createInitialState();
    for (const v of s.villagers) if (v.job === 'musician') v.job = 'idle';
    expect(festivalProblems(s)).toEqual(['Build a village green', 'Assign at least one musician', 'Set food aside for the feast']);
    withGreen(s);
    applyCommand(s, { type: 'changeJobCount', job: 'musician', delta: 1 });
    applyCommand(s, { type: 'setFeast', amount: 50 });
    expect(festivalProblems(s)).toEqual([]);
  });

  it('the feast cannot be more than the food in store', () => {
    const s = createInitialState();
    applyCommand(s, { type: 'setFeast', amount: 9999 });
    expect(s.festival.feast).toBe(300);
  });
});

describe('festival score', () => {
  it('is feast food + 20 per musician (35 for Roma) + 5 per lived-in house', () => {
    const s = withGreen(createInitialState());
    s.festival.feast = 40;
    // Rozália Lakatos (Roma) is the only musician; 4 lived-in houses.
    expect(festivalScore(s).total).toBe(40 + 35 + 20);
    s.villagers.find((v) => v.name === 'Maria')!.job = 'musician';
    expect(festivalScore(s).total).toBe(40 + 35 + 20 + 20);
  });
});

describe('holding the festival at the end of summer', () => {
  it('is held when autumn begins, uses the feast and shows a result', () => {
    const s = withGreen(createInitialState());
    s.festival.feast = 60;
    runTo(s, END_OF_SUMMER);
    const before = s.resources.food;
    runTo(s, 60);
    expect(s.festival.result).toMatchObject({ held: true, score: 115 });
    expect(s.resources.food).toBeLessThan(before - 50);
    expect(s.festival.feast).toBe(0);
  });

  it('is not held without its needs, and the result says why', () => {
    const s = createInitialState();
    runTo(s, 60);
    expect(s.festival.result).toMatchObject({ held: false });
    expect(s.festival.result!.problems).toContain('Build a village green');
  });



  it('a good festival makes families happy through autumn', () => {
    const s = withGreen(createInitialState());
    s.festival.feast = 60;
    runTo(s, 60);
    const f = s.families[0];
    for (const v of s.villagers) if (v.familyId === f.id) v.job = 'idle';
    expect(familyMood(s, f).mood).toBe('content');
    expect(familyMood(s, f).joys).toContain('enjoyed the festival');
  });
});
