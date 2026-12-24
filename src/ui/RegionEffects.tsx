import { folkRegionEffects } from '../sim/folkRegions';

/** What living in a region changes about work and winter, as a short list; nothing when it changes nothing. */
export function RegionEffects({ region, land = true }: { region: string | undefined; land?: boolean }) {
  const lines = region === undefined ? [] : folkRegionEffects(region, { land });
  if (!lines.length) return null;
  return (
    <ul className="region-effects" aria-label="What changes here">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}
