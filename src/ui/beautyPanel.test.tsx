// @vitest-environment jsdom
import { render, screen, cleanup, within, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { beautyScore } from '../sim/beauty';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { openVillageTab } from './testing/villageTab';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

describe('Beauty in the Village panel', () => {
  it('shows the score and what raises it, part by part', () => {
    const store = new GameStore(createFullVillage());
    render(
      <GameProvider store={store}>
        <UiProvider>
          <VillagePanel />
        </UiProvider>
      </GameProvider>,
    );
    openVillageTab('Reputation');
    const box = screen.getByTestId('beauty');
    const b = beautyScore(store.state);
    expect(within(box).getByTestId('beauty-total').textContent).toBe(String(b.total));
    for (const p of b.parts) {
      const row = within(box).getByTestId(`beauty-${p.id}`);
      expect(row.textContent).toContain(p.label);
      expect(row.textContent).toContain(`+${p.points}`);
    }
    expect(within(box).getByText(/Plant trees near houses/)).toBeTruthy();
  });

  it('shows worn houses as points lost', () => {
    const state = createFullVillage();
    state.buildings.find((b) => b.kind === 'house' && b.done)!.repairedOn = -10_000;
    render(
      <GameProvider store={new GameStore(state)}>
        <UiProvider>
          <VillagePanel />
        </UiProvider>
      </GameProvider>,
    );
    openVillageTab('Reputation');
    expect(screen.getByTestId('beauty-repairs').textContent).toMatch(/Worn houses.*-4$/);
  });

  it('says in its help that beauty is judged for the prettiest-village prize', () => {
    render(
      <GameProvider store={new GameStore(createFullVillage())}>
        <UiProvider>
          <VillagePanel />
        </UiProvider>
      </GameProvider>,
    );
    openVillageTab('Reputation');
    fireEvent.click(screen.getByRole('button', { name: 'About beauty' }));
    const box = screen.getByTestId('beauty');
    expect(within(box).getByText(/each autumn.*neighbours you have found.*prettiest-village prize/)).toBeTruthy();
  });
});
