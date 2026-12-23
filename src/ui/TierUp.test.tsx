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

  it('Escape dismisses the card, one tier at a time', () => {
    const store = setup([1, 2]);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(store.state.progression.promoted).toEqual([2]);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('tier-up')).toBeNull();
  });

  it('keeps that Escape from the panels and menu behind it', () => {
    setup([1]);
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    window.removeEventListener('keydown', behind);
    expect(behind).not.toHaveBeenCalled();
  });

  it('leaves Escape to an open dropdown that has the keys', () => {
    const store = setup([1]);
    const dropdown = document.body.appendChild(document.createElement('button'));
    dropdown.setAttribute('aria-expanded', 'true');
    fireEvent.keyDown(dropdown, { key: 'Escape' });
    dropdown.remove();
    expect(store.state.progression.promoted).toEqual([1]);
  });

  it('leaves Escape to a dialog that is up over it', () => {
    const store = setup([1]);
    const backdrop = document.body.appendChild(document.createElement('div'));
    backdrop.className = 'modal-backdrop';
    fireEvent.keyDown(window, { key: 'Escape' });
    backdrop.remove();
    expect(store.state.progression.promoted).toEqual([1]);
  });

  it('shows nothing, and does not crash, for a tier that does not exist', () => {
    setup([9]);
    expect(screen.queryByTestId('tier-up')).toBeNull();
  });

  it('shows up when the day brings a tier', () => {
    const store = setup();
    act(() => { store.state.progression.promoted = [1]; store.dispatch({ type: 'dismissGoalNotices' }); });
    expect(screen.getByTestId('tier-up')).toBeTruthy();
  });
});
