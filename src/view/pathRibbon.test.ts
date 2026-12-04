import { describe, expect, it } from 'vitest';
import { ribbonGeometry } from './pathRibbon';

const flat = () => 0;

describe('ribbonGeometry', () => {
  const straight: [number, number][] = [
    [0, 0],
    [1, 0],
    [2, 0],
  ];

  it('builds 4 vertices per sample and 6 triangles per segment', () => {
    const g = ribbonGeometry(straight, 1, 0.5, flat);
    expect(g.positions.length).toBe(12 * 3);
    expect(g.uvs.length).toBe(12 * 2);
    expect(g.alpha.length).toBe(12);
    expect(g.colorMix.length).toBe(12);
    expect(g.indices.length).toBe(2 * 6 * 3);
    expect(Math.max(...g.indices)).toBe(11);
  });

  it('places inner vertices exactly width/2 from the centreline and outer ones further', () => {
    const w = 1.2;
    const g = ribbonGeometry(straight, w, 0.4, flat);
    for (let s = 0; s < 3; s++) {
      const z = (v: number) => g.positions[(s * 4 + v) * 3 + 2];
      expect(Math.abs(z(1))).toBeCloseTo(w / 2, 6);
      expect(Math.abs(z(2))).toBeCloseTo(w / 2, 6);
      expect(Math.abs(z(0))).toBeCloseTo(w / 2 + 0.4, 6);
      expect(Math.abs(z(3))).toBeCloseTo(w / 2 + 0.4, 6);
      expect(z(1) * z(2)).toBeLessThan(0);
      expect(z(0) * z(3)).toBeLessThan(0);
    }
  });

  it('has alpha 0 on outer vertices and 1 on inner vertices', () => {
    const g = ribbonGeometry(straight, 1, 0.5, flat);
    for (let s = 0; s < 3; s++) {
      expect(Array.from(g.alpha.slice(s * 4, s * 4 + 4))).toEqual([0, 1, 1, 0]);
    }
  });

  it('sets y to heightAt + lift', () => {
    const g = ribbonGeometry(straight, 1, 0.5, (x, y) => x * 2 + y, 0.05);
    for (let s = 0; s < 3; s++) {
      for (let v = 0; v < 4; v++) {
        const i = (s * 4 + v) * 3;
        const x = g.positions[i];
        const z = g.positions[i + 2];
        expect(g.positions[i + 1]).toBeCloseTo(x * 2 + z + 0.05, 5);
      }
    }
    const d = ribbonGeometry(straight, 1, 0.5, flat);
    expect(d.positions[1]).toBeCloseTo(0.03, 6);
  });

  it('clamps mitres on a sharp 170-degree turn', () => {
    const a = (170 * Math.PI) / 180;
    const pts: [number, number][] = [
      [0, 0],
      [3, 0],
      [3 + 3 * Math.cos(Math.PI - a), 3 * Math.sin(Math.PI - a)],
    ];
    const w = 1;
    const g = ribbonGeometry(pts, w, 0.5, flat);
    for (let s = 0; s < 3; s++) {
      for (let v = 0; v < 4; v++) {
        const i = (s * 4 + v) * 3;
        const d = Math.hypot(g.positions[i] - pts[s][0], g.positions[i + 2] - pts[s][1]);
        expect(d).toBeLessThanOrEqual(2 * w + 1e-6);
        expect(Number.isFinite(d)).toBe(true);
      }
    }
  });

  it('flips colorMix at invalidFromIndex', () => {
    const g = ribbonGeometry(straight, 1, 0.5, flat, 0.03, 1);
    expect(Array.from(g.colorMix)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
    const all = ribbonGeometry(straight, 1, 0.5, flat);
    expect(Array.from(all.colorMix).every((v) => v === 0)).toBe(true);
  });

  it('returns empty arrays for fewer than 2 samples', () => {
    for (const s of [[], [[1, 1]]] as [number, number][][]) {
      const g = ribbonGeometry(s, 1, 0.5, flat);
      expect(g.positions.length).toBe(0);
      expect(g.uvs.length).toBe(0);
      expect(g.alpha.length).toBe(0);
      expect(g.colorMix.length).toBe(0);
      expect(g.indices.length).toBe(0);
    }
  });
});
