import { describeStyle } from './testing/playStyleChecks';
import { CREWS } from './testing/playStyles';

// The map is open, so fog only costs time.
vi.mock('./sight', async (o) => ({ ...(await o<object>()), revealWalkedDay: () => {} }));

describeStyle('a village of embroiderers', CREWS.embroidery);
describeStyle('a village of pálinka makers', CREWS.palinka);
