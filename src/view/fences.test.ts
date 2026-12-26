// @vitest-environment jsdom
import type { Plot } from '../sim/map';
import * as THREE from 'three';
import { createFullVillage } from '../sim/state';
import { plotFences } from './buildings';
import { fenceEdges } from './fences';

const plot = (id: number, x: number, y: number, rot = 0, w = 1.2, h = 3): Plot => ({ id, x, y, rot, w, h, pathId: 1 });

describe('fenceEdges', () => {
  it('fences the three sides of a lone plot that are not its front', () => {
    const edges = fenceEdges([plot(1, 10, 10)]);
    expect(edges).toHaveLength(3);
    // The front is the local -y edge (here y = 8.5): no fence runs along it.
    expect(edges.some(([a, b]) => a[1] === 8.5 && b[1] === 8.5)).toBe(false);
  });

  it('fences three sides of a turned plot, too', () => {
    expect(fenceEdges([plot(1, 10, 10, 0.7)])).toHaveLength(3);
    expect(fenceEdges([plot(1, 10, 10, -2.3)])).toHaveLength(3);
  });

  it('builds exactly one fence on the edge two neighbouring plots share', () => {
    const edges = fenceEdges([plot(1, 10, 10), plot(2, 11.2, 10)]);
    expect(edges).toHaveLength(5);
    // One fence runs along the shared line x = 10.6.
    expect(edges.filter(([a, b]) => Math.abs(a[0] - 10.6) < 1e-6 && Math.abs(b[0] - 10.6) < 1e-6)).toHaveLength(1);
  });

  it('keeps one fence between every pair in a row of plots', () => {
    expect(fenceEdges([plot(1, 10, 10), plot(2, 11.2, 10), plot(3, 12.4, 10)])).toHaveLength(7);
  });

  it('skips a shared edge on a curve of turned plots, within 0.05', () => {
    const a = plot(1, 10, 10, 0.5);
    const along: [number, number] = [Math.cos(0.5) * 1.2, Math.sin(0.5) * 1.2];
    const b = plot(2, 10 + along[0] + 0.03, 10 + along[1], 0.5);
    expect(fenceEdges([a, b])).toHaveLength(5);
  });

  it('keeps fences between plots with a gap, or plots that meet only at a corner', () => {
    expect(fenceEdges([plot(1, 10, 10), plot(2, 12, 10)])).toHaveLength(6);
    expect(fenceEdges([plot(1, 10, 10), plot(2, 11.2, 13)])).toHaveLength(6);
  });

  it('keeps edges that cross at an angle', () => {
    expect(fenceEdges([plot(1, 10, 10), plot(2, 11.2, 10, 0.4)])).toHaveLength(6);
  });
});

describe('plotFences', () => {
  it('builds pieces along the three non-front sides of each isolated plot', () => {
    const s = createFullVillage();
    s.plots = [plot(1, 10, 10), plot(2, 20, 10)];
    const pieces = plotFences(s).children[0] as THREE.InstancedMesh;
    // Sides 3, 1.2 and 3 long make 3 + 1 + 3 pieces, per plot.
    expect(pieces.count).toBe(2 * 7);
  });

  it('builds fewer where plots share a side', () => {
    const s = createFullVillage();
    s.plots = [plot(1, 10, 10), plot(2, 11.2, 10)];
    expect((plotFences(s).children[0] as THREE.InstancedMesh).count).toBe(2 * 7 - 3);
  });

  it('is of the same weathered wood as the houses, and lies along the slope of the ground', () => {
    const s = createFullVillage();
    s.map.pads = [];
    s.map.heights = Array.from({ length: (s.map.width + 1) * (s.map.height + 1) }, (_, i) => (i % (s.map.width + 1)) * 0.2);
    s.plots = [plot(1, 10, 10)];
    const fence = plotFences(s).children[0] as THREE.InstancedMesh;
    expect((fence.material as THREE.Material).name).toBe('wood');
    const m = new THREE.Matrix4();
    // The back of the plot is its one side that runs along x, up the slope.
    const rises = Array.from({ length: fence.count }, (_, i) => {
      fence.getMatrixAt(i, m);
      const e = m.elements;
      return [Math.abs(e[1] / e[0]), Math.abs(e[0])];
    });
    expect(rises.some(([rise, along]) => along > 0.5 && Math.abs(rise - 0.2) < 0.05)).toBe(true);
  });
});
