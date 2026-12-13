import { type GameStore, type KeyValueStorage } from '../sim/store';

/** Pauses and saves the village before the player goes back to the main menu. */
export function leaveGame(store: GameStore, storage?: KeyValueStorage): void {
  store.setSpeed('paused');
  try {
    store.save(storage);
  } catch {
    // Storage may be unavailable (private mode); the player still returns to the menu.
  }
}
