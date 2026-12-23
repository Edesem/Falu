// @vitest-environment jsdom
import { render, screen, cleanup, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { addFame } from '../sim/fame';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { openVillageTab } from './testing/villageTab';
import { VillagePanel } from './VillagePanel';

afterEach(cleanup);

function setup(learned: string[]) {
  const s = createFullVillage();
  s.progression.taken.push(...learned);
  const store = new GameStore(s);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <VillagePanel />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('Fame in the Village panel', () => {
  it('shows nothing before a product is learned', () => {
    setup([]);
    openVillageTab('Reputation');
    expect(screen.queryByTestId('fame')).toBeNull();
  });

  it('shows each learned product with its level and progress to the next', () => {
    const store = setup(['bakery', 'dairy']);
    addFame(store.state, 'bread', 15);
    cleanup();
    render(
      <GameProvider store={store}>
        <UiProvider>
          <VillagePanel />
        </UiProvider>
      </GameProvider>,
    );
    openVillageTab('Reputation');
    const list = screen.getByTestId('fame');
    const bread = within(list).getByTestId('fame-bread');
    expect(bread.textContent).toMatch(/Bread/);
    expect(bread.textContent).toMatch(/level 1/i);
    expect(bread.textContent).toContain('15/25');
    expect(within(list).getByTestId('fame-cheese').textContent).toMatch(/level 0/i);
    expect(within(list).queryByTestId('fame-embroidery')).toBeNull();
  });
});
