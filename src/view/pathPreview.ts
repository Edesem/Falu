import balance from '../sim/balance.json';
import { firstBlockedSample, pathSamples } from '../sim/paths';
import { rdp, samplePath } from '../sim/spline';
import type { GameState } from '../sim/state';
import { snapEnds, type Pt } from './pathInput';

const P = balance.paths;

type Tuple = [number, number];

/** How far a path cut at an obstacle may stray from the line the player drew. */
const CUT_EPSILON = P.cutTolerance;

export interface StrokePreview {
  /** The stroke's control points after snapping its ends to existing paths. */
  control: Tuple[];
  /** The smooth curve through them, spaced `paths.sampleStep` apart. */
  samples: Tuple[];
  /** Index of the first sample the path cannot cross (null if all are fine), and why. */
  invalidFrom: number | null;
  reason: string | null;
}

/** What the path tool shows while dragging: the snapped control points, the curve through them and where it must stop. */
export function previewStroke(state: GameState, stroke: readonly Pt[]): StrokePreview {
  if (stroke.length < 2) return { control: stroke.map((p) => [p.x, p.y]), samples: [], invalidFrom: null, reason: null };
  const snapped = snapEnds(stroke, state.map.paths.map((p) => pathSamples(p).map(([x, y]) => ({ x, y }))), P.snapRadius);
  const control = snapped.map((p): Tuple => [p.x, p.y]);
  const samples = samplePath(control, P.sampleStep);
  const blocked = firstBlockedSample(state, samples);
  return { control, samples, invalidFrom: blocked?.index ?? null, reason: blocked?.reason ?? null };
}

/**
 * The control points to send to `drawPath` when the stroke is released: all of them if the path is clear,
 * otherwise the curve cut just before the first blocked sample (nothing if less than a short stretch is free).
 */
export function committedPoints(state: GameState, preview: StrokePreview): Tuple[] | null {
  if (preview.control.length < 2) return null;
  if (preview.invalidFrom === null) return preview.control;
  // Re-fitting a spline through the cut samples can swing a little wider than the samples: back off until it is clear.
  for (let cut = preview.invalidFrom; cut >= 2; cut -= 2) {
    const points = rdp(preview.samples.slice(0, cut), CUT_EPSILON);
    if (points.length < 2) continue;
    if (firstBlockedSample(state, samplePath(points, P.sampleStep)) === null) return points;
  }
  return null;
}

/** What a pointer release does to a path stroke: commit it only for the primary button with the path tool still in hand. */
export function strokeReleaseAction(button: number, tool: { type: string } | null): 'finish' | 'drop' {
  return button === 0 && tool?.type === 'path' ? 'finish' : 'drop';
}
