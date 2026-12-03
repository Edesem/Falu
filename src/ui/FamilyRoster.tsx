import { ageGroupOf } from '../sim/state';
import { fullName } from '../sim/names';
import { CULTURE_LABELS, JOB_LABELS } from './labels';
import { useGame } from './useGame';

export function FamilyRoster() {
  const { state } = useGame();
  return (
    <section className="panel roster">
      <h2>Families</h2>
      {state.families.map((f) => {
        const members = state.villagers.filter((v) => v.familyId === f.id);
        return (
          <div key={f.id} className="family">
            <div className="family-head">
              <span className="swatch" style={{ background: f.color }} />
              <b>{f.surname}</b> · {CULTURE_LABELS[f.culture]} · {f.trade.map((t) => JOB_LABELS[t]).join(' & ')}
            </div>
            <ul>
              {members.map((v) => (
                <li key={v.id}>
                  {fullName(state, v)} <small>({v.age}, {ageGroupOf(v)}) — {JOB_LABELS[v.job]}</small>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
