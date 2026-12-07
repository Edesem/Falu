import * as THREE from 'three';
import { DARK_INTENSITY, hasSwayingCasters, JUMP_ANGLE, MIN_ANGLE, ShadowSchedule, shadowsOnDemand, type ShadowFrame } from './shadowSchedule';

const RAD = Math.PI / 180;
const dirAt = (deg: number): [number, number, number] => [Math.sin(deg * RAD), Math.cos(deg * RAD), 0];
const frame = (over: Partial<ShadowFrame> = {}): ShadowFrame => ({ now: 0, dir: dirAt(0), intensity: 1, byMoon: false, staticKey: 0, dynamic: false, ...over });

describe('ShadowSchedule', () => {
  it('exports the documented thresholds', () => {
    expect(DARK_INTENSITY).toBe(0.01);
    expect(JUMP_ANGLE).toBe(0.5);
    expect(MIN_ANGLE).toBe(0.05);
  });

  it('redraws on the first call', () => {
    expect(new ShadowSchedule().decide(frame())).toBe(true);
  });

  it('does nothing when nothing changed and nothing animates', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 5 }))).toBe(false);
  });

  it('redraws at once when the static key changes, ignoring the rate cap', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 0.001, staticKey: 1 }))).toBe(true);
  });

  it('redraws at once when the light changes between sun and moon', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 0.001, byMoon: true }))).toBe(true);
  });

  it('redraws at once when the light direction jumps by the jump angle', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 0.001, dir: dirAt(0.6) }))).toBe(true);
  });

  it('waits for the rate cap on a slow turn of the light', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 0.01, dir: dirAt(0.1) }))).toBe(false);
    expect(s.decide(frame({ now: 1 / 30, dir: dirAt(0.1) }))).toBe(true);
  });

  it('ignores a turn smaller than the minimum angle', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 1, dir: dirAt(0.01) }))).toBe(false);
  });

  const count = (hz: number, seconds: number) => {
    const s = new ShadowSchedule();
    let n = 0;
    const frames = Math.round(hz * seconds);
    for (let i = 0; i < frames; i++) if (s.decide(frame({ now: i / hz, dynamic: true }))) n++;
    return n;
  };

  it('caps dynamic redraws at 30 a second on a 60 Hz display', () => {
    expect(count(60, 1)).toBe(30);
  });

  it('caps dynamic redraws at about 30 a second on a 144 Hz display', () => {
    const n = count(144, 1);
    expect(n).toBeGreaterThanOrEqual(28);
    expect(n).toBeLessThanOrEqual(36);
  });

  it('never redraws in the dark, even when things change', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    expect(s.decide(frame({ now: 1, intensity: 0, staticKey: 9, dynamic: true, byMoon: true, dir: dirAt(40) }))).toBe(false);
  });

  it('redraws on the first lit frame after the dark', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    s.decide(frame({ now: 1, intensity: 0 }));
    expect(s.decide(frame({ now: 1.001 }))).toBe(true);
    expect(s.decide(frame({ now: 2 }))).toBe(false);
  });

  it('redraws when lit if the static key changed while dark', () => {
    const s = new ShadowSchedule();
    s.decide(frame());
    s.decide(frame({ now: 1, intensity: 0, staticKey: 4 }));
    expect(s.decide(frame({ now: 1.001, staticKey: 4 }))).toBe(true);
  });
});

describe('shadowsOnDemand', () => {
  it('stops the renderer redrawing the shadow map every frame, but owes it one redraw', () => {
    const renderer = { shadowMap: { autoUpdate: true, needsUpdate: false } } as unknown as THREE.WebGLRenderer;
    shadowsOnDemand(renderer);
    expect(renderer.shadowMap.autoUpdate).toBe(false);
    expect(renderer.shadowMap.needsUpdate).toBe(true);
  });
});

describe('hasSwayingCasters', () => {
  const caster = (swaying: boolean) => {
    const m = new THREE.Mesh();
    m.castShadow = true;
    if (swaying) m.customDepthMaterial = new THREE.MeshDepthMaterial();
    return m;
  };

  it('finds a crop-like caster with a custom depth material', () => {
    const root = new THREE.Group();
    root.add(new THREE.Group().add(caster(true)));
    expect(hasSwayingCasters(root)).toBe(true);
  });

  it('is false for plain casters and for non-casters with a depth material', () => {
    const root = new THREE.Group();
    root.add(caster(false));
    const notCasting = caster(true);
    notCasting.castShadow = false;
    root.add(notCasting);
    expect(hasSwayingCasters(root)).toBe(false);
  });

  it('ignores hidden ones, including under a hidden parent', () => {
    const hidden = caster(true);
    hidden.visible = false;
    const parent = new THREE.Group();
    parent.visible = false;
    parent.add(caster(true));
    const root = new THREE.Group();
    root.add(hidden, parent);
    expect(hasSwayingCasters(root)).toBe(false);
  });
});
