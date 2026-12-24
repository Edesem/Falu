/**
 * Dragging a villager onto a job-board row or a building, from the families list or from the village itself. One press
 * at a time, followed with window listeners, so it goes on across panels that open and close under the pointer.
 *
 * What can be dropped on says so: a job row carries `data-drop-job`, a button that opens a panel to drop into carries
 * `data-drop-open` (held over it, it opens), and the village view hands over its canvas in `map`.
 */
import { useSyncExternalStore } from 'react';
import { isLent } from '../sim/events';
import { ageGroupOf, type GameState, type Job, type Villager } from '../sim/state';
import { isClick } from '../view/cameraPan';

export type DropTarget = { job: Job } | { buildingId: number };

export interface Drag {
  villagerId: number;
  x: number;
  y: number;
  target: DropTarget | null;
}

/** Who can be dragged: those the player gives jobs to, so no child and nobody away on an errand. */
export const canBeDragged = (state: GameState, v: Villager): boolean => ageGroupOf(v) !== 'child' && !isLent(state, v.id);

interface Press {
  villagerId: number;
  pointerId: number;
  start: { x: number; y: number };
}

let press: Press | null = null;
let drag: Drag | null = null;
const listeners = new Set<() => void>();

function publish(next: Drag | null) {
  drag = next;
  document.body.classList.toggle('dragging-villager', !!next);
  for (const l of listeners) l();
}

function targetAt(x: number, y: number): DropTarget | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  if (el === villagerDrag.map?.element) {
    const buildingId = villagerDrag.map.buildingAt(x, y);
    return buildingId === null ? null : { buildingId };
  }
  const job = el.closest<HTMLElement>('[data-drop-job]')?.dataset.dropJob;
  if (job) return { job: job as Job };
  const opener = el.closest<HTMLElement>('[data-drop-open]');
  if (opener && opener.getAttribute('aria-pressed') !== 'true') opener.click();
  return null;
}

function onMove(e: PointerEvent) {
  if (!press || e.pointerId !== press.pointerId) return;
  // Let go while another button is held, the left button's release comes as a move without it.
  if (!(e.buttons & 1)) return onUp(e);
  const at = { x: e.clientX, y: e.clientY };
  if (!drag && isClick(press.start, at)) return;
  publish({ villagerId: press.villagerId, ...at, target: targetAt(at.x, at.y) });
}

function onUp(e: PointerEvent) {
  if (!press || e.pointerId !== press.pointerId) return;
  const dropped = drag && { villagerId: drag.villagerId, target: targetAt(e.clientX, e.clientY) };
  end();
  if (dropped?.target) villagerDrag.onDrop?.(dropped.villagerId, dropped.target);
}

function onCancel(e: PointerEvent) {
  if (press && e.pointerId === press.pointerId) end();
}

/** A second finger makes a pinch of it: the drag is given up. */
function onOtherPress(e: PointerEvent) {
  if (press && e.pointerId !== press.pointerId) giveUp();
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !drag) return;
  // Escape ends the drag only, not the panel under it.
  e.stopImmediatePropagation();
  giveUp();
}

/** A drag that ends where it began must not count as a click on what it began on. */
function swallow(e: MouseEvent) {
  e.stopImmediatePropagation();
  e.preventDefault();
}
/** The browser reports the click just after the release. */
let lifting: ReturnType<typeof setTimeout> | undefined;
const afterRelease = () => {
  lifting = setTimeout(allowClicks, 0);
};
function allowClicks() {
  clearTimeout(lifting); // a timer left by this drag must not lift the next one's guard
  window.removeEventListener('pointerup', afterRelease, true);
  window.removeEventListener('click', swallow, true);
  window.removeEventListener('pointerdown', allowClicks, true);
}

function listen(on: boolean) {
  const set = on ? window.addEventListener : window.removeEventListener;
  set.call(window, 'pointermove', onMove as EventListener);
  set.call(window, 'pointerup', onUp as EventListener);
  set.call(window, 'pointercancel', onCancel as EventListener);
  set.call(window, 'pointerdown', onOtherPress as EventListener, true);
  set.call(window, 'keydown', onKey as EventListener, true);
  set.call(window, 'blur', end);
}

/** Ends the press. `stillDown` when it is given up with the button or finger still on the screen. */
function finish(stillDown: boolean) {
  const wasDragged = !!drag;
  press = null;
  listen(false);
  publish(null);
  if (!wasDragged) return;
  window.addEventListener('click', swallow, true);
  window.addEventListener('pointerdown', allowClicks, true);
  if (stillDown) window.addEventListener('pointerup', afterRelease, true);
  else afterRelease();
}
const end = () => finish(false);
const giveUp = () => finish(true);

export const villagerDrag = {
  /** The village view's canvas, and the building (or plot) under a spot on it. */
  map: null as { element: Element; buildingAt: (x: number, y: number) => number | null } | null,
  onDrop: null as ((villagerId: number, target: DropTarget) => void) | null,

  /** Notes a press on a villager; it becomes a drag once the pointer travels past a click's slop. */
  press(villagerId: number, e: { pointerId: number; button: number; clientX: number; clientY: number }) {
    if (e.button !== 0 || press) return;
    press = { villagerId, pointerId: e.pointerId, start: { x: e.clientX, y: e.clientY } };
    listen(true);
  },

  /** Whether a press on a villager is under way, dragged or not. */
  get held(): boolean {
    return press !== null;
  },

  /** The drag under way, or null. */
  get current(): Drag | null {
    return drag;
  },

  /** Gives up any press, leaving nothing behind. */
  reset() {
    end();
    allowClicks();
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useVillagerDrag(): Drag | null {
  return useSyncExternalStore(subscribe, () => drag);
}
