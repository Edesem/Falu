import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { appliesOnRelease, HeldKeys, isClick, isSecondFinger, mouseButtonsFor, ordersOnRelease, panStep, putsToolAway, selectsOnRelease, startTarget, touchesFor } from './cameraPan';

const key = (type: 'keydown' | 'keyup', code: string, init: Partial<KeyboardEvent> = {}) =>
  ({ type, code, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {}, ...init }) as KeyboardEvent;

describe('camera panning', () => {
  // Camera looking straight down -z (north): forward on the ground is (0, -1).
  const north = { x: 0, z: -1 };

  it('W moves forward, S back, A left, D right relative to the camera', () => {
    expect(panStep(new Set(['KeyW']), north, 1)).toEqual({ x: 0, z: -1 });
    expect(panStep(new Set(['KeyS']), north, 1)).toEqual({ x: 0, z: 1 });
    expect(panStep(new Set(['KeyA']), north, 1)).toEqual({ x: -1, z: 0 });
    expect(panStep(new Set(['KeyD']), north, 1)).toEqual({ x: 1, z: 0 });
  });

  it('arrow keys pan the same way as WASD', () => {
    expect(panStep(new Set(['ArrowUp']), north, 2)).toEqual({ x: 0, z: -2 });
    expect(panStep(new Set(['ArrowRight']), north, 2)).toEqual({ x: 2, z: 0 });
  });

  it('follows the camera when it is rotated', () => {
    // Camera looking along +x: W goes +x, D goes +z.
    const east = { x: 1, z: 0 };
    expect(panStep(new Set(['KeyW']), east, 1)).toEqual({ x: 1, z: 0 });
    const d = panStep(new Set(['KeyD']), east, 1);
    expect(d.x).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(1);
  });

  it('diagonals are no faster than straight lines, and opposite keys cancel', () => {
    const d = panStep(new Set(['KeyW', 'KeyD']), north, 1);
    expect(Math.hypot(d.x, d.z)).toBeCloseTo(1);
    expect(panStep(new Set(['KeyW', 'KeyS']), north, 1)).toEqual({ x: 0, z: 0 });
    expect(panStep(new Set(), north, 1)).toEqual({ x: 0, z: 0 });
  });

  it('tracks held pan keys, ignoring other keys, typing in fields and shortcuts', () => {
    const held = new HeldKeys();
    held.handle(key('keydown', 'KeyW'));
    held.handle(key('keydown', 'KeyB'));
    expect([...held.codes]).toEqual(['KeyW']);
    held.handle(key('keydown', 'KeyD', { ctrlKey: true }));
    held.handle(key('keydown', 'KeyA', { target: { tagName: 'INPUT' } as unknown as HTMLElement }));
    expect([...held.codes]).toEqual(['KeyW']);
    held.handle(key('keyup', 'KeyW'));
    expect(held.codes.size).toBe(0);
  });

  it('leaves alone a key the menus have used, such as an arrow that moved a tab', () => {
    const held = new HeldKeys();
    held.handle(key('keydown', 'ArrowRight', { defaultPrevented: true }));
    expect(held.codes.size).toBe(0);
  });

  it('forgets held keys when the window loses focus', () => {
    const held = new HeldKeys();
    held.handle(key('keydown', 'KeyS'));
    held.clear();
    expect(held.codes.size).toBe(0);
  });

  it('left-drag is left to selecting; middle pans and right turns', () => {
    expect(mouseButtonsFor().LEFT).toBeNull();
    expect(mouseButtonsFor().MIDDLE).toBe(2); // THREE.MOUSE.PAN
    expect(mouseButtonsFor().RIGHT).toBe(0); // THREE.MOUSE.ROTATE
  });

  it('holding Alt turns left-drag into a pan, for mice without a middle button', () => {
    expect(mouseButtonsFor(true).LEFT).toBe(2); // THREE.MOUSE.PAN
    expect(mouseButtonsFor(false).LEFT).toBeNull();
  });

  it('a press and release in nearly the same place is a click, a longer move is a drag', () => {
    expect(isClick({ x: 10, y: 10 }, { x: 12, y: 13 })).toBe(true);
    expect(isClick({ x: 10, y: 10 }, { x: 30, y: 10 })).toBe(false);
  });

  it('forgets held keys when Cmd is involved, since macOS sends no keyup for keys released under Cmd', () => {
    const held = new HeldKeys();
    held.handle(key('keydown', 'KeyW'));
    held.handle(key('keydown', 'MetaLeft', { metaKey: true }));
    expect(held.codes.size).toBe(0);
    held.handle(key('keydown', 'KeyW'));
    held.handle(key('keyup', 'MetaLeft'));
    expect(held.codes.size).toBe(0);
  });

  it('does not pan while a dialog is open', () => {
    let dialog = false;
    const held = new HeldKeys(() => dialog);
    held.handle(key('keydown', 'KeyW'));
    dialog = true;
    expect(held.pressed().size).toBe(0);
    held.handle(key('keydown', 'KeyD'));
    dialog = false;
    expect([...held.pressed()]).toEqual(['KeyW']);
  });

  it('selects on releasing a left click without a tool, never after a drag or with a tool', () => {
    const at = { x: 100, y: 100 };
    expect(selectsOnRelease(at, { x: 102, y: 101 }, 0, false)).toBe(true);
    expect(selectsOnRelease(at, { x: 160, y: 100 }, 0, false)).toBe(false);
    expect(selectsOnRelease(at, at, 0, true)).toBe(false);
    expect(selectsOnRelease(at, at, 2, false)).toBe(false);
    expect(selectsOnRelease(null, at, 0, false)).toBe(false);
  });

  it('ignores key events without a code, such as those Chrome autofill sends', () => {
    const held = new HeldKeys();
    expect(() => held.handle({ type: 'keydown' } as KeyboardEvent)).not.toThrow();
  });
});

describe('where the camera first looks', () => {
  it('looks at the family’s house, wherever the village lies', () => {
    for (const seed of [1, 2, 3]) {
      const s = createInitialState(seed);
      const h = s.buildings.find((b) => b.kind === 'house')!;
      expect(startTarget(s)).toEqual({ x: h.x, z: h.y });
    }
  });

  it('looks at the middle of the map when no house stands', () => {
    const s = createInitialState(1);
    s.buildings = [];
    expect(startTarget(s)).toEqual({ x: s.map.width / 2, z: s.map.height / 2 });
  });
});

describe('right-click orders', () => {
  it('is a right press released without dragging', () => {
    expect(ordersOnRelease({ x: 10, y: 10 }, { x: 11, y: 10 }, 2, false)).toBe(true);
    expect(ordersOnRelease({ x: 10, y: 10 }, { x: 60, y: 10 }, 2, false)).toBe(false);
    expect(ordersOnRelease({ x: 10, y: 10 }, { x: 10, y: 10 }, 0, false)).toBe(false);
    expect(ordersOnRelease({ x: 10, y: 10 }, { x: 10, y: 10 }, 2, true)).toBe(false);
    expect(ordersOnRelease(null, { x: 10, y: 10 }, 2, false)).toBe(false);
  });
});

describe('Esc and the build tool', () => {
  it('puts the tool away on an Esc press', () => {
    expect(putsToolAway({ type: 'keydown', key: 'Escape' }, false)).toBe(true);
    expect(putsToolAway({ type: 'keyup', key: 'Escape' }, false)).toBe(false);
    expect(putsToolAway({ type: 'keydown', key: 'p' }, false)).toBe(false);
  });

  it('leaves the tool alone in photo mode, where Esc only closes the photo', () => {
    expect(putsToolAway({ type: 'keydown', key: 'Escape' }, true)).toBe(false);
  });
});

describe('fingers on the map', () => {
  it('moves the map with one finger and zooms or turns it with two (#884)', () => {
    expect(touchesFor(undefined)).toEqual({ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE });
    expect(touchesFor('plant').ONE).toBe(THREE.TOUCH.PAN);
  });

  it('leaves one finger to the path tool, which draws with it, and moves with two (#884)', () => {
    expect(touchesFor('path')).toEqual({ ONE: null, TWO: THREE.TOUCH.DOLLY_PAN });
  });

  it('knows a second finger from the first, so a pinch does nothing on the ground (#885)', () => {
    expect(isSecondFinger({ pointerType: 'touch', isPrimary: false })).toBe(true);
    expect(isSecondFinger({ pointerType: 'touch', isPrimary: true })).toBe(false);
    expect(isSecondFinger({ pointerType: 'mouse', isPrimary: true })).toBe(false);
  });
});

describe('using a tool on the map', () => {
  const down = { x: 10, y: 10 };

  it('happens when a left press is let go where it started (#885)', () => {
    expect(appliesOnRelease(down, { x: 12, y: 11 }, 0)).toBe(true);
  });

  it('does not happen for a drag, another button or a press that was given up (#885)', () => {
    expect(appliesOnRelease(down, { x: 60, y: 10 }, 0)).toBe(false);
    expect(appliesOnRelease(down, down, 2)).toBe(false);
    expect(appliesOnRelease(null, down, 0)).toBe(false);
  });
});
