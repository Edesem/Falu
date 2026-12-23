import { CAMERA_MAX_DISTANCE, CAMERA_MIN_DISTANCE, START_CAMERA_DISTANCE } from '../view/cameraLimits';
import { heardFrom, type Listener } from './hearing';

/** Looking at the origin with north (−y) up the screen, so east (+x) is to the right. */
const from = (distance: number, over: Partial<Listener> = {}): Listener => ({ x: 0, y: 0, distance, right: [1, 0], ...over });
const gain = (l: Listener, x: number, y: number) => heardFrom(l, x, y)?.gain ?? 0;

describe('what can be heard from the camera', () => {
  it('hears work in the middle of a close view at full strength', () => {
    expect(gain(from(CAMERA_MIN_DISTANCE), 0, 0)).toBeCloseTo(1);
  });

  it('hears it softer the further the camera zooms out, and not at all from high up', () => {
    const near = gain(from(5), 0, 0), start = gain(from(START_CAMERA_DISTANCE), 0, 0), far = gain(from(22), 0, 0);
    expect(near).toBeGreaterThan(start);
    expect(start).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
    expect(heardFrom(from(CAMERA_MAX_DISTANCE), 0, 0)).toBeNull();
  });

  it('hears it softer towards the edge of the view and not at all once the camera has panned away', () => {
    const camera = from(START_CAMERA_DISTANCE);
    expect(gain(camera, 0, 0)).toBeGreaterThan(gain(camera, 5, 0));
    expect(gain(camera, 5, 0)).toBeGreaterThan(0);
    expect(heardFrom(camera, 14, 0)).toBeNull();
    expect(heardFrom(camera, 0, -14)).toBeNull();
  });

  it('listens to a smaller patch of ground the closer it is', () => {
    expect(heardFrom(from(CAMERA_MIN_DISTANCE), 6, 0)).toBeNull();
    expect(heardFrom(from(START_CAMERA_DISTANCE), 6, 0)).not.toBeNull();
  });

  it('places the sound left or right as it is seen on the screen', () => {
    const camera = from(START_CAMERA_DISTANCE);
    expect(heardFrom(camera, 0, 0)!.pan).toBeCloseTo(0);
    expect(heardFrom(camera, 5, 0)!.pan).toBeGreaterThan(0.2);
    expect(heardFrom(camera, -5, 0)!.pan).toBeLessThan(-0.2);
    // Turned half round, what was right is left.
    expect(heardFrom({ ...camera, right: [-1, 0] }, 5, 0)!.pan).toBeLessThan(-0.2);
  });
});
