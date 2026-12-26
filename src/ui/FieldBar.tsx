import { draftOutline, draftReadout, fieldTool, finishDraft, undoCorner } from '../view/fieldDraft';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** Over the dock while drawing fields and other plots: what the drawing would do, and the buttons a finger needs in place of keys. */
export function FieldBar() {
  const { tool, setTool, notify } = useUi();
  const store = useGame();
  if (tool?.type !== 'field') return null;
  const { ok, text } = draftReadout(store.state, tool);
  // Finish builds the corners set, so it goes by them and not by what the pointer last showed.
  const ready = tool.points.length >= 3 && draftReadout(store.state, { ...tool, hover: undefined }).ok;
  return (
    <div className="move-bar" role="status">
      <span className={ok || draftOutline(tool).length < 3 ? undefined : 'no-room'}>{text}</span>
      {(['add', 'cut'] as const).map((mode) => (
        <button key={mode} className="small" aria-pressed={tool.mode === mode} onClick={() => tool.mode !== mode && setTool(fieldTool(mode, tool.kind))}>
          {mode === 'add' ? 'Add' : 'Cut away'}
        </button>
      ))}
      <button
        className="small"
        disabled={!ready}
        onClick={() => {
          const err = finishDraft(store, tool, tool.points);
          notify(err);
          if (!err) setTool(fieldTool(tool.mode, tool.kind));
        }}
      >
        Finish
      </button>
      <button className="small" disabled={!tool.points.length} onClick={() => setTool({ ...tool, points: undoCorner(tool.points), hover: undefined })}>
        Undo
      </button>
      <button className="small" onClick={() => setTool(null)}>
        Cancel
      </button>
    </div>
  );
}
