import { useEffect, useMemo } from 'react';
import { GameStore } from '../sim/store';
import { VillageView } from '../view/VillageView';
import { BuildMenu } from './BuildMenu';
import { Decisions } from './Decisions';
import { FestivalPanel } from './FestivalPanel';
import { FestivalResult } from './FestivalResult';
import { SeasonSummary } from './SeasonSummary';
import { VillageLog } from './VillageLog';
import { FamilyRoster } from './FamilyRoster';
import { Inspector } from './Inspector';
import { MarketDay } from './MarketDay';
import { VillagePanel } from './VillagePanel';
import { JobBoard } from './JobBoard';
import { TopBar } from './TopBar';
import { UiProvider } from './uiState';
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
      <UiProvider>
      <div className="app">
        <TopBar />
        <main className="layout">
          <aside className="left">
            <JobBoard />
            <FestivalPanel />
            <BuildMenu />
          </aside>
          <div className="center">
            <VillageView />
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
      </UiProvider>
    </GameProvider>
  );
}
