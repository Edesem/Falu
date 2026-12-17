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
function recorder(settings: AudioSettings = { music: true, sfx: true }) {
  const log = { played: [] as SoundEvent[], seasons: [] as string[], festivals: [] as (string | undefined)[], times: [] as number[], unlocks: 0, saved: [] as AudioSettings[] };
  const audio: GameAudio = {
    get current() { return { ...settings }; },
    play: (e) => void log.played.push(e),
    setSeason: (s) => void log.seasons.push(s),
    setFestival: (id) => void log.festivals.push(id),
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
    store.state.nodes = []; // the seed's stones and bushes may lie on this line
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

  it("plays the festival's own music on its day and the season's music otherwise", () => {
    const { audio, log } = recorder();
    const store = renderWith(<SoundsProbe />, audio);
    expect(log.festivals.at(-1)).toBeUndefined();
    act(() => {
      store.state.festival.history = [{ id: 'stMartin', day: store.state.day, held: true, score: 100 }];
      store.setSpeed('paused');
    });
    expect(log.festivals.at(-1)).toBe('stMartin');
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

describe('audio switches in the top bar menu', () => {
  it('turn music and sound effects on and off', () => {
    const { audio, log } = recorder();
    renderWith(<TopBar />, audio);
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const music = screen.getByRole('button', { name: 'Music' });
    const sfx = screen.getByRole('button', { name: 'Sound effects and nature' });
    expect(music.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(music);
    expect(music.getAttribute('aria-pressed')).toBe('false');
    expect(log.saved.at(-1)).toEqual({ music: false, sfx: true });
    fireEvent.click(sfx);
    expect(sfx.getAttribute('aria-pressed')).toBe('false');
    expect(log.saved.at(-1)).toEqual({ music: false, sfx: false });
  });
});
