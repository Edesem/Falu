import { moveCost } from '../sim/building';
import { BUILDING_SPECS } from '../sim/map';
import { toolPreview } from '../view/toolPreview';
import { isTouchFirst } from './device';
import { BUILDING_LABELS, fmtCost } from './labels';
import { placeBuildingTool } from './placing';
import { useUi } from './uiState';
import { useGame } from './useGame';

/**
 * Over the dock while a building is in hand. A preview stood by a tap is turned, placed or given up here; a building
 * picked up to be moved gets where to click, and a way out without a keyboard.
 */
export function MoveBar() {
  const { tool, setTool, rotateTool, notify } = useUi();
  const store = useGame();
  if (tool?.type !== 'building') return null;
  const name = BUILDING_LABELS[tool.kind].toLowerCase();
  const { at } = tool;
  if (at) {
    const problem = toolPreview(store.state, tool, at.x, at.y)?.problem;
    const place = () => {
      const err = placeBuildingTool(store, tool, at.x, at.y);
      notify(err);
      if (!err) setTool(null);
    };
    // A house faces its plot, whatever the player dials in.
    const turns = BUILDING_SPECS[tool.kind].rule !== 'plot';
    return (
      <div className="move-bar" role="status">
        <span>{problem ?? (turns ? `Turn the ${name}, then press Place` : `Press Place to put the ${name} here`)}</span>
        {turns && (
          <>
            <button className="small" onClick={() => rotateTool(-1)}>
              Turn left
            </button>
            <button className="small" onClick={() => rotateTool(1)}>
              Turn right
            </button>
          </>
        )}
        <button className="small" disabled={!!problem} onClick={place}>
          Place
        </button>
        <button className="small" onClick={() => setTool(null)}>
          Cancel
        </button>
      </div>
    );
  }
  if (tool.moving === undefined) return null;
  const moving = store.state.buildings.find((b) => b.id === tool.moving);
  const fee = moving ? fmtCost(moveCost(store.state, moving)) : '';
  return (
    <div className="move-bar" role="status">
      <span>
        {isTouchFirst() ? 'Tap' : 'Click'} to set the {name} down
        {fee && ` (moving costs ${fee})`}
      </span>
      <button className="small" aria-label="Cancel move" onClick={() => setTool(null)}>
        Cancel
      </button>
    </div>
  );
}
