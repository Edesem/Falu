import { describe, expect, it } from 'vitest';
import { CameraSlide, SLIDE_SECONDS } from './cameraSlide';

describe('CameraSlide', () => {
  it('moves over several frames and ends exactly at the place asked for', () => {
    const slide = new CameraSlide();
    slide.start({ x: 0, z: 0 }, { x: 10, z: 20 });
    const half = slide.step(SLIDE_SECONDS / 2)!;
    expect(half.x).toBeCloseTo(5);
    expect(half.z).toBeCloseTo(10);
    expect(slide.step(SLIDE_SECONDS)).toEqual({ x: 10, z: 20 });
    expect(slide.step(0.1)).toBeNull();
  });

  it('eases in, so the first small step covers less than its share', () => {
    const slide = new CameraSlide();
    slide.start({ x: 0, z: 0 }, { x: 10, z: 0 });
    expect(slide.step(SLIDE_SECONDS / 10)!.x).toBeLessThan(1);
  });

  it('stops where it is when cancelled', () => {
    const slide = new CameraSlide();
    slide.start({ x: 0, z: 0 }, { x: 10, z: 0 });
    slide.cancel();
    expect(slide.step(0.1)).toBeNull();
  });
});
