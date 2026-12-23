// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { createInitialState } from '../sim/state';
import { GameStore } from '../sim/store';
import { GameProvider } from './useGame';
import { TierUp } from './TierUp';
import { TIERS, NODES } from '../sim/progression';

afterEach(cleanup);

function setup(promoted?: number[]) {
  const store = new GameStore(createInitialState(1));
  if (promoted) store.state.progression.promoted = promoted;
  render(<GameProvider store={store}><TierUp /></GameProvider>);
  return store;
}

describe('TierUp card', () => {
  it('shows nothing when no tier was reached', () => {
    setup();
    expect(screen.queryByTestId('tier-up')).toBeNull();
  });

  it('names the tier in both languages, its Renown and what it opens', () => {
    setup([1]);
    const card = screen.getByTestId('tier-up');
    expect(card.textContent).toContain(TIERS[1].name.en);
    expect(card.textContent).toContain(TIERS[1].name.hu);
    expect(card.textContent).toContain(`+${TIERS[1].reward} Renown`);
    const open = NODES.find((n) => n.tier === 1 && !n.later)!;
    expect(card.textContent).toContain(open.name);
  });

  it('calls the village by its own name', () => {
    const store = setup();
    act(() => { store.state.villageName = 'Kisfalu'; store.state.progression.promoted = [1]; store.dispatch({ type: 'dismissGoalNotices' }); });
    expect(screen.getByTestId('tier-up').textContent).toContain('Kisfalu is now a Village');
  });

  it('says what the barn has grown into and how much more it holds', () => {
    setup([1]);
    expect(screen.getByTestId('tier-up').textContent).toContain('The barn has grown into a village barn. The stores hold 100 more of each good.');
  });

  it('does not speak of a barn in a village that has none', () => {
    const store = setup();
    store.state.buildings = store.state.buildings.filter((b) => b.kind !== 'villageHall');
    act(() => { store.state.progression.promoted = [1]; store.dispatch({ type: 'dismissGoalNotices' }); });
    expect(screen.getByTestId('tier-up').textContent).not.toContain('barn');
  });

  it('is told once: dismissing it shows the next queued tier, then nothing', () => {
    const store = setup([1, 2]);
    expect(screen.getByTestId('tier-up').textContent).toContain(TIERS[1].name.en);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByTestId('tier-up').textContent).toContain(TIERS[2].name.en);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.queryByTestId('tier-up')).toBeNull();
    expect(store.state.progression.promoted).toBeUndefined();
  });

  it('shows up when the day brings a tier', () => {
    const store = setup();
    act(() => { store.state.progression.promoted = [1]; store.dispatch({ type: 'dismissGoalNotices' }); });
    expect(screen.getByTestId('tier-up')).toBeTruthy();
  });
});
