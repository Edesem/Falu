import { jobCapacity, markPlot, placeBuilding, placeStreet } from './building';
import { canWork, isInFamilyTrade } from './jobs';
import type { BuildingKind, HouseOptions } from './map';
import { ageGroupOf, familyOf, type GameState, type Job, type Villager, type WorkJob } from './state';

export type Command =
  | { type: 'changeJobCount'; job: WorkJob; delta: 1 | -1 }
  | { type: 'setJob'; villagerId: number; job: Job }
  | { type: 'placeStreet'; x: number; y: number }
  | { type: 'markPlot'; x: number; y: number }
  | { type: 'placeBuilding'; kind: BuildingKind; x: number; y: number; house?: HouseOptions }
  | { type: 'setCozy'; cozy: boolean };

function hasRoom(state: GameState, job: Job): boolean {
  return job === 'idle' || state.villagers.filter((v) => v.job === job).length < jobCapacity(state, job);
}

const GROUP_ORDER = { adult: 0, elder: 1, child: 2 } as const;

function pickForJob(state: GameState, job: WorkJob): Villager | undefined {
  const candidates = state.villagers.filter((v) => v.job === 'idle' && canWork(v));
  const score = (v: Villager) =>
    (familyOf(state, v).trade.includes(job) ? 0 : 10) + GROUP_ORDER[ageGroupOf(v)] - (v.skills[job] ?? 0);
  return candidates.sort((a, b) => score(a) - score(b))[0];
}

function pickToRelease(state: GameState, job: WorkJob): Villager | undefined {
  const workers = state.villagers.filter((v) => v.job === job);
  const score = (v: Villager) => (isInFamilyTrade(state, v) ? 10 : 0) + (v.skills[job] ?? 0);
  return workers.sort((a, b) => score(a) - score(b))[0];
}

/** Applies a player command. Returns null on success, or why it was refused. */
export function applyCommand(state: GameState, cmd: Command): string | null {
  switch (cmd.type) {
    case 'changeJobCount': {
      if (cmd.delta > 0 && !hasRoom(state, cmd.job)) return 'No free places for this job — build more';
      const v = cmd.delta > 0 ? pickForJob(state, cmd.job) : pickToRelease(state, cmd.job);
      if (!v) return cmd.delta > 0 ? 'Nobody free to take this job' : null;
      v.job = cmd.delta > 0 ? cmd.job : 'idle';
      return null;
    }
    case 'setJob': {
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return 'No such villager';
      if (cmd.job !== 'idle' && !canWork(v)) return 'Too young to work';
      if (v.job !== cmd.job && !hasRoom(state, cmd.job)) return 'No free places for this job — build more';
      v.job = cmd.job;
      return null;
    }
    case 'placeStreet':
      return placeStreet(state, cmd.x, cmd.y);
    case 'markPlot':
      return markPlot(state, cmd.x, cmd.y);
    case 'placeBuilding':
      return placeBuilding(state, cmd.kind, cmd.x, cmd.y, cmd.house);
    case 'setCozy':
      state.settings.cozy = cmd.cozy;
      return null;
  }
}
