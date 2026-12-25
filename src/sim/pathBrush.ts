/**
 * The path brush: what the player has painted and rubbed out but not yet confirmed. A draft is plain data; nothing in it touches
 * the map until the `buildPaths` command.
 */
import balance from './balance.json';
import { drawPath, erasePaths, isErased, pathSamples, refit, unerased, type Erasure } from './paths';
import { startFromNearSide } from './roadwork';
import { polylineLength, samplePath, type Pt } from './spline';
import type { GameState } from './state';

const P = balance.paths;

export type { Erasure };

export interface BrushStroke {
  /** Control points, as a path on the map has. */
  points: Pt[];
  width: number;
}

export interface PathDraft {
  strokes: BrushStroke[];
  /** What is to be rubbed off the paths already on the map; the draft's own strokes are cut as the eraser passes. */
  erasures: Erasure[];
}

export const emptyDraft = (): PathDraft => ({ strokes: [], erasures: [] });

export const draftIsEmpty = (draft: PathDraft): boolean => !draft.strokes.length && !draft.erasures.length;

const clampWidth = (width: number): number => Math.round(Math.min(P.brush.max, Math.max(P.brush.min, width)) * 1000) / 1000;

/** The brush `steps` sizes wider (negative is narrower), within its limits. */
export const nextBrushWidth = (width: number, steps: number): number => clampWidth(width + steps * P.brush.step);

/** The draft after one pass of the eraser. */
export function eraseDraft(state: GameState, draft: PathDraft, erasure: Erasure): PathDraft {
  const strokes = draft.strokes.flatMap((stroke) => {
    const samples = samplePath(stroke.points, P.sampleStep);
    if (!samples.some((p) => isErased([erasure], p))) return [stroke];
    return unerased(state, samples, [erasure]).map((run) => ({ points: refit(run.samples), width: stroke.width }));
  });
  const onMap = state.map.paths.some((path) => pathSamples(path).some((p) => isErased([erasure], p)));
  return { strokes, erasures: onMap ? [...draft.erasures, erasure] : draft.erasures };
}

/** The stretches of the paths on the map that confirming would rub out, to show the player. */
export function erasedParts(state: GameState, draft: PathDraft): BrushStroke[] {
  const out: BrushStroke[] = [];
  if (!draft.erasures.length) return out;
  for (const path of state.map.paths) {
    const samples = pathSamples(path);
    if (!samples.some((p) => isErased(draft.erasures, p))) continue;
    // Whatever will not survive, the short leftovers included.
    const kept = new Set(unerased(state, samples, draft.erasures).flatMap((run) => run.samples));
    let run: Pt[] = [];
    for (const p of [...samples, null]) {
      if (p && !kept.has(p)) run.push(p);
      else {
        if (polylineLength(run) > 0) out.push({ points: run, width: path.width });
        run = [];
      }
    }
  }
  return out;
}

/** Marks the painted strokes out for the builders and rubs out what was erased: all of it, or nothing and the reason why. */
export function buildPaths(state: GameState, draft: PathDraft): string | null {
  if (draftIsEmpty(draft)) return 'Paint a path first';
  const before = { paths: [...state.map.paths], nodes: state.nodes, nextId: state.nextId };
  const undo = (reason: string) => {
    state.map.paths = before.paths;
    state.nodes = before.nodes;
    state.nextId = before.nextId;
    return reason;
  };
  const fresh = new Set<number>();
  for (const stroke of draft.strokes) {
    const refusal = drawPath(state, stroke.points, { planned: true, width: clampWidth(stroke.width), snap: false });
    if (refusal) return undo(refusal);
    fresh.add(state.map.paths[state.map.paths.length - 1].id);
    startFromNearSide(state);
  }
  const refusal = erasePaths(state, draft.erasures, fresh);
  if (refusal) return undo(refusal);
  // A cut piece with nothing paved yet may now begin where nobody can walk to.
  state.map.paths.forEach((path, i) => {
    if (path.built === 0 && !fresh.has(path.id) && !before.paths.includes(path)) startFromNearSide(state, i);
  });
  return null;
}
