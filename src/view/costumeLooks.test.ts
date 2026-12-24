import { outfitFor } from './outfits';

// What grown, unmarried villagers wear: a change here changes how existing villagers look, so make it on purpose.
describe('existing looks', () => {
  it.each(['hungarian', 'romanian', 'roma', 'saxon'] as const)('%s villagers look as they did', (culture) => {
    const looks = [false, true].flatMap((woman) =>
      Array.from({ length: 8 }, (_, id) => {
        const o = outfitFor(culture, woman, id + 1);
        const { shirt, legs, vest, belt, skirt, apron, hat, hatColor, hatBand, facialHair } = o;
        return JSON.stringify([woman ? 'f' : 'm', shirt, legs, vest, belt, skirt, apron, hat, hatColor, hatBand, facialHair]);
      }),
    );
    expect(looks).toMatchSnapshot();
  });
});

// From the 18th-century plates named in saxon.json.
describe('Saxon dress', () => {
  const dress = (woman: boolean, wearer?: Parameters<typeof outfitFor>[3]) => outfitFor('saxon', woman, 1, wearer);
  const married = { stage: 'adult', married: true, widowed: false } as const;
  const elder = { stage: 'elder', married: true, widowed: false } as const;

  it('has a black skirt and vest and a gold belt, with a red-pink apron and red boots before marriage', () => {
    expect(dress(true)).toMatchObject({ skirt: ['#2b2829'], vest: '#1c1a19', belt: '#b8902f', apron: '#b0486a', boots: '#a9261c' });
  });

  it('changes to a blue apron and black boots on marriage, and keeps them in old age', () => {
    for (const wearer of [married, elder]) expect(dress(true, wearer)).toMatchObject({ apron: '#2f5080', boots: '#171412' });
  });

  it('puts a widow’s gold belt away', () => {
    expect(dress(true, { stage: 'adult', married: false, widowed: true })).toMatchObject({ belt: '#141212' });
  });

  it('gives the men a grey-blue vest and a belt, and an elder a blue fur cap and a beard', () => {
    expect(dress(false)).toMatchObject({ vest: '#56697c', belt: '#5a3a22', hat: 'felt' });
    expect(dress(false, elder)).toMatchObject({ hat: 'lambCap', hatColor: '#2f5080', facialHair: 'beard' });
  });
});
