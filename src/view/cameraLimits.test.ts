import { CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE } from './cameraLimits';
import { PHOTO_MIN_DISTANCE } from '../ui/photoSettings';

describe('camera limits', () => {
  it('lets the player zoom in at least 50% closer than the old 4-unit limit', () => {
    expect(CAMERA_MIN_DISTANCE).toBeLessThanOrEqual(4 / 1.5);
  });

  it('keeps photo mode able to come in at least as close as play', () => {
    expect(PHOTO_MIN_DISTANCE).toBeLessThanOrEqual(CAMERA_MIN_DISTANCE);
    expect(CAMERA_MIN_DISTANCE).toBeLessThan(CAMERA_MAX_DISTANCE);
  });
});
