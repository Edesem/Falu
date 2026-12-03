import * as THREE from 'three';
import { JOB_COLORS } from '../ui/labels';
import { makePerson, needsRebuild, skinTone } from './people';

describe('villager figures', () => {
  it('still show their job colour, on a neckerchief', () => {
    for (const job of ['farmer', 'woodcutter', 'idle'] as const) {
      const p = makePerson({ id: 1, familyId: 1, name: 'János', age: 30, job, skills: {} }, 'hungarian');
      const colours: string[] = [];
      p.traverse((o) => {
        if (o instanceof THREE.Mesh) colours.push('#' + (o.material as THREE.MeshStandardMaterial).color.getHexString());
      });
      expect(colours).toContain(new THREE.Color(JOB_COLORS[job]).getHexString().replace(/^/, '#'));
    }
  });
});

describe('rebuilding figures', () => {
  const v = { id: 1, familyId: 2, name: 'Maria', age: 30, job: 'farmer' as const, skills: {} };
  it('a figure is rebuilt when the villager changes job or family', () => {
    const p = makePerson(v, 'romanian');
    expect(needsRebuild(p, v)).toBe(false);
    expect(needsRebuild(p, { ...v, job: 'fisher' })).toBe(true);
    expect(needsRebuild(p, { ...v, familyId: 3 })).toBe(true);
  });
});

describe('skin', () => {
  it('a bride keeps her skin tone when she marries into another family', () => {
    const v = { id: 1, familyId: 2, name: 'Maria', age: 20, job: 'farmer' as const, skills: {} };
    const married = { ...v, familyId: 7, bornInto: 2 };
    expect(skinTone(married)).toBe(skinTone(v));
  });
});
