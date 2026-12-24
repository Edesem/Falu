// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createFullVillage, type FestivalResultCard } from '../sim/state';
import { GameStore } from '../sim/store';
import { FestivalResult } from './FestivalResult';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

function show(extra: Partial<FestivalResultCard>) {
  const s = createFullVillage();
  s.festival.result = { held: true, score: 90, problems: [], parts: { feast: 40, music: 30, houses: 20 }, ...extra };
  render(
    <GameProvider store={new GameStore(s)}>
      <UiProvider>
        <FestivalResult />
      </UiProvider>
    </GameProvider>,
  );
}

describe('visitors on the festival card', () => {
  it('shows what each said and where they came from', () => {
    show({
      visitors: [
        { from: 'Felsőrét', text: 'A pleasant village.', about: 'verdict' },
        { from: 'The Old Mill', text: 'Where are the flowers?', about: 'wish' },
      ],
    });
    const said = [...screen.getByTestId('visitors').querySelectorAll('li')].map((li) => li.textContent);
    expect(said).toEqual(['A pleasant village. a visitor from Felsőrét', 'Where are the flowers? a visitor from the Old Mill']);
  });

  it('has no such part when nobody came', () => {
    show({});
    expect(screen.queryByTestId('visitors')).toBeNull();
  });
});
