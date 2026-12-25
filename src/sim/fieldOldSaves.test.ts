import { readFileSync } from 'node:fs';
import { finishSite } from './orders';
import { fieldArea } from './fields';
import { drawField } from './fieldWork';
import { deserialize } from './save';
import { openMap } from './testing/openMap';

/** The older of the two fixtures has no field; this one has two plain square ones. */
const old = () => openMap(deserialize(readFileSync(new URL('./fixtures/save-v8-unlocks.json', import.meta.url), 'utf8'))!);

describe('the fields of an old save', () => {
  it('load as plain boxes and can be extended into one field', () => {
    const s = old();
    s.resources.wood = 10_000;
    const fields = () => s.buildings.filter((b) => b.kind === 'field');
    expect(fields().map((b) => b.shape)).toEqual([undefined, undefined]);
    // From the second field's right-hand edge (x = 19), over its whole depth.
    expect(drawField(s, [[19, 16], [22, 16], [22, 19], [19, 19]])).toBeNull();
    for (const b of fields().filter((b) => !b.done)) finishSite(s, b.id, () => [0, 0]);
    expect(fields()).toHaveLength(2);
    expect(Math.max(...fields().map(fieldArea))).toBeCloseTo(18, 1);
  });
});
