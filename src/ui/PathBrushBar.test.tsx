// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import balance from '../sim/balance.json';
import { GameStore } from '../sim/store';
import { createOpenFullVillage } from '../sim/testing/openMap';
import { unlockAll } from '../sim/unlocks';
import { Dock } from './Dock';
import { PathBrushBar } from './PathBrushBar';
import { GameProvider } from './useGame';
import { UiProvider, useUi } from './uiState';

afterEach(cleanup);

const P = balance.paths;

let ui: ReturnType<typeof useUi>;
function Spy() {
  ui = useUi();
  return null;
}

function village() {
  const store = new GameStore(createOpenFullVillage());
  unlockAll(store.state);
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Spy />
        <PathBrushBar />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tool = () => ui.tool as Extract<typeof ui.tool, { type: 'path' }>;
/** A stroke over open ground of the full village. */
const stroke = (store: GameStore) => {
  const c = store.state.map.clearing!;
  store.state.nodes = [];
  return { points: [[c.x + 1, c.y + 0.5], [c.x + 4, c.y + 0.5]] as [number, number][], width: P.width };
};

describe('path brush bar', () => {
  it('only shows while the path tool is in hand', () => {
    village();
    expect(screen.queryByRole('toolbar')).toBeNull();
    act(() => ui.setTool({ type: 'path' }));
    expect(screen.getByRole('toolbar', { name: 'Path brush' })).toBeTruthy();
  });

  it('switches between painting and erasing', () => {
    village();
    act(() => ui.setTool({ type: 'path' }));
    fireEvent.click(button(/^Erase/));
    expect(tool().erase).toBe(true);
    fireEvent.click(button(/^Paint/));
    expect(tool().erase).toBe(false);
  });

  it('makes the brush bigger and smaller, by button and by the [ and ] keys', () => {
    village();
    act(() => ui.setTool({ type: 'path' }));
    fireEvent.click(button(/Bigger/));
    expect(ui.brushWidth).toBeCloseTo(P.width + P.brush.step);
    fireEvent.keyDown(window, { key: '[' });
    fireEvent.keyDown(window, { key: '[' });
    expect(ui.brushWidth).toBeCloseTo(P.width - P.brush.step);
    // Already the smallest: the button is off, and ] steps back up.
    expect(button(/Smaller/).disabled).toBe(true);
    fireEvent.keyDown(window, { key: ']' });
    expect(ui.brushWidth).toBeCloseTo(P.width);
    fireEvent.click(button(/Smaller/));
    expect(ui.brushWidth).toBeCloseTo(P.width - P.brush.step);
  });

  it('builds the draft on Confirm and keeps the brush in hand', () => {
    const store = village();
    act(() => ui.setTool({ type: 'path' }));
    expect(button(/^Confirm/).disabled).toBe(true);
    const paths = store.state.map.paths.length;
    act(() => ui.setTool({ type: 'path', draft: { strokes: [stroke(store)], erasures: [] } }));
    fireEvent.click(button(/^Confirm/));
    expect(store.state.map.paths).toHaveLength(paths + 1);
    expect(tool()).toEqual({ type: 'path' });
  });

  it('confirms with Enter', () => {
    const store = village();
    const paths = store.state.map.paths.length;
    act(() => ui.setTool({ type: 'path', draft: { strokes: [stroke(store)], erasures: [] } }));
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(store.state.map.paths).toHaveLength(paths + 1);
  });

  it('keeps the draft and says why when it cannot be built', () => {
    const store = village();
    const draft = { strokes: [{ points: [[-3, -3], [-1, -3]] as [number, number][], width: P.width }], erasures: [] };
    act(() => ui.setTool({ type: 'path', draft }));
    fireEvent.click(button(/^Confirm/));
    expect(tool().draft).toEqual(draft);
    expect(ui.notice).toMatch(/stay on the map/i);
    expect(store.state.map.paths.every((p) => p.built === undefined)).toBe(true);
  });

  it('throws the draft away with Clear', () => {
    const store = village();
    act(() => ui.setTool({ type: 'path', erase: true, draft: { strokes: [stroke(store)], erasures: [] } }));
    fireEvent.click(button(/^Clear/));
    expect(tool()).toEqual({ type: 'path', erase: true });
  });

  it('sizes the brush with [ and ] while one of its buttons has the focus', () => {
    village();
    act(() => ui.setTool({ type: 'path' }));
    fireEvent.keyDown(button(/^Paint/), { key: ']' });
    expect(ui.brushWidth).toBeCloseTo(P.width + P.brush.step);
  });

  it('leaves Enter and the size keys alone behind a dialog, and on a held key', () => {
    const store = village();
    const paths = store.state.map.paths.length;
    act(() => ui.setTool({ type: 'path', draft: { strokes: [stroke(store)], erasures: [] } }));
    fireEvent.keyDown(window, { key: 'Enter', repeat: true });
    const modal = document.body.appendChild(document.createElement('div'));
    modal.className = 'modal-backdrop';
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: ']' });
    modal.remove();
    expect(store.state.map.paths).toHaveLength(paths);
    expect(ui.brushWidth).toBeCloseTo(P.width);
  });

  it('clears the draft on the first Esc and leaves the Build panel open', () => {
    const store = new GameStore(createOpenFullVillage());
    unlockAll(store.state);
    render(
      <GameProvider store={store}>
        <UiProvider>
          <Spy />
          <Dock />
          <PathBrushBar />
        </UiProvider>
      </GameProvider>,
    );
    fireEvent.keyDown(window, { key: '1' });
    act(() => ui.setTool({ type: 'path', draft: { strokes: [stroke(store)], erasures: [] } }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(tool()).toEqual({ type: 'path' });
    expect(document.querySelector('.dock-panel')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(ui.tool).toBeNull();
  });

  it('puts the brush and its draft away when the village is left', () => {
    const store = new GameStore(createOpenFullVillage());
    const view = (bar: boolean) => (
      <GameProvider store={store}>
        <UiProvider>
          <Spy />
          {bar && <PathBrushBar />}
        </UiProvider>
      </GameProvider>
    );
    const { rerender } = render(view(true));
    act(() => ui.setTool({ type: 'path', draft: { strokes: [stroke(store)], erasures: [] } }));
    rerender(view(false));
    expect(ui.tool).toBeNull();
  });
});
