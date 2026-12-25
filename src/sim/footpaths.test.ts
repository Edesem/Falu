import { groundFeatures } from '../view/groundFeatures';
import { deserialize, serialize } from './save';
import { createFullVillage } from './state';
import { advanceDay } from './tick';

describe('walking leaves no paths', () => {
  it('days of walking mark nothing on the ground', () => {
    const s = createFullVillage();
    for (let i = 0; i < 3; i++) advanceDay(s);
    expect(s).not.toHaveProperty('wear');
    expect(groundFeatures(s).filter((f) => f.id.startsWith('wear:'))).toEqual([]);
  });

  it('a village saved with worn trails loads without them', () => {
    const raw = JSON.parse(serialize(createFullVillage()));
    raw.state.wear = { '20,20': 1 };
    expect(deserialize(JSON.stringify(raw))).not.toHaveProperty('wear');
  });
});
