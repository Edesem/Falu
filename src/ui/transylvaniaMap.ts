/** The Transylvania relief map behind the New Game location picker: terrain grid, projection, places, rivers. Pure data. */

export const GRID_W = 144;
export const GRID_H = 120;

/** Equirectangular window of the grid: lon 21.6..26.4 E, lat 47.95..45.2 N. */
export function toGrid(lat: number, lon: number): [number, number] {
  return [((lon - 21.6) / 4.8) * GRID_W, ((47.95 - lat) / 2.75) * GRID_H];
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

/** 0 outside the map, 1 lowland, 2 plain, 3 upland, 4 foothills, 5 mountains, 6 high peaks. Row-major, GRID_W x GRID_H. */
// The extracted RLE holds 119 rows (each one 144 cells); a parchment row on top brings it to the 120 the projection expects.
export const TERRAIN = decodeTerrain(
  'a144/a144/a144/a36c6b6a96/a32c9b9c2a92/a28c12b11c5a25d1e1f10a51/a25c14b12c7d1a18d3e2f12e3a47/a22c16b14c6d3e2a10d7e3f11e2d3e1a44/a20c17b15c6d2e2f7e1d11e6f8e3d4e2a40/a17c19b16c5d3e2f7e1d12e8f7e3d3e6a35/a14c21b17c4d3e4f5e2d13e7f8e2d3e6f4e1a30/a12c16b2c4b18c2d5e6f1e4d13e7f9e1d3e5f6e1f4a25/a11c16b25c2d5e6f2e2d15e6f10c1d2e4f11e2f2a22/a9c14b28c3d8e3f2e3d3e2d9e9f8d1e2f13e4f1e2a20/a8c15b27c5d9e1f3e8d12e5f23e9a19/a7c15b26c8d9e9f1e2d11e3f1e1f1e1f21e7f1e2a18/a6c16b24c14d6e3f7e2d9e9f21e6f3e1a17/a5c16b20c22d4e3f5e6d6e9f22e10a16/a5c16b20c23d4e9f2e17f23e10a15/a4c16b20c25d3e9f4e8f31e10a14/a4c15b21c6d1c18d4e8f5e5f12g1f1g1f17e5d1e5a14/a4c13b23c6d1c18d4e2d4e2f5e6f11g1f1g1f13e1f1e13d1a13/a3c13b23c27d10e3f4e5f29e11d1e1d1a13/a3c12b24c26d11e4f4e6f7e1f10g1f10e9d1e2a13/a3c12b17c4b3c21d17e4f3e7f6e1f23e11a12/a3c12b11c33d19e8d1e4f6e3f23e9a12/a3c12b9c31d25e6d1e4f1e10f22e9a11/a3c11b8c32d27e10f1e9f24e8a11/a3c10b6c35d27e10f1e2d3e7f4e2f15e8a11/a4c8b6c36d20e2d5e1d1e1d4e5d4e8f3e6f7e1f9e3a10/a4c8b6c4b3c30d1c6d12e2d4e2d7e3d3e10f3e4f2e3f4e2f10e1a10/a4c7b7c3b5c37d26e3d3e6f13e2f5e2f9e3a9/a4c7b4c5b6c33d1c4d30e7f14e1f6e2f8e3a9/a5c6b4c1b6c35d5c3d29e2f1e1f16e2f7e1f8e4a8/a5c6b10c35d6c2d17c2d11e4f2e1f23e2f8e3a7/a5c5b11c34d24c4d14e4f24e1f8e4a6/a6c4b10c8d1c25d13c2d4c10d14e4f24e3f6e5a5/a6c3b7c8d6c16d2c6d13c17d12e6f25e4f3e6a4/a6c3b5c9d8c14d4c5d13c11d1c5d11e2f3e2f7g3f15e6f1e1f1e4a4/a7c1b5c11d8c11d5c6d14c6d7c3d11e1f13g1f1g3f13e14a3/a7b5c12d6e1d3c2d3c3d6c6d14c5d9c2d10e2f15g3f14e9f1e4a2/a7b5c13d22c7d15c4d9c2d10e2f34e12d1a1/a7b6c14d7e1d13c6d16c2d10c2d10e3f32e4d1e8d2/a8b6c15d5e2d13c5d16c2d11c1d10e3f32e4d2e8d1/a8b5c18d4e2d13c4d15c3d22e4f1e3f1e1f19e1f4e6d1e7d2/a8b3c12d5c2d5e2d13c2d15c4d24e9f4e1f4e3f5e5f2e3f2e2d1e5d3/a8b2c11d15e1d29c4d26e3d2e4f1e11f6e1f1e1f1e3f3e2d2e4d3/a8b2c10d46c3d33e15f8e3f5e2d3e2d3c1/a8b2c10d8e2d36c2d33e1f3e3f3e7f15e2d8c1/a8b2c12d6e3d5e3d27c2d33e1f11e5f13e7d3e2c1/a8b3c12d5e9f2e1d26c2d33e1f12e5f11e13d1/a8b3c13d5e8f2e2d25c2d33e2f12e5f9e5f2e7d1/a8b3c13d5e8f2e4d3e5d16c1d34e2f11e5f9e3f4e7d1/a7b5c13d5e4f6e12d51e2f10e6f8e2f5e4f1e2d1/a7b11c8d4e3f7e12d51e3f9e6f15e4f2e1d1/a7b11c9d3e2f10e11d50e4f8e7f20e2/a7b11c10d2e2f10e4f2e5d50e4f8e8f19e1d1/a7b7c1b3c10d2e2f17e6d7e2d38e3f10e8f20d1/a7b6c3b1c11d3e1f5g1f12e7d4e4d37e3f10e8f20d1/a7b6c6d2c7d3e2f4g1f18e1d4e3d38e5f9e8f19e1/a7b6c4d5c7d2e3f22e2d3e2d39e5f12e5f20/a8b5c4d7c5d3e2f22e3d43e3d2e2f12e7f15e1/a8b6c3d8c5d3e2f21e3d44e1d4e2f13e6f5e3f4e3/a8b6c3d5e2d2c4d3e1f22e2d9c4d5c1d31e2f14e5f6e3f4e2/a8b6c3d4e4d1c4d2e2f18g1f4e1d9c5d16c2d15e1d3e1f8e1f4e6f7e4f3e1/a8b6c4d2e5d2c3d2e2f23e1d11c4d15c1d16e5f3e6f4e7f7e4f2e1/a9b5c4d2e6d1c2d3e2f17g2f3e3d11c7d2c2d5c3d17e5f2e6f4e7f8e4f1e1/a9b6c4d5e3d5e2f8e2f12e6d8c12d1c1d1c3d19e4f3e5f5e6f9e4d1/a9b8c4d3e4d4e2f21e7d8c18d19e5f2e5f5e6f11e2d1/a9b9c4d2e4d4e2f8e2f3e1f6e8d6c16d23e12f5e6f12e1d1/a9b9c4d3e2d5e2f7e17f2e2d5c6d34e12f6e5f13e1/a9b3c4b2c4d11e1f6e18f2e2d4c6d38e10f5e5f13e1/a9b3c11d10e2f8e10f3e2f2e2d4c2d3c2d11c4d26e7f5e7f8e1f1d1/a8b4c13d3c2d4e2f7e10f3e2f2e2d2c3d5c1d10c4d21e2d4e8f4e7f8e2d1/a8b4c20d2e18f3e7d2c3d5c1d10c2d23e2d4e8f5e6f10d1/a8c10d1c7d3c3d4e14f1e3f2e6d2c3d5c1d41e8f6e5f11/a8c7d6c5d4c4d5e11f3e3f2e3d3c2d6c5d39e6f6e5f3e2f6/a7d1c6d8c2d7c3d8e8f7e3d4c2d5c6d29e1d10e7f4e5f2e3f6/a7d4c2d15e1d2c5d7e6f8e3d2c8d1c5d29e2d10e8f3e10f6/a6d25c6d8e5f7e2d1c13d38e1d5e9f3e9f6/a6d26c5d8e6f5e2d1c14d44e4d2e4f3e3f1e5f5/a6d26e1d11e9f2e2d2c11d48e2d4e4f2e2f3e5f3e1/a5c13d14e1d11e7d3e2d3c10d4c3d30e3d8e2d6e7f1e10a1/a5c15d29e2d3e1d5c9d6c1d41e2d6e14d2e1a2/a5c16d3c3d22e6d5c3d54e2d6e12d4a3/a5c17d2c3d17e1d5e7d2c4d59e8f2e4d4a4/a4c24d16e2d4e6d2c5d54e1d4e8f2e3d4a5/a4c25d16e2d9c7d54e1d5e8f1e2d4a6/a4c32d1c4d5e1d7c10d52e2d5e5d2e4d3a7/a4c20d3c16d7c16d49e3d5e5d2e4d1a9/a4c21d1c18d4c19d47e4d4e5d3e3a11/a4c29d6c6d3c8d57e5d4e4d5e1a12/a4c24d12c15d58e5d3e5d4a14/a5c2b3c5b2c8d9e3d3c14d59e5d3e5d3a15/a5b12c8d5e7d3c12d5e4d3e4d45e4d5e4d2a16/a6b6c11d5e10d2c6d2c3d3e6f2e3f4e2d55a18/a7b5c9d5e3f3e6d3c5d7e3f1e1f5e1f7e1d53a19/a7b5c7d5e4f5e6d3c4d5e3f1e1f15e2d40e3d8a20/a8b4c6d4e5f6e5d5c3d4e2f20e4d30e11d6a21/a9b4c5d4e4f7e3d1e1d5c3d3e3f23e4d11e18f2e6d7a21/a11b4c3d4e2f7e5d1e3d3c2d4e3f25e1f1e1d6e5f20e5d6a22/a12b3c3d4e2f2e10d2e2d3c2d2e5f6g1f20e1d3e4f25e4d4e1a23/a13c6d3e15d6c1d2e6f16g1f1g1f1g1f7d2e3f6g2f19e8f1a23/a15c5d3e13d9e5f10g1f7g5f7e4f19g1f8e8a24/a16c4d4e3d4e5d10e4f10g1f7g5f7e1d1e2f8g1f20e6a25/a18c3d11e4d12e2f11g1f9g2f8e4f7g1f20e5a26/a19c5d8e5d12e2f26g3f1e1d1e2f6g1f1g1f5g1f5g2f7e2f1a27/a20c5d4e5f1e4d10e3f14g1f10g1f3e1d2e2f5g1f5g3f3g1f1g2f7e1a29/a21c3d3e3f1e1f6e19f24e1d3e1f17g3f8a30/a23c1d2e6f13e3f1e9f11g1f3e1f7e1d3e2f16g1f7a33/a24d2e2f1e3f11g1f7e7f3g3f5g2f2e2f2e2f2e1d4e1f21a36/a25d1e2f2e2f3g1f6g2f7e6f4g1f1g3f3g1f3e9d3e2f10e2f6a39/a27e1f7g1f7g1f6e7f16e8d3e4f9e2f2a43/a28f6g1f14e3f2e3f11g1f5e2f2e3d3f1e6f2e2f1e2a46/a30f11g1f5e1f7e2f22e2d2e1f1e6f1e4a48/a32f23e2f25d2e10a50/a35f20e3f20e4d8e2a52/a41f7a9e1f20e5d7a54/a63e6f2e5f1e5d6a56/a67e12d4c2a59',
);

export interface MapLocation {
  lat: number;
  lon: number;
}

/** One spawn location per `start.regionPairs` entry, keyed by pair index (same order as REGIONS in sim/newGame.ts). */
export const LOCATIONS: Record<number, MapLocation> = {
  0: { lat: 46.77, lon: 23.6 }, // Kalotaszeg / Mezőség (Kolozsvár)
  1: { lat: 46.55, lon: 24.75 }, // Mezőség / Székelyföld
  2: { lat: 47.02, lon: 22.98 }, // Szilágyság / Kalotaszeg
  3: { lat: 47.12, lon: 23.85 }, // Mezőség / Szilágyság (Dés)
  4: { lat: 45.92, lon: 25.75 }, // Székelyföld / Barcaság
};

export const REGION_LABELS: { name: string; lat: number; lon: number }[] = [
  { name: 'Szilágyság', lat: 47.25, lon: 22.85 },
  { name: 'Kalotaszeg', lat: 46.8, lon: 22.95 },
  { name: 'Mezőség', lat: 46.8, lon: 24.2 },
  { name: 'Székelyföld', lat: 46.45, lon: 25.55 },
  { name: 'Barcaság', lat: 45.62, lon: 25.45 },
];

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
