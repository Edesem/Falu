import { useEffect } from 'react';
import { fullName } from '../sim/names';
import { hallStage } from '../sim/progression';
import { findSite, isBuilding } from '../sim/sites';
import type { GameState } from '../sim/state';
import { Icon } from './icons';
import { BUILDING_LABELS, JOB_LABELS } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';
import { useVillagerDrag, villagerDrag, type DropTarget } from './villagerDrag';

function targetLabel(state: GameState, target: DropTarget): string | null {
  if ('job' in target) return JOB_LABELS[target.job];
  const site = findSite(state, target.buildingId);
  if (!site) return null;
  if (!isBuilding(site)) return 'House plot';
  return site.kind === 'villageHall' ? hallStage(state).en : BUILDING_LABELS[site.kind];
}

/** Acts on a villager being dropped, and shows who is being carried, and to what. */
export function VillagerDragLayer() {
  const game = useGame();
  const { notify } = useUi();
  const drag = useVillagerDrag();

  useEffect(() => {
    villagerDrag.onDrop = (villagerId, target) => {
      const { dayFraction, state } = game;
      if ('job' in target) return notify(game.dispatch({ type: 'setJob', villagerId, job: target.job, dayFraction }));
      const v = state.villagers.find((x) => x.id === villagerId);
      const before = v && { job: v.job, task: v.task };
      const refusal = game.dispatch({ type: 'assignVillager', villagerId, buildingId: target.buildingId, dayFraction });
      if (refusal !== null || !v || !before) return notify(refusal);
      if (v.job === before.job && v.task === before.task) return notify(`${fullName(state, v)} already works there`);
      // Which job a building gives is not to be seen on the map, so it is said.
      notify(v.task?.type === 'build' ? `${fullName(state, v)} is off to build` : `New job for ${fullName(state, v)}: ${JOB_LABELS[v.job]}`);
    };
    return () => {
      villagerDrag.onDrop = null;
    };
  });

  const v = drag && game.state.villagers.find((x) => x.id === drag.villagerId);
  if (!drag || !v) return null;
  const to = drag.target && targetLabel(game.state, drag.target);
  return (
    <div className="drag-chip" data-testid="drag-chip" style={{ left: drag.x, top: drag.y }}>
      {fullName(game.state, v)}
      {to && (
        <>
          {' '}
          <span className="sr-only">to</span>
          <Icon name="next" size={11} /> {to}
        </>
      )}
    </div>
  );
}
