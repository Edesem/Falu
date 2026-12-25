import cultureTexts from './cultureTexts.json';
import events from './events.json';
import families from './families.json';
import festivals from './festivals.json';
import festivalStories from './festivalStories.json';
import fonoStories from './fonoStories.json';
import lucaChair from './lucaChair.json';
import neighbours from './neighbours.json';
import places from './places.json';
import progression from './progression.json';
import start from './start.json';
import styles from './styles.json';
import visitors from './visitors.json';

describe('content review hook', () => {
  const files: Record<string, object> = { events, families, festivalStories, fonoStories, neighbours, places, styles, lucaChair, progression, start, visitors };

  it('has every file of culture texts say where it comes from and whether a reviewer has seen it', () => {
    for (const [name, data] of Object.entries(files)) {
      expect(data, name).toMatchObject({ source: expect.stringMatching(/\S/), checked: expect.any(Boolean) });
    }
  });

  it('has the Saxon and Roma wording say the same, each people on its own', () => {
    for (const [people, data] of Object.entries(cultureTexts)) expect(data, people).toMatchObject({ source: expect.stringMatching(/\S/), checked: expect.any(Boolean) });
  });

  it('knows every data file, so a new one cannot slip past reviewers', () => {
    // These hold numbers and rules only; festivals and the Saxon and Roma wording are read entry by entry.
    const others = ['balance', 'goals', 'neighbourPlans', 'festivals', 'cultureTexts'];
    const found = Object.keys(import.meta.glob('./*.json')).map((p) => p.slice(2, -'.json'.length));
    expect(found.sort()).toEqual([...Object.keys(files), ...others].sort());
  });

  it('has every festival say the same of itself', () => {
    for (const f of festivals.festivals) expect(f, f.id).toMatchObject({ source: expect.stringMatching(/\S/), checked: expect.any(Boolean) });
  });
});
