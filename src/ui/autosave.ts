import { browserStorage } from '../sim/saves';
import { shouldAutosave, type GameStore, type KeyValueStorage } from '../sim/store';

function trySave(store: GameStore, storage?: KeyValueStorage): void {
  try {
    store.save(storage);
  } catch {
    // Storage may be unavailable (private mode); the game carries on.
  }
}

/** Saves whenever a new day begins and whenever the game is paused; returns how to stop. */
export function startAutosave(store: GameStore, storage?: KeyValueStorage): () => void {
  let lastSaved = -1;
  let gameId = store.gameId;
  let wasPaused = store.speed === 'paused';
  return store.subscribe(() => {
    const paused = store.speed === 'paused';
    if (store.gameId !== gameId) {
      gameId = store.gameId; // a different game starts saving afresh
      lastSaved = -1;
      wasPaused = paused;
    }
    const newDay = store.state.day > 0 && shouldAutosave(store.state, lastSaved);
    const justPaused = paused && !wasPaused;
    wasPaused = paused;
    if (newDay) lastSaved = store.state.day;
    if (newDay || justPaused) trySave(store, storage);
  });
}

/**
 * Saves as the tab is closed, reloaded or put in the background, so the moment is not lost; returns how to stop.
 * A closing page may not give the database time to write, so a copy also goes straight to the browser storage,
 * which `openSaveStorage` takes in the next time.
 */
export function saveWhenPageHides(store: GameStore, storage?: KeyValueStorage): () => void {
  const onHide = () => {
    trySave(store, storage);
    if (!storage && store.storage !== browserStorage) trySave(store, browserStorage);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') onHide();
  };
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
