import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { saveAudioSettings, type AudioEngine, type AudioSettings } from '../audio/engine';
import { soundEventsBetween, takeSnapshot } from '../audio/events';
import { calendarOf } from '../sim/calendar';
import { festivalIdToday } from '../sim/festival';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** The parts of the audio engine the interface uses. */
export type GameAudio = Pick<AudioEngine, 'current' | 'play' | 'tap' | 'work' | 'musician' | 'setSeason' | 'setFestival' | 'setTime' | 'unlock' | 'pump' | 'setSettings'>;

interface AudioState {
  audio: GameAudio;
  settings: AudioSettings;
  change: (s: AudioSettings) => void;
}

const SoundContext = createContext<AudioState | null>(null);

export function AudioProvider({ audio, children }: { audio: GameAudio; children: ReactNode }) {
  const [settings, setSettings] = useState(audio.current);
  const change = (s: AudioSettings) => {
    audio.setSettings(s);
    setSettings(s);
    try {
      saveAudioSettings(s);
    } catch {
      // Storage may be unavailable (private mode); the switch still works for now.
    }
  };
  return <SoundContext.Provider value={{ audio, settings, change }}>{children}</SoundContext.Provider>;
}

/** The game's audio, or null where there is none (as in most tests). */
export function useAudio(): AudioState | null {
  return useContext(SoundContext);
}

/** How often the music is topped up, in milliseconds. */
const PUMP_MS = 200;

/** Plays a sound for each moment in the village and keeps the music in season. */
export function useGameSounds(): void {
  const store = useGame();
  const audio = useAudio()?.audio;
  const { notices } = useUi();

  useEffect(() => {
    if (!audio) return;
    let gameId = store.gameId;
    let snapshot = takeSnapshot(store.state);
    const follow = () => {
      const next = takeSnapshot(store.state);
      if (store.gameId === gameId) for (const e of soundEventsBetween(snapshot, next)) audio.play(e, store.state.progression.promoted?.[0] ?? next.tier, next.festivalId);
      gameId = store.gameId;
      snapshot = next;
      audio.setSeason(calendarOf(store.state.day).season);
      audio.setFestival(festivalIdToday(store.state));
      audio.setTime(store.dayFraction);
    };
    audio.setSeason(calendarOf(store.state.day).season);
    audio.setFestival(festivalIdToday(store.state));
    audio.setTime(store.dayFraction);
    const unsubscribe = store.subscribe(follow);
    // Browsers only allow sound after the player has done something.
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    const timer = setInterval(() => {
      // The clock runs on between the store's notifications, so the time of day is read here too.
      audio.setTime(store.dayFraction);
      audio.pump();
    }, PUMP_MS);
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      clearInterval(timer);
    };
  }, [store, audio]);

  const heard = useRef(notices);
  useEffect(() => {
    if (audio && notices !== heard.current) audio.play('refused');
    heard.current = notices;
  }, [audio, notices]);
}
