import { describe, expect, it } from 'vitest';
import start from '../sim/start.json';
import { REGIONS } from '../sim/newGame';
import { GRID_H, GRID_W, LAT_MAX, LAT_MIN, LOCATIONS, LON_MAX, LON_MIN, REGION_CENTRES, REGION_OUTLINES, RIVERS, TERRAIN, decodeTerrain, toGrid } from './transylvaniaMap';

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
    const names = new Set(start.regions);
    for (const n of names) {
      expect(REGION_CENTRES[n], n).toBeTruthy();
      expect(landAt(REGION_CENTRES[n].lat, REGION_CENTRES[n].lon), n).toBeGreaterThanOrEqual(1);
    }
  });
  it('puts each pin at the centre of its own region', () => {
    start.regions.forEach((name, i) => {
      expect(LOCATIONS[i].lat).toBe(REGION_CENTRES[name].lat);
      expect(LOCATIONS[i].lon).toBe(REGION_CENTRES[name].lon);
    });
  });
  it('keeps the regions where they really are (west to east, north to south)', () => {
    const c = REGION_CENTRES;
    expect(c['Szilágyság'].lon).toBeLessThan(c['Mezőség'].lon);
    expect(c['Kalotaszeg'].lon).toBeLessThan(c['Mezőség'].lon);
    expect(c['Mezőség'].lon).toBeLessThan(c['Székelyföld'].lon);
    expect(c['Szilágyság'].lat).toBeGreaterThan(c['Kalotaszeg'].lat);
    expect(c['Barcaság'].lat).toBeLessThan(c['Székelyföld'].lat);
    expect(c['Maros-Küküllő'].lat).toBeLessThan(c['Mezőség'].lat);
    expect(c['Maros-Küküllő'].lon).toBeLessThan(c['Székelyföld'].lon);
    expect(c['Maros-Küküllő'].lat).toBeGreaterThan(c['Barcaság'].lat);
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

describe('approximate region outlines', () => {
  const inside = (lat: number, lon: number, poly: [number, number][]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i], [yj, xj] = poly[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  it('has an outline of at least four corners for every region', () => {
    for (const name of start.regions) expect(REGION_OUTLINES[name]?.length, name).toBeGreaterThanOrEqual(4);
  });
  it("holds each region's centre and none of the others'", () => {
    for (const a of start.regions)
      for (const b of start.regions)
        expect(inside(REGION_CENTRES[b].lat, REGION_CENTRES[b].lon, REGION_OUTLINES[a]), `${b} in ${a}`).toBe(a === b);
  });
  it('keeps every corner on the map', () => {
    for (const name of start.regions) for (const [lat, lon] of REGION_OUTLINES[name]) expect(landAt(lat, lon), `${name} ${lat},${lon}`).toBeGreaterThanOrEqual(1);
  });
});
