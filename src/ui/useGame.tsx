import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import type { GameStore } from '../sim/store';

const GameContext = createContext<GameStore | null>(null);

export function GameProvider({ store, children }: { store: GameStore; children: ReactNode }) {
  return <GameContext.Provider value={store}>{children}</GameContext.Provider>;
}

/** Returns the store and re-renders whenever it changes. */
export function useGame(): GameStore {
  const store = useContext(GameContext);
  if (!store) throw new Error('useGame must be used inside GameProvider');
  useSyncExternalStore(
    (fn) => store.subscribe(fn),
    () => store.version,
  );
  return store;
}
