import { describeStyle } from './testing/playStyleChecks';
import { CREWS } from './testing/playStyles';

// The map is open, so fog and path wear only cost time.
vi.mock('./sight', async (o) => ({ ...(await o<object>()), revealWalkedDay: () => {} }));
vi.mock('./wear', async (o) => ({ ...(await o<object>()), wearWalkedDay: () => {} }));

describeStyle('a village of embroiderers', CREWS.embroidery);
describeStyle('a village of pálinka makers', CREWS.palinka);
