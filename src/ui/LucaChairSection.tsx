import balance from '../sim/balance.json';
import { fullName } from '../sim/names';
import { canBeginLucaChair, lucaChairOpen } from '../sim/lucaChair';
import { lucaChairStall } from '../sim/tick';
import { ageGroupOf } from '../sim/state';
import { PixelSelect } from './PixelSelect';
import { useGame } from './useGame';

const L = balance.lucaChair;
const STALLS = {
  wood: 'Not enough wood for the next piece.',
  away: 'Its maker is away: no piece until they are back.',
  sent: 'Its maker has been sent somewhere: no piece until you cancel that order.',
};

/** In the Festival panel during the first days of winter: who is making Luca's chair, and how far it is. */
export function LucaChairSection() {
  const game = useGame();
  const { state } = game;
  if (!lucaChairOpen(state) || !canBeginLucaChair(state)) return null;
  const chair = state.lucaChair;
  const stall = lucaChairStall(state);
  const options = [
    { value: 'none', label: 'Nobody' },
    ...state.villagers
      .filter((v) => ageGroupOf(v) !== 'child')
      .map((v) => ({ value: String(v.id), label: fullName(state, v) })),
  ];
  return (
    <div className="festival-choices" role="group" aria-label="Luca's chair">
      <h3>Luca&apos;s chair</h3>
      <p className="muted">
        {chair?.pieces ?? 0} of {L.pieces} pieces, {L.needed} needed by Christmas Eve. A piece a day, {L.woodPerDay} wood each.
      </p>
      {stall && <p className="muted">{STALLS[stall]}</p>}
      <PixelSelect
        label="Who makes Luca's chair"
        value={String(chair?.workerId ?? 'none')}
        options={options}
        onPick={(v) => game.dispatch({ type: 'setLucaChairWorker', villagerId: v === 'none' ? null : Number(v) })}
      />
    </div>
  );
}
