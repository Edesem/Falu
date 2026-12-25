/**
 * The path brush on the ground: the drag being painted or rubbed out, the draft it adds up to, and the ring showing the brush's size.
 * What a drag does to the draft is decided by `pathPreview.ts` and `sim/pathBrush.ts`; this turns pointer points into those and draws.
 */
import * as THREE from 'three';
import balance from '../sim/balance.json';
import { emptyDraft, eraseDraft, type PathDraft } from '../sim/pathBrush';
import type { Pt } from '../sim/spline';
import type { GameState } from '../sim/state';
import { terrainHeight } from '../sim/terrain';
import { markOverlay } from './aoLayer';
import { PathStroke } from './pathInput';
import { draftRibbons, paintStroke, previewStroke, type BrushRibbon } from './pathPreview';
import { ribbonGeometry } from './pathRibbon';

const P = balance.paths;

const CLEAR = new THREE.Color('#4fd34f');
const RED = new THREE.Color('#e0473a');
const PAINTED = new THREE.Color('#f2d27a');
const RING = new THREE.Color('#fff6dc');
const RING_STEPS = 32;

export interface Brush {
  erase: boolean;
  width: number;
}

type ShownTool = { type: string; erase?: boolean; draft?: PathDraft } | null;

type Drag =
  | { erase: false; width: number; draft: PathDraft; stroke: PathStroke }
  | { erase: true; width: number; draft: PathDraft; trail: Pt[] };

export function createPathBrushView() {
  const group = new THREE.Group();
  group.name = 'path-brush';
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = (order: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), material);
    markOverlay(m);
    m.renderOrder = order;
    m.frustumCulled = false;
    m.visible = false;
    return m;
  };
  const ring = mesh(3);
  group.add(ring);
  const ribbons: THREE.Mesh[] = [];

  let drag: Drag | null = null;
  let pointer: Pt | null = null;
  /** What the ribbons were last drawn from, so they are rebuilt only when it changes. */
  let drawnFrom: unknown[] = [];
  let moves = 0;

  function shape(target: THREE.Mesh, state: GameState, samples: Pt[], width: number, soft: number, colourAt: THREE.Color, blockedFrom: number | null, opacity: number, lift: number) {
    const g = ribbonGeometry(samples, width, soft, (x, y) => terrainHeight(state.map, x, y), lift, blockedFrom ?? undefined);
    const colours = new Float32Array(g.alpha.length * 4);
    g.alpha.forEach((a, i) => {
      const c = g.colorMix[i] ? RED : colourAt;
      colours.set([c.r, c.g, c.b, a * opacity], i * 4);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 4));
    geometry.setIndex(new THREE.BufferAttribute(g.indices, 1));
    target.geometry.dispose();
    target.geometry = geometry;
    target.visible = g.positions.length > 0;
  }

  const erasureOf = (d: Extract<Drag, { erase: true }>) => ({ trail: d.trail, radius: d.width / 2 });

  /** The draft as it would be if the drag ended here, and the stroke still being painted. */
  function current(state: GameState, draft: PathDraft): { ribbons: BrushRibbon[]; live: BrushRibbon | null } {
    if (drag?.erase) return { ribbons: draftRibbons(state, eraseDraft(state, drag.draft, erasureOf(drag))), live: null };
    if (!drag) return { ribbons: draftRibbons(state, draft), live: null };
    const control = drag.stroke.control();
    const preview = previewStroke(state, control, { width: drag.width, draft: drag.draft });
    const live: BrushRibbon = { kind: 'paint', samples: preview.samples, width: drag.width, blockedFrom: preview.invalidFrom };
    return { ribbons: draftRibbons(state, drag.draft), live };
  }

  /** Redraws the draft and the ring for the tool in hand; cheap to call every frame. */
  function show(state: GameState, tool: ShownTool, width: number) {
    if (tool?.type !== 'path') {
      for (const m of [ring, ...ribbons]) m.visible = false;
      drawnFrom = [];
      return;
    }
    const from = [state, state.day, state.map.paths.length, tool.draft, moves];
    if (from.some((v, i) => v !== drawnFrom[i])) {
      drawnFrom = from;
      const { ribbons: shown, live } = current(state, tool.draft ?? emptyDraft());
      const all = live ? [...shown, live] : shown;
      while (ribbons.length < all.length) {
        ribbons.push(mesh(2));
        group.add(ribbons[ribbons.length - 1]);
      }
      ribbons.forEach((m, i) => {
        const r = all[i];
        if (!r) return void (m.visible = false);
        const colour = r.kind === 'erase' ? RED : r === live ? CLEAR : PAINTED;
        shape(m, state, r.samples, r.width, P.softEdge, colour, r.blockedFrom, r.kind === 'erase' ? 0.7 : 0.6, r.kind === 'erase' ? 0.035 : 0.03);
      });
    }
    if (!pointer) {
      ring.visible = false;
      return;
    }
    const [x, y] = pointer;
    const radius = (drag?.width ?? width) / 2;
    const circle = Array.from({ length: RING_STEPS + 1 }, (_, i): Pt => {
      const a = (i / RING_STEPS) * Math.PI * 2;
      return [x + Math.cos(a) * radius, y + Math.sin(a) * radius];
    });
    shape(ring, state, circle, 0.05, 0.03, (drag?.erase ?? tool.erase) ? RED : RING, null, 0.9, 0.05);
  }

  /** Feeds the drag a pointer position; `shift` sets straight-line mode, and left out it stays as it was. */
  function move(at: Pt | null, shift?: boolean) {
    pointer = at;
    if (!drag || !at) return;
    if (drag.erase) {
      const last = drag.trail[drag.trail.length - 1];
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) < P.minSpacing) return;
      // A new array each time: the trail may already be in a draft that was handed out.
      drag.trail = [...drag.trail, at];
    } else {
      if (shift !== undefined) drag.stroke.setShiftStraight(shift);
      drag.stroke.pointer({ x: at[0], y: at[1] });
    }
    moves++;
  }

  function end() {
    drag = null;
    moves++;
  }

  return {
    group,
    get active() {
      return drag !== null;
    },
    down(draft: PathDraft | undefined, brush: Brush, at: Pt, shift: boolean) {
      pointer = at;
      const base = { width: brush.width, draft: draft ?? emptyDraft() };
      if (brush.erase) drag = { ...base, erase: true, trail: [at] };
      else {
        const stroke = new PathStroke({ leash: P.leash, minSpacing: P.minSpacing, simplifyEpsilon: P.simplifyEpsilon, snapRadius: P.snapRadius });
        stroke.setShiftStraight(shift);
        stroke.pointer({ x: at[0], y: at[1] });
        drag = { ...base, erase: false, stroke };
      }
      moves++;
    },
    move,
    setStraight(on: boolean) {
      if (drag && !drag.erase) {
        drag.stroke.setShiftStraight(on);
        moves++;
      }
    },
    /** Ends the drag and hands back the draft it leaves; null when nothing was being dragged. */
    finish(state: GameState, at: Pt | null): { draft: PathDraft; reason: string | null } | null {
      if (!drag) return null;
      move(at);
      const done = drag;
      end();
      if (done.erase) return { draft: eraseDraft(state, done.draft, erasureOf(done)), reason: null };
      return paintStroke(state, done.draft, done.stroke.finish(), done.width);
    },
    drop: end,
    hover(at: Pt | null) {
      pointer = at;
    },
    show,
  };
}
