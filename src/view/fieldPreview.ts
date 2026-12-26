/** The field tool's drawing as it lies on the ground: its outline and corners, and the ground it would change. */
import * as THREE from 'three';
import { cutShape, ringsOf, type Shape } from '../sim/fieldShape';
import { planCut, planField } from '../sim/fieldWork';
import type { GameState } from '../sim/state';
import { markOverlay } from './aoLayer';
import { field } from './crops';
import { draftOutline, draftReadout, type FieldTool } from './fieldDraft';
import { outlineGeometry } from './fieldOutline';
import { geo, markShared } from './materials';

const WIDTH = 0.08;
const LIFT = 0.08;

/** Seen through the lie of the land, so a hill never hides part of the drawing. */
const overlay = (color: string, opacity: number) =>
  markShared(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));

const EDGE = { ok: overlay('#8dff8d', 0.95), bad: overlay('#ff6a5a', 0.95) };
const FILL = { add: overlay('#4fd34f', 0.35), cut: overlay('#f08a2a', 0.45), bad: overlay('#e0473a', 0.3) };
const DOT = overlay('#ffffff', 0.9);

/** A flat filling of some outlines, each corner on the ground. */
function fillGeometry(shapes: Shape[], heightAt: (x: number, y: number) => number): THREE.BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  for (const [outer, ...holes] of shapes) {
    const flat = [outer, ...holes].map((ring) => ring.map(([x, y]) => new THREE.Vector2(x, y)));
    const first = at.length / 3;
    for (const p of flat.flat()) at.push(p.x, heightAt(p.x, p.y) + LIFT, p.y);
    for (const t of THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1))) index.push(...t.map((i) => first + i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

/** The ground the drawing would change: what is new of an addition, or what a cut takes. */
function changed(s: GameState, tool: FieldTool): Shape[] {
  const points = draftOutline(tool);
  if (tool.mode === 'add') {
    const plan = planField(s, points, tool.kind);
    return 'problem' in plan ? [] : plan.pieces.map((p) => p.rings);
  }
  const plan = planCut(s, points, tool.kind);
  if ('problem' in plan) return [];
  return plan.cuts.flatMap(({ field, kept }) => (kept.length ? (cutShape(ringsOf(field), ...kept) ?? []) : [ringsOf(field)]));
}

/**
 * One of everything a drawing is shown with, and a harvested field for its stooks, to have their shaders built before the
 * first drawing or autumn needs them.
 */
export function fieldShaders(): THREE.Group {
  const g = new THREE.Group();
  for (const material of [EDGE.ok, EDGE.bad, FILL.add, FILL.cut, FILL.bad, DOT]) {
    const mesh = new THREE.Mesh(geo('draftDot', () => new THREE.SphereGeometry(0.09, 8, 6)), material);
    markOverlay(mesh);
    g.add(mesh);
  }
  field(g, { id: -1, kind: 'field', x: 0, y: 0, rot: 0, w: 3, h: 3, required: 1, progress: 1, done: true }, 'autumn', 1);
  return g;
}

export function fieldPreview(s: GameState, tool: FieldTool, heightAt: (x: number, y: number) => number): THREE.Group {
  const g = new THREE.Group();
  const add = (mesh: THREE.Mesh, name: string, order: number) => {
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    markOverlay(mesh);
    g.add(mesh);
  };
  const points = draftOutline(tool);
  const { ok } = draftReadout(s, tool);
  if (points.length >= 3) {
    const gone = changed(s, tool);
    // With nothing it can do, the whole drawing is shown refused.
    const shapes = gone.length ? gone : [[points]];
    add(new THREE.Mesh(fillGeometry(shapes, heightAt), ok ? FILL[tool.mode] : FILL.bad), 'fill', 3);
  }
  if (points.length >= 2) {
    const lifted = (x: number, y: number) => heightAt(x, y) + LIFT + 0.01;
    add(new THREE.Mesh(outlineGeometry([points], WIDTH, lifted), ok || points.length < 3 ? EDGE.ok : EDGE.bad), 'edge', 4);
  }
  for (const [x, y] of tool.points) {
    const dot = new THREE.Mesh(geo('draftDot', () => new THREE.SphereGeometry(0.09, 8, 6)), DOT);
    dot.position.set(x, heightAt(x, y) + LIFT, y);
    add(dot, 'corner', 5);
  }
  return g;
}
