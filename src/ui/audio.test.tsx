import balance from '../sim/balance.json';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AudioSettings } from '../audio/engine';
import type { SoundEvent } from '../audio/events';
import { GameStore } from '../sim/store';
import { createInitialState } from '../sim/state';
import { openMap } from '../sim/testing/openMap';
import { unlockAll } from '../sim/unlocks';
import { AudioProvider, useGameSounds, type GameAudio } from './audio';
import { TopBar } from './TopBar';
import { UiProvider, useUi } from './uiState';
import { GameProvider } from './useGame';

afterEach(cleanup);

/** Stands in for the Web Audio engine and records what the game asked it to do. */
const FULL: AudioSettings = { on: true, music: 1, sfx: 1, ambience: 1 };

function recorder(settings: AudioSettings = FULL) {
  const log = { played: [] as SoundEvent[], seasons: [] as string[], times: [] as number[], festivals: [] as (string | undefined)[], unlocks: 0, saved: [] as AudioSettings[] };
  const audio: GameAudio = {
    get current() { return { ...settings }; },
    play: (e) => void log.played.push(e),
    tap: () => {},
    work: () => {},
    musician: () => {},
    setSeason: (s) => void log.seasons.push(s),
    setFestival: (f) => void log.festivals.push(f),
    setTime: (t) => void log.times.push(t),
    unlock: () => void log.unlocks++,
    pump: () => {},
    setSettings: (s) => { settings = { ...s }; log.saved.push(s); },
  };
  return { audio, log };
}

let notify: (msg: string | null) => void = () => {};
function SoundsProbe() {
  useGameSounds();
  notify = useUi().notify;
  return null;
}

function renderWith(ui: React.ReactNode, audio: GameAudio, store = new GameStore(openMap(createInitialState()))) {
  render(
    <GameProvider store={store}>
      <UiProvider>
        <AudioProvider audio={audio}>{ui}</AudioProvider>
      </UiProvider>
    </GameProvider>,
  );
  return store;
}

describe('game sounds', () => {
  it('plays a cue when something happens in the village', () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    unlockAll(store.state);
    store.state.nodes = []; // the seed's stones and bushes may lie on this line, and so may its water
    store.state.map.streams = [];
    store.state.goals.active = []; // which goals the game starts with depends on what is unlocked; a goal reached would add a cue
    act(() => void store.dispatch({ type: 'drawPath', points: [[22.5, 13.5], [25.5, 13.5]] }));
    expect(log.played).toEqual(['placed']);
  });

  it('stays quiet when a different game is loaded or started', () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    act(() => store.newGame('Fenyves', 42));
    expect(log.played).toEqual([]);
  });

  it('plays the refusal sound when an action is turned down', () => {
    const { audio, log } = recorder();
    renderWith(<SoundsProbe />, audio);
    act(() => notify('Paths need free open land'));
    expect(log.played).toEqual(['refused']);
    act(() => notify(null));
    expect(log.played).toEqual(['refused']);
  });

  it('plays the refusal sound every time, even for the same refusal twice', () => {
    const { audio, log } = recorder();
    renderWith(<SoundsProbe />, audio);
    act(() => notify('Paths need free open land'));
    act(() => notify('Paths need free open land'));
    expect(log.played).toEqual(['refused', 'refused']);
  });

  it('follows the season for the music', () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    expect(log.seasons.at(-1)).toBe('spring');
    act(() => {
      store.state.day = balance.daysPerSeason;
      store.setSpeed('paused');
    });
    expect(log.seasons.at(-1)).toBe('summer');
  });

  it('plays the festival\'s own dance on the day it is held', () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    expect(log.festivals.at(-1)).toBeUndefined();
    act(() => {
      store.state.festival.history = [{ id: 'midsummer', day: 3, held: true, score: 60 }];
      store.state.day = 3;
      store.setSpeed('paused');
    });
    expect(log.festivals.at(-1)).toBe('midsummer');
  });

  it('tells the engine the time of day for the birdsong', () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    expect(log.times.at(-1)).toBe(store.dayFraction);
    act(() => {
      store.setDayFraction(0.9);
    });
    expect(log.times.at(-1)).toBeCloseTo(0.9, 1);
  });

  it('keeps the time of day current when the store has nothing to announce', () => {
    vi.useFakeTimers();
    try {
      const { audio, log } = recorder();
      const store = renderWith(<SoundsProbe />, audio);
      // The clock runs on between notifications, as on an evening when nobody is working.
      vi.spyOn(store, 'dayFraction', 'get').mockReturnValue(0.8);
      vi.advanceTimersByTime(200);
      expect(log.times.at(-1)).toBe(0.8);
    } finally {
      vi.useRealTimers();
    }
  });

  it('wakes the audio on the player’s first click or key press', () => {
    const { audio, log } = recorder();
    renderWith(<SoundsProbe />, audio);
    expect(log.unlocks).toBe(0);
    fireEvent.pointerDown(window);
    expect(log.unlocks).toBe(1);
    fireEvent.keyDown(window, { key: 'a' });
    expect(log.unlocks).toBe(2);
  });
});

describe('the audio settings window', () => {
  function open(settings?: AudioSettings) {
    const { audio, log } = recorder(settings);
    renderWith(<TopBar />, audio);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Audio settings…' }));
    return { log, dialog: screen.getByRole('dialog', { name: 'Audio' }) };
  }
  const slider = (name: string) => screen.getByRole('slider', { name }) as HTMLInputElement;

  it('opens from the menu with a master switch and three volumes, and the menu closes', () => {
    const { dialog } = open(FULL);
    expect(screen.queryByRole('button', { name: 'Audio settings…' })).toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const master = screen.getByRole('switch', { name: 'Sound' });
    expect(master.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(master);
    for (const name of ['Music', 'Sound effects', 'Nature and ambience']) expect(slider(name).value).toBe('100');
  });

  it('sets and saves each volume on its own', () => {
    const { log } = open(FULL);
    fireEvent.change(slider('Music'), { target: { value: '40' } });
    expect(log.saved.at(-1)).toEqual({ ...FULL, music: 0.4 });
    fireEvent.change(slider('Sound effects'), { target: { value: '0' } });
    fireEvent.change(slider('Nature and ambience'), { target: { value: '65' } });
    expect(log.saved.at(-1)).toEqual({ on: true, music: 0.4, sfx: 0, ambience: 0.65 });
    expect(slider('Nature and ambience').getAttribute('aria-valuetext')).toBe('65%');
  });

  it('turns all sound off and back on without losing the volumes', () => {
    const { log, dialog } = open({ ...FULL, music: 0.3 });
    const master = screen.getByRole('switch', { name: 'Sound' });
    fireEvent.click(master);
    expect(log.saved.at(-1)).toEqual({ ...FULL, on: false, music: 0.3 });
    expect(dialog.textContent).toContain('Sound is off');
    expect(slider('Music').value).toBe('30');
    fireEvent.click(master);
    expect(log.saved.at(-1)).toEqual({ ...FULL, music: 0.3 });
  });

  it('plays a sample when the effects slider is let go, so the level can be heard', () => {
    const { log } = open(FULL);
    fireEvent.pointerUp(slider('Sound effects'));
    fireEvent.keyUp(slider('Sound effects'), { key: 'ArrowLeft' });
    expect(log.played).toEqual(['placed', 'placed']);
    fireEvent.keyUp(slider('Sound effects'), { key: 'Tab' });
    fireEvent.pointerUp(slider('Music'));
    expect(log.played).toHaveLength(2);
  });

  it.each(['Done', 'backdrop', 'Escape'])('closes with %s and gives focus back to the menu button', (how) => {
    const { dialog } = open(FULL);
    if (how === 'Done') fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    else if (how === 'backdrop') fireEvent.pointerDown(dialog.parentElement!);
    else fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' }));
    // The Esc that closed the window must not also open the menu.
    expect(screen.queryByRole('button', { name: 'Audio settings…' })).toBeNull();
  });

  it('keeps key presses from reaching the game while open', () => {
    const { dialog } = open(FULL);
    const heard: string[] = [];
    const listen = (e: KeyboardEvent) => heard.push(e.key);
    window.addEventListener('keydown', listen);
    fireEvent.keyDown(dialog, { key: ' ' });
    fireEvent.keyDown(slider('Music'), { key: 'ArrowLeft' });
    window.removeEventListener('keydown', listen);
    expect(heard).toEqual([]);
  });

  it('takes focus back when something behind it grabs the keyboard', () => {
    open(FULL);
    const card = document.createElement('button');
    document.body.appendChild(card);
    act(() => card.focus());
    expect(document.activeElement).toBe(screen.getByRole('switch', { name: 'Sound' }));
    card.remove();
  });

  it('keeps Tab inside the window', () => {
    open(FULL);
    const master = screen.getByRole('switch', { name: 'Sound' });
    const done = screen.getByRole('button', { name: 'Done' });
    done.focus();
    fireEvent.keyDown(done, { key: 'Tab' });
    expect(document.activeElement).toBe(master);
    fireEvent.keyDown(master, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(done);
  });
});
