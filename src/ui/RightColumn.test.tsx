// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { RightColumn } from './RightColumn';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

describe('the right-hand column', () => {
  it('holds the cards and the corner map together, so neither can be drawn over the other', () => {
    const store = new GameStore(createInitialState(3));
    store.state.settlers = { surname: 'Szabo', color: '#a33', culture: 'hungarian', trade: ['farmer'], tradeSkill: 0.2, members: [{ name: 'Anna', age: 30 }] };
    const { container } = render(
      <GameProvider store={store}>
        <UiProvider>
          <RightColumn />
        </UiProvider>
      </GameProvider>,
    );
    const column = container.querySelector('.right-column')!;
    expect(column.querySelector('.alerts')!.contains(screen.getByRole('button', { name: 'Welcome them' }))).toBe(true);
    expect(column.querySelector('.map-corner')!.contains(screen.getByRole('region', { name: 'Hidden places' }))).toBe(true);
  });
});
