import { useEffect, useMemo } from 'react';
import { GameStore } from '../sim/store';
import { FamilyRoster } from './FamilyRoster';
import { JobBoard } from './JobBoard';
import { TopBar } from './TopBar';
import { GameProvider } from './useGame';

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

export function App() {
  const store = useMemo(() => new GameStore(), []);
  useClock(store);
  return (
    <GameProvider store={store}>
      <div className="app">
        <TopBar />
        <main className="layout">
          <aside className="left">
            <JobBoard />
          </aside>
          <div className="center" />
          <aside className="right">
            <FamilyRoster />
          </aside>
        </main>
      </div>
    </GameProvider>
  );
}
