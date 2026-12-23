// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { graphics } from '../view/graphics';
import { PhotoMode } from './PhotoMode';
import { setPhotoCapture } from './photoCapture';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';

afterEach(cleanup);

function Probe() {
  useKeyboardControls();
  const { photo, tool, selection, setTool, select } = useUi();
  return (
    <div>
      <div data-testid="state">{photo ? 'photo' : 'play'}</div>
      <div data-testid="held">{tool ? 'tool' : 'no tool'}, {selection ? 'selected' : 'nothing selected'}</div>
      <button onClick={() => { setTool({ type: 'path' }); select({ type: 'villager', id: 1 }); }}>arm</button>
    </div>
  );
}

function setup() {
  const store = new GameStore(createFullVillage());
  render(
    <GameProvider store={store}>
      <UiProvider>
        <Probe />
        <PhotoMode />
      </UiProvider>
    </GameProvider>,
  );
  return store;
}
const key = (k: string) => act(() => void fireEvent.keyDown(window, { key: k }));
const mode = () => screen.getByTestId('state').textContent;

describe('photo mode', () => {
  it('opens with P and closes with P or Esc', () => {
    setup();
    expect(mode()).toBe('play');
    expect(screen.queryByRole('dialog', { name: 'Photo mode' })).toBeNull();
    key('p');
    expect(mode()).toBe('photo');
    expect(screen.getByRole('dialog', { name: 'Photo mode' })).toBeTruthy();
    key('Escape');
    expect(mode()).toBe('play');
    key('P');
    key('p');
    expect(mode()).toBe('play');
  });

  it('ignores P while typing in a field', () => {
    setup();
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => void fireEvent.keyDown(input, { key: 'p' }));
    expect(mode()).toBe('play');
    input.remove();
  });

  it('previews a season, an hour and depth of field without touching the game', () => {
    const store = setup();
    const before = JSON.stringify(store.state);
    const frac = store.dayFraction;
    key('p');
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'Winter' })));
    act(() => void fireEvent.change(screen.getByLabelText('Time of day'), { target: { value: '19' } }));
    act(() => void fireEvent.click(screen.getByLabelText('Depth of field')));
    expect((screen.getByLabelText('Depth of field') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Winter' }).getAttribute('aria-pressed')).toBe('true');
    expect(JSON.stringify(store.state)).toBe(before);
    expect(store.dayFraction).toBe(frac);
  });

  it('forgets the previews on leaving', () => {
    setup();
    key('p');
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'Winter' })));
    key('Escape');
    key('p');
    expect(screen.getByRole('button', { name: 'Winter' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('saves the picture through the view', () => {
    setup();
    const capture = vi.fn();
    setPhotoCapture(capture);
    key('p');
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'Save PNG' })));
    expect(capture).toHaveBeenCalledTimes(1);
    setPhotoCapture(null);
  });

  it('turns Depth of field off with a reason while Lighting effects are off, and back on with them', () => {
    const before = graphics.settings;
    onTestFinished(() => graphics.set(before));
    setup();
    key('p');
    const box = () => screen.getByLabelText<HTMLInputElement>('Depth of field');
    act(() => void fireEvent.click(box()));
    expect(box().checked).toBe(true);
    act(() => graphics.set({ ...before, effects: false }));
    expect(box().disabled).toBe(true);
    expect(box().checked).toBe(false);
    expect(screen.getByText('Depth of field needs Lighting effects, which are off in Settings.')).toBeTruthy();
    act(() => graphics.set({ ...before, effects: true }));
    expect(box().disabled).toBe(false);
    expect(box().checked).toBe(true);
    expect(screen.queryByText(/needs Lighting effects/)).toBeNull();
  });

  it('still closes with Esc or P while the slider or the checkbox has focus', () => {
    setup();
    key('p');
    const slider = screen.getByLabelText('Time of day');
    act(() => void fireEvent.keyDown(slider, { key: 'Escape' }));
    expect(mode()).toBe('play');
    key('p');
    act(() => void fireEvent.keyDown(screen.getByLabelText('Depth of field'), { key: 'p' }));
    expect(mode()).toBe('play');
  });

  it('puts the build tool and the selection away on entering, so clicks in the view cannot act on the village', () => {
    setup();
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'arm' })));
    expect(screen.getByTestId('held').textContent).toBe('tool, selected');
    key('p');
    expect(screen.getByTestId('held').textContent).toBe('no tool, nothing selected');
  });

  it('leaves for a card that opens and pauses the game, so the pause is never invisible', () => {
    const store = setup();
    key('p');
    const card = document.createElement('div');
    card.className = 'modal-backdrop';
    document.body.appendChild(card);
    act(() => store.setSpeed('normal'));
    expect(mode()).toBe('play');
    card.remove();
  });
});
