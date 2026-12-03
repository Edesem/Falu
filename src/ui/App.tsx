import { useEffect, useMemo, useState } from 'react';
import { AudioEngine } from '../audio/engine';
import { GameStore } from '../sim/store';
import { VillageView } from '../view/VillageView';
import { AudioProvider, useGameSounds } from './audio';
import { BuildMenu } from './BuildMenu';
import { Decisions } from './Decisions';
import { FamilyRoster } from './FamilyRoster';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';
import { Hints } from './Hints';
import { Inspector } from './Inspector';
import { JobBoard } from './JobBoard';
import { MarketDay } from './MarketDay';
import { SeasonSummary } from './SeasonSummary';
import { StartScreen } from './StartScreen';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
import { useGame, GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';
import { VillageLog } from './VillageLog';
import { VillagePanel } from './VillagePanel';

/** Drives the store's clock from the browser's animation frames. */
function useClock(store: GameStore) {
  useEffect(() => {
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      store.elapse(Math.min(now - last, 1000));
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [store]);
}

/** Saves automatically whenever a new season begins. */
function useAutosave(store: GameStore) {
  useEffect(() => {
    let lastSaved = -1;
    return store.subscribe(() => {
      if (store.state.summary && store.state.day !== lastSaved) {
        lastSaved = store.state.day;
        try {
          store.save();
        } catch {
          // Storage may be unavailable (private mode); the game carries on.
        }
      }
    });
  }, [store]);
}

function hasSave(): boolean {
  try {
    return localStorage.getItem('falu-save') !== null;
  } catch {
    return false;
  }
}

function Game({ onNewGame }: { onNewGame: () => void }) {
  const game = useGame();
  useKeyboardControls();
  useGameSounds();
  return (
    <div className="app">
      <TopBar onNewGame={onNewGame} />
      <main className="layout">
        <aside className="left">
          <JobBoard />
          <FestivalPanel />
          <BuildMenu />
        </aside>
        <div className="center">
          <VillageView key={game.gameId} />
          <Hints />
        </div>
        <aside className="right">
          <Decisions />
          <Inspector />
          <VillagePanel />
          <FamilyRoster />
          <VillageLog />
        </aside>
      </main>
      <FestivalResult />
      <SeasonSummary />
      <MarketDay />
    </div>
  );
}

export function App() {
  const store = useMemo(() => new GameStore(), []);
  const audio = useMemo(() => new AudioEngine(), []);
  const [starting, setStarting] = useState(true);
  useClock(store);
  useAutosave(store);
  return (
    <GameProvider store={store}>
      <UiProvider>
        <AudioProvider audio={audio}>
          <Game onNewGame={() => { store.setSpeed('paused'); setStarting(true); }} />
          {starting && <StartScreen canLoad={hasSave()} onDone={() => setStarting(false)} />}
        </AudioProvider>
      </UiProvider>
    </GameProvider>
  );
}
