// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { lockAll } from '../sim/unlocks';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { startGoal, completeGoal } from '../sim/goals';
import { GameProvider } from './useGame';
import { UiProvider, useUi } from './uiState';
import { GoalsStrip } from './GoalsStrip';
import { UnlockCelebration } from './UnlockCelebration';

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* none */
  }
});

function Probe() {
  const { focus, panelRequest, buildCategory } = useUi();
  return (
    <>
      <output data-testid="focus">{focus ? `${focus.x},${focus.y}${focus.slide ? ' slide' : ''}` : 'none'}</output>
      <output data-testid="panel">{panelRequest ? `${panelRequest.id}:${buildCategory}` : 'none'}</output>
    </>
  );
}

beforeEach(() => localStorage.setItem('falu-goals-open', '1'));

function setup(ids: string[], cozy = false) {
  const state = createInitialState(3);
  state.settings.cozy = cozy;
  state.goals.active = [];
  for (const id of ids) startGoal(state, id);
  const store = new GameStore(state);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <GoalsStrip />
        <UnlockCelebration />
        <Probe />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('GoalsStrip tier goal', () => {
  it('shows the next tier as a goal once the village is close, and not before', () => {
    const store = setup([]);
    expect(screen.queryByTestId('goal-tier')).toBeNull();
    act(() => {
      store.state.families = store.state.families.slice(0, 1);
      for (let i = 0; i < 3; i++) store.state.buildings.push({ id: 800 + i, kind: i < 2 ? 'house' : 'green', done: true } as never);
      store.state.buildings.push({ id: 810, kind: 'house', done: true } as never);
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('goal-tier').textContent).toMatch(/village/i);
    expect(screen.getByTestId('goal-tier').textContent).toMatch(/\d+%/);
    expect(screen.getByTestId('goal-tier').textContent).not.toMatch(/\/ 100/);
  });
});

describe('GoalsStrip headline', () => {
  it('starts by showing only the goal closest to done, with a count of the others', () => {
    localStorage.removeItem('falu-goals-open');
    const store = setup(['storeWood', 'buildStorehouse']);
    store.state.resources.wood = 42;
    act(() => void store.dispatch({ type: 'setFeast', amount: 0 }));
    expect(screen.getByTestId('goal-current').textContent).toMatch(/\d+ \/ \d+/);
    expect(screen.queryByTestId('goal-storeWood')).toBeNull();
    expect(screen.getByRole('button', { name: /expand goals/i }).textContent).toMatch(/1 more/);
  });
});

describe('GoalsStrip', () => {
  it('lists each active goal with its progress', () => {
    const store = setup(['storeWood', 'buildStorehouse']);
    store.state.resources.wood = 42;
    act(() => void store.dispatch({ type: 'setFeast', amount: 0 }));
    const item = screen.getByTestId('goal-storeWood');
    expect(item.textContent).toMatch(/42 \/ \d+/);
    const bar = item.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('42');
    expect(screen.getByTestId('goal-buildStorehouse')).toBeTruthy();
  });

  it('collapses and remembers it', () => {
    setup(['storeWood']);
    fireEvent.click(screen.getByRole('button', { name: /collapse goals/i }));
    expect(screen.queryByTestId('goal-storeWood')).toBeNull();
    cleanup();
    setup(['storeWood']);
    expect(screen.queryByTestId('goal-storeWood')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /expand goals/i }));
    expect(screen.getByTestId('goal-storeWood')).toBeTruthy();
  });

  it('moves the camera to a goal that has a target when clicked', () => {
    setup(['raiseHouse']);
    fireEvent.click(screen.getByRole('button', { name: /raise/i }));
    expect(screen.getByTestId('focus').textContent).not.toBe('none');
  });

  it('shows no days-left countdown in cozy mode', () => {
    const store = setup(['storeWood'], true);
    expect(store.state.goals.active[0].endsOn).toBeDefined();
    expect(screen.getByTestId('goal-storeWood').textContent).not.toMatch(/days? left/i);
  });

  it('shows a countdown outside cozy mode', () => {
    setup(['storeWood'], false);
    expect(screen.getByTestId('goal-storeWood').textContent).toMatch(/days? left/i);
  });

  it('celebrates a completed goal with the Renown earned and clears the notice', () => {
    const store = setup(['storeWood']);
    act(() => {
      completeGoal(store.state, 'storeWood');
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByTestId('celebration').textContent).toMatch(/Renown/);
    expect(store.state.goals.notices).toEqual([]);
    expect(screen.queryByTestId('goal-storeWood')).toBeNull();
  });

  it('tells of an unlock and a goal reached in the same moment', () => {
    const store = setup(['storeWood']);
    act(() => {
      lockAll(store.state);
      store.state.gathered.food = 40;
      store.state.renown += 5;
      store.dispatch({ type: 'learnNode', id: 'gatherersHut' });
      completeGoal(store.state, 'storeWood');
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    const text = screen.getByTestId('celebration').textContent!;
    expect(text).toMatch(/learned to build/i);
    expect(text).toMatch(/Goal reached/);
  });
});

describe('GoalsStrip click', () => {
  it('asks the camera to slide to the goal', () => {
    const store = setup(['raiseHouse']);
    fireEvent.click(screen.getByRole('button', { name: /Show on map/ }));
    expect(screen.getByTestId('focus').textContent).toMatch(/ slide$/);
    expect(store.state.goals.active).toHaveLength(1);
  });

  it('opens the Build tab for a building that does not stand yet', () => {
    setup(['buildStorehouse']);
    fireEvent.click(screen.getByRole('button', { name: /Open the Build menu/ }));
    expect(screen.getByTestId('panel').textContent).toBe('build:village');
  });
});
