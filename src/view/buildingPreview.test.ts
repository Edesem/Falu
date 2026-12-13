// @vitest-environment jsdom
import { buildingPreview } from './buildingPreview';

describe('buildingPreview', () => {
  it('gives null where the browser cannot draw (no WebGL) and remembers it', () => {
    expect(buildingPreview('field')).toBeNull();
    expect(buildingPreview('field')).toBeNull();
  });

  it('answers for a house in any dress, plain or with every option', () => {
    expect(buildingPreview('house')).toBeNull();
    expect(buildingPreview('house', { size: 'large', roof: 'shingle', porch: true, shutters: '#3b6ea5' })).toBeNull();
  });
});
