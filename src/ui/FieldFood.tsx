import { fieldFood } from '../sim/festival';
import type { Culture } from '../sim/state';

/** What a newcomer family brings from its field, on the card that offers it. */
export function FieldFood({ culture }: { culture: Culture }) {
  const food = fieldFood(culture);
  return <small className="field-food">{food > 0 ? `Brings ${food} food from their field` : 'Arrives without a field'}</small>;
}
