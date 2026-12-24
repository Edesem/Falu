/**
 * Putting a villager on a building, as a drag onto it does: whoever is dropped on a site goes to build it, and whoever
 * is dropped on a workplace takes up the work done there.
 */
import type { Command } from './commands';
import { canWork, hasRoomFor, skillBonuses } from './jobs';
import { BUILDING_SPECS } from './map';
import { findSite, isBuilding, siteDone } from './sites';
import type { GameState, Villager, WorkJob } from './state';

/** The command that puts them on the building or plot `id`, `null` when they are at it already, or why they cannot. */
export function assignment(state: GameState, v: Villager, id: number, dayFraction?: number): Command | string | null {
  const site = findSite(state, id);
  if (!site) return 'Nothing like that to work';
  if (!siteDone(site)) return { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id, dayFraction } };
  if (!canWork(v)) return 'Too young to work';
  const setJob = (job: WorkJob): Command => ({ type: 'setJob', villagerId: v.id, job, dayFraction });
  if (!isBuilding(site)) return 'Nobody works there';
  // Repairs and house upgrades are the builders' work.
  const jobs = site.upgrade ? (['builder'] as WorkJob[]) : (Object.keys(BUILDING_SPECS[site.kind].jobs ?? {}) as WorkJob[]);
  if (jobs.length === 0) return 'Nobody works there';
  if (jobs.includes(v.job as WorkJob)) return null;
  const skills = skillBonuses(state, v);
  const worth = (job: WorkJob) => skills.find((b) => b.job === job)?.total ?? 0;
  const free = jobs.filter((job) => hasRoomFor(state, job)).sort((a, b) => worth(b) - worth(a));
  return free.length > 0 ? setJob(free[0]) : 'No free places for this job — build more';
}
