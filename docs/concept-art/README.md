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
