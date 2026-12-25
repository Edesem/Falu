import * as THREE from 'three';
import type { GameState } from '../sim/state';
import { isGameKey } from '../ui/useKeyboardControls';

/** Keys that pan the camera, as [forward, right] steps relative to where the camera looks. */
const PAN_KEYS: Record<string, [number, number]> = {
  KeyW: [1, 0],
  ArrowUp: [1, 0],
  KeyS: [-1, 0],
  ArrowDown: [-1, 0],
  KeyA: [0, -1],
  ArrowLeft: [0, -1],
  KeyD: [0, 1],
  ArrowRight: [0, 1],
};

type Ground = { x: number; z: number };

/**
 * How far to move the camera over the ground for the held keys: `distance` along the
 * combined direction, where `forward` is the unit direction the camera faces on the ground.
 */
export function panStep(held: ReadonlySet<string>, forward: Ground, distance: number): Ground {
  let f = 0;
  let r = 0;
  for (const code of held) {
    const step = PAN_KEYS[code];
    if (step) {
      f += step[0];
      r += step[1];
    }
  }
  const len = Math.hypot(f, r);
  if (len === 0) return { x: 0, z: 0 };
  // Right of the forward direction on the ground, with y up.
  const right = { x: -forward.z, z: forward.x };
  const k = distance / len;
  // "+ 0" turns -0 into 0.
  return { x: (forward.x * f + right.x * r) * k + 0, z: (forward.z * f + right.z * r) * k + 0 };
}

/** The pan keys currently held down, so the camera glides while a key is held. */
export class HeldKeys {
  readonly codes = new Set<string>();

  /** `blocked` is true while a dialog is up: the map behind it stays still. */
  constructor(private readonly blocked: () => boolean = () => false) {}

  /** The keys that should move the camera right now. */
  pressed(): ReadonlySet<string> {
    return this.blocked() ? new Set() : this.codes;
  }

  handle(e: KeyboardEvent): void {
    // Chrome autofill sends keydown events without a code.
    if (typeof e.code !== 'string') return;
    // macOS sends no keyup for a key released while Cmd is held, so let go of everything.
    if (e.metaKey || e.code.startsWith('Meta')) {
      this.clear();
      return;
    }
    if (!(e.code in PAN_KEYS)) return;
    if (e.type === 'keyup') {
      this.codes.delete(e.code);
      return;
    }
    // A menu that used the key (an arrow between tabs) says so with preventDefault.
    if (e.defaultPrevented || !isGameKey(e) || this.blocked()) return;
    // Arrow keys would otherwise scroll the page.
    if (e.code.startsWith('Arrow')) e.preventDefault();
    this.codes.add(e.code);
  }

  clear(): void {
    this.codes.clear();
  }
}

/** Left belongs to the map: it selects (a click or a dragged box), places or paints. Middle-drag pans, and so does left-drag with Alt held. */
export function mouseButtonsFor(altHeld = false) {
  return {
    LEFT: altHeld ? THREE.MOUSE.PAN : null,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.ROTATE,
  };
}

/**
 * What fingers do to the camera: one moves the map, two zoom and turn it. The path tool draws with one finger, so only two
 * reach the camera then. A finger holding a sheep or a villager does not move the map either, but the camera still has to see it, so that
 * a second finger makes a proper pinch.
 */
export function touchesFor(tool: string | undefined, holding = false): { ONE: THREE.TOUCH | null; TWO: THREE.TOUCH } {
  if (tool === 'path' || tool === 'field') return { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
  return { ONE: holding ? null : THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
}

/**
 * The fingers that came down on the map. One joining another makes a pinch, which is the camera's; a finger resting on a
 * panel does not count, so tapping the map beside it still works.
 */
export class Fingers {
  private readonly ids = new Set<number>();

  /** Notes a press on the map, and says whether it joins a finger already there. */
  down(e: { pointerType: string; pointerId: number }): boolean {
    if (e.pointerType !== 'touch') return false;
    const joins = this.ids.size > 0;
    this.ids.add(e.pointerId);
    return joins;
  }

  up(pointerId: number): void {
    this.ids.delete(pointerId);
  }

  clear(): void {
    this.ids.clear();
  }
}

/** Pointer travel in CSS pixels beyond which a press counts as a drag, not a click. */
const CLICK_SLOP = 5;

export function isClick(down: { x: number; y: number }, up: { x: number; y: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= CLICK_SLOP;
}

/** A left press on the map selects what is under it on release, unless it became a drag or a tool is in hand. */
export function selectsOnRelease(
  down: { x: number; y: number } | null,
  up: { x: number; y: number },
  button: number,
  toolInHand: boolean,
): boolean {
  return button === 0 && !!down && !toolInHand && isClick(down, up);
}

/**
 * A tool acts where a left press is let go. A press that could move the map instead (a finger, or with Alt held) must not
 * have become a drag; a plain mouse drag moves nothing, so it still places where it ends.
 */
export function appliesOnRelease(down: { x: number; y: number; mayPan: boolean } | null, up: { x: number; y: number }, button: number): boolean {
  return button === 0 && !!down && (!down.mayPan || isClick(down, up));
}

/**
 * A mouse sends `pointerup` only for the last button let go. The left one let go while another is still held arrives as a
 * `pointermove` naming it, with it gone from `buttons`.
 */
export function leftLetGoInChord(e: { button: number; buttons: number }): boolean {
  return e.button === 0 && (e.buttons & 1) === 0;
}

/** A right press released where it started (not a drag to turn the camera): an order, as in classic strategy games. */
export function ordersOnRelease(
  down: { x: number; y: number } | null,
  up: { x: number; y: number },
  button: number,
  toolInHand: boolean,
): boolean {
  return button === 2 && !!down && !toolInHand && isClick(down, up);
}

/** Whether a key event puts the build tool away: an Esc press, except in photo mode, where Esc only closes the photo. */
export function putsToolAway(e: { type: string; key: string }, photo: boolean): boolean {
  return e.type === 'keydown' && e.key === 'Escape' && !photo;
}

/** Where the camera first looks: the family's house, wherever the village lies, or the middle of the map. */
export function startTarget(s: Pick<GameState, 'buildings' | 'map'>): Ground {
  const home = s.buildings.find((b) => b.kind === 'house');
  return home ? { x: home.x, z: home.y } : { x: s.map.width / 2, z: s.map.height / 2 };
}
