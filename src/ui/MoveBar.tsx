import { BUILDING_LABELS } from './labels';
import { useUi } from './uiState';

/** While a building is picked up to be moved: where to click, and a way out without a keyboard. */
export function MoveBar() {
  const { tool, setTool } = useUi();
  if (tool?.type !== 'building' || tool.moving === undefined) return null;
  return (
    <div className="move-bar" role="status">
      <span>Click to set the {BUILDING_LABELS[tool.kind].toLowerCase()} down</span>
      <button className="small" aria-label="Cancel move" onClick={() => setTool(null)}>
        Cancel
      </button>
    </div>
  );
}
