import { describeStyle } from './testing/playStyleChecks';
import { CREWS } from './testing/playStyles';

// The map is open, so fog only costs time.
vi.mock('./sight', async (o) => ({ ...(await o<object>()), revealWalkedDay: () => {} }));

describeStyle('a village of many trades', CREWS.trades);
describeStyle('a village of orchards and trades', CREWS.fruitAndTrades);
