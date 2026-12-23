// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GOAL_TEMPLATES, startGoal } from '../sim/goals';
import { createInitialState, type FamilyCandidate } from '../sim/state';
import { GameStore } from '../sim/store';
import { Decisions } from './Decisions';
import { Discoveries } from './Discoveries';
import { GoalsStrip } from './GoalsStrip';
import { Hints } from './Hints';
import { Minimap } from './Minimap';
import { Settlers } from './Settlers';
import { UiProvider } from './uiState';
import { GameProvider } from './useGame';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWith(node: React.ReactNode, store = new GameStore(createInitialState(3))) {
  render(
    <GameProvider store={store}>
      <UiProvider>{node}</UiProvider>
    </GameProvider>,
  );
  return store;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const family = (surname: string): FamilyCandidate => ({ surname, culture: 'hungarian', trade: ['farmer'], tradeSkill: 0.2, color: '#a33', members: [{ name: 'Anna', age: 30 }] });

describe('minimising the panels over the village', () => {
  it('shrinks the instructions to one line, remembers it, and brings them back', () => {
    renderWith(<Hints />);
    const text = screen.getByRole('complementary', { name: 'Hints' }).querySelector('li')!.textContent!;
    click('Minimize instructions');
    expect(screen.queryByText(text)).toBeNull();
    cleanup();
    renderWith(<Hints />);
    expect(screen.queryByText(text)).toBeNull();
    click('Show instructions');
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('shrinks the goals to one line with their number, and back to how they were', () => {
    const state = createInitialState(3);
    state.goals.active = [];
    startGoal(state, GOAL_TEMPLATES[0].id);
    renderWith(<GoalsStrip />, new GameStore(state));
    click('Minimize goals');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show goals' }).textContent).toContain('1');
    click('Show goals');
    expect(screen.getByTestId('goal-current')).toBeTruthy();
  });

  it('shrinks the hidden places to one line that still counts them', () => {
    renderWith(<Discoveries />);
    const count = screen.getByTestId('places-count').textContent!;
    click('Minimize hidden places');
    expect(screen.getByTestId('places-count').textContent).toBe(count);
    expect(screen.queryByText(/No rumours today/)).toBeNull();
    expect(screen.queryAllByTestId(/^place-\d/)).toHaveLength(0);
    click('Show hidden places');
    expect(screen.getByRole('button', { name: 'Minimize hidden places' })).toBeTruthy();
  });

  it('puts the map away and brings it back', () => {
    renderWith(<Minimap />);
    click('Minimize map');
    expect(screen.queryByRole('img', { name: 'Map of the explored land' })).toBeNull();
    click('Show map');
    expect(screen.getByRole('img', { name: 'Map of the explored land' })).toBeTruthy();
  });

  it('shrinks a family asking to settle without answering, and opens again for the next family', () => {
    const state = createInitialState(3);
    state.settlers = family('Kovács');
    const store = renderWith(<Settlers />, new GameStore(state));
    click('Minimize the family');
    expect(screen.queryByRole('button', { name: 'Welcome them' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show the family' }).textContent).toContain('Kovács');
    expect(store.state.settlers).toBeTruthy();
    act(() => {
      store.state.settlers = family('Szabó');
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getByRole('button', { name: 'Welcome them' })).toBeTruthy();
  });

  it('shrinks the choices to decide, and opens again when a new one comes', () => {
    const state = createInitialState(3);
    const villagerId = state.villagers[0].id;
    state.decisions = [{ id: 1, villagerId, wish: 'farmer' } as never];
    const store = renderWith(<Decisions />, new GameStore(state));
    click('Minimize choices');
    expect(screen.queryByRole('button', { name: 'Let them' })).toBeNull();
    act(() => {
      store.state.decisions.push({ id: 2, villagerId, wish: 'woodcutter' } as never);
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.getAllByRole('button', { name: 'Let them' })).toHaveLength(2);
  });

  it('keeps the choices shrunk when one of them goes away', () => {
    const state = createInitialState(3);
    const villagerId = state.villagers[0].id;
    state.decisions = [1, 2].map((id) => ({ id, villagerId, wish: 'farmer' }) as never);
    const store = renderWith(<Decisions />, new GameStore(state));
    click('Minimize choices');
    act(() => {
      store.state.decisions.pop();
      store.dispatch({ type: 'setFeast', amount: 0 });
    });
    expect(screen.queryByRole('button', { name: 'Let them' })).toBeNull();
  });
});

describe('keyboard focus after minimising', () => {
  it('moves to the bar that replaces the panel, and back to the button that shrinks it', () => {
    renderWith(<Hints />);
    const shrink = screen.getByRole('button', { name: 'Minimize instructions' });
    shrink.focus();
    click('Minimize instructions');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Show instructions' }));
    click('Show instructions');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Minimize instructions' }));
  });

  it('leaves the focus alone after a mouse click, and on load', () => {
    renderWith(<Hints />);
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(screen.getByRole('button', { name: 'Minimize instructions' }), { detail: 1 });
    expect(document.activeElement).toBe(document.body);
  });
});

describe('closed instructions', () => {
  function Screen({ photo }: { photo: boolean }) {
    return photo ? null : <Hints />;
  }

  it('stay closed after photo mode, until another village is opened', () => {
    const store = new GameStore(createInitialState(3));
    const ui = (photo: boolean) => (
      <GameProvider store={store}>
        <UiProvider>
          <Screen photo={photo} />
        </UiProvider>
      </GameProvider>
    );
    const { rerender } = render(ui(false));
    click('Hide hints');
    rerender(ui(true));
    rerender(ui(false));
    expect(screen.queryByRole('complementary', { name: 'Hints' })).toBeNull();
    act(() => store.newGame('Falu', 4));
    expect(screen.getByRole('complementary', { name: 'Hints' })).toBeTruthy();
  });
});
