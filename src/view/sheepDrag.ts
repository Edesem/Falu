import { isClick } from './cameraPan';

/**
 * A left press on a sheep that may turn into a drag. Pure bookkeeping, so the view can reset it from every way a press
 * ends (release, pointercancel, window blur) and the camera is never left disabled.
 */
export class SheepDrag {
  id = -1;
  active = false;
  private start = { x: 0, y: 0 };
  private moving = false;
  private lastSent = -Infinity;
  private unsent = false;

  begin(id: number, x: number, y: number) {
    this.id = id;
    this.active = true;
    this.moving = false;
    this.lastSent = -Infinity;
    this.unsent = false;
    this.start = { x, y };
  }

  /** Whether the sheep should follow the pointer now: only once the press has travelled past a click's slop. */
  move(x: number, y: number): boolean {
    if (!this.active) return false;
    if (!this.moving && isClick(this.start, { x, y })) return false;
    this.moving = true;
    return true;
  }

  /** High-rate mice fire far more moves than frames: lets one per ~frame through and remembers when it held one back. */
  throttle(t: number, interval = 16): boolean {
    if (t - this.lastSent < interval) {
      this.unsent = true;
      return false;
    }
    this.lastSent = t;
    this.unsent = false;
    return true;
  }

  /** Whether the latest move was held back by `throttle`, so the release should apply it. Clears the flag. */
  takeUnsent(): boolean {
    const was = this.unsent;
    this.unsent = false;
    return was;
  }

  /** Gives the press up for something else (a pinch): no held-back move is left for a later release to apply. */
  cancel(): void {
    this.unsent = false;
    this.end();
  }

  /** Ends the press (however it ended) and says whether it had been a drag, which must not also count as a click. */
  end(): { wasActive: boolean; dragged: boolean } {
    const out = { wasActive: this.active, dragged: this.active && this.moving };
    this.active = false;
    this.moving = false;
    return out;
  }
}
