import { bearing, openPlaces, placeDef, rumourText } from '../sim/places';
import { villageCentre } from '../sim/orders';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** How many places to look into are listed at once; the rest still show on the map. */
const SHOWN = 2;

/** What there is to find in the land: the rumours to follow, and how many hidden places the village has been to. */
export function Discoveries() {
  const { state: s } = useGame();
  const { focusOn, select } = useUi();
  const [minimized, setMinimized] = useMinimized('places');
  const hidden = s.places.filter((p) => p.leavesOn === undefined);
  // What will be gone soon comes first, then what was heard of last.
  const open = openPlaces(s).sort((a, b) => (a.leavesOn ?? Infinity) - (b.leavesOn ?? Infinity) || (b.rumouredOn ?? -1) - (a.rumouredOn ?? -1));
  if (hidden.length === 0 && open.length === 0) return null;
  const count = (
    <span data-testid="places-count">
      {hidden.filter((p) => p.visitedOn !== undefined).length} / {hidden.length}
    </span>
  );
  if (minimized) {
    return (
      <MinimizedBar label="hidden places" className="places-min" onClick={() => setMinimized(false)}>
        Hidden places {count}
      </MinimizedBar>
    );
  }
  return (
    <section className="discoveries" aria-label="Hidden places">
      <header>
        <span>Hidden places</span>
        <span>
          {count} <MinimizeButton label="hidden places" onClick={() => setMinimized(true)} />
        </span>
      </header>
      {open.slice(0, SHOWN).map((p) => (
        <button
          key={p.id}
          className="place"
          data-testid={`place-${p.id}`}
          onClick={() => {
            focusOn(p.x, p.y);
            select({ type: 'place', id: p.id });
          }}
        >
          <b aria-hidden="true">{p.seenOn === undefined ? '?' : '!'}</b>
          <span>{p.seenOn === undefined ? rumourText(s, p) : `${placeDef(p.kind)?.name}, ${bearing(villageCentre(s), [p.x, p.y])}`}</span>
        </button>
      ))}
      {open.length === 0 && <p className="place">No rumours today. Ask again in the morning.</p>}
    </section>
  );
}
