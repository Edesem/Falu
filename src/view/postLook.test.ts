import * as THREE from 'three';
import { daylight } from './daylight';
import { LOOKS } from './looks';
import { lookParams, sunOnScreen } from './postLook';

const warmth = (c: [number, number, number]) => c[0] - c[2];

describe('lookParams', () => {
  const noon = daylight(0.5, 'summer');
  const dusk = daylight(19.4 / 24, 'summer');
  const night = daylight(0, 'summer');

  it('gives every season a golden-hour grade', () => {
    for (const look of Object.values(LOOKS)) {
      expect(look.grade.saturation).toBeGreaterThan(0.9);
      expect(look.grade.vignette).toBeGreaterThan(0);
      expect(look.haze.density).toBeGreaterThan(0);
      expect(look.bloom.strength).toBeGreaterThan(0);
    }
  });

  it('warms the highlights more at dusk than at noon', () => {
    expect(warmth(lookParams('summer', dusk).grade.highlight)).toBeGreaterThan(warmth(lookParams('summer', noon).grade.highlight));
  });

  it('keeps autumn warmer than winter', () => {
    expect(warmth(lookParams('autumn', noon).grade.highlight)).toBeGreaterThan(warmth(lookParams('winter', noon).grade.highlight));
  });

  it('turns off the sun glow and shafts at night', () => {
    const p = lookParams('summer', night);
    expect(p.haze.sunGlow).toBe(0);
    expect(p.haze.rays).toBe(0);
    expect(lookParams('summer', noon).haze.sunGlow).toBeGreaterThan(0);
  });

  it('drains colour by night', () => {
    expect(lookParams('summer', night).grade.saturation).toBeLessThan(lookParams('summer', noon).grade.saturation);
  });

  it('blooms lit windows more strongly at night', () => {
    expect(lookParams('summer', night).bloom.strength).toBeGreaterThan(lookParams('summer', noon).bloom.strength);
  });
});

describe('sunOnScreen', () => {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
  camera.position.set(0, 0, 0);
  camera.lookAt(0, 0, -1);
  camera.updateMatrixWorld();

  it('places a sun straight ahead in the middle of the screen at full weight', () => {
    const s = sunOnScreen(camera, [0, 0, -1]);
    expect(s.x).toBeCloseTo(0.5);
    expect(s.y).toBeCloseTo(0.5);
    expect(s.weight).toBeCloseTo(1);
  });

  it('gives no weight to a sun behind the camera', () => {
    expect(sunOnScreen(camera, [0, 0, 1]).weight).toBe(0);
  });

  it('fades the weight as the sun leaves the frame', () => {
    const side = sunOnScreen(camera, [Math.sin(0.6), 0, -Math.cos(0.6)]);
    expect(side.x).toBeGreaterThan(1);
    expect(side.weight).toBeGreaterThan(0);
    expect(side.weight).toBeLessThan(1);
  });
});

describe('ambient occlusion look', () => {
  it('is subtle in every season: it grounds things without blackening them', () => {
    for (const look of Object.values(LOOKS)) {
      expect(look.ao.intensity).toBeGreaterThan(0);
      expect(look.ao.intensity).toBeLessThan(1);
      expect(look.ao.radius).toBeGreaterThan(0);
    }
  });

  it('takes reach and thickness from the season, every moment', () => {
    const p = lookParams('winter', daylight(0, 'winter'));
    expect(p.ao.radius).toBe(LOOKS.winter.ao.radius);
    expect(p.ao.thickness).toBe(LOOKS.winter.ao.thickness);
  });

  it('is gentler at night, since it darkens the whole frame, lit windows included', () => {
    const day = lookParams('summer', daylight(0.5, 'summer')).ao.intensity;
    const night = lookParams('summer', daylight(0, 'summer')).ao.intensity;
    expect(day).toBeCloseTo(LOOKS.summer.ao.intensity);
    expect(night).toBeLessThan(day * 0.7);
  });
});
