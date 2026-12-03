import { HeldKeys, isClick, mouseButtonsFor, panStep } from './cameraPan';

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

  it('forgets held keys when the window loses focus', () => {
    const held = new HeldKeys();
    held.handle(key('keydown', 'KeyS'));
    held.clear();
    expect(held.codes.size).toBe(0);
  });

  it('left-drag pans the map unless a build tool is in hand', () => {
    expect(mouseButtonsFor(false).LEFT).toBe(2); // THREE.MOUSE.PAN
    expect(mouseButtonsFor(true).LEFT).toBeNull();
    expect(mouseButtonsFor(false).RIGHT).toBe(0); // THREE.MOUSE.ROTATE
  });

  it('a press and release in nearly the same place is a click, a longer move is a drag', () => {
    expect(isClick({ x: 10, y: 10 }, { x: 12, y: 13 })).toBe(true);
    expect(isClick({ x: 10, y: 10 }, { x: 30, y: 10 })).toBe(false);
  });
});
