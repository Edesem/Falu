/**
 * The field tool's drawing before it is done: its corners, snapping, the dragged rectangle and the words under it. Plain
 * values, so the view and the bar over the dock share one drawing and it can be tested without either.
 */
import balance from '../sim/balance.json';
import { canAfford } from '../sim/building';
import type { Command } from '../sim/commands';
import { fieldArea } from '../sim/fields';
import { edgesOf, ringsOf } from '../sim/fieldShape';
import { planCut, planField } from '../sim/fieldWork';
import type { Pt } from '../sim/geom';
import { pathSamples } from '../sim/paths';
import { RESOURCES, type GameState, type Resources } from '../sim/state';
import { fmtCost } from '../ui/labels';

const F = balance.fields;
/** A second click this near the last corner closes the shape. */
const AGAIN = 0.25;
/** How near a dragged rectangle's start must be to a field or path edge to take its angle. */
const ALIGN_REACH = 2;

export interface FieldTool {
  type: 'field';
  mode: 'add' | 'cut';
  /** The corners set so far. */
  points: Pt[];
  /** The outline being pointed at: the corners with the pointer's, or a rectangle being dragged. */
  hover?: Pt[];
}

export const fieldTool = (mode: 'add' | 'cut' = 'add'): FieldTool => ({ type: 'field', mode, points: [] });

/** The outline to show and to judge. */
export const draftOutline = (tool: FieldTool): Pt[] => tool.hover ?? tool.points;

const near = (a: Pt, b: Pt, reach: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= reach;

/** The drawing with one more corner; `closed` is the finished outline once it is closed. */
export function addCorner(points: Pt[], p: Pt): { points: Pt[]; closed?: Pt[] } {
  const last = points.at(-1);
  if (points.length >= 3 && (near(p, points[0], F.snap) || near(p, last!, AGAIN))) return { points, closed: points };
  if (last && near(p, last, AGAIN)) return { points };
  return { points: [...points, p] };
}

export const undoCorner = (points: Pt[]): Pt[] => points.slice(0, -1);

/** What Esc leaves: the tool with its drawing dropped, or nothing when there was no drawing. */
export function stepBack(tool: FieldTool): FieldTool | null {
  return tool.points.length || tool.hover ? fieldTool(tool.mode) : null;
}

/** The tool showing the corner under the pointer. */
export function hoverDraft(tool: FieldTool, p: Pt | null): FieldTool {
  return { ...tool, hover: p && tool.points.length ? [...tool.points, p] : undefined };
}

/** Whether the outline being pointed at has changed enough to draw again: any corner, as a rectangle's last need not move. */
export function hoverMoved(before: Pt[] | undefined, after: Pt[] | undefined): boolean {
  if (before?.length !== after?.length) return true;
  return !!before && before.some((p, i) => !near(p, after![i], 0.04));
}

/** The drawing once the pointer is off it, keeping only its set corners; null when there is nothing to drop. */
export function dropHover(tool: FieldTool): FieldTool | null {
  return tool.hover ? { ...tool, hover: undefined } : null;
}

/** What a key does while drawing: `leave` it to whatever else has it (a dialog, a button of the bar), or null if it is none of ours. */
export function fieldKey(key: string, { dialog, inBar }: { dialog: boolean; inBar: boolean }): 'back' | 'undo' | 'finish' | 'leave' | null {
  const act = key === 'Escape' ? 'back' : key === 'Backspace' ? 'undo' : key === 'Enter' ? 'finish' : null;
  // Esc presses no button, so it still drops the drawing from the bar.
  return act && (dialog || (inBar && act !== 'back')) ? 'leave' : act;
}

const fieldsOf = (s: GameState) => s.buildings.filter((b) => b.kind === 'field');

/** The nearest point to `p` on a segment. */
function onSegment(p: Pt, a: Pt, b: Pt): Pt {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return [a[0] + dx * t, a[1] + dy * t];
}

/** A point moved onto a field's corner, or failing that its edge, when it is near one. */
export function snapPoint(s: GameState, p: Pt): { point: Pt; snapped: boolean } {
  let best: Pt | undefined;
  let far = F.snap;
  const take = (q: Pt) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d <= far) [best, far] = [q, d];
  };
  const fields = fieldsOf(s).map(ringsOf);
  for (const rings of fields) for (const ring of rings) ring.forEach(take);
  if (!best) for (const rings of fields) for (const [a, b] of edgesOf(rings)) take(onSegment(p, a, b));
  return best ? { point: best, snapped: true } : { point: p, snapped: false };
}

/** The rectangle dragged from one corner to the opposite one, turned to the field or path edge it starts beside. */
export function dragRectangle(s: GameState, from: Pt, to: Pt): Pt[] {
  let angle = 0;
  let far = ALIGN_REACH;
  const consider = (a: Pt, b: Pt) => {
    const q = onSegment(from, a, b);
    const d = Math.hypot(q[0] - from[0], q[1] - from[1]);
    if (d < far && !near(a, b, 0.05)) [angle, far] = [Math.atan2(b[1] - a[1], b[0] - a[0]), d];
  };
  for (const b of fieldsOf(s)) for (const [a, c] of edgesOf(ringsOf(b))) consider(a, c);
  for (const path of s.map.paths) {
    const line = pathSamples(path);
    for (let i = 0; i + 1 < line.length; i++) consider(line[i], line[i + 1]);
  }
  const [c, sin] = [Math.cos(angle), Math.sin(angle)];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const along = dx * c + dy * sin;
  const across = dy * c - dx * sin;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const at = (u: number, v: number): Pt => [round(from[0] + u * c - v * sin), round(from[1] + u * sin + v * c)];
  return [at(0, 0), at(along, 0), at(along, across), at(0, across)];
}

const metres = (area: number) => Math.round(area * 25);
const farmers = (n: number) => `${n} ${n === 1 ? 'farmer' : 'farmers'}`;
const given = (r: Partial<Resources>) => (RESOURCES.some((k) => r[k]) ? fmtCost(r) : 'nothing');

/** What the drawing would do, in a line, and whether it can be done. */
export function draftReadout(s: GameState, tool: FieldTool): { ok: boolean; text: string } {
  const points = draftOutline(tool);
  if (points.length < 3) {
    return { ok: false, text: tool.mode === 'add' ? 'Set the corners, or drag out a rectangle' : 'Draw round the part to cut away' };
  }
  if (tool.mode === 'cut') {
    const plan = planCut(s, points);
    if ('problem' in plan) return { ok: false, text: plan.problem };
    const lost = plan.idle ? ` · ${farmers(plan.idle)} will have no field` : '';
    return { ok: true, text: `Removes ${metres(plan.area)} m² · gives back ${given(plan.refund)}${lost}` };
  }
  const plan = planField(s, points);
  if ('problem' in plan) return { ok: false, text: plan.problem };
  if (!canAfford(s, plan.cost)) return { ok: false, text: `Not enough materials: needs ${fmtCost(plan.cost)}` };
  const { area, places } = plan.total;
  const text = plan.joins
    ? `Adds ${metres(plan.area)} m² · field becomes ${metres(area)} m², ${farmers(places)} · ${fmtCost(plan.cost)}`
    : `${metres(area)} m² · ${farmers(places)} · ${fmtCost(plan.cost)}`;
  return { ok: true, text };
}

/** Carries a finished outline out. Returns why it was refused, or what there is to say about it. */
export function finishDraft(game: { state: GameState; dispatch: (cmd: Command) => string | null }, mode: FieldTool['mode'], points: Pt[]): string | null {
  return game.dispatch({ type: mode === 'add' ? 'drawField' : 'cutField', points });
}

/** The ground a field has, in m². */
export const fieldMetres = (b: Parameters<typeof fieldArea>[0]): number => metres(fieldArea(b));
