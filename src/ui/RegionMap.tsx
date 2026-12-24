import { villageCentre } from '../sim/orders';
import { foundNeighbours } from '../sim/neighbourSites';
import { useGame } from './useGame';

/** About the size the map is drawn at in its panel, in pixels: marks and names are sized from it, whatever the land's. */
const SHOWN = { width: 332, height: 220 };

/** The region at a glance: your village and the neighbours found, where they really are. */
export function RegionMap({ onPick }: { onPick: (i: number) => void }) {
  const { state } = useGame();
  const { width, height } = state.map;
  /** One pixel of the drawn map, in map units. */
  const px = Math.max(width / SHOWN.width, height / SHOWN.height);
  const font = 11 * px;
  const pad = 8 * px;
  const inside = (v: number, most: number) => Math.min(most - pad, Math.max(pad, v));
  const [homeX, homeY] = villageCentre(state);
  const names: { x: number; y: number; half: number }[] = [];
  /** Where a name goes: in from the sides, and on the other side of its marker, or further off, if another is there. */
  const place = (x: number, y: number, name: string) => {
    const half = name.length * 3 * px; // about half a letter's width each
    const nameX = 2 * half > width ? width / 2 : Math.min(width - half, Math.max(half, x));
    const below = y + 17 * px;
    const above = y - 9 * px;
    const order = y < height / 2 ? [below, above, below + font, above - font] : [above, below, above - font, below + font];
    const free = order.find((at) => !names.some((o) => Math.abs(o.y - at) < font && Math.abs(o.x - nameX) < o.half + half)) ?? order[0];
    const spot = { x: nameX, y: free, half };
    names.push(spot);
    return spot;
  };
  return (
    <svg className="region-map" viewBox={`0 0 ${width} ${height}`} style={{ fontSize: `${font}px`, strokeWidth: 1.5 * px }} aria-label="Map of the region">
      <rect className="region-home" x={inside(homeX, width) - 4 * px} y={inside(homeY, height) - 4 * px} width={8 * px} height={8 * px} />
      {/* Under the marks, so a line never covers one. */}
      {foundNeighbours(state).map((i) => {
        const { road, x, y } = state.neighbours[i];
        return road && <line key={i} className={road.kind} x1={inside(homeX, width)} y1={inside(homeY, height)} x2={inside(x, width)} y2={inside(y, height)} />;
      })}
      {foundNeighbours(state).map((i) => {
        const n = state.neighbours[i];
        const x = inside(n.x, width);
        const y = inside(n.y, height);
        const name = place(x, y, n.name);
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
              e.stopPropagation(); // Space is also the game's pause
              onPick(i);
            }}
          >
            <circle cx={x} cy={y} r={5.5 * px} />
            <text x={name.x} y={name.y} textAnchor="middle">
              {n.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
