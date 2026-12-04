# Concept art

Reference images for the art direction. They are AI-generated mood references, not final art: check costume details against the museum sources in `docs/game-design.md` before modelling.

## village-screenshot-v1.png

An in-game style screenshot of a village around 1800: low-poly models with realistic proportions, coarse textures, volumetric fog and light shafts, a muted landscape, and bright folk dress. A free (non-grid) layout along a winding street.

- Generated with fal, model `google/nano-banana-2.1`, 16:9, 2K, thinking level high.
- Reads well: Székely man, Kalotaszeg pair, Transylvanian Romanian pair, Transylvanian Saxon pair, Roma woman and coppersmith's cart.
- Weak or missing: the Szék pair (small, no shoulder bows), the Székely woman (her stripes look like Szék dress), the Roma violinist. Textures are smoother than intended.

### Prompt

```text
In-game screenshot of a 3D PC village-building game set in Transylvania around 1800. Art style: atmospheric low-poly survival-game look — simple faceted low-poly models with realistic human proportions, covered in low-resolution, slightly pixelated hand-painted textures (nearest-neighbour filtered, chunky texels visible up close), combined with modern high-end lighting: volumetric fog, god rays through trees, soft bloom, warm fire glow, deep atmospheric haze in the distance, dramatic moody colour grading. Serious, grounded, beautiful tone — not cartoony, not toy-like. The landscape is muted and earthy (dark green conifer forests, misty blue hills, brown mud paths, grey-brown timber), so the bold, saturated colours of the folk costumes stand out as the brightest things on screen.

Camera: elevated three-quarter strategy camera about 15 metres above the ground, looking down a winding unpaved village street on a late autumn afternoon, low golden sun breaking through fog, smoke rising from chimneys. Buildings placed freely and organically along the curving street (no grid): whitewashed clay-walled peasant houses with steep thatched and wooden-shingle roofs, long narrow house plots with wattle fences, an ornately carved wooden Székely gate with a small shingled roof, a wooden church with a tall shingled spire on a hill, haystacks, a well with a sweep, a half-built timber house frame with workers, autumn fields, a stream with a footbridge.

In the foreground and middle ground, clearly readable groups of villagers (men and women, adults and elders), each group in authentic Transylvanian traditional dress:
1. Székely: a man in tight white woollen trousers with black braided cord, short sleeveless sheepskin vest, wide leather belt, black felt hat, boots; a woman in a red-and-black striped homespun skirt with matching apron, black vest, dark kerchief, red boots.
2. Kalotaszeg: a young woman in a black finely pleated skirt with a coloured hem, white embroidered blouse, a beaded crown (párta) with ribbons hanging down the back, and red embroidered boots; a man in a black felt hat with a feather plume, white wide-sleeved shirt, embroidered dark vest, black boots.
3. Szék (Mezőség): a woman in bold red and black — red skirt, black vest with a red ribbon bow on each shoulder, black flowered kerchief, black boots; a man in a blue broadcloth vest, white shirt, small black hat.
4. Transylvanian Romanian: a woman in an embroidered white blouse (ie) with red-and-black embroidery, black woven apron panels front and back (catrință), white headscarf; a man in a long white linen shirt worn over white trousers, wide leather belt, embroidered sheepskin vest (cojoc), small black brimmed hat (clop), leather sandals (opinci) with wrapped leg cloths.
5. Transylvanian Saxon: a young woman in a white blouse, dark skirt, a tall black velvet cylindrical headpiece (Borten) with long coloured ribbons, a large silver brooch on her chest; a man in a long dark blue-black coat with brass buttons, white shirt, black wide-brimmed hat, black boots.
6. Transylvanian Roma: a woman in several layered, brightly coloured pleated skirts (pink, green, yellow), a colourful headscarf, a necklace of gold coins; a man in a black wide-brimmed hat, a dark vest over a white shirt, black boots, carrying a violin; a coppersmith working beside a cart with copper pots.

Villagers are busy: carrying firewood, chatting by the well, working the building site, a small cart pulled by oxen.

Minimal game HUD overlay: a thin dark semi-transparent bar along the top with small resource icons (wood log, wheat sheaf, clay, stone, coins) and numbers, a small compass in the top right corner, and a short row of square building tool icons at the bottom centre. Keep UI subtle and small; no other text, no watermark, no logo.
```

## village-screenshot-v2.png

A refinement of v1 with reference images, using `google/nano-banana-2.1/edit` (16:9, 2K, thinking level high). The references were not committed: two close-ups of game characters for the rendering style, photos of Szék, Romanian, Kalotaszeg, Székely and Roma folk dress, one game screenshot for lighting and grass, and v1 for the layout. The prompt told the model to use the photos only for clothing and to invent new faces.

- Much better costumes: six couples, left to right Székely, Kalotaszeg, Szék, Romanian, Saxon (from a text description, no photo), Roma with a violinist.
- Weaknesses: the couples stand in a posed lineup rather than working, so it reads more like a costume sheet than gameplay. The village behind them is almost unchanged from v1. Clothing textures are still smoother and less blocky than the character references, and the grass is golden stubble rather than lush meadow.

## village-gameplay-v3.png and village-gameplay-v3-ps2.png

A gameplay screenshot: a high isometric camera the player controls, villagers working (harvest, building, ox cart, Roma coppersmith and violinist with dancers), a green ghost house being placed, a selected villager with a ring and portrait panel, a resource bar, a minimap and build buttons. Generated with `google/nano-banana-2.1/edit` (16:9, 2K, thinking level high) from the two character style references, v2 (for costumes only) and the lighting reference.

The model would not crush the image hard enough, so `-ps2` is the same frame post-processed the way the game could render it: downscaled to 640×360, colour cut to 5 bits per channel, dithered to 256 colours, and scaled back up with nearest neighbour.

```python
from PIL import Image
im = Image.open('village-gameplay-v3.png').convert('RGB')
small = im.resize((640, 360), Image.BILINEAR).point(lambda v: (v >> 3) << 3)
small = small.quantize(colors=256, dither=Image.Dither.FLOYDSTEINBERG).convert('RGB')
small.resize(im.size, Image.NEAREST).save('village-gameplay-v3-ps2.png')
```

- Works: it reads as gameplay; the placement ghost and selection ring show the free (non-grid) building; a sense of a living village.
- Off: buildings and church still echo v1; costumes are hard to tell apart at this size (bigger hats and stronger colour blocks would help); the selected villager is a man but the panel says "Anna".

## village-gameplay-v4.png

v3 edited (`google/nano-banana-2.1/edit`, with the character style and lighting references) to put low-res pixelated textures on the surfaces instead of crushing the screen, and to cover the open ground in thick, tall grass blades with wildflowers.

- Works: the grass is much closer to the target, thick and everywhere, growing against walls and fences and around villagers' legs. The plaster walls, shingles and church spire now have blotchy, blocky texel patterns.
- Off: clothing is still mostly smooth flat colour, not the chunky pixel blocks of the character references. The roads became smooth sand. The selected villager is still a man, although the panel says "Anna".
