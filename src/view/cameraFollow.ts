type Ground = { x: number; z: number };

/** Further than this between two frames, in world units, and the view was dragged. */
const DRAG_SLOP = 0.01;

/**
 * Keeps the camera on one villager as they go about their day. The player still turns and zooms around them;
 * moving the view (a pan key or a drag) lets go of them.
 * A follow request is told apart by identity: once let go, it takes a new request to follow again.
 */
export class CameraFollow {
  private current: object | null = null;
  private letGoOf: object | null = null;
  /** Where the view was left at the end of the last frame spent following. */
  private left: Ground | null = null;

  /** Where the camera should look this frame (null: leave it), and whether the player has just let go. */
  step(request: { id: number } | null, person: Ground | undefined, looking: Ground, dragging: boolean, panning: boolean): { look: Ground | null; letGo: boolean } {
    if (request !== this.current) {
      this.current = request;
      this.left = null;
    }
    if (!request || request === this.letGoOf || !person) return { look: null, letGo: false };
    const dragged = dragging && !!this.left && Math.hypot(looking.x - this.left.x, looking.z - this.left.z) > DRAG_SLOP;
    if (panning || dragged) {
      this.letGoOf = request;
      return { look: null, letGo: true };
    }
    return { look: { x: person.x, z: person.z }, letGo: false };
  }

  /** Call at the end of the frame with where the view ended up. */
  settle(looking: Ground): void {
    this.left = { x: looking.x, z: looking.z };
  }
}
