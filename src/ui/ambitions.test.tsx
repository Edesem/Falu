// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameStore } from '../sim/store';
import { serialize } from '../sim/save';
import { createFullVillage } from '../sim/state';
import { GameProvider } from './useGame';
import { UiProvider } from './uiState';
import { GoalsStrip } from './GoalsStrip';
import { UnlockCelebration } from './UnlockCelebration';
import { openVillageTab } from './testing/villageTab';
import { VillagePanel } from './VillagePanel';

beforeEach(() => localStorage.setItem('falu-goals-open', '1'));

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* none */
  }
});

function setup() {
  const store = new GameStore(createFullVillage());
  render(
    <GameProvider store={store}>
      <UiProvider>
        <VillagePanel />
        <GoalsStrip />
        <UnlockCelebration />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('Ambitions in the Village panel', () => {
  it('lists the available ambitions with progress and hides the ones waiting for later systems', () => {
    const store = setup();
    openVillageTab('Ambitions');
    const list = screen.getByTestId('ambitions');
    expect(within(list).getByText('Reach 100 villagers')).toBeTruthy();
    expect(within(list).getByTestId('ambition-hundredVillagers').textContent).toContain(`${store.state.villagers.length}/100`);
    expect(within(list).getByText(/Five generations/)).toBeTruthy();
    expect(within(list).getByText(/without trading/)).toBeTruthy();
    expect(within(list).queryByText(/market town/i)).toBeNull();
  });

  it('pins an ambition into the goals strip, saved with the game, and unpins it', () => {
    const store = setup();
    openVillageTab('Ambitions');
    expect(screen.queryByTestId('goal-ambition-hundredVillagers')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pin Reach 100 villagers' }));
    expect(store.state.goals.ambitions.pinned).toBe('hundredVillagers');
    expect(screen.getByTestId('goal-ambition-hundredVillagers')).toBeTruthy();
    expect(JSON.parse(serialize(store.state)).state.goals.ambitions.pinned).toBe('hundredVillagers');
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Reach 100 villagers' }));
    expect(screen.queryByTestId('goal-ambition-hundredVillagers')).toBeNull();
  });

  it('celebrates an achieved ambition big, and lists it as achieved', () => {
    const store = setup();
    act(() => void store.dispatch({ type: 'pinAmbition', id: 'fiveGenerations' }));
    expect(screen.getByTestId('goal-ambition-fiveGenerations')).toBeTruthy();
    act(() => {
      store.state.villagers[0].generation = 5;
      store.dispatch({ type: 'dismissGoalNotices' });
    });
    const toast = screen.getByTestId('celebration');
    expect(toast.textContent).toMatch(/Ambition achieved: Five generations/);
    expect(toast.className).toContain('big');
    expect(screen.queryByTestId('goal-ambition-fiveGenerations')).toBeNull();
    openVillageTab('Ambitions');
    expect(within(screen.getByTestId('ambitions-done')).getByText(/Five generations/)).toBeTruthy();
  });

  it('does not keep the big look after the toast is dismissed', () => {
    const store = setup();
    act(() => {
      store.dispatch({ type: 'pinAmbition', id: 'fiveGenerations' });
      store.state.villagers[0].generation = 5;
      store.dispatch({ type: 'dismissGoalNotices' });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss celebration' }));
    act(() => {
      store.state.goals.notices.push({ id: 'x', text: 'Something small', reward: 1 });
      store.dispatch({ type: 'closeMarket' });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/Something small/);
    expect(screen.getByTestId('celebration').className).not.toContain('big');
  });
});

describe('Tier progress in the Village panel', () => {
  it('shows the tier and what the next one needs', () => {
    const store = setup();
    act(() => {
      store.state.progression.tier = 0;
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    const el = screen.getByTestId('tier-progress');
    expect(el.textContent).toMatch(/Homestead/);
    expect(el.textContent).toMatch(/village/);
    expect(el.textContent).toMatch(/Families.*2\/2/);
  });
});
