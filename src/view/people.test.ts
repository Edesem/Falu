import balance from '../sim/balance.json';
import * as THREE from 'three';
import { JOB_COLORS } from '../ui/labels';
import { figureScale, makePerson, needsRebuild, skinTone } from './people';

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

describe('figure size', () => {
  it('babies are smaller than older children, and children smaller than grown-ups', () => {
    expect(figureScale(0)).toBeLessThan(figureScale(8));
    expect(figureScale(8)).toBeLessThan(figureScale(14));
    expect(figureScale(14)).toBeLessThan(figureScale(30));
    expect(figureScale(30)).toBe(1.15);
  });

  it('figures reach grown-up size at the coming-of-age age from balance.json', () => {
    expect(figureScale(balance.comingOfAgeYears - 1)).toBeLessThan(1.15);
    expect(figureScale(balance.comingOfAgeYears)).toBe(1.15);
  });
});
