import { SheepDrag } from './sheepDrag';

describe('SheepDrag', () => {
  it('is a click, not a drag, while the pointer barely moves', () => {
    const d = new SheepDrag();
    d.begin(3, 100, 100);
    expect(d.move(102, 101)).toBe(false);
    expect(d.end()).toEqual({ wasActive: true, dragged: false });
  });

  it('starts dragging once the pointer travels, and keeps dragging after', () => {
    const d = new SheepDrag();
    d.begin(3, 100, 100);
    expect(d.move(140, 100)).toBe(true);
    expect(d.move(101, 100)).toBe(true);
    expect(d.id).toBe(3);
    expect(d.end()).toEqual({ wasActive: true, dragged: true });
  });

  it('lets one move per interval through and remembers the one it held back', () => {
    const d = new SheepDrag();
    d.begin(3, 0, 0);
    expect(d.throttle(100)).toBe(true);
    expect(d.throttle(105)).toBe(false);
    expect(d.takeUnsent()).toBe(true);
    expect(d.takeUnsent()).toBe(false);
    expect(d.throttle(120)).toBe(true);
    expect(d.takeUnsent()).toBe(false);
  });

  it('ignores moves when nothing is pressed and resets after end (or cancel)', () => {
    const d = new SheepDrag();
    expect(d.move(500, 500)).toBe(false);
    d.begin(1, 0, 0);
    d.move(50, 50);
    d.end();
    expect(d.active).toBe(false);
    expect(d.end()).toEqual({ wasActive: false, dragged: false });
  });
});
