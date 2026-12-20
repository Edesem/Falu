// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { PhotoMode } from './PhotoMode';
import { setPhotoCapture } from './photoCapture';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';

afterEach(cleanup);

function Probe() {
  useKeyboardControls();
  const { photo } = useUi();
  return <div data-testid="state">{photo ? 'photo' : 'play'}</div>;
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
});
