import { useEffect, useRef, useState } from 'react';
import { calendarOf, capitalise } from '../sim/calendar';
import { fortuneOf, type Fortune } from '../sim/fortune';
import { friendshipLevel, friendshipOf } from '../sim/friendship';
import { foundNeighbours } from '../sim/neighbourSites';
import { neighbourStyle } from '../sim/regionalStyles';
import { neighbourSizeLabel, peopleLabel } from './labels';
import { PixelMeter } from './PixelMeter';
import { RegionMap } from './RegionMap';
import { useUi } from './uiState';
import { useGame } from './useGame';
import './region.css';

const HARVEST: Record<Fortune, string> = { good: 'A good harvest this year', bad: 'A bad harvest this year', plain: 'An ordinary year' };

/** The neighbouring villages the village knows: where they are, and how things stand with each. */
export function RegionPanel() {
  const { state } = useGame();
  const { focusOn } = useUi();
  const [picked, setPicked] = useState<number | null>(null);
  const found = foundNeighbours(state);
  const pickedRow = useRef<HTMLLIElement>(null);
  // Once for each pick: the panel redraws as the game runs, and must not pull back a player who has scrolled on.
  useEffect(() => {
    pickedRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [picked]);
  const pick = (i: number) => {
    setPicked(i);
    focusOn(state.neighbours[i].x, state.neighbours[i].y);
  };
  const when = (day: number) => {
    const { season, year } = calendarOf(day);
    return `${capitalise(season)}, Year ${year}`;
  };
  return (
    <section className="panel region">
      <h2>Region</h2>
      {!found.length && <p>You know of no other village yet. Send someone into the mist to look.</p>}
      {found.length > 0 && <RegionMap onPick={pick} />}
      <ul className="region-rows">
        {found.map((i) => {
          const n = state.neighbours[i];
          return (
            <li key={i} ref={picked === i ? pickedRow : undefined} aria-current={picked === i ? 'true' : undefined}>
              <h3>{n.name}</h3>
              <p className="about">
                {peopleLabel(n.culture, n.culture === 'hungarian' ? neighbourStyle(state, n) : undefined)} {neighbourSizeLabel(n)} · {n.personality} · known for {n.specialty}
              </p>
              <p className="muted">{HARVEST[fortuneOf(state, i)]}</p>
              <PixelMeter label={`Friendship with ${n.name}`} have={Math.round(friendshipOf(n))} need={100} value={friendshipLevel(n)} />
              {(n.memory?.length ?? 0) > 0 && (
                <ul className="region-memories">
                  {n.memory!.slice(-3).reverse().map((m, k) => (
                    <li key={k}>
                      {m.text} <span className="muted">{when(m.day)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
