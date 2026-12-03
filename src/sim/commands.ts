import { canWork, isInFamilyTrade } from './jobs';
import { ageGroupOf, familyOf, type GameState, type Job, type Villager, type WorkJob } from './state';

export type Command =
  | { type: 'changeJobCount'; job: WorkJob; delta: 1 | -1 }
  | { type: 'setJob'; villagerId: number; job: Job };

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

export function applyCommand(state: GameState, cmd: Command): void {
  switch (cmd.type) {
    case 'changeJobCount': {
      const v = cmd.delta > 0 ? pickForJob(state, cmd.job) : pickToRelease(state, cmd.job);
      if (v) v.job = cmd.delta > 0 ? cmd.job : 'idle';
      return;
    }
    case 'setJob': {
      const v = state.villagers.find((x) => x.id === cmd.villagerId);
      if (!v) return;
      if (cmd.job !== 'idle' && !canWork(v)) return;
      v.job = cmd.job;
      return;
    }
  }
}
