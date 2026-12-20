import { photoSeason, photoTimeOfDay, photoFileName, PHOTO_SCALE, PHOTO_MIN_DISTANCE, type PhotoSettings } from './photoSettings';

const live: PhotoSettings = { hour: null, season: null, dof: false };

describe('photo mode settings', () => {
  it('shows the real season until one is picked, then the picked one', () => {
    expect(photoSeason(live, 'spring')).toBe('spring');
    expect(photoSeason({ ...live, season: 'winter' }, 'spring')).toBe('winter');
    expect(photoSeason(null, 'autumn')).toBe('autumn');
  });

  it('shows the clock\'s time of day until an hour is picked, then that hour', () => {
    expect(photoTimeOfDay(live, 0.3)).toBe(0.3);
    expect(photoTimeOfDay({ ...live, hour: 18 }, 0.3)).toBeCloseTo(0.75);
    expect(photoTimeOfDay(null, 0.6)).toBe(0.6);
  });

  it('keeps 24:00 on the same side of midnight as 0:00', () => {
    expect(photoTimeOfDay({ ...live, hour: 24 }, 0.3)).toBe(0);
  });

  it('saves at twice the size and lets the camera come closer than in play', () => {
    expect(PHOTO_SCALE).toBe(2);
    expect(PHOTO_MIN_DISTANCE).toBeLessThan(4);
  });

  it('names the picture after the village and day', () => {
    expect(photoFileName('Új Falu', 12)).toBe('uj-falu-day-12.png');
    expect(photoFileName('', 3)).toBe('falu-day-3.png');
  });
});
