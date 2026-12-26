/**
 * Spreads the redrawing of buildings over frames. A new season or a festival changes the look of every house at once, and
 * drawing them all in one frame would stop the game for a moment.
 */
export class RedrawQueue {
  private waiting = new Map<number | string, () => void>();
  private since = 0;

  /** `budget`: how many milliseconds a frame may spend; one drawing always gets done. */
  constructor(
    private budget = 14,
    private clock: () => number = () => performance.now(),
  ) {}

  /** Before the village is gone through again: whatever still waits will be asked for anew. */
  begin(): void {
    this.waiting.clear();
    this.since = this.clock();
  }

  /** Draws now if there is time, or if it `canWait` no longer; otherwise in a later frame. */
  draw(id: number | string, canWait: boolean, draw: () => void): void {
    if (canWait && this.clock() - this.since >= this.budget) this.waiting.set(id, draw);
    else draw();
  }

  /** Once a frame: as many of the waiting as there is time for. Says whether anything was drawn, so shadows can follow. */
  next(): boolean {
    if (!this.waiting.size) return false;
    this.since = this.clock();
    for (const [id, draw] of this.waiting) {
      this.waiting.delete(id);
      draw();
      if (this.clock() - this.since >= this.budget) break;
    }
    return true;
  }
}
