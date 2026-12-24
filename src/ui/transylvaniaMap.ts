import start from '../sim/start.json';

/** The Transylvania relief map behind the New Game location picker: terrain grid, projection, places, rivers. Pure data. */

export const GRID_W = 144;
export const GRID_H = 120;

/**
 * Equirectangular window of the grid, in degrees. It frames Transylvania in the broad sense (Transylvania proper, Crișana,
 * Maramureș and Banat) with a small margin; 30 x 44 cells per degree keeps cells roughly square at this latitude.
 */
export const LON_MIN = 20.11;
export const LON_MAX = 26.62;
export const LAT_MAX = 48.23;
export const LAT_MIN = 44.47;

export function toGrid(lat: number, lon: number): [number, number] {
  return [((lon - LON_MIN) / (LON_MAX - LON_MIN)) * GRID_W, ((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * GRID_H];
}

/** Decodes run-length rows ("a3b2/c5": a letter = class a..g = 0..6, then a count; rows split by "/"). */
export function decodeTerrain(rle: string): Uint8Array {
  const out: number[] = [];
  for (const row of rle.trim().split('/')) {
    for (const m of row.matchAll(/([a-g])(\d+)/g)) {
      const cls = m[1].charCodeAt(0) - 97;
      for (let n = Number(m[2]); n > 0; n--) out.push(cls);
    }
  }
  return Uint8Array.from(out);
}

/**
 * 0 outside Transylvania, 1 lowland, 2 plain, 3 upland, 4 foothills, 5 mountains, 6 high peaks. Row-major, GRID_W x GRID_H.
 * The outline traces the county borders of the broad Transylvania map (Wallachia, Moldavia and Hungary left out); the
 * relief comes from a real relief map of the region.
 */
export const TERRAIN = decodeTerrain(
  'a144/a144/a144/a144/a67c2a75/a67c2b1a74/a66c2b3a73/a63c4b6a3c2a66/a63c3b7c7d2a62/a61c5b7c7d3e2d3a7d2e1f2a44/a60c5b6c8d3e1d13f5a43/a59c5b7c7d3e2d12e1f5a43/a59c4b7c7d3e2f2d10e1f7a42/a57c5b9c5d3e2f4d7e1f9e2a40/a52c9b10c5d2e2f5d7e2f8e2d1a39/a49c11b11c5d1e2f5e1d8e4f6e2a39/a48c11b12c3d2e3f4e2d9e5f6e2a37/a47c7b1c3b13c2d3e5f1e3d9e5f7e1d1a36/a47c3b21c2d6e2f1e3d2e1d7e7f5d1e1a35/a46c4b20c4d6e1f2e6d9e4f6a36/a45c4b19c6d7e9d8e2f1e2f5a36/a44c4b15c16d3e3f3e5d4e7f4a36/a43c5b15c17d3e7f1e13f5a35/a42c6b14c19d2e7f3e6f11a34/a42c3b17c5d1c13d3e1d3e2f3e5f8g2f2a34/a42c3b17c20d7e2f3e4f11a35/a42c2b13c3b2c15d13e3f2e5f4e1f4a35/a41c3b8c24d14e6d1e3f4e3f3a34/a40c4b7c23d18e4d1e3f1e7f2a34/a40c3b4c26d20e7f1e1d2e6a34/a39c3b4c27d15e1d5e1d3e4d2e6a34/a39c3b4c3b2c28d9e1d3e1d6e2d2e7a34/a39c2b3c4b4c24d1c3d22e5f3a34/a39c2b3c1b4c26d4c2d21e3f5a34/a38c3b7c26d5c1d13c1d8e3f5a34/a37c3b8c25d9c2d3c7d10e3f5a6f1a25/a36c4b5c6d4c12d1c5d9c13d9e4f12a24/a35c4b4c8d6c8d3c5d10c5d5c2d8e1f9g1f1g2f8a19/a35c3b4c9d4e1d2c2d2c2d4c5d10c4d6c2d7e2f11g2f8a19/a35c2b5c9d17c5d11c3d6c2d7e2f22a18/a35c1b7c11d4e2d9c4d12c1d8c1d7e2f22a18/a34c1b8c13d3e1d10c3d11c2d16e3f1e2f1e1f17a17/a33c1b7c9d4c1d4e1d10c1d11c3d18e7f6e2f4e4a18/a33b7c8d34c2d24e11f6e1a18/a32b8c8d6e1d27c1d24e1f2e3f2e5f6a18/a31b9c9d5e2d4e2d20c1d24e1f8e4f6a18/a31b10c10d3e6f2e1d19c1d24e2f9e3f5a18/a31b10c10d3e6f2e3d2e4d11c1d25e2f8e3f5a18/a31b15c6d3e2f5e9d38e2f7e4f4a18/a30b16c7d2e2f7e8d37e3f6e5f7a14/a30b16c8d1e2f7e3f1e4d37e3f6e6f6a14/a27b16c11d2e1f3g1f9e5d3e3d27e2f8e6f6a14/a27b16c4d1c6d2e1f3g1f13e1d3e2d28e4f6e6f7a13/a26b17c2d4c5d2e2f16e2d2e1d29e4f9e3f7a13/a26b17c2d6c4d2e2f15e2d33e1d3e1f10e4f4a12/a26b17c2d4e2d1c3d2e1f16e2d6c3d4c1d23e1f10e4f3a13/a26b17c3d2e3d2c2d2e1f17e1d8c3d11c1d11e4f2e5f3e5f2a13/a26b17c3d2e4d1c1d3e1f13g1f2e2d9c5d1c2d3c3d12e4f1e5f3e5f2a13/a25b19c3d4e2d4e1f6e1f9e5d6c8d1c1d1c2d14e3f2e4f3e5f5a10/a24b7d1b14c3d2e3d3e1f6e1f8e6d4c12d17e9f3e5f5a10/a24b7d3b12c3d2e2d4e1f5e13f1e2d3c5d25e9f4e4f7a8/a24b7d3b8c3b1c3d8e1f4e14f1e2d3c4d28e7f4e4f8a7/a15b2a5b9d5b6c9d3c1d3e2f5e7f2e2f1e2d1c2d4c1d7c3d16e1d3e6f3e5f6a7/a14b17d6b5c15d1e13f3e5d1c2d4c1d7c2d17e1d3e6f4e4f6a7/a14b17d6b2c7d1c5d2c3d3e10f1e2f1e5d1c2d4c1d30e6f4e4f7a6/a14b17c3d5c4d6c2d5c2d6e6f5e2d3c2d3c5d21e1d7e5f3e4f1e3f3a6/a5b6a2b18c3d7c2d13c4d5e4f6e2d2c10d21e2d7e6f2e8f3a6/a4b27c5d21c3d6e5f3e2c11d32e3d2e3f2e2f1e3f4a5/a4b27c6d28e7f2e1d1c9d35e1d3e3f2e1f2e4f2e1a5/a5b26c15d19e6d2e1d2c8d3c2d22e2d6e2d4e5f1e7f1e1a4/a5b26c17d3c2d16e5d3c2d40e2d4e9d4e2a4/a6b25c18d2c2d12e1d4e5d1c3d44e6f1e3d5e2a4/a7b24c23d11e2d3e4d2c3d40e1d3e6f1e2d7a5/a9b22c32d4e1d5c7d38e2d4e3d2e3d7a5/a9b22c20d2c12d5c12d36e2d4e3d2e3d7a5/a12b19c26d5c4d2c6d42e4d3e3d4e3d6a5/a12b19c23d8c12d42e4d2e4d4e4d5a5/a12b19c7b2c4b1c6d7e2d2c11d43e4d2e4d5e4d4a5/a13b18c5b6c8d4e7d1c5d1c3d2e4f2e2f3e1d41e1d5e4d3a5/a15b16c4b7c6d4e2f3e4d2c4d5e2f1e1f3e1f5e1d47e4d2a5/a15b16c3b8c5d4e3f3e5d2c3d4e2f12e2d29e2d9e1d6e4a6/a15b16c1b11c3d3e3f5e4d4c2d2e2f17e3d8e14f1e4d11e1d5e3a6/a15b29c2d3e2f5e6d3c1d3e2f20e1d4e4f15e3d18e2a6/a15b29c2d3e2f1e8d1e1d3c1d2e3f20e1d2e3f19e2d3e1d8e1d6a7/a15b27c6d2e10d6e4f7g1f5g4f5e3f4a11f6e6f1e1d10a10/a15b26c7d3e2d3e4d7e3f7g1f5g4f5a20f4e7f1d8e1d1a10/a15b25c11d6e3d9e2f10a6f2a24f4e1f1e5f1e1d6a12/a15b24c12d3e4f1e3d7e2f8a35f3e2f1e5f1e1d1a3d1a12/a17b21c13d2e2f1e1f4e14f2a37f4e1a25/a17b20c14d1e5f14e5f1a37f3a27/a18b18c14d2e2f1e2f2g1f4g1f6e4f2a38f2a27/a19b16c14d4e1f5g1f10e5f2a67/a20b14c14d3e2f10g1f10e1f1a68/a24b8c15d4e1f17a75/a24b9d1c12d4e1f15a78/a25b8d4c8d3e2f7a6f2a79/a29b4d4c7d4e1f7a88/a31b2e6c4d3e2f7a89/a31b2e7c2d3e2f8a89/a30b3e8d4e1f10a88/a30b3e12f11a88/a30b3e11f11a89/a28b5e12f9a90/a29b4e16f4a91/a30b3e20a91/a31b2e20a91/a31b2e20a91/a28b5e19a92/a28b5e19a92/a28b5e18a93/a31b2e13a4e1a93/a33e13a98/a33e12a99/a34e11a99/a40e6a98/a42e4a98/a144/a144/a144/a144',
);

export interface MapLocation {
  lat: number;
  lon: number;
  /** Which side of the circle its name is written on, so the names never overlap. */
  side: 'left' | 'right' | 'top' | 'bottom';
}

/** Where the heart of each ethnographic region lies (lat, lon). Every name in `start.regionPairs` needs one. */
export const REGION_CENTRES: Record<string, { lat: number; lon: number }> = {
  Szilágyság: { lat: 47.25, lon: 22.95 }, // around Zilah (Zalău), the Szilágy hills
  Kalotaszeg: { lat: 46.85, lon: 23.1 }, // around Bánffyhunyad (Huedin)
  Mezőség: { lat: 46.85, lon: 24.25 }, // the Transylvanian Plain between the Szamos and the Maros
  Székelyföld: { lat: 46.3, lon: 25.45 }, // Hargita, Kovászna and the east of Maros county
  Barcaság: { lat: 45.75, lon: 25.55 }, // the Burzenland around Brassó (Brașov)
  'Maros-Küküllő': { lat: 46.25, lon: 24.35 }, // the vineyard country of the Maros and the two Küküllő rivers
};

/** Which side of its pin each region's name is written on, so the names never overlap. */
const SIDES: Record<string, MapLocation['side']> = { Szilágyság: 'top', Kalotaszeg: 'left', Mezőség: 'top', Székelyföld: 'top', Barcaság: 'bottom', 'Maros-Küküllő': 'bottom' };

/** One pin per entry of `start.regions` (same order as REGIONS in sim/newGame.ts), at the heart of its region. */
export const LOCATIONS: Record<number, MapLocation> = Object.fromEntries(
  start.regions.map((name, i) => [i, { ...REGION_CENTRES[name], side: SIDES[name] ?? 'bottom' }]),
);

/**
 * Rough outlines of the regions, as [lat, lon] corners. Ethnographic regions have no borders, so these are
 * approximations for the eye, drawn as a thin dashed line.
 */
export const REGION_OUTLINES: Record<string, [number, number][]> = {
  Szilágyság: [[47.42, 22.75], [47.45, 23.2], [47.35, 23.6], [47.15, 23.65], [47.03, 23.45], [47.03, 22.85], [47.2, 22.6]],
  Kalotaszeg: [[47.0, 22.85], [47.0, 23.35], [46.85, 23.5], [46.68, 23.35], [46.65, 23.0], [46.82, 22.8]],
  Mezőség: [[47.15, 23.75], [47.2, 24.3], [47.05, 24.8], [46.7, 24.85], [46.45, 24.6], [46.45, 24.0], [46.62, 23.7], [46.85, 23.6]],
  Székelyföld: [[46.8, 25.0], [46.78, 25.7], [46.55, 26.0], [46.15, 26.15], [45.95, 26.1], [45.86, 25.8], [45.98, 25.4], [46.1, 25.05], [46.45, 24.9]],
  Barcaság: [[45.84, 25.25], [45.88, 25.7], [45.75, 26.0], [45.6, 26.0], [45.5, 25.65], [45.58, 25.28]],
  'Maros-Küküllő': [[46.4, 23.85], [46.4, 24.6], [46.4, 24.86], [46.2, 24.95], [46.06, 24.75], [46.03, 24.2], [46.12, 23.8]],
};

/** Rivers as [lat, lon] polylines. */
export const RIVERS: [number, number][][] = [
  // Maros
  [[46.8, 25.6], [46.92, 25.35], [46.78, 24.71], [46.54, 24.56], [46.48, 24.1], [46.31, 23.72], [46.07, 23.58], [45.88, 22.9], [45.93, 22.65], [46.05, 21.6]],
  // Olt
  [[46.65, 25.8], [46.36, 25.8], [45.86, 25.79], [45.82, 25.62], [46.03, 25.4], [45.98, 25.3], [45.84, 24.97], [45.72, 24.38], [45.63, 24.3], [45.2, 24.32]],
  // Szamos
  [[46.77, 23.6], [47.03, 23.91], [47.14, 23.87], [47.26, 23.25], [47.6, 22.9], [47.95, 22.7]],
  // Nagy-Szamos
  [[47.18, 24.18], [47.14, 23.87]],
  // Nagy-Küküllő
  [[46.3, 25.3], [46.22, 24.79], [46.16, 24.35], [46.18, 23.92], [46.15, 23.75]],
];
