import { describe, expect, it } from 'vitest';
import start from '../sim/start.json';
import { REGIONS } from '../sim/newGame';
import { GRID_H, GRID_W, LAT_MAX, LAT_MIN, LOCATIONS, LON_MAX, LON_MIN, REGION_CENTRES, RIVERS, TERRAIN, decodeTerrain, toGrid } from './transylvaniaMap';

describe('decodeTerrain', () => {
  it('decodes run-length rows', () => {
    expect(Array.from(decodeTerrain('a2b1/c3'))).toEqual([0, 0, 1, 2, 2, 2]);
  });
  it('the shipped grid is 120 rows of 144 cells', () => {
    expect(GRID_W).toBe(144);
    expect(GRID_H).toBe(120);
    expect(TERRAIN.length).toBe(144 * 120);
  });
});

describe('projection', () => {
  it('maps the window corners to the grid corners', () => {
    expect(toGrid(LAT_MAX, LON_MIN)).toEqual([0, 0]);
    const [x, y] = toGrid(LAT_MIN, LON_MAX);
    expect(x).toBeCloseTo(GRID_W);
    expect(y).toBeCloseTo(GRID_H);
  });
});

const landAt = (lat: number, lon: number) => {
  const [x, y] = toGrid(lat, lon);
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return 0;
  return TERRAIN[Math.floor(y) * GRID_W + Math.floor(x)];
};

describe('the shape of Transylvania (broad definition: Transylvania proper, Crișana, Maramureș, Banat)', () => {
  const inside: [string, number, number][] = [
    ['Oradea', 47.05, 21.92], ['Timișoara', 45.75, 21.23], ['Baia Mare', 47.66, 23.58], ['Cluj-Napoca', 46.77, 23.59],
    ['Alba Iulia', 46.07, 23.57], ['Sibiu', 45.79, 24.15], ['Brașov', 45.65, 25.6], ['Târgu Mureș', 46.54, 24.56],
    ['Sighișoara', 46.22, 24.79], ['Miercurea Ciuc', 46.36, 25.8], ['Satu Mare', 47.79, 22.88], ['Reșița', 45.3, 21.89],
  ];
  const outside: [string, number, number][] = [
    ['Debrecen (Hungary)', 47.53, 21.63], ['Szeged (Hungary)', 46.25, 20.15], ['Bucharest (Wallachia)', 44.43, 26.1],
    ['Ploiești (Wallachia)', 44.94, 26.03], ['Piatra Neamț (Moldavia)', 46.93, 26.37], ['Suceava (Bukovina)', 47.65, 26.26],
    ['Bacău (Moldavia)', 46.57, 26.91], ['Pitești (Wallachia)', 44.86, 24.87],
  ];
  it.each(inside)('%s is land', (_n, lat, lon) => expect(landAt(lat, lon)).toBeGreaterThanOrEqual(1));
  it.each(outside)('%s is not land', (_n, lat, lon) => expect(landAt(lat, lon)).toBe(0));
  it('has the high Carpathians in the south and the lowlands in the west', () => {
    expect(landAt(45.6, 24.6)).toBeGreaterThanOrEqual(5); // Făgăraș
    expect(landAt(46.4, 22.9)).toBeGreaterThanOrEqual(4); // Apuseni
    expect(landAt(46.2, 21.3)).toBeLessThanOrEqual(2); // the Pannonian plain by Arad
  });
});

describe('locations', () => {
  it('has one location per region pair', () => {
    expect(Object.keys(LOCATIONS).length).toBe(REGIONS.length);
    REGIONS.forEach((_, i) => expect(LOCATIONS[i]).toBeTruthy());
  });
  it('knows where the heart of every ethnographic region lies, and each lies inside Transylvania', () => {
    const names = new Set(start.regionPairs.flat());
    for (const n of names) {
      expect(REGION_CENTRES[n], n).toBeTruthy();
      expect(landAt(REGION_CENTRES[n].lat, REGION_CENTRES[n].lon), n).toBeGreaterThanOrEqual(1);
    }
  });
  it('places each location half way between the centres of its two regions', () => {
    start.regionPairs.forEach(([a, b], i) => {
      expect(LOCATIONS[i].lat).toBeCloseTo((REGION_CENTRES[a].lat + REGION_CENTRES[b].lat) / 2, 5);
      expect(LOCATIONS[i].lon).toBeCloseTo((REGION_CENTRES[a].lon + REGION_CENTRES[b].lon) / 2, 5);
    });
  });
  it('keeps the regions where they really are (west to east, north to south)', () => {
    const c = REGION_CENTRES;
    expect(c['Szilágyság'].lon).toBeLessThan(c['Mezőség'].lon);
    expect(c['Kalotaszeg'].lon).toBeLessThan(c['Mezőség'].lon);
    expect(c['Mezőség'].lon).toBeLessThan(c['Székelyföld'].lon);
    expect(c['Szilágyság'].lat).toBeGreaterThan(c['Kalotaszeg'].lat);
    expect(c['Barcaság'].lat).toBeLessThan(c['Székelyföld'].lat);
  });
  it('puts every location on land', () => {
    for (const l of Object.values(LOCATIONS)) {
      const [x, y] = toGrid(l.lat, l.lon);
      expect(TERRAIN[Math.floor(y) * GRID_W + Math.floor(x)]).toBeGreaterThanOrEqual(1);
    }
  });
  it('keeps locations at least 6 cells apart', () => {
    const pts = Object.values(LOCATIONS).map((l) => toGrid(l.lat, l.lon));
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])).toBeGreaterThanOrEqual(6);
  });
  it('has five rivers', () => {
    expect(RIVERS.length).toBe(5);
  });
});
