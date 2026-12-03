import { useState } from 'react';
import { formatDate } from '../sim/calendar';
import { useGame } from './useGame';

export function VillageLog() {
  const { state } = useGame();
  const [chronicleOnly, setChronicleOnly] = useState(false);
  const entries = state.log.filter((e) => !chronicleOnly || e.chronicle).slice(-12).reverse();
  return (
    <section className="panel log">
      <h2>
        {chronicleOnly ? 'Village chronicle' : 'News'}{' '}
        <button className="small" onClick={() => setChronicleOnly(!chronicleOnly)}>
          {chronicleOnly ? 'show all' : 'chronicle'}
        </button>
      </h2>
      {entries.length === 0 && <p className="muted">Nothing yet.</p>}
      <ul>
        {entries.map((e, i) => (
          <li key={i} className={e.chronicle ? 'chronicle' : undefined}>
            <small>{formatDate(e.day)}</small> {e.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
