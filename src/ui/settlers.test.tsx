// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createFullVillage } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { Settlers } from './Settlers';

afterEach(cleanup);

it('shows a family waiting since before regional styles with the style it will have', () => {
  const store = new GameStore(createFullVillage());
  store.state.location = 'Kalotaszeg';
  store.state.settlers = { surname: 'Fodor', culture: 'hungarian', trade: ['farmer'], tradeSkill: 0.1, color: '#000000', members: [{ name: 'Anna', age: 30 }] };
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Settlers />
      </UiProvider>
    </GameProvider>,
  );
  expect(screen.getByRole('region', { name: 'A family asks to settle' }).textContent).toContain('Hungarian (Kalotaszeg)');
});
