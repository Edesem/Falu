// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { GameStore } from '../sim/store';
import { createFullVillage } from '../sim/state';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function Probe() {
  useKeyboardControls();
  const { showNames } = useUi();
  return <div data-testid="names">{showNames ? 'on' : 'off'}</div>;
}

function setup() {
  render(
    <GameProvider store={new GameStore(createFullVillage())}>
      <UiProvider>
        <Probe />
        <input aria-label="field" />
      </UiProvider>
    </GameProvider>,
  );
}
const key = (k: string, target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: k }));
const state = () => screen.getByTestId('names').textContent;

describe('villager name labels', () => {
  it('start on and flip with H', () => {
    setup();
    expect(state()).toBe('on');
    key('h');
    expect(state()).toBe('off');
    key('H');
    expect(state()).toBe('on');
  });
  it('ignore H typed into a text field', () => {
    setup();
    key('h', screen.getByLabelText('field'));
    expect(state()).toBe('on');
  });
  it('remember the choice between visits', () => {
    setup();
    key('h');
    cleanup();
    setup();
    expect(state()).toBe('off');
  });
});
