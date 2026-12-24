/**
 * A road or bridge built together with a neighbour (design doc, Neighbouring villages: "build a shared bridge or road"):
 * each side gives its half, and trade between the two is better for good. It cannot be called off. The numbers are
 * `regional.joint` in balance.json.
 */
import balance from './balance.json';
import { lendable, lendVillager } from './events';
import { befriend, friendshipOf } from './friendship';
import { villageCentre } from './orders';
import { regionalOf } from './regional';
import { grantRenown } from './renown';
import { addLog, type GameState } from './state';
import { segmentCrossesStream } from './streams';

const J = balance.regional.joint;

export type ProjectKind = 'road' | 'bridge';

/** A bridge where a river lies between the two villages, else a road. */
export function projectKind(state: GameState, i: number): ProjectKind {
  const { x, y } = state.neighbours[i];
  const home = villageCentre(state);
  return (state.map.streams ?? []).some((s) => s.kind === 'river' && segmentCrossesStream(s, home, [x, y])) ? 'bridge' : 'road';
}

export const projectCost = (state: GameState, i: number) => J.cost[projectKind(state, i)];

/** Why neighbour `i` cannot be offered a joint project now, or null. */
export function projectProblem(state: GameState, i: number): string | null {
  const n = state.neighbours[i];
  if (n?.foundOn === undefined) return 'There is no such neighbour';
  if (n.road) return `A ${n.road.kind} already joins us`;
  if (state.regional?.project) return 'One joint work at a time';
  if (friendshipOf(n) < J.from) return 'They do not know us well enough yet';
  const short = Object.entries(projectCost(state, i)).find(([r, amount]) => state.resources[r as 'wood' | 'stone'] < amount);
  if (short) return `Not enough ${short[0]}`;
  if (lendable(state, J.workers).length < J.workers) return 'Not enough grown-ups are free to go';
  return null;
}

export function startProject(state: GameState, i: number): string | null {
  const problem = projectProblem(state, i);
  if (problem) return problem;
  const kind = projectKind(state, i);
  for (const [r, amount] of Object.entries(J.cost[kind])) state.resources[r as 'wood' | 'stone'] -= amount;
  for (const v of lendable(state, J.workers)) lendVillager(state, v, J.days, true);
  regionalOf(state).project = { neighbour: i, kind, until: state.day + J.days };
  addLog(state, 'people', `Work begins on a ${kind} to ${state.neighbours[i].name}; they give the same as we do.`);
  return null;
}

/** The road or bridge stands, once its days are done. */
export function settleProject(state: GameState): void {
  const project = state.regional?.project;
  if (!project || state.day < project.until) return;
  delete state.regional!.project;
  const n = state.neighbours[project.neighbour];
  n.road = { kind: project.kind, builtOn: state.day };
  befriend(state, project.neighbour, J.friendship, 'project', `We built a ${project.kind} together.`);
  grantRenown(state, J.renown, 'a work done together');
  const text = `The ${project.kind} to ${n.name} is finished.`;
  state.news.push(text);
  addLog(state, 'event', text, { chronicle: true });
}
