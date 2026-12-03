import { useUi } from './uiState';

/** The latest refusal or warning, floating over the village like a city builder's alert toast. */
export function Notice() {
  const { notice, notify, notices } = useUi();
  if (!notice) return null;
  return (
    <div className="toast" role="status" key={notices}>
      <span>{notice}</span>
      <button className="small" aria-label="Dismiss" onClick={() => notify(null)}>
        ✕
      </button>
    </div>
  );
}
