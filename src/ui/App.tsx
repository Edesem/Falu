import { useEffect, useMemo, useState } from 'react';
import { AudioEngine } from '../audio/engine';
import { GameStore } from '../sim/store';
import { VillageView } from '../view/VillageView';
import { AudioProvider, useGameSounds } from './audio';
import { saveWhenPageHides, startAutosave } from './autosave';
import { openSaveStorage } from './saveCache';
import { SavedMessage } from './SavedMessage';
import { useClickSounds } from './clickSounds';
import { DayBanner } from './DayBanner';
import { EventCard } from './EventCard';
import { DevMenu } from './DevMenu';
import { Dock } from './Dock';
import { FairResult } from './FairResult';
import { FestivalResult } from './FestivalResult';
import { GoalsStrip } from './GoalsStrip';
import { Hints } from './Hints';
import { useIsPhone } from './device';
import { MarketDay } from './MarketDay';
import { Notice } from './Notice';
import { PathBrushBar } from './PathBrushBar';
import { RightColumn } from './RightColumn';
import { UnlockCelebration } from './UnlockCelebration';
import { TierUp } from './TierUp';
import { SeasonSummary } from './SeasonSummary';
import { leaveGame } from './leaveGame';
import { MainMenu } from './MainMenu';
import { TopBar } from './TopBar';
import { PhoneScreen } from './PhoneScreen';
import { PhotoMode } from './PhotoMode';
import { VillagerDragLayer } from './VillagerDragLayer';
import { UiProvider, useUi } from './uiState';
import { useGame, GameProvider } from './useGame';
import { useKeyboardControls } from './useKeyboardControls';
import { useKeptUi } from './useKeptState';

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

/** Saves automatically whenever a new day begins or the game is paused. */
function useAutosave(store: GameStore) {
  useEffect(() => startAutosave(store), [store]);
}

/** Opened once, however often React asks: opening also moves old saves over. */
let opening: ReturnType<typeof openSaveStorage> | undefined;

/** Hands the store the saves in the browser's database; false until they have been read. */
function useSaves(store: GameStore): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void (opening ??= openSaveStorage()).then((storage) => {
      store.storage = storage;
      setReady(true);
    });
  }, [store]);
  return ready;
}

function Game({ onNewGame }: { onNewGame: () => void }) {
  const game = useGame();
  useKeyboardControls();
  useGameSounds();
  useKeptUi();
  useEffect(() => saveWhenPageHides(game), [game]);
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
            <RightColumn />
            <Notice />
            <PathBrushBar />
            <DayBanner />
            <SavedMessage />
            <UnlockCelebration />
            <TierUp />
            <Dock />
            <VillagerDragLayer />
            <DevMenu />
          </>
        )}
      </main>
      <FestivalResult />
      <FairResult />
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
  const savesReady = useSaves(store);
  const phone = useIsPhone();
  // A folding phone shut in mid-game: the village waits (and is saved, as on any pause) until it is opened again.
  useEffect(() => {
    if (phone && !inMenu) store.setSpeed('paused');
  }, [phone, inMenu, store]);
  // On a phone from the start, nothing of the game is put up. Once it has been, it stays under the note, as it was.
  const [shown, setShown] = useState(!phone);
  if (!phone && !shown) setShown(true);
  if (phone && !shown) return <PhoneScreen />;
  return (
    <GameProvider store={store}>
      <UiProvider>
        <AudioProvider audio={audio}>
          <ClickSounds />
          {phone && <PhoneScreen />}
          {/* Under the phone note nothing is clicked or focused, so no key can press a button nobody sees. */}
          <div style={{ display: 'contents' }} inert={phone}>
            {inMenu ? (
              <MainMenu ready={savesReady} onStart={() => setInMenu(false)} />
            ) : (
              <Game onNewGame={() => { leaveGame(store); setInMenu(true); }} />
            )}
          </div>
        </AudioProvider>
      </UiProvider>
    </GameProvider>
  );
}
