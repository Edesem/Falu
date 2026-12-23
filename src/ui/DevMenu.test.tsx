// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addBuilding } from '../sim/building';
import { calendarOf } from '../sim/calendar';
import { NODES, TIERS } from '../sim/progression';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { DevMenu, devMenuAvailable } from './DevMenu';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

let focus: ReturnType<typeof useUi>['focus'] = null;
function Spy() {
  focus = useUi().focus;
  return null;
}

function setup() {
  const store = new GameStore(createFullVillage());
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Spy />
        <DevMenu available />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}
const open = () => act(() => void fireEvent.keyDown(window, { key: '`' }));

describe('DevMenu', () => {
  it('is hidden until the backtick key opens it, and the key closes it again', () => {
    setup();
    expect(screen.queryByRole('dialog', { name: 'Dev menu' })).toBeNull();
    open();
    expect(screen.getByRole('dialog', { name: 'Dev menu' })).toBeTruthy();
    open();
    expect(screen.queryByRole('dialog', { name: 'Dev menu' })).toBeNull();
  });

  it('scrolls its controls under a header that stays put, so the close button is always there', () => {
    setup();
    open();
    const body = document.querySelector('.dev-body')!;
    expect(body.contains(screen.getByRole('button', { name: '+100 of everything' }))).toBe(true);
    expect(body.contains(screen.getByRole('button', { name: 'Close dev menu' }))).toBe(false);
  });

  it('finishes a house plot that is still being built', () => {
    const store = setup();
    store.state.resources.wood = 100;
    expect(store.dispatch({ type: 'markPlot', x: 24.5, y: 14.5 })).toBeNull();
    const plot = store.state.plots.at(-1)!;
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Finish House plot (0%)' }));
    expect(plot.required).toBeUndefined();
  });

  it('completes a goal from the cheats', () => {
    const store = setup();
    open();
    const first = store.state.goals.active[0].id;
    act(() => void fireEvent.click(screen.getByText('Complete a goal')));
    expect(store.state.goals.completed).toContain(first);
  });

  it('a rank button sets the village rank and learns everything up to it', () => {
    const store = setup();
    store.setTier(0);
    store.state.progression.taken = [];
    open();
    fireEvent.click(screen.getByRole('button', { name: TIERS[1].name.en }));
    expect(store.state.progression.tier).toBe(1);
    const open2 = NODES.filter((n) => n.tier <= 1 && !n.later);
    for (const n of open2) expect(store.state.progression.taken).toContain(n.id);
    expect(store.state.progression.taken).not.toContain(NODES.find((n) => n.tier === 2 && !n.later)!.id);
  });

  it('the unlock button learns every building at every rank', () => {
    const store = setup();
    store.setTier(0);
    store.state.progression.taken = [];
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Unlock all buildings' }));
    expect(store.state.progression.tier).toBe(TIERS.length - 1);
    for (const n of NODES.filter((n) => !n.later)) expect(store.state.progression.taken).toContain(n.id);
  });

  it('finishes a building site from its button, and lists only unfinished ones', () => {
    const store = setup();
    const site = addBuilding(store.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Finish Storehouse (0%)' }));
    expect(site.done).toBe(true);
    expect(screen.queryByRole('button', { name: /^Finish / })).toBeNull();
    expect(screen.getByText('No building sites.')).toBeTruthy();
  });

  it('numbers sites of the same kind, and shows each one on the map', () => {
    const store = setup();
    const first = addBuilding(store.state, 'storehouse', { x: 40, y: 40, rot: 0 });
    const second = addBuilding(store.state, 'storehouse', { x: 60, y: 40, rot: 0 });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Show Storehouse 2' }));
    expect(focus).toMatchObject({ x: second.x, y: second.y });
    fireEvent.click(screen.getByRole('button', { name: 'Finish Storehouse 2 (0%)' }));
    expect(second.done).toBe(true);
    expect(first.done).toBeFalsy();
    // Alone of its kind again, it needs no number.
    expect(screen.getByRole('button', { name: 'Finish Storehouse (0%)' })).toBeTruthy();
  });

  it('does nothing when dev tools are not available', () => {
    render(
      <GameProvider store={new GameStore(createFullVillage())}>
        <UiProvider>
          <DevMenu available={false} />
        </UiProvider>
      </GameProvider>,
    );
    open();
    expect(screen.queryByRole('dialog', { name: 'Dev menu' })).toBeNull();
  });

  it('a season button jumps to that season', () => {
    const store = setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Winter' }));
    expect(calendarOf(store.state.day).season).toBe('winter');
  });

  it('a time-of-day button sets the clock', () => {
    const store = setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Noon' }));
    expect(store.dayFraction).toBeGreaterThan(0.3);
    expect(store.dayFraction).toBeLessThan(0.6);
  });

  it('skip buttons advance the days', () => {
    const store = setup();
    open();
    fireEvent.click(screen.getByRole('button', { name: '+1 day' }));
    fireEvent.click(screen.getByRole('button', { name: '+7 days' }));
    expect(store.state.day).toBe(8);
  });

  it('the resource button adds stock', () => {
    const store = setup();
    const before = store.state.resources.wood;
    open();
    fireEvent.click(screen.getByRole('button', { name: '+100 of everything' }));
    expect(store.state.resources.wood).toBe(before + 100);
  });

  it('opens on layouts where the backtick key reports as a dead key', () => {
    setup();
    act(() => void fireEvent.keyDown(window, { key: 'Dead', code: 'Backquote' }));
    expect(screen.getByRole('dialog', { name: 'Dev menu' })).toBeTruthy();
  });

  it('typing in a field does not toggle it', () => {
    setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => void fireEvent.keyDown(input, { key: '`' }));
    expect(screen.queryByRole('dialog', { name: 'Dev menu' })).toBeNull();
    input.remove();
  });
});

describe('devMenuAvailable', () => {
  it('is on in development and with ?dev, off otherwise', () => {
    expect(devMenuAvailable(true, '')).toBe(true);
    expect(devMenuAvailable(false, '?dev')).toBe(true);
    expect(devMenuAvailable(false, '')).toBe(false);
  });
});
