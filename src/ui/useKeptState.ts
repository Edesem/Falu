import { useEffect, useRef } from 'react';
import { BUILD_CATEGORIES } from './buildCategories';
import { useUi, type Selection, type Tool } from './uiState';
import { useGame } from './useGame';

/**
 * Keeps a piece of screen state in saves. `apply` is called once for each new or loaded game, with what the save held,
 * or undefined when it held nothing.
 */
export function useKeptState(name: string, value: unknown, apply: (saved: unknown) => void): void {
  const game = useGame();
  const latest = useRef(value);
  latest.current = value;
  const { gameId } = game;
  useEffect(() => {
    const claim = game.claimView(name);
    if (claim) apply(claim.value);
    return game.keep(name, () => latest.current);
    // `apply` only sets state, so the one from the first render of this game will do.
  }, [game, gameId, name]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The selection, the tool in hand and the open tabs of the Build and Village menus. */
export function useKeptUi(): void {
  const { selection, select, followVillager, tool, setTool, buildCategory, setBuildCategory, villageTab, setVillageTab } = useUi();
  useKeptState('selection', selection, (v) => {
    followVillager(null); // the save's own view comes back, not the person followed until now
    select((v as Selection | undefined) ?? null);
  });
  useKeptState('tool', tool, (v) => setTool((v as Tool | null | undefined) ?? null));
  useKeptState('buildCategory', buildCategory, (v) => setBuildCategory((v as string | undefined) ?? BUILD_CATEGORIES[0].id));
  useKeptState('villageTab', villageTab, (v) => setVillageTab((v as string | undefined) ?? 'growth'));
}
