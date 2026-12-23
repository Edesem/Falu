import { calendarOf } from '../sim/calendar';
import { builderSite } from '../sim/houseUpgrades';
import { JOB_SPECS } from '../sim/jobs';
import { WORK_DAY } from '../sim/orders';
import type { GameState, Job, Villager } from '../sim/state';

/** The movements a standing villager can be seen making. Walking is not one: whoever moves, walks. */
export const ACTIVITIES = ['rest', 'chop', 'hoe', 'reap', 'pick', 'hammer', 'fish', 'tend', 'craft', 'fiddle', 'dance'] as const;
export type Activity = (typeof ACTIVITIES)[number];

const BY_JOB: Record<Job, Activity> = {
  farmer: 'hoe',
  fisher: 'fish',
  woodcutter: 'chop',
  miner: 'chop',
  gatherer: 'pick',
  reedCutter: 'reap',
  clayDigger: 'hoe',
  builder: 'hammer',
  spinner: 'craft',
  shepherd: 'tend',
  woolSpinner: 'craft',
  embroiderer: 'craft',
  musician: 'fiddle',
  smith: 'hammer',
  miller: 'craft',
  baker: 'craft',
  milker: 'craft',
  cheesemaker: 'craft',
  idle: 'rest',
};

/** The trade a gatherer's order amounts to, which gives them its tool and movement. */
const BY_NODE = { tree: 'woodcutter', stone: 'miner', outcrop: 'miner', bush: 'gatherer', sheep: 'shepherd' } as const;

/** The trade someone is really working at: a direct order to gather or build counts over their job. */
export function workOf(v: Pick<Villager, 'job' | 'task'>): Job {
  if (v.task?.type === 'gather') return BY_NODE[v.task.kind];
  if (v.task?.type === 'build') return 'builder';
  return v.job;
}

/** What someone standing still is doing at a fraction of the day: their work during working hours, otherwise resting. */
export function activityOf(s: GameState, v: Villager, dayFraction: number): Activity {
  if (dayFraction >= WORK_DAY.leaveWork) return 'rest';
  const t = v.task;
  // Gatherers sent out early and builders on an open site start before the usual hour (see `stepWork`).
  const early = t?.type === 'gather' ? t.early : workOf(v) === 'builder';
  if (dayFraction < WORK_DAY.atWork && !early) return 'rest';
  if (t?.type === 'go') return 'rest';
  if (t?.type === 'gather') return t.leg === 'work' ? BY_JOB[workOf(v)] : 'rest';
  if (t?.type === 'build') return 'hammer';
  if (v.job === 'idle') return 'rest';
  // On a round they work only when they are at the tree or in the field, not while carrying or once done.
  if (v.round?.job === v.job) return v.round.leg === 'work' ? BY_JOB[v.job] : 'rest';
  if (v.job === 'builder' && v.paving) return v.paving.t >= 1 ? 'hammer' : 'rest';
  if (v.job === 'builder') return builderSite(s) ? 'hammer' : 'rest';
  // Work that yields nothing this season (fields in winter) is not done.
  if (JOB_SPECS[v.job]?.perDay[calendarOf(s.day).season] === 0) return 'rest';
  return BY_JOB[v.job];
}

/** What the company on the green does while a festival lasts: the musicians play, the others dance. */
export function festivalActivity(v: Pick<Villager, 'job'>): Activity {
  return v.job === 'musician' ? 'fiddle' : 'dance';
}
