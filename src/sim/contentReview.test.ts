import events from './events.json';
import families from './families.json';
import festivals from './festivals.json';
import festivalStories from './festivalStories.json';
import fonoStories from './fonoStories.json';
import neighbours from './neighbours.json';
import places from './places.json';
import styles from './styles.json';

describe('content review hook', () => {
  const files: Record<string, object> = { events, families, festivalStories, fonoStories, neighbours, places, styles };

  it('has every file of culture texts say where it comes from and whether a reviewer has seen it', () => {
    for (const [name, data] of Object.entries(files)) {
      expect(data, name).toMatchObject({ source: expect.stringMatching(/\S/), checked: expect.any(Boolean) });
    }
  });

  it('has every festival say the same of itself', () => {
    for (const f of festivals.festivals) expect(f, f.id).toMatchObject({ source: expect.stringMatching(/\S/), checked: expect.any(Boolean) });
  });
});
