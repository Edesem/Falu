import { fieldFood } from '../sim/festival';
import type { Culture } from '../sim/state';

/** What a newcomer family brings from its field, on the card that offers it. `room` is what the stores can still take. */
export function FieldFood({ culture, room }: { culture: Culture; room: number }) {
  const food = fieldFood(culture);
  const fits = Math.max(0, Math.floor(room));
  const short = fits >= food ? '' : fits > 0 ? `, but the stores have room for only ${fits}` : ', but the stores are full';
  return <small className="field-food">{food > 0 ? `Brings ${food} food from their field${short}` : 'Arrives without a field'}</small>;
}
