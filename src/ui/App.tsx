import { useEffect, useMemo, useState } from 'react';
import { AudioEngine } from '../audio/engine';
import { GameStore, shouldAutosave } from '../sim/store';
import { VillageView } from '../view/VillageView';
import { AudioProvider, useGameSounds } from './audio';
import { useClickSounds } from './clickSounds';
import { DayBanner } from './DayBanner';
import { Decisions } from './Decisions';
import { EventCard } from './EventCard';
import { DevMenu } from './DevMenu';
import { Settlers } from './Settlers';
import { Discoveries } from './Discoveries';
import { Dock } from './Dock';
import { FestivalResult } from './FestivalResult';
import { GoalsStrip } from './GoalsStrip';
import { Hints } from './Hints';
import { Inspector } from './Inspector';
import { MarketDay } from './MarketDay';
import { Notice } from './Notice';
import { UnlockCelebration } from './UnlockCelebration';
import { TierUp } from './TierUp';
import { SeasonSummary } from './SeasonSummary';
import { leaveGame } from './leaveGame';
import { MainMenu } from './MainMenu';
import { Minimap } from './Minimap';
import { TopBar } from './TopBar';
import { PhotoMode } from './PhotoMode';
import { UiProvider, useUi } from './uiState';
import { useGame, GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';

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

/** Saves automatically whenever a new day begins. */
function useAutosave(store: GameStore) {
  useEffect(() => {
    let lastSaved = -1;
    let gameId = store.gameId;
    return store.subscribe(() => {
      if (store.gameId !== gameId) {
        gameId = store.gameId; // a different game starts saving afresh
        lastSaved = -1;
      }
      if (store.state.day > 0 && shouldAutosave(store.state, lastSaved)) {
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
  const { photo } = useUi();
  return (
    <div className={photo ? 'app photo' : 'app'}>
      {!photo && <TopBar onNewGame={onNewGame} />}
      <main className="stage">
        <VillageView key={game.gameId} />
        {photo ? (
          <PhotoMode />
        ) : (
          <>
            <Hints />
            <GoalsStrip />
            <div className="alerts">
              <Decisions />
              <Settlers />
              <Inspector />
            </div>
            <Notice />
            <DayBanner />
            <UnlockCelebration />
            <TierUp />
            <Dock />
            <div className="map-corner">
              <Discoveries />
              <Minimap />
            </div>
            <DevMenu />
          </>
        )}
      </main>
      <FestivalResult />
      <SeasonSummary />
      <MarketDay />
      <EventCard />
    </div>
  );
}

/** Answers every click, in the menu and in the village; it needs the audio, so it sits inside its provider. */
function ClickSounds() {
  useClickSounds();
  return null;
}

export function App() {
  const store = useMemo(() => new GameStore(), []);
  const audio = useMemo(() => new AudioEngine(), []);
  const [inMenu, setInMenu] = useState(true);
  useClock(store);
  useAutosave(store);
  return (
    <GameProvider store={store}>
      <UiProvider>
        <AudioProvider audio={audio}>
          <ClickSounds />
          {inMenu ? (
            <MainMenu canContinue={hasSave()} onStart={() => setInMenu(false)} />
          ) : (
            <Game onNewGame={() => { leaveGame(store); setInMenu(true); }} />
          )}
        </AudioProvider>
      </UiProvider>
    </GameProvider>
  );
}
