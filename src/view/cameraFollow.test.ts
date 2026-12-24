import { CameraFollow, PressTravel } from './cameraFollow';

const at = (x: number, z: number) => ({ x, z });

describe('CameraFollow', () => {
  it('leaves the camera alone when nobody is followed, or they are not in the scene', () => {
    const f = new CameraFollow();
    expect(f.step(null, at(5, 5), at(0, 0), false, false)).toEqual({ look: null, letGo: false });
    expect(f.step({ id: 1 }, undefined, at(0, 0), false, false)).toEqual({ look: null, letGo: false });
  });

  it('looks at the person every frame as they walk, also while the view is turned', () => {
    const f = new CameraFollow();
    const who = { id: 1 };
    expect(f.step(who, at(5, 5), at(0, 0), false, false).look).toEqual(at(5, 5));
    f.settle(at(5, 5));
    expect(f.step(who, at(6, 5), at(5, 5), true, false).look).toEqual(at(6, 5));
  });

  it('lets go when a pan key is held or a drag moves the view', () => {
    const keys = new CameraFollow();
    expect(keys.step({ id: 1 }, at(5, 5), at(5, 5), false, true)).toEqual({ look: null, letGo: true });
    const drag = new CameraFollow();
    const who = { id: 1 };
    drag.step(who, at(5, 5), at(0, 0), false, false);
    drag.settle(at(5, 5));
    expect(drag.step(who, at(5, 5), at(5.4, 5), true, false)).toEqual({ look: null, letGo: true });
  });

  it('does not take what is left of an earlier glide for a drag', () => {
    const f = new CameraFollow();
    const who = { id: 1 };
    f.step(who, at(5, 5), at(0, 0), false, false);
    f.settle(at(5, 5));
    expect(f.step(who, at(5, 5), at(5.4, 5), false, false).look).toEqual(at(5, 5));
  });

  it('stays let go until asked again, even for the same person', () => {
    const f = new CameraFollow();
    const who = { id: 1 };
    f.step(who, at(5, 5), at(5, 5), false, true);
    expect(f.step(who, at(5, 5), at(4, 5), false, false)).toEqual({ look: null, letGo: false });
    expect(f.step({ id: 1 }, at(5, 5), at(4, 5), false, false).look).toEqual(at(5, 5));
  });

  it('does not count where the view was before as a drag when a new person is picked mid-press', () => {
    const f = new CameraFollow();
    f.step({ id: 1 }, at(5, 5), at(0, 0), false, false);
    f.settle(at(5, 5));
    expect(f.step({ id: 2 }, at(9, 9), at(7, 7), true, false).look).toEqual(at(9, 9));
  });
});

describe('PressTravel', () => {
  it('does not count the jitter of an unsteady tap as a drag (#901)', () => {
    const press = new PressTravel();
    press.down(1, { x: 100, y: 100 });
    press.move(1, { x: 102, y: 102 });
    expect(press.dragged).toBe(false);
  });

  it('counts a press that leaves the click slop as a drag, also once it comes back', () => {
    const press = new PressTravel();
    press.down(1, { x: 100, y: 100 });
    press.move(1, { x: 130, y: 100 });
    press.move(1, { x: 100, y: 100 });
    expect(press.dragged).toBe(true);
    press.up(1);
    expect(press.dragged).toBe(false);
  });

  it('sees either finger of a pinch move, and forgets everything when cleared', () => {
    const press = new PressTravel();
    press.down(1, { x: 100, y: 100 });
    press.down(2, { x: 200, y: 100 });
    press.move(2, { x: 260, y: 100 });
    expect(press.dragged).toBe(true);
    press.clear();
    expect(press.dragged).toBe(false);
  });

  it('ignores a pointer that is only hovering', () => {
    const press = new PressTravel();
    press.move(1, { x: 500, y: 500 });
    expect(press.dragged).toBe(false);
  });
});
