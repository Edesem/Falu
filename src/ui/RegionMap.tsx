import { villageCentre } from '../sim/orders';
import { foundNeighbours } from '../sim/neighbourSites';
import { useGame } from './useGame';

/** How far inside the edge a marker stays, in map units. */
const PAD = 4;
/** About half a letter's width of a name on the map, in map units. */
const HALF_LETTER = 1.15;

/** The region at a glance: your village and the neighbours found, where they really are. */
export function RegionMap({ onPick }: { onPick: (i: number) => void }) {
  const { state } = useGame();
  const { width, height } = state.map;
  const inside = (v: number, most: number) => Math.min(most - PAD, Math.max(PAD, v));
  const [homeX, homeY] = villageCentre(state);
  // A name near a side is moved inwards, by about half of what it takes to write.
  const nameAt = (x: number, name: string) => {
    const half = name.length * HALF_LETTER;
    return 2 * half > width ? width / 2 : Math.min(width - half, Math.max(half, x));
  };
  return (
    <svg className="region-map" viewBox={`0 0 ${width} ${height}`} aria-label="Map of the region">
      <rect className="region-home" x={inside(homeX, width) - 2} y={inside(homeY, height) - 2} width="4" height="4" />
      {foundNeighbours(state).map((i) => {
        const n = state.neighbours[i];
        const x = inside(n.x, width);
        const y = inside(n.y, height);
        return (
          <g
            key={i}
            role="button"
            tabIndex={0}
            aria-label={`${n.name}: show`}
            onClick={() => onPick(i)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onPick(i);
            }}
          >
            <circle cx={x} cy={y} r="2.5" />
            <text x={nameAt(x, n.name)} y={y < height / 2 ? y + 7 : y - 4} textAnchor="middle">
              {n.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
