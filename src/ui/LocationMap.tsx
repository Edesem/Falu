import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { REGIONS } from '../sim/newGame';
import { MAP_H, MAP_W, PALETTE, renderMapPixels, type MapImage } from './mapPixels';
import { RADIO_KEYS } from './radioKeys';
import { RegionEffects } from './RegionEffects';
import { GRID_H, GRID_W, LOCATIONS, REGION_OUTLINES, toGrid } from './transylvaniaMap';

let cached: MapImage | null = null;
/** The map pixels are drawn once per page load. */
function mapPixels(): MapImage {
  return (cached ??= renderMapPixels());
}

const pct = ([gx, gy]: [number, number]) => ({ left: `${(gx / GRID_W) * 100}%`, top: `${(gy / GRID_H) * 100}%` });

/** The 7 x 7 red circle: ring (m), fill (r) and one highlight pixel (h), drawn as crisp rects. */
const DOT = ['..mmm..', '.mhrrm.', 'mrrrrrm', 'mrrrrrm', 'mrrrrrm', '.mrrrm.', '..mmm..'];
const DOT_COLOUR = { m: PALETTE.ink, r: PALETTE.red, h: PALETTE.redHighlight } as const;

function Dot() {
  return (
    <svg className="dot" viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true">
      {DOT.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === '.' ? null : <rect key={`${x},${y}`} className={c === 'm' ? 'ring' : undefined} x={x} y={y} width={1} height={1} fill={DOT_COLOUR[c as keyof typeof DOT_COLOUR]} />,
        ),
      )}
    </svg>
  );
}

/** A maroon pixel pennant on a pole, planted above the chosen circle. */
function Pennant() {
  const flag = ['0,0', '1,0', '2,0', '3,0', '1,1', '2,1', '3,1', '1,2', '2,2'];
  return (
    <svg className="pennant" viewBox="0 0 5 8" shapeRendering="crispEdges" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((y) => <rect key={`p${y}`} x={0} y={y} width={1} height={1} fill={PALETTE.ink} />)}
      {flag.map((k) => {
        const [x, y] = k.split(',').map(Number);
        return <rect key={k} x={x + 1} y={y} width={1} height={1} fill={PALETTE.ink} />;
      })}
    </svg>
  );
}

/** The die on the Random pill. */
function Die() {
  const pips = ['2,2', '4,2', '3,3', '2,4', '4,4'];
  return (
    <svg className="die" viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden="true">
      <rect x={0} y={0} width={7} height={7} fill={PALETTE.ink} />
      <rect x={1} y={1} width={5} height={5} fill={PALETTE.parchment} />
      {pips.map((k) => {
        const [x, y] = k.split(',').map(Number);
        return <rect key={k} x={x} y={y} width={1} height={1} fill={PALETTE.ink} />;
      })}
    </svg>
  );
}

/** Key order follows the layout: the circles on the map, then Random below it. */
const VALUES = [...REGIONS.map((_, i) => String(i)), 'random'];
const RANDOM = VALUES.length - 1;
const RANDOM_CAPTION = 'Random: the seed picks a spot';

/**
 * Where the village starts, picked on a pixel-art map of Transylvania. A radio group: each red circle is a
 * radio, with a Random radio under the map. One tab stop (the chosen one); the arrow keys move the choice.
 */
export function LocationMap({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || typeof ImageData === 'undefined') return;
    const img = mapPixels();
    ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = RADIO_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step(i, VALUES.length);
    onChange(VALUES[next]);
    radios.current[next]?.focus();
  };
  // Hover and focus are kept apart, so the one ending does not forget the other. A touch is no hover: its "enter" would
  // stay after the finger has gone.
  const hoverProps = (v: string) => ({
    onPointerEnter: (e: PointerEvent) => { if (e.pointerType !== 'touch') setHover(v); },
    onPointerLeave: () => setHover(null),
    onFocus: () => setFocus(v),
    onBlur: () => setFocus(null),
  });
  const shown = hover ?? focus ?? value;
  const caption = shown === 'random' ? RANDOM_CAPTION : REGIONS[Number(shown)];

  return (
    <div className="choice-field location-field">
      <span id={id} className="choice-label">Location</span>
      <div role="radiogroup" aria-labelledby={id} className="location-group">
        <div className="location-map">
          <canvas ref={canvas} width={MAP_W} height={MAP_H} aria-hidden="true" />
          <svg className="region-outlines" viewBox={`0 0 ${GRID_W} ${GRID_H}`} preserveAspectRatio="none" aria-hidden="true">
            {REGIONS.map((name, i) => (
              <polygon
                key={name}
                className={shown === String(i) ? 'region-outline active' : 'region-outline'}
                data-region={name}
                points={REGION_OUTLINES[name].map((c) => toGrid(c[0], c[1]).join(',')).join(' ')}
              />
            ))}
          </svg>
          {REGIONS.map((name, i) => {
            const loc = LOCATIONS[i];
            if (!loc) return null; // a region without a map position (the unit test catches this) stays pickable via Random only
            const v = String(i);
            const checked = value === v;
            return (
              <button
                key={v}
                ref={(el) => { radios.current[i] = el; }}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={name}
                tabIndex={checked ? 0 : -1}
                className={`location-dot side-${loc.side}`}
                style={pct(toGrid(loc.lat, loc.lon))}
                onClick={() => onChange(v)}
                onKeyDown={(e) => onKeyDown(e, i)}
                {...hoverProps(v)}
              >
                {checked && <Pennant />}
                <Dot />
                <span className="location-name" aria-hidden="true">{name}</span>
              </button>
            );
          })}
        </div>
        <button
          ref={(el) => { radios.current[RANDOM] = el; }}
          type="button"
          role="radio"
          aria-checked={value === 'random'}
          tabIndex={value === 'random' ? 0 : -1}
          className="location-random"
          onClick={() => onChange('random')}
          onKeyDown={(e) => onKeyDown(e, RANDOM)}
          {...hoverProps('random')}
        >
          <Die /> Random
        </button>
      </div>
      <p className="map-caption">{caption}</p>
      {/* The chosen region, not the hovered one: a list appearing on hover would move the pins from under the pointer. */}
      <RegionEffects region={value === 'random' ? undefined : REGIONS[Number(value)]} />
    </div>
  );
}
