import balance from '../sim/balance.json';
import { emptyDraft, erasedParts, type PathDraft } from '../sim/pathBrush';
import { firstBlockedSample, pathSamples, unerased } from '../sim/paths';
import { polylineLength, rdp, samplePath } from '../sim/spline';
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

/** The samples of every line a new stroke may join: what stays of the paths on the map, and what is painted already. */
function joinable(state: GameState, draft: PathDraft): { x: number; y: number }[][] {
  const lines = [
    ...state.map.paths.flatMap((path) => unerased(state, pathSamples(path), draft.erasures).map((run) => run.samples)),
    ...draft.strokes.map((stroke) => samplePath(stroke.points, P.sampleStep)),
  ];
  return lines.map((line) => line.map(([x, y]) => ({ x, y })));
}

/** What the brush shows while painting: the snapped control points, the curve through them and where it must stop. */
export function previewStroke(state: GameState, stroke: readonly Pt[], { width = P.width, draft = emptyDraft() } = {}): StrokePreview {
  if (stroke.length < 2) return { control: stroke.map((p) => [p.x, p.y]), samples: [], invalidFrom: null, reason: null };
  const snapped = snapEnds(stroke, joinable(state, draft), P.snapRadius);
  const control = snapped.map((p): Tuple => [p.x, p.y]);
  const samples = samplePath(control, P.sampleStep);
  const blocked = firstBlockedSample(state, samples, width);
  return { control, samples, invalidFrom: blocked?.index ?? null, reason: blocked?.reason ?? null };
}

/**
 * The control points a released stroke leaves in the draft: all of them if the way is clear, otherwise the curve cut just before
 * the first blocked sample (nothing if less than a short stretch is free).
 */
export function committedPoints(state: GameState, preview: StrokePreview, width = P.width): Tuple[] | null {
  if (preview.control.length < 2) return null;
  if (preview.invalidFrom === null) return preview.control;
  // Re-fitting a spline through the cut samples can swing a little wider than the samples: back off until it is clear.
  for (let cut = preview.invalidFrom; cut >= 2; cut -= 2) {
    const points = rdp(preview.samples.slice(0, cut), CUT_EPSILON);
    if (points.length < 2) continue;
    if (firstBlockedSample(state, samplePath(points, P.sampleStep), width) === null) return points;
  }
  return null;
}

/** The draft with a finished stroke in it, and why it is not all there (or not there at all). */
export function paintStroke(state: GameState, draft: PathDraft, stroke: readonly Pt[], width: number): { draft: PathDraft; reason: string | null } {
  const preview = previewStroke(state, stroke, { width, draft });
  const points = committedPoints(state, preview, width);
  if (!points || polylineLength(samplePath(points, P.sampleStep)) < P.minLength) return { draft, reason: preview.reason ?? 'Drag to paint a path' };
  return { draft: { ...draft, strokes: [...draft.strokes, { points, width }] }, reason: preview.reason };
}

export interface BrushRibbon {
  kind: 'paint' | 'erase';
  samples: Tuple[];
  width: number;
  /** The first sample that can no longer be built (something has moved in since it was painted), or null. */
  blockedFrom: number | null;
}

/** What a draft looks like on the ground: its strokes, then the stretches of path it would rub out. */
export function draftRibbons(state: GameState, draft: PathDraft): BrushRibbon[] {
  const painted = draft.strokes.map(({ points, width }): BrushRibbon => {
    const samples = samplePath(points, P.sampleStep);
    return { kind: 'paint', samples, width, blockedFrom: firstBlockedSample(state, samples, width)?.index ?? null };
  });
  const erased = erasedParts(state, draft).map(({ points, width }): BrushRibbon => ({ kind: 'erase', samples: points, width, blockedFrom: null }));
  return [...painted, ...erased];
}

/** What a pointer release does to a brush stroke: keep it only for the primary button with the path tool still in hand. */
export function strokeReleaseAction(button: number, tool: { type: string } | null): 'finish' | 'drop' {
  return button === 0 && tool?.type === 'path' ? 'finish' : 'drop';
}
