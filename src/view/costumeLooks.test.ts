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
