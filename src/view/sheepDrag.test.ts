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
