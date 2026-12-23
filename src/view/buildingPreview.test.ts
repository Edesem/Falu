// @vitest-environment jsdom
import * as THREE from 'three';
import { BUILDABLE_KINDS } from '../sim/map';
import { cachedBuildingPreview, PREVIEW_EYE, previewTurn, requestBuildingPreview } from './buildingPreview';

describe('buildingPreview', () => {
  it('keeps one picture of the sign for each village name', async () => {
    await requestBuildingPreview('villageSign', undefined, { name: 'Falu', tier: 0 });
    expect(cachedBuildingPreview('villageSign', undefined, { name: 'Falu', tier: 0 })).toBeNull();
    expect(cachedBuildingPreview('villageSign', undefined, { name: 'Újfalu', tier: 0 })).toBeUndefined();
  });

  it('does not draw when asked for a cached picture: nothing is known until it is requested', () => {
    expect(cachedBuildingPreview('storehouse')).toBeUndefined();
    expect(cachedBuildingPreview('storehouse')).toBeUndefined();
  });

  it('draws later, not inside the request, and gives null where the browser cannot draw (no WebGL)', async () => {
    const done = vi.fn();
    const p = requestBuildingPreview('field').then(done);
    expect(done).not.toHaveBeenCalled();
    expect(cachedBuildingPreview('field')).toBeUndefined(); // not drawn inside the request
    await p;
    expect(done).toHaveBeenCalledWith(null);
    expect(cachedBuildingPreview('field')).toBeNull();
  });

  it('answers a repeated request from the cache, and shares one draw between requests made together', async () => {
    const [a, b] = await Promise.all([requestBuildingPreview('quarry'), requestBuildingPreview('quarry')]);
    expect(a).toBe(b);
    expect(await requestBuildingPreview('quarry')).toBeNull();
  });

  it('answers for a house in any dress, plain or with every option', async () => {
    expect(await requestBuildingPreview('house')).toBeNull();
    const dressed = { size: 'large', roof: 'shingle', porch: true, shutters: '#3b6ea5' } as const;
    expect(await requestBuildingPreview('house', dressed)).toBeNull();
    expect(cachedBuildingPreview('house', dressed)).toBeNull();
  });

  it('turns every building so its front faces the camera (#688)', () => {
    const toEye = new THREE.Vector3(PREVIEW_EYE.x, 0, PREVIEW_EYE.z).normalize();
    // Fronts face local -z, but a bench is sat on and a notice board is read from its +z side.
    const backwards = ['bench', 'noticeBoard'];
    for (const kind of BUILDABLE_KINDS) {
      const front = new THREE.Vector3(0, 0, backwards.includes(kind) ? 1 : -1).applyEuler(new THREE.Euler(0, previewTurn(kind), 0));
      // Well round to the front, not merely edge-on.
      expect(front.dot(toEye), kind).toBeGreaterThan(0.7);
    }
  });
});
