// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createFullVillage, type GameState } from '../sim/state';
import { SeasonSummary } from './SeasonSummary';
import { openVillageTab } from './testing/villageTab';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

function show(prepare: (s: GameState) => void, what: 'panel' | 'summary') {
  const s = createFullVillage(1, 'Teszt');
  prepare(s);
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>{what === 'panel' ? <VillagePanel /> : <SeasonSummary />}</UiProvider>
    </GameProvider>,
  );
  if (what === 'panel') openVillageTab('Reputation');
}

const standings = [
  { name: 'Felsőrét', score: 90 },
  { name: 'Teszt', score: 80, you: true },
];

describe('the prettiest village prize on screen', () => {
  it('says when it is judged before the first judging', () => {
    show(() => {}, 'panel');
    expect(screen.getByTestId('prize').textContent).toContain('each autumn from Year 2');
  });

  it('lists the last standings in the Village panel', () => {
    show((s) => (s.prize = { year: 3, standings }), 'panel');
    const rows = [...screen.getByTestId('prize').querySelectorAll('li')].map((li) => li.textContent);
    expect(rows).toEqual(['1.Felsőrét90', '2.Teszt (you)80']);
    expect(screen.getByTestId('prize').textContent).toContain('Year 3');
  });

  it('lays the standings out in three columns at any width', () => {
    show((s) => (s.prize = { year: 3, standings }), 'panel');
    const list = screen.getByTestId('prize').querySelector('ul')!;
    expect(list.className).toContain('vm-prize');
    for (const li of list.children) expect(li.children).toHaveLength(3);
  });

  it('tells the winner on the autumn card', () => {
    show((s) => {
      s.summary = { year: 2, season: 'autumn', food: 1, wood: 1, stone: 1, people: 1, peopleChange: 0, next: 'n', story: 's', prize: 'The prize goes to Felsőrét.' };
    }, 'summary');
    expect(screen.getByRole('dialog').textContent).toContain('The prize goes to Felsőrét.');
  });
});

describe('the prize with competition off', () => {
  it('says nobody is judging, and shows no ranking or promise of one', () => {
    show((s) => {
      s.settings.competition = 'off';
      s.prize = { year: 3, standings };
    }, 'panel');
    expect(screen.getByTestId('prize').querySelectorAll('li')).toHaveLength(0);
    expect(document.body.textContent).not.toContain('prettiest-village prize');
    expect(screen.getByTestId('prize').textContent).toContain('Competition is off');
    expect(screen.getByTestId('prize').textContent).not.toContain('each autumn');
  });
});
