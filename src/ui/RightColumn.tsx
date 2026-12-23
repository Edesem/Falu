import { Decisions } from './Decisions';
import { Discoveries } from './Discoveries';
import { Inspector } from './Inspector';
import { Minimap } from './Minimap';
import { Settlers } from './Settlers';

/** Down the right side of the village: the cards from the top, and in the corner what there is to find over the map. */
export function RightColumn() {
  return (
    <div className="right-column">
      <div className="alerts">
        <Decisions />
        <Settlers />
        <Inspector />
      </div>
      <div className="map-corner">
        <Discoveries />
        <Minimap />
      </div>
    </div>
  );
}
