// Loads the map first, on its own: `map.ts` and the files it reaches import each other in a ring, so the church list must not wait for it.
import './map';
import { CHURCH_KINDS } from './churches';

it('knows the churches however the simulation is loaded', () => {
  expect(CHURCH_KINDS).toHaveLength(6);
});
