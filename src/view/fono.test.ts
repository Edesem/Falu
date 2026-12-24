// @vitest-environment jsdom
import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import balance from '../sim/balance.json';
import { hoursOf } from '../sim/dayHours';
import { createFullVillage, type GameState } from '../sim/state';
import { fonoGlass, buildingModel } from './buildings';
import { daylight, fractionAt, timeOfDay } from './daylight';
import { fonoGlow } from './fonoLight';
import { homeOf, villagerPosition, workplaceOf } from '../sim/positions';

const WINTER = 3 * balance.daysPerSeason;
const EVENING = fractionAt(18.5, 'winter');
const SMALL_HOURS = fractionAt(2, 'winter');

function winterVillage(warm = true) {
  const s = createFullVillage();
  s.day = WINTER + 5;
  const fono = addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  s.fono.warm = warm;
  for (const v of s.villagers) v.job = 'idle';
  return { s, fono };
}

const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const grownUp = (s: GameState) => s.villagers.find((v) => v.age >= 17 && v.spouseId !== undefined)!;

describe('villagers at the fonó on winter evenings', () => {
  it('an idle grown-up is at the fonó in the evening, on the way home in the small hours, and home by morning', () => {
    const { s, fono } = winterVillage();
    const v = grownUp(s);
    expect(dist(villagerPosition(s, v, EVENING), [fono.x, fono.y])).toBeLessThan(2);
    expect(dist(villagerPosition(s, v, SMALL_HOURS), [fono.x, fono.y])).toBeGreaterThan(2);
    expect(villagerPosition(s, v, 1)).toEqual(homeOf(s, v));
  });

  it('they walk there rather than appear: part-way between home and the fonó', () => {
    const { s, fono } = winterVillage();
    const v = grownUp(s);
    const walking = villagerPosition(s, v, hoursOf('winter').leaveWork + 0.04);
    expect(dist(walking, [fono.x, fono.y])).toBeLessThan(dist(homeOf(s, v), [fono.x, fono.y]));
    expect(dist(walking, homeOf(s, v))).toBeGreaterThan(0.05);
  });

  it('they walk home at a walking pace, not in a dash', () => {
    const { s, fono } = winterVillage();
    const v = grownUp(s);
    const spot = villagerPosition(s, v, EVENING);
    let walking = 0;
    for (let i = 0; i <= 1000; i++) {
      const p = villagerPosition(s, v, EVENING + ((1 - EVENING) * i) / 1000);
      if (dist(p, spot) > 1e-6 && dist(p, homeOf(s, v)) > 1e-6) walking++;
    }
    expect(dist(spot, [fono.x, fono.y])).toBeLessThan(2);
    // At least 3% of the day on the way home (about 2 seconds at normal speed).
    expect(walking / 1000).toBeGreaterThan(0.03 / (1 - EVENING));
  });

  it('nobody goes in summer, or when the fonó is cold', () => {
    const { s, fono } = winterVillage();
    const v = grownUp(s);
    s.day = 40;
    expect(dist(villagerPosition(s, v, EVENING), [fono.x, fono.y])).toBeGreaterThan(2);
    const cold = winterVillage(false);
    expect(dist(villagerPosition(cold.s, grownUp(cold.s), EVENING), [cold.fono.x, cold.fono.y])).toBeGreaterThan(2);
  });

  it('children stay home', () => {
    const { s, fono } = winterVillage();
    const child = s.villagers.find((v) => v.age < 10)!;
    expect(dist(villagerPosition(s, child, EVENING), [fono.x, fono.y])).toBeGreaterThan(2);
  });

  it('spinners work at the fonó by day', () => {
    const { s, fono } = winterVillage();
    const v = grownUp(s);
    v.job = 'spinner';
    expect(dist(workplaceOf(s, v), [fono.x, fono.y])).toBeLessThan(2);
    expect(dist(villagerPosition(s, v, 0.2), [fono.x, fono.y])).toBeLessThan(2);
  });

  it('nobody jumps when someone else joins or leaves the evening', () => {
    const { s } = winterVillage();
    const [a, b] = s.villagers.filter((v) => v.age >= 17);
    const before = villagerPosition(s, b, EVENING);
    a.job = 'woodcutter';
    a.spouseId = 12345; // no longer idle and no longer a young single
    expect(villagerPosition(s, b, EVENING)).toEqual(before);
  });

  it('several attendees do not stand on the same spot', () => {
    const { s } = winterVillage();
    const spots = s.villagers.filter((v) => v.age >= 17).map((v) => villagerPosition(s, v, EVENING).join(','));
    expect(new Set(spots).size).toBe(spots.length);
  });
});

describe('lit windows of the fonó', () => {
  const dusk = (s: GameState) => daylight(timeOfDay(s.day, EVENING), 'winter');

  it('glow on a winter evening when the fonó is warm', () => {
    const { s } = winterVillage();
    expect(fonoGlow(s, dusk(s))).toBeGreaterThan(0.5);
  });

  it('stay dark when the fonó is cold, in summer, or in broad daylight', () => {
    expect(fonoGlow(winterVillage(false).s, dusk(winterVillage(false).s))).toBe(0);
    const summer = winterVillage().s;
    summer.day = 40;
    expect(fonoGlow(summer, daylight(timeOfDay(summer.day, EVENING), 'summer'))).toBe(0);
    const noon = winterVillage().s;
    expect(fonoGlow(noon, daylight(0.5, 'winter'))).toBeLessThan(0.01);
  });

  it('the fonó model has windows with its own glass, which the day cycle can light', () => {
    const { s, fono } = winterVillage();
    const g = buildingModel(s, fono, { season: 'winter', inhabited: true, festive: false });
    const glass: THREE.Object3D[] = [];
    g.traverse((o) => {
      if ((o as THREE.Mesh).material === fonoGlass) glass.push(o);
    });
    // Merging joins the panes into one mesh that keeps the shared glass material, so the glow still lights every window.
    expect(glass.length).toBeGreaterThanOrEqual(1);
    const pane = new THREE.BoxGeometry(0.075, 0.095, 0.014).getAttribute('position').count;
    const verts = glass.reduce((n, o) => n + (o as THREE.Mesh).geometry.getAttribute('position').count, 0);
    expect(verts).toBeGreaterThanOrEqual(4 * pane);
  });
});
