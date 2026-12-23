# Falu — Game Design Doc

Dec 3, 2026 · Levente Zoltán · updated Dec 12, 2026 (vision, short nights)

## Overview

Falu is a cozy village builder set in 1800s Transylvania. You grow a small village over many years by managing wood, stone, food and people, getting ready for each season's festival, and choosing what kind of village you want to be. It's easy to learn, with enough to manage to keep you thinking, and there's no single right way to play.

**Vision:** Age of Empires 2's early-game village economy, without the war, on a Stardew Valley calendar of days, seasons and years. Within a day the economy flows like Age of Empires: villagers walk out, gather, carry loads home, and distance matters. Seasons and years carry the Stardew rhythm: a season summary, festivals, different work each season, getting ready for winter, and things that grow over years. Where Age of Empires gets its long-term goals from war, Falu gets them from unlocks, building the village up (a church tower, a market town), festivals and the neighbouring villages.

**Design pillars**

- **Your village, your pride (the main pillar).** The player should feel the village is theirs and be proud of it, the way Minecraft players are proud of what they build. Every other pillar serves this one.
- **Earned, not grindy.** Building takes real in-game time, so what you have means something. The time comes from seasons, growth and construction you can watch, never from repeating the same clicks. One order keeps a villager busy until the job is done.
- **Chill first.** No game over and no war. Mistakes slow you down; they never end the game.
- **Hands-on first, then delegate.** You start with one family and direct each person yourself: who chops, who gathers, who builds. As the village grows, buildings and jobs take over the routine work, so it never turns into a spreadsheet. A small set of resources keeps it light.
- **Open choice.** Specialise or do a bit of everything. Compete with neighbours or ignore them. Lean into one culture or stay mixed. Nothing is locked; changing direction just takes time.
- **Real culture as gameplay.** Festivals, house plots, building together (*kaláka*), winter spinning evenings (*fonó*) and regional folk dress are mechanics, not decoration.
- **Life you can watch.** Villagers grow up, marry, get old and pass things down. Stories happen without any written dialogue: villagers act things out, and the only words are a few short event cards and the chronicle (see Events).

### How the game builds ownership

- **You shape it.** You lay out the street, decide where each plot, the church and the village green go, and build each house from parts: size, roof, porch, gate, colours and carvings. No two players' villages look alike.
- **Effort you can see.** Construction happens in visible stages (foundation, walls, roof, whitewash) using materials your own villagers gathered. Big projects like a church tower take several seasons and the whole village working together.
- **Time leaves marks.** Trees you plant grow over years, paths wear in where people walk (well-used routes slowly turn to bare earth, and the grass grows back over routes nobody uses any more), and houses get extended, repaired and decorated. A building you placed in Year 1 still stands in Year 20.
- **The village remembers.** The chronicle records who built what and when ("Built by the Ács family, Year 3"), every family's history, and every festival.
- **A thriving village shows it.** Content families add flowers, paint their shutters and carve their gates on their own, so good management turns into visible beauty. **Built (#460):** each house stores up *pride* (`building.pride`, in days). A content family (mood content, no hardship) adds one day of pride each day; every `decor.daysPerItem` days (12) it adds one of five decorations: window flowers, painted shutters, a carved gate, a yard fruit tree, a washing line. The order is the family's culture (`decor.order`: Hungarians flowers, shutters, gate; Romanians flowers, washing, fruit tree; Saxons shutters first; Roma washing first), and the colours come from `DECOR_LOOKS` in `looks.ts`. A worried family loses pride at half a day a day (`decor.fadePerDay`), so a decoration takes about twice as long to fade as to earn and the house is never stripped at once. An empty house keeps what it has and its look; a new family starts the house bare (`pride`, `prideFamily`, `prideCulture`). Old saves load bare (no migration needed).
- **Your name on it.** You name the village, choose its festival decorations, and can carve a gate inscription.
- **Showing it off.** A photo mode, festival visitors who comment on the village, and a prettiest-village prize at regional festivals.
- **Losses are real.** Families who leave don't come back on their own, which makes everything you keep worth more.

**Decisions: how much house customisation (Fun 7, #459).** Fun 7 builds the four upgrades in decision 1 and the beauty score; roof type and a full parts builder stay open.

1. **A few preset upgrades first, not a full parts builder.** The "build each house from parts" line above is the long-term picture, not the Fun 7 scope. Fun 7 ships four upgrades, each a fixed step on a house's card: **larger house** (more beds), **porch**, **carved gate** and **whitewash colour** (a free player pick from a small palette, the same for every culture). **Larger house** adds beds and a little beauty, priced so it is not the cheapest way to get room: new houses stay the main way to grow. Roof type is a fifth, added later if the first four play well. Each costs resources and/or products, needs its Know-how node ("Pride & building") and is built by builders in visible stages, like construction. A free mix of size, roof, porch, gate and carvings would need many meshes and a long UI; presets give the same pride at a fraction of the cost, and the data (upgrades per house in state) can grow into a parts builder later without a save break.
2. **Culture sets the look, not the menu.** Every upgrade is open to every family; the **culture changes how it looks** (Signature looks): a carved gate in Székelyföld style for Hungarian houses in Székely country, a plain timber gate with embroidered shutters for Kalotaszeg, a painted facade band for Romanian houses, a stepped, plastered facade for Saxon houses. The variant comes from the house's own family culture, with no extra cost. Nothing is locked to a culture, in line with the Open choice pillar. The gate **inscription** is free text typed by the player: at most 24 characters, letters (including Hungarian, Romanian and German diacritics), digits, spaces and basic punctuation only, trimmed, stored as a plain string in the house and drawn as flat text on the gate (never as markup).
3. **Beauty affects gameplay lightly; pride stays the main reward.** Upgrades and the families' own decorations feed the village **beauty score** (Fun 7, scope 4). The score shapes festival scores (Easter's clean main street, the prettiest-village prize) and gives newcomer chances a small bonus. It is never required: beauty only **adds** points (zero beauty adds nothing and deducts nothing, so a plain village scores exactly as it does today), and an unadorned village is never blocked or locked out of festivals. Easter's clean-street check stays its own non-beauty criterion. Families' own decorating (flowers, shutters, a gate) comes from mood over seasons and costs nothing; player upgrades are the paid, deliberate part.

**Pacing target (decided in the Fun 1 milestone, to keep tuning in playtests):** a day lasts under 3 real minutes (the night is fast-forwarded) and **a season 15 days**, so a season is about 40 minutes and a year under 3 hours at normal speed. **Changed after a playtest:** days were almost 13 minutes (a season 3¼ hours) and playing was mostly waiting. Jobs, food and firewood count by the day, so they kept their balance; what runs on real seconds (gathering by hand, building) became twice as fast, and walking about a quarter faster. **Changed again after playing:** it was still a little slow, so everything became about 1.5 times as quick: the day went from 4 minutes to 2 minutes 40 seconds, and what runs on real seconds (gathering, building, paving, the working strokes) speeded up to match, so a day still yields what it did. **There is one speed (decided after the speed-up options were tried): the game plays at normal speed or is paused.** There is no 3× or 10×; every timer in the game is tuned to be seen at 1×. Each season should still feel long and memorable, not a blur. **Something new to unlock, build or celebrate every 10 to 15 minutes at normal speed** (`pacing.maxMinutesBetweenRewards`, 15; it was 30): a reward is an unlock, a finished building, a family joining, a festival, a market day, an event card, a birth or wedding, or a season's start. At 2 minutes 40 seconds a day that is a reward every three or four game days. First new house within your first quarter of an hour (see "The first hour"); a village you're proud of after about 10–15 hours; a church tower or market town as a goal several in-game years away. While waiting on something big, there is always something meaningful to do.

The target is guarded by a scripted test (`src/sim/pacing.test.ts`, player in `src/sim/testing/pacingPlayer.ts`): a sensible opening from the bare start on seeds 3, 6 and 22, with the day of every reward turned into real minutes at 1×. The first half hour (`pacing.openingMinutes`) must hold the 15-minute target and the beats below; later stretches are held to `pacing.laterMaxMinutes` (20 today; it was 35 before two or three event cards and a second market day a season). New content must not open a longer empty stretch. On failure the test prints the timeline (day, real minute, event).

**House upgrades (built, #461).** Decision: a few preset upgrades first, not a full parts builder (the beauty score and culture-specific looks come with the other Fun 7 issues). A finished house's card offers six upgrades from `balance.houseUpgrades`: larger house (capacity 5 to 8), porch, carved gate (with an optional inscription of up to 40 letters, kept in `house.inscription`), whitewash colour (five colours), shingle roof and thatched roof. Each needs its Know-how node in Pride & building (Whitewash, Larger houses, Porches, Carved gates, Roof types) and is refused with a reason otherwise (the card disables the button and gives the same reason on hover). The inscription is lettered on a board under the gate's beam. The `upgradeHouse` command pays at once; a house has one pending upgrade (`building.upgrade`), raised by builders after any open construction site, with scaffolding shown on the house until it is done.

**The long house (Blender model).** A house with a **porch and a thatched roof** is drawn from a model made in Blender (`public/models/longhouse.glb`, built by `tools/blender/longhouse.py`): a long whitewashed house after the traditional village houses, with a steep thatched roof, a boarded gable with carved edge boards and a carved-post porch. Decision: the model is not a separate choice, it is what the **porch upgrade** looks like, so the upgrade changes the whole house, not only a bolt-on. A house without a porch, or with a shingle roof, is still built in code (`house()` in `buildings.ts`). The model is the same for every such house; a large house is the same model a little wider and run back through the whole plot (the walls and roof behind the porch grow longer; the porch, door and street gable keep their shape; the washing line moves to the yard behind it). The house's own options still apply: the whitewash colour is the wall colour, the shutter colour is the shutters, the lit windows glow after dark, snow covers the roof in winter, and a family's decorations show (window flowers under the windows, the painted shutters, the gate, the fruit tree and the washing line in the yard). Not shown on it: the carved sun-board (the model has its own carved boards) and the per-house length and roof-pitch differences. The model loads after the first frame; until it arrives, and if it fails to load, such a house is drawn in code. A Blender model for houses without a porch is open.

**The village's barn (Blender models).** The barn and the three buildings it grows into are the other Blender models (`public/models/villagehall.glb`, built by `tools/blender/villagehall.py`, drawn through `src/view/hallModel.ts`). They follow buildings of the region: the *csűr* is a three-part farm barn with a threshing floor between two log bays, about as large as the house; the village hall is a whitewashed house with a street veranda; the town hall takes the arcade, the gabled dormers and the clock tower of small-town halls. All four share one footprint (2.6 by 2.0 units), so growing never pushes a neighbour. Boards, shingles, tiles and stones differ in shade (vertex colours), snow covers the roofs in winter, and the windows glow after dark. A plain building made in code stands in until the file has loaded.

## Setting

Falu is set in Transylvania in the 1800s, across real folk regions (five of them can be rolled today; Maros-Küküllő has no terrain preset yet). Each region gives your village a different landscape, different things that are easy to make, and a different mix of neighbours. The region you start in shapes your early game, but it never locks you into a style.

| Region | Landscape | Easy to make | Hard to get | Neighbours you'll usually meet |
| --- | --- | --- | --- | --- |
| **Mezőség** (Transylvanian Plain) | Rolling hills that are almost all farmland. Very few forests, plus fish ponds and lakes ([source](https://library.hungaricana.hu/en/view/Marisia_2015_2_035/?pg=21)) | Grain, sheep and cattle, fish, salt (Szék was a salt-mining town, [source](https://origin-production.wikiwand.com/en/Transylvanian_Plain)) | **Wood.** You'll need to trade for it | A real mix of Romanian and Hungarian villages ([source](https://en.wikipedia.org/wiki/Transylvanian_Plain)) |
| **Kalotaszeg** | Hills and forest edges west of Kolozsvár ([source](https://en.wikipedia.org/wiki/%C8%9Aara_C%C4%83latei)) | Embroidery and textiles, wood carving, wool | Large amounts of grain | Hungarian villages surrounded by Romanian ones |
| **Székelyföld** | Mountains, thick forests, long cold winters | Timber, carving (the famous carved gates), sheep and cheese | Grain and wine. The growing season is short | Mostly Hungarian (Székely) villages |
| **Szilágyság** | Gently rolling country of oak woods between the Meszes hills and the plain | Grain, fruit, oak timber | Salt and fine cloth | Hungarian and Romanian villages side by side |
| **Barcaság** (Burzenland) | A flat, open basin ringed by mountains, crossed by the Olt | Grain, flax, river fish | Timber and building stone | Saxon towns and villages among Romanian and Hungarian ones |
| **Maros-Küküllő** | River valleys with vineyard slopes, part of Transylvania's oldest wine country ([source](https://visitmures.com/en/tarnava-mica-and-niraj-valleys/outdoor/adventure-and-experiences/The-T%C3%A2rnave-Wine-Region)) | Wine, fruit, river trade | Timber in large amounts | Mixed Hungarian and Romanian villages that shared their summer dances ([source](https://hagyomanyokhaza.hu/en/node/127)) |

**How the regions play differently**

- **Mezőség** is the trading region. You can feed lots of people, but wood is scarce, so good relations with neighbours matter early.
- **Kalotaszeg** is the crafts region. Your village becomes famous for beautiful things, and its festivals and dress are the most striking.
- **Székelyföld** is the self-reliant region. Wood is everywhere, but winters are hard, so food planning matters most here.
- **Maros-Küküllő** is the long-game region. Vineyards take years to pay off, and it has the most mixed neighbourhoods.

Each region has a **terrain preset** that shapes the land (`map.styles.regions` in `balance.json`, applied in `newGame.ts`): Barcaság is a flat basin ringed by mountains (`outerRelief` sets the ring's height apart from the ground's), with medium woods and the Olt as a river; Mezőség is rolling, mostly bare hills with a small lake and a stream; Szilágyság is gently rolling oak country with creeks; Kalotaszeg is hilly valleys with normal woods and creeks; Székelyföld is very hilly, thickly wooded and full of creeks. Saves made when locations were "Between A and B" keep that label; their terrain is stored in the map, so it is unchanged. Maros-Küküllő has no preset yet, and is not in `regions` in `start.json`, so it cannot be rolled; it needs one before it is added.

The setting is around 1800, with no year ever shown: the calendar reads "Year 1, Spring". Each new game is set in one of these regions (chosen at random unless the player picks one), with its landscape, neighbours and dress, and generated village names in Hungarian, Romanian and German. Families are the heart of the village (the MVP requirements doc is not in the repo yet).

## Core loop

**Day loop (shortest):** each morning, check who is idle and give them work: chop that tree, pick those bushes, carry stone to the building site. Villagers walk out, work, carry loads home, and come back to eat and sleep at dusk.

**Season loop (short):** gather wood, food and materials, build, and prepare for the coming season's festival and winter.

**Year loop (long):** festival, then growth, then life events (marriages, births, newcomers), then a decision to keep your direction or try something new.

The day loop is where you make small, personal decisions about each villager. The short loop runs every season and is about getting ready. The long loop runs once a year: the festival is the payoff, then the village grows, people's lives move on, and you decide whether to keep your direction or try something new.

## Time and the early game

### Time

- **A day is under 3 minutes** of real time at normal speed (a little more when someone has far to walk home). Daylight plays at a steady pace (`balance.secondsPerDay` less `nightSeconds` up to `nightStartsAt`, 0.85 of the day; spread over 0.96, `nightStartsAtFono`, on a winter day with the fonó open) until the last villager has gone indoors (`bedtimeOf` in `sim/bedtime.ts`); the rest of the day then **fast-forwards** and takes only `nightSeconds` (5 s). **Seasons never change the length of the day**: sunrise and sunset are the same all year. **A season is 15 days** (`daysPerSeason`, decided in Fun 1; it was 30). **There is only one speed**, and Pause: players need it to plan and to step away. A new game starts playing. **There are two save slots:** the game's own, which Continue opens, and the player's checkpoint, which only Save writes and Load reads (Load is greyed out until there is one). **A save is the exact moment**: the time of day, the night fixed at dawn, where everyone is and what they are doing, the camera, the selection, the tool in hand and the open panel, and whether the game was paused. Saves from before version 11 start at dawn. A game is paused on load if it was saved paused, or if a window is waiting for an answer. Everything slow is tuned to be seen at that pace, so nothing waits on fast-forward.
- **Dusk locks the villagers.** From `WORK_DAY.leaveWork` (0.79 of the day) villagers stop what they are doing and walk home, go in by the side door of their house (the barn for a family with none) and are not seen until morning, when they step out of the same door; until morning the player cannot order, cancel, re-job or resolve a coming-of-age decision for anyone (the store refuses it with a notice). Someone still walking out to a spot when dusk comes turns back and goes home, and sets out again from their door in the morning.
- **Too far from home, they camp.** Whoever is more than 100 m from their bed when dark falls (`balance.orders.campDistance`, 20 world units, by the way they would walk) does not go home: they pitch a small tent where they stand and light a campfire that glows through the night (`campTonight` in `sim/positions.ts`, drawn by `view/camps.ts`). It is one rule for everyone, whatever took them there: a move order, gathering, building, or a job at far-off water or rock, so a fisher whose lake is 200 m away camps by it every night. People standing together share a camp. After a while by the fire they go into the tent, out of sight with their name badge, like someone who has gone indoors. In the morning they start from the camp (`Villager.camp`, saved): a long walk goes on from there, and work near it starts at once. Nobody camps on a night they have somewhere to be (a festival, the fonó, carolling): they go, and sleep at home. Camping is only where they sleep: the load in their hands still counts as delivered at dusk, and they eat and keep their house warm as usual. Campers do not hold up the night's fast-forward.
- **A day matters.** It has a visible morning, working day and dusk. Villagers walk to their work, take a while to gather, carry what they gathered home, and go in for the night. A trip to a far stone takes real time, so where you build matters. The day is the Age of Empires rhythm (work flows and never stops while the sun is up); the season is the Stardew rhythm, so a day has no planning screen of its own.
- **The night is a short handover, not time you play through.** The view's clock turns unevenly (`src/view/daylight.ts`): the working day runs from 08:00 to the season's sunset over 85% of the day, the evening (dusk, walking home, the winter fonó) runs to 23:00 over the next 10%, and the night and dawn pass in the last 5%; from the moment the last villager is in, what is left is fast-forwarded in 5 seconds. Villagers stop work at 79% of the day and walk home at their usual pace, whether they have a job or are on an order: someone who works near is in by sunset, someone far off comes in after it, and the night waits for them. Each season is dark for under a fifth of the real day. The sim is unchanged: it counts each day's work whole, however the clock is drawn.
- **Seasons feel distinct and memorable**, with their own work, look, music and events, and enough time in each one to plan, build and get something done before winter.
- **Life still moves.** People age by the season, not the year: children grow 5 years a season (`childYearsPerSeason`) and grown-ups 2 (`adultYearsPerSeason`), so a newborn comes of age after 3 seasons (about 2 hours) and a grown-up life lasts 6 to 7 years of play. **Decided in the pacing rebalance:** births, weddings and deaths are part of ordinary play, about two a season in a village of four houses, not something most players never see; it is meant to be fun, not realistic. A married woman with room at home has a baby with a chance of 0.4 a season (`life.birthChancePerSeason`); courting happens all year (most of all in winter, by a warm fonó; `life.courtshipOutdoors` is the share left to the other seasons) and couples marry at the next season's start; the old pass away more surely each season from 60 on, and by 90 at the latest. Other rates are per season too: skill growth (`work.skillPerSeason` 0.06) and newcomers waiting for a house (`newcomerWaitDays`, 15). Trees grow back in 2 seasons (see Forests). Market day is day 8 of each season. The game saves itself every day, on every pause and when the page is closed or hidden; only the new day's save says so, with a brief "Game saved" note. Old saves keep their day count and ages, and age by the new rule from the next season on.

### The land

Every new game grows its own map from its seed, all from Perlin noise (`src/sim/terrain.ts`, numbers in `balance.json` under `map`):

- **The map is big, and most of it starts unknown.** Planned: about 100 × 75 world units, up from 36 × 26 today. Your village sits in a small clear patch; the rest is fogged until you explore it (see Exploring and fog of war). The terrain below is generated for the whole map from the start, fogged or not.
- **Forest cover** ranges from an open plain with a single copse to thick woods whose cells cover over half the map (wild trees keep `spacing` apart, so a few cells end up without a tree, and the copse near the village is sized to still hold `startWood.minTrees` trees). Woods grow where a noise field peaks and lean towards the map's edges. There is always enough forest for a woodcutter near the village (a minimum number of trees stand within a few units of the village clearing, set in `balance.json` `map.forest.startWood`), and the woods can be dense enough to block the way to a far village (see Neighbouring villages).
- **The lake** sits in a different place on every map, and takes any size and shape. The seed rolls a size class (`map.lake.classes` in `balance.json`): none, tiny pond (radius about 1.5 to 3), small, medium, large or huge (radius up to 16, scaled up on bigger maps). The shore is the union of one to four overlapping ragged lobes (`placeLake` in `water.ts`), stretched from round to long fingers, so kidney and branching shapes occur; it is traced into one smooth polygon and kept as a single `pond` region. It prefers low ground, never touches the village clearing and always leaves the starting copse its room; if a big lake does not fit, a smaller class is used. A strip of meadow always runs along the shore, so there is room for a reed bed. A map may have **no lake** (about one in eight), but it has no water at all only when the player asked for no lake, no rivers and no creeks: if the roll gives no lake and no stream, a creek or a small lake is forced, and if the player's choices and the location's preset add up to nothing, a part left on Random brings the water (a creek first, then a river, then a small lake).
- **Rivers and creeks** (`map.streams` in `balance.json`; `generateStreams` in `water.ts`) are meandering ribbons, each a centreline with a width and a water level at every point (`Stream` in `map.ts`). A fair share of maps (about a third) have none. A **river** (1.2 to 2.4 wide, widening downstream) either crosses the map from one edge to another, or enters from an edge and flows **into the lake**, which may have an **outflow** river leaving it to another edge. A **creek** (0.3 to 0.7 wide) rises at a spring on higher ground and runs into the lake, joins a river as a tributary at the river's level, or leaves the map at an edge. Courses wander toward lower ground, never cross themselves or another stream (except where they join), keep clear of the village clearing, and **stay off the high ground**: no stream, and no spring, lies where a distinct hill lifts the land past `streams.hillLimit` (a channel through a hill would hollow it into a trench), so water runs through the valleys between hills. Only when the hills refuse every course, and a river or creek the player asked for is missing, or the map would have no other water, is the limit loosened (`streams.hillLimitRetries`) until one can be laid. Water levels never rise from source to mouth; the bed is cut below the level and the banks ease down to it, and hills keep clear of the water. Streams are made with a random stream of their own, so the forest and outer hills are unaffected. **Rules:** villagers do not wade: they walk round rivers and creeks (round a spring's head, or over a bridge or ford where a street crosses), and cannot be ordered to stand in the water. **Streets may cross a stream** (a plank bridge over a river, stepping stones in a ford over a creek) but may not run along inside one or end in it; buildings may never stand in water. **Reed beds** may sit by the lake or by any river or creek; **fishers** use the lake or a river (creeks are too small, unless a creek is the map's only water), standing on the dry bank of whichever water is nearest the village. Trees keep off the banks (a narrower strip for creeks), the fog lifts over streams near the village, and the minimap draws them. Saves from before streams have none and need no migration. Not yet: a New Game option for water (lake size, rivers on or off).
- **The clay pit** also moves, grows and changes shape, always with room for a 2×2 pit.
- **Map sizes.** A new game picks a size: small (100 × 75, the original map), medium (140 × 105) or large (180 × 135), set in `map.sizes` in `balance.json` and chosen on the New Game screen (`mapSize` in `NewGameOptions`). All keep the 4:3 shape. The forest grows with the area, and so does the number of hills; the village, clay pit and small lakes stay the same size (large and huge lakes scale with the map). The size is stored in the map itself, so saves need no migration.
- **The land rises and falls, with distinct hills.** Some maps are gentle, others hilly. On top of the rolling ground every map raises two to four broad, thick hills (`map.hills` in `balance.json`; `generateHills` in `terrain.ts`). Each is a rounded mound whose height is tied to its width, so the flanks stay gentle enough to climb and build on (builders level the ground under each building). Hills keep clear of the village clearing and fade out toward the lake and the streams. The lake lies in a hollow with its shore at the water's level, and builders level the ground under each new building.
- **The village itself** is laid out from the seed too (`src/sim/villagePlan.ts`, numbers in `start.json` under `plan`): it lies somewhere different on each map, its path is a gently curved line of three to five control points running roughly east–west or north–south (sometimes bending further), and the family's house and two to four empty plots sit along it on either side, facing the street. The first house is the same as a newly built one (`DEFAULT_HOUSE`: small, thatched, no porch), and the small per-house details (proportions, whitewash, yard) differ between games.
- **The village clearing** (around the starting street and plots, wherever they lie) is always open, level meadow with no loose stones. On the bigger map the clear patch of fog around the village is a separate, wider circle (about 15 units, see Exploring and fog of war).
- **Stones and berry bushes** gather in clumps where their own noise fields peak, and how many there are changes from map to map. Bushes always hold enough berries for the lean first year (see Open questions).
- **The hills around the map** are generated too, higher on some maps than others, with woods thickest behind the map's forested edges.

### A free map, not a grid

The map is not tiled. Everything has a continuous position in world units (1 unit equals the old tile, so balance numbers kept their values), and nothing snaps to a grid.

- **Paths are drawn curves.** Drag to draw; the input is smoothed (a "lazy brush" leash, spacing filter and simplification), stored as a few control points and drawn as a centripetal Catmull-Rom spline, painted into the ground with a soft noisy edge. A live preview turns red where the path would be blocked, and the path is cut at the first obstacle instead of being refused (`src/sim/paths.ts`, `src/view/pathInput.ts`). Ends snap onto nearby paths so a path can branch or continue. Paths cost nothing, but a drawn path is only **marked out** (a pale ribbon) until builders pave it: they walk to it and lay it from where the line was started, one section (a metre) per builder every two thirds of a second (`balance.paths.sectionLength` and `secondsPerSection`), oldest path first and before any building site (`src/sim/roadwork.ts`). Plots and buildings treat a marked path as a street at once, so the village can be laid out ahead; only the paved part paints the ground, carries bridges and fords, draws strollers and counts for tidy streets. A marked path is never merged into another. The village's first streets start paved. This follows Manor Lords' free roads and Tiny Glade's smooth drawing; it deliberately skips Tiny Glade's procedural buildings.
- **Buildings stay simple.** A building is a fixed model on a rectangular footprint placed at any free position; R/E and Q rotate it in 15 degree steps (Alt+wheel too). Near a path it turns to follow the path, and houses snap to the front of an empty plot. A finished building can be turned where it stands (Turn left and Turn right on its card, one 15 degree step a press), free, as long as the turned footprint fits; houses cannot, since they run back into their plot with the gate on the street. Placement is refused only for plain reasons (overlap, water, off-map, wrong terrain for the kind) with a message.
- **Plots** are rectangles facing the nearest path point; click beside a path to mark one. Marking costs 5 wood and only drives the corner stakes: villagers build the plot (builders by job, or anyone sent to it), about 10 seconds of work for one and less with more, and no house can go on it before then (`placement.plot` in `balance.json`). Removing an unbuilt plot gives back the same share as a called-off building. The plots a new game starts with are built.
- **Water, clay and forest are shapes, not tiles.** The lake and clay pit are polygons, rivers and creeks are centrelines with widths; forest is simply where the trees stand and the forest floor is shaded by tree density.
- **Levelling** is a soft pad under each building rather than edited cells.
- **Walking goes round solid things.** Villagers never walk through buildings, plots, living trees, bushes, stones, rock outcrops or water. A walk is the true shortest way (A* over a visibility graph of obstacle corners, so it is gridless: `src/sim/pathfinding.ts`, sizes in `balance.orders.collision`; a tree counts as its trunk, so people wind between the trees of a forest). Buildings are solid (`src/sim/solid.ts`): builders and the workers of walled buildings stand just outside them, never in or on them, and a house is solid as far back as it is drawn. Only open ground is stood in (fields, reed beds, the green, the clay pit; the last two can also be walked across). **Paved paths are faster and guide walkers:** on the laid part of a path a villager walks `paths.speedBoost` (1.3) times as fast, and walks keep to the paths when the way round is not too long (`paths.routePreference` 1.6: ground on a path counts as that much shorter when choosing), so people go home along the path to their house rather than across the grass, and the same going out (`sim/roads.ts`). Marked-out paths do nothing until paved, and a path drawn mid-walk can shift someone already on the way. Open question: let paths carve slightly into the ground. Nobody is given a standing place the village cannot be reached from, however large the shut-in ground: from each such spot the sim looks for a way to the door of the village's barn (any way, not the shortest), keeps the way it finds for as long as it stays clear, and keeps a "no way" until something is taken down.
- Any internal lattice (height samples, the ground weight map, ground-scatter cells) is only an acceleration or sampling structure and is never player-visible. Never add tile logic.

The design and research notes are in `docs/freemap-plan.md`.

### Gathering from the land

The map holds things to gather, each with a finite amount:

| Node | Gives | Gathered by hand | Runs out? |
| --- | --- | --- | --- |
| **Tree** | Wood | Chop it down, then carry logs home | Yes: it becomes a stump. It grows back in 2 seasons beside other trees (see Forests) |
| **Stone** (loose rocks and boulders) | Stone | Break and carry it home | Yes, for good. Once harvested, the stone is gone |
| **Berry bush** | Food | Pick berries in summer and autumn | Emptied for the year; it fruits again at the start of next summer. Bushes grow in thickets, mostly where the meadow meets the forest, and show berries only in season. They are realistic EZ-Tree shrubs that follow the seasons (bare in winter) |
| **Sheep** (placeholder livestock) | Food | Send a villager to slaughter it, any season | Gone once used up. Each sheep holds a whole number of food, 10 to 30 (`nodes.sheep.amount`). A flock of 10 to 16 starts together on open meadow a walk from the village (`nodes.sheep.homeReach`, within `flockRadius` of each other) and wanders as one: each night the whole flock steps `nodes.sheep.wanderPerDay` units along a slowly turning heading (`turnDays`), turning aside from water, buildings and unexplored land (a sheep whose way is shut side-steps, and one that falls behind hurries to rejoin), and the view glides them there over the morning. A sheep someone is working stays put. Sheep are drawn at a villager's scale (about 0.14 high next to a grown-up's 0.345). Click one to select it, and **left-drag it** to move it anywhere open (not on the pond, a plot or a building); a gatherer working it follows. Children cannot slaughter them |
| **Wild animals** (later) | Food, hides | Hunting | Herds move and recover slowly |
| **Crops** (later) | Food | Planting and harvesting fields | Replanted every spring |

Each node shows how much is left when you click it. Gathering by hand is slow, so the nearest nodes go first and the village slowly clears its surroundings, which is visible on the map.

### Giving orders

- **Click a villager, then right-click a tree, stone or bush** (on a touch screen, press and hold) to send them there. A left click never gives an order: it only selects, so it always lets go of the villager. They keep working it, carrying loads home, and move on to the nearest node of the same kind until there is none nearby. Then they stand idle.
- **Building starts on arrival.** A site rises only while someone stands on it: a villager sent to build, or one with the builder's job, adds nothing while still walking there, and one who lives next door starts at dawn. When a builder's site changes during the day (cancelled, finished, or the job just given), they walk to the new one from where they are, and a road marked while they are still walking takes them from there.
- **After a building is finished, builders stay put.** Someone sent to build does not walk home when the work is done. With a job to do (a farmer, say) they walk from the site to their workplace; an idle villager stands beside the new building; a builder with no other site waits there too (`Villager.stay`) until a new site opens. They go home to sleep like everyone else and come back in the morning. Any new order or job clears it.
- **Idle villagers stroll.** Anyone with no job and no order (from age `stroll.minAge`, so babies stay in) spends the working day walking up and down the drawn paths near home, stopping here and there and sometimes stepping a little way onto the grass (`src/sim/stroll.ts`, numbers in `balance.stroll`). With no path near, they potter about their door. It is for life in the village: the stroll leaves no foot-path wear (the walk back from where a dropped order left them does), and an order starts from wherever they are. When something is built or a path drawn, they carry on from where they are with the new village.
- **Idle villagers are easy to spot:** an idle marker over their head and a count in the top bar, so each morning you can see who needs work. Clicking the count selects the next idle villager and takes the camera to them.
- **A new day is announced:** when the night fast-forwards into morning, a big "Day N" (N counts days from 1) fades in and out in the upper middle of the screen for 4 seconds (`DayBanner`). It does not block clicks and is not shown on load or new game.
- **Walking is brisk:** villagers walk about 2.5 world units per real second at normal speed (`orders.walkUnitsPerDay` 460 over a 160 s day; half that in winter), so crossing the whole map takes about 40 seconds and short walks never feel like waiting. The morning walk out and the evening walk home take as long as the distance needs at that pace; nobody runs because they work far off. Work starts the moment someone gets there, whatever their job or order: nobody waits for an hour to strike (`workDay.atWork` only sets when idle villagers start their stroll). The walk home has the rest of the day. The company of a fonó or a green evening may arrive late or get in late in the same way. Carol singers walk their round at that pace too: in a big village the evening ends before they reach the last houses (the score still counts every house).
- **Loads go to the village's barn:** a gatherer carries each load to the door of the village's barn (see The village's barn) or of a finished storehouse, or of the finished work hut for what they carry (woodcutter's hut: wood; quarry: stone; gatherers' hut: food), whichever is the shorter walk from where they work, and walks straight back out from there. If something stands hard against the door, or it is shut in with no way out, they use another side of the building; a building set down over a door moves the loads already on their way to it, and nobody jumps for it. The door is chosen as they turn back, so finishing a storehouse never makes a loaded villager jump. They sleep at home and set out from their own door in the morning. A village without a barn (an old save with no room for one) also takes loads at the family's own house. A villager sent to a node from where they stand walks straight to it at the plain walking pace (the same as a move order), and gets to work on arrival; they never jump. Idle villagers still stand on their own scattered spot. Housing and heating are unchanged.
- **Idle villagers are scattered:** off duty, each villager stands a little way from their family's yard (a stable spot derived from their id, avoiding the house, lake and clay), not in one clump. The spot stays put as the village changes, with one exception: when a house or other building (a neighbour's too) is put up over it, they move out of the walls once, with a small jump.
- **The job menu offers only what is possible.** A villager's card lists the job they hold and the jobs with a free place; a job with no building or no room is not listed. Each job has its own pixel icon there. Children (under `comingOfAgeYears`) have no job menu, and a job chosen for a boxed group goes to the grown-ups only. The Jobs panel can still put a child of working age (`work.minWorkingAge`) to work.
- **Right-click to move.** With a villager selected, right-click open ground (on a touch screen, press and hold) to walk them there, as in classic strategy games. A small flag marks the spot while they are selected. They spend the working day there and walk home for the night, every day until given another order or cancelled (which puts them back on their old job). The daily walks take as long as the distance needs (slower in winter), so a far spot means a later arrival and an earlier start home; a spot more than 100 m from home is too far to go home from, so they camp there overnight (see Too far from home, they camp). In winter they skip the fonó evenings and stay out working until the end of the day. Anyone can be moved, children included. Right-clicking a tree, stone, bush, sheep or building site gives the work order. The lake and rivers, off-map points, and anything solid (a building, a plot, a tree, a bush, a stone) are refused, and so is a spot nobody can get to (walled in, or across water with no crossing). The walk goes round whatever is in the way, and is as long as the way round (so a detour takes longer). Every order starts the walk where the villager is drawn at that moment, worked out by the sim from their day (job route, walk or gathering trip), never taken from the screen. A building placed over a spot someone was sent to ends that order (they go back to their old job, and the chronicle says so), so nobody stands inside walls.
- Villagers can also be ordered to **build** a placed construction site. (Carrying materials to a site is not built yet.)
- Hovering a villager with the mouse shows a name badge above the pointer (`src/view/nameBadge.ts`); it is not shown on touch screens or while a button is held.
- With names on (the default, H toggles), every villager has a name over their head and every finished family house a "Santo family" label over its roof. They are sprites in the 3D scene (`src/view/nameSprites.ts`), so they never lag behind the camera, and they are hidden in photo mode.
- **How gathering works (live, Age of Empires style):** the villager walks to the node and gathers a unit every few real seconds (`orders.gather.*.secondsPerUnit`: about 1⅔ for wood and stone, 1 for berries; faster with skill, half as fast in winter). As the seconds pass the node loses what they take and the villager holds it: click them and the inspector says "Carrying 7 wood". A villager holds **10** of anything (wood, stone, berries). With full hands they walk to the barn or the nearest storehouse and the **stores grow by the whole load the moment they arrive**, then they walk back out for the next one. Walking is at the same pace as a move order, so far nodes mean fewer loads, and a storehouse beside the forest means more. If the player cancels or re-orders them, they keep what they hold and the village gets it when they reach home. A node used up mid-load sends them home with the scraps, and they go on to the nearest node of the same kind within a short radius, then stand idle and return to the job they were taken from. When the working day ends, what they carry is delivered and the order stands for tomorrow. Children may only pick berries; bushes bear nothing in winter. Gathering is played in real time by `stepWork` (`orders.ts`), which the store runs every frame, a second at a time, with the first pick of a shared node or the last room in the stores going round the gatherers in turn; `advanceDay` plays out whatever is left of the day for headless runs. One gatherer brings home about 63 wood in a day, so the 500-unit stores take one pair of hands more than a week (it was one second a unit and 300 a day, which made every price meaningless; see What things take). **Hut work is a different, slower thing (#214, #204):** woodcutters, miners and gatherers on a job work the nodes round their building at a steady per-day rate (`balance.jobs.*.perDay`: woodcutter 30, miner 15 (9 in winter), gatherer 6 in summer and autumn), below hand gathering by design: a woodcutter at the hut brings in about half of what the same hands chop by order, all season, with no more clicks. A hand order is the fast way to a stockpile, a hut is the steady one. Hut workers stop when the stores are full, so they never waste a tree. **Carried work is played live (`rounds.ts`):** woodcutters, farmers, fishers, reed cutters, clay diggers, miners and gatherers work the day's share at one steady pace over `orders.rounds.dayShare` (0.95) of the working day, so they keep at it until late afternoon, and whoever stopped for full stores goes back when there is room. While the day is watched, they bring it in one load at a time (`orders.rounds.*.load`: woodcutter 10, miner 5, reed cutter, clay digger and gatherer 2, farmer and fisher 1): the woodcutter to their hut, everyone else to the barn, or to a storehouse or a hut that takes the good when that is the shorter walk. Woodcutters, miners and gatherers walk out to a tree, rock or bush near their building for it. The day's total is the same per-day rate as before; what they have not carried in by dusk is added at the end of the day, and a skipped day is paid at its end. Work carried in this way does not count towards the gather-by-hand goals. A villager has one day's work in them: moved to another job, they bring in only the part of the day that is left. Workshops, spinners, smiths and musicians still pay only at the end of the day. The player is expected to heat, build and trade with it (#254).
- People still have skills (see Villagers and jobs): the son chops faster after a season of chopping, so who you send matters.

### Exploring and fog of war

*Fog, walking reveal and hidden places are built; the scout order and hidden villages are still planned.* The map is about 100 × 75 units and starts almost entirely hidden, like Age of Empires. The point is the pleasure of finding out what is out there, never a threat: nothing in the fog can hurt you.

- **The start:** everything is fogged except a clear radius of about 15 units around your village. Your own village is never fogged.
- **How it is drawn (built):** a few translucent mist sheets over the land, painted from the mask. Trees, grass, stones and bushes on fogged ground are left out of the draw calls (instance counts are cut), so a big unexplored map costs almost nothing. Building and path placement are refused on fogged ground.
- **The minimap (built):** a 200 px sketch of the whole map in the bottom right corner (`src/ui/minimapRender.ts`). Fogged ground is plain black; explored ground shows land, lake, rivers and creeks, clay, streets, buildings, trees and stones. Clicking it moves the view there, and it marks hidden places: **?** for a rumour, **!** for one that has been seen but not visited (see Hidden places). In a window up to 1080px wide, where the toolbar reaches under that corner, the map and hidden places lie below the toolbar and its panels and, if the window is more than 560px tall, stand above the toolbar.
- **What the fog hides:** the land itself, and also the *world*. You do not know how many villages exist, who you can trade with, or what kind they are, until you find them. There is no list of neighbours and no map marker for a village you have not found.
- **Villagers reveal fog as they walk** (built: the sim lifts the fog within `fog.sightRadius`, 5 units, along every villager's walk, gatherers' walks home after work included, as the day runs (looked at every `fog.sightStep` of the day, each look picking up where the last stopped) and for whole days that pass unwatched, so it does not depend on the view or the frame rate). Anyone sent to gather from a far tree or stone uncovers the ground around the path, so ordinary work slowly opens the map.
- **Scouting is an order.** A scout is simply a villager sent on an order to a point in the fog (the order system in `src/sim/orders.ts` already exists; scouting is a new order kind). They walk there, uncovering ground on the way, and then stand idle or return to their previous job, like any other order. Nothing new to manage: the cost is a person's time, and the trip takes real time because the map is big.
- **Discovery is immediate.** When a scout reaches a village, it is discovered at once; the scout does not need to walk home to report. The chronicle records it ("Found Szentmárton, Year 2") and the village appears on the map.
- **Explored ground stays explored.** Fog is a coarse explored/unexplored mask (`fog.cell` = 2.5 units per cell, so a 100 × 75 map is 40 × 30 cells), saved as `GameState.explored`, one 0/1 flag per cell (packing it into bits is left for later). It is only a visibility layer: the map itself stays gridless and continuous, and the mask is an internal lattice like the others (see A free map, not a grid).
- **Hidden places (built).** The fog has things in it to find: `src/sim/places.json` holds 12 places that stand somewhere in the woods all game (a hollow oak, a ruined chapel, a salt spring) and 5 that pass through for one season (a tinker's camp, stray sheep). Rules:
  - **A rumour leads the way.** Two rumours go round at once (`places.rumoursAtOnce`), from the start: enough to choose between, never a list of chores. When one has been followed, the next is heard in the morning. A rumour gives a direction and a rough distance in words, and a **?** on the map and in the mist.
  - **Going there is an order**, like any other: click the place and pick who to send, or select a villager and right-click it. The walk lifts the fog. Places can also be found by chance, by anyone who walks past.
  - **Arriving opens a card** with two choices, using the event cards. Both are good; they differ in what they give (goods now, a skill, sheep or bushes at home, more of the map, another rumour, a family for an empty house). Nothing found is ever a loss, and a place is used up by its card.
  - **Only places you can walk to** are ever rumoured. A place no path reaches is passed over until the paths change.
  - A place left alone costs nothing. The passing ones leave when the season ends, without a penalty.
  - Buildings and saplings keep off a place that has not been visited.
- **No penalty for staying home.** A player who never explores simply never meets neighbours; this fits "Compete with neighbours or ignore them" (Open choice). Trade, helping and festival visitors from a village only start once it is found.

### Starting a new game

The New Game screen lets the player shape the start, and every choice can stay **Random** (left to the seed, and for land, woods and water, to the location's presets): the founding family's culture (Hungarian, Romanian, Roma or Saxon), the location (picked on a pixel-art map of Transylvania, one red pin per region in `regions`, each with a thin dashed approximate outline since the regions have no real borders, or Random; the map is drawn by `src/ui/mapPixels.ts` from the terrain grid in `src/ui/transylvaniaMap.ts`; it also sets the land through the region's terrain preset, and the label and the land come from the same pick), the land (flat, rolling or very hilly: scales the rolling ground, the outer hills, and the number and height of the distinct hills; flat has none; very hilly is extreme, with rolling ground about 2.8 times as high and hills 2.4 times as tall), the woods (sparse, normal or thick: which slice of the forest-cover range is rolled; thick goes past the usual ceiling, to about 50 to 66 % of the map, so the woods are huge and nearly continuous), the water (the lake: none, small or large; rivers: none, one or two, but the small map keeps to one; creeks: none, a few or many: each replaces what the seed rolled for that part, so the rest of the map is unchanged; only asking for none of all three gives a dry map (and in the rare case that no stream can be laid at all on a map with no lake asked for, it stays dry rather than getting a lake); `map.styles.water` in `balance.json`), Cozy mode, and an optional map seed (a number, or any text hashed to one) to replay or share a map. Any explicit land, woods or water choice replaces that part of the location's preset. The village clearing stays level whatever the land. Code: `src/sim/newGame.ts`, `src/ui/MainMenu.tsx`, `src/ui/LocationMap.tsx`.

### The opening: one house, one family

**As built:** a new game starts with one family of three (father, mother, adult son; Hungarian, Romanian or Roma from the seed, or whichever culture the player picked, Saxon included), one house on a short street, the village's barn in the middle of that street, two or more empty plots (where the village lies, which way its street runs and where the plots go all come from the seed), and a small store (120 food, 170 wood, 40 reed, 40 clay, 20 stone: enough to build a second house at once). No fields, no job board, no market. A free finished house makes a family ask to settle at the start of spring, summer or autumn; you can welcome them or turn them away. The last family never leaves, however hard it gets.

The game starts bare:

- **One house, one barn and one family of three:** a father, his wife and their adult son. The barn (see The village's barn) is where they bring what they gather. No other buildings, no fields, no job board. The house stands on a short street with a few empty plots, so the first new house has somewhere to go.
- A small store of food and wood, enough to get started but not enough for winter.
- Everything is gathered by hand: trees for wood, stones for stone, bushes for food. In the early game, food comes only from berry bushes; hunting and crops come later.
- The first goals are clear and gentle: gather enough for a second building, and get food and wood stored before the first winter.

### The first hour

At 1× a season of 15 days takes about 40 minutes, so the opening orders, the first unlock, the second house and the first newcomers all come in the first 20 minutes. The scripted player in `pacing.test.ts` checks these beats on three seeds (budgets in `balance.pacing`):

| Real minute | Beat | Where it is checked |
| --- | --- | --- |
| 0–2 | Click a villager, order them to a tree or stone; start a second house (the starting store pays for it) and a field | hints in `hints.ts` |
| about 4 | The field is finished | |
| by 10 (`firstUnlockMinutes`) | First unlock: the second house unlocks paths and the storehouse; chopping 50 wood unlocks the woodcutter's hut | nodes in `progression.json` |
| by 15 (`secondHouseMinutes`) | The second house is finished | |
| by 20 (`firstFamilyMinutes`) | A family asks to settle the day after the house stands empty, and you welcome them (before this change they waited for the next season) | `askToSettle` in the daily tick |
| through the first season | Reed bed, clay pit, green and storehouse go up; the market opens on day 8 once there are two families; berries (summer) unlock the gatherer's hut and stone unlocks the quarry | |
| end of the first season (about 40 minutes) | Summer begins; winter wood is the hint to act on (`hints.ts`: "Winter is coming in N days…") | |

No stretch of the first half hour is longer than `maxMinutesBetweenRewards` (15). The first winter is three seasons away (about 2 hours at 1×), the first harvest festival at the start of autumn.

### What things take

**Decided in the pacing rebalance:** a price is judged by the minutes it asks of the player's people, never as a bare number, and every price below is checked that way in `economyPacing.test.ts`. One pair of hands works a little over 2 real minutes a day and chops about 63 wood in that time (90 or so berries, or the same weight of stone), so 10 wood is a bit over half a minute of one gatherer. Building goes at 3 points a second for each pair of hands (`orders.buildPointsPerSecond`). A hut or pit is slower and steady: 30 wood, 8 reed, 8 clay or 15 stone a day for each worker.

| Thing | Wood | One gatherer's time for the wood | Builder's time | Also |
| --- | --- | --- | --- | --- |
| Field | 30 | 1 min | ⅓ min | |
| Woodcutter's hut | 60 | 2⅓ min | ½ min | |
| **House, up to the 5th** | 120 | 4½ min | 1⅔ min | 40 reed, 40 clay, 20 stone: about 16 worker-days with everything counted |
| House, the 15th | 180 | 7 min | 1⅔ min | about 24 worker-days |
| House, the 35th and later | 300 | 11½ min | 1⅔ min | about 39 worker-days |
| Storehouse | 150 | 6 min | 1 min | 40 clay |
| Mill | 140 | 5⅓ min | 1¼ min | 50 stone, 25 clay |
| Porch / carved gate | 60 / 70 | 2⅓–2⅔ min | ½ min | |
| Larger house | 80 | 3 min | 1 min | 25 reed, 30 clay, 15 stone |
| Shingle roof | 120 | 4½ min | ⅔ min | |

- **Houses get dearer as the village grows** (`house.growth`): the first few cost the plain price, then each one standing adds 5%, up to 2½ times. New houses bring new hands, so at one price a big village would double itself every few days; this way a dream village stays a project, and it never becomes impossible (the dearest house still fits the plain stores). The build menu says how much more they cost.
- **Winter wood counts:** a house burns 5 wood a day in winter and 1 in the other seasons.
- **Things players should see do not take years:** a tree grows back in 2 seasons, a child grows up in 3, and a village of four houses sees about two births, weddings or deaths a season.
- When a price changes, change it in `balance.json` and look at the minutes the test works out, not at the number.

### Village Know-how (the progression tree)

**Status: built (Fun 3, #432 to #437; this section matches the code).** The data model (#433), the `learnNode` command and tier promotion (#434), the Know-how panel (#436) and the tier-up moment (#437) are in. **Every building is reached through the tree (#435):** `balance.unlocks` and `state.unlocked` are gone; `isUnlocked` reads the taken nodes, and the build menu shows the deed, or a Learn button once the deed is done. Buildings are learned from what villagers have actually done, as before, and now sit in a tree that gives long-term structure and real choices. The pillars hold: *earned, not grindy* (a deed is something the village does anyway) and *open choice* (nothing is ever lost or locked for good; limited Renown only makes the order a choice).

**Taking a node and growing a tier (as built):** `learnNode` is refused with a readable reason (unknown or hidden node, placeholder, missing prerequisite 'Learn X first', deed not done 'Chop 50 wood first', 'Needs N Renown'). Taking one spends its Renown, records it, unlocks the buildings it grants and writes a chronicle line. Each day `advanceDay` checks the next tier's requirements; on success the village moves up, earns the tier's Renown, a chronicle entry is written and `progression.promoted` holds a queue of the tiers reached (one day can reach several) for the UI celebration; each `dismissPromotion` drops the oldest. Rule grants (such as the drying rack's `spoilageMultiplier`) are read where they apply (spoilage in `winter.ts` and `dailyDelta`). Dev tools on the store: `GameStore.learnAll(tier)` (nothing above the village's own tier) and `setTier`, which never lets a tier's Renown be paid twice (`progression.paidTier`) (the dev menu has a rank button per tier, which sets it and learns everything up to it, and an "Unlock all buildings" button).

**The Know-how panel (as built, #436, redone since):** the dock's seventh button (key 7). On the left it lists what can be learned now with the price, the four stages of the village (tiers) with how many needs of the locked ones are met, and every skill of the stages reached as a small tile, grouped by branch: icon, name and where it stands ('To do: 32/50', 'After Cowshed', 'Renown: 1/2', 'Learn: 2', 'Learned', 'Not possible yet'). The skills of tiers not yet reached stay hidden. On the right are the details of the one picked: what it gives, what to learn first, the deed with its progress, what it leads to, the Renown cost and the Learn button, which is off with the missing Renown spelled out when there is too little. Picking a locked stage shows its requirements with progress and the Renown reward. The menu opens on something that can be learned now, else on the skill nearest done. The Build menu says 'Learn X in Know-how' on every locked building of a reached tier that has no Learn button yet, and opens the panel on that skill; the tier goal in the goals strip, shown as a percentage, opens it on the next stage. The Village panel opens on its Growth tab: the four tiers and a meter for each thing the next one needs. When the village is close to the next tier (`tierCloseFraction` in `progression.json`, the share of its requirements met) a goal for it joins the goals strip. When a deed makes a node available a toast says so, once: 'You can now learn X', or, without the Renown for it, that the deed is done and what it costs.

**The tier-up moment (as built, #437):** reaching a tier shows a full-width card (`TierUp.tsx`) with the tier's English and Hungarian name, its Renown reward and the Know-how it opens; *Continue* or Escape dismisses it and the next queued tier, if any, follows. It is shown once: the queue lives in the save and is emptied by `dismissPromotion`. A rising sting plays as each card comes up (`composeSting` in `music.ts`, in the Hungarian minor, one more step of climb per tier) in place of the small Renown cue (a tier set from the dev menu has no card and is silent). The village name sign is a decoration the player owns (`villageSign`, Village tab; `movable` in `balance.json`): a new village starts with one built beside the street's first end (`sign.ts`, free, so taking it down refunds nothing), more can be put up anywhere, and each can be moved for free or removed from its card. The name is lettered on both faces in the menus' pixel art. Every sign's look (`villageSign.ts`) is the tier's `sign` in `progression.json`: a wooden board, a carved sign, a painted sign with a roof, then a market town's with a lantern. The chronicle line was already written by the promotion; the next season summary adds one line naming every tier gained since the last one (`summary.tier`, told once through `progression.toldTier`).

**The old unlocks, now the first nodes of the Homestead tier (the deeds are unchanged):**

| Done by hand | Unlocks |
| --- | --- |
| Chop 50 wood | Woodcutter's hut |
| Gather 30 stone | Stone quarry (on an outcrop; outcrops are large but finite) |
| Pick 40 berries | Gatherer's hut |
| Build the first new house | New streets and the storehouse (it stands on any open ground, so it can go out by the forest as a nearer drop-off) |
| Build the first new house (#435 tuning: the deeds were lowered from two houses so the opening is not stuck, since the third house needs clay and the Village tier asks for a green; the clay pit costs no Renown for the same reason) | Reed bed, clay pit and village green; the fonó (Village tier) asks for three new houses |

#### The rule: deeds open, Renown takes

A node needs **both**. The *deed* (hand work or a build, like today's unlocks) makes it **available**; spending **Renown** (earned from goals, ambitions and festivals, see Goals, Renown and ambitions) **takes** it. Deeds alone would leave Renown with nothing to buy, and Renown alone would let a player skip the learning-by-doing that gives the game its feel.

- **States:** hidden (tier not reached) → locked (deed not done, shows progress, "Chop 50 wood: 32/50") → available (deed done, can take) → taken. Taking is the `learnNode` command and is refused with a readable reason.
- **A node with Renown cost 0 is taken automatically** when its deed is done. This keeps today's flow for streets, which the village cannot grow without.
- **Only hand work counts** towards deeds, as today. Later nodes may also use build or village counts.
- **Nothing is lost.** A taken node stays taken, and unspent Renown never decays.
- **Renown costs by tier** (numbers to tune, in `progression.json`): Homestead 0–3, Village 3–6, Large village 6–12, Market town 12–25. For scale, a goal pays 2–4, an ambition 15–25, a held festival up to 15 (5 × score tier 3) and reaching a tier pays the reward below. Every Homestead node together costs 12, so about five goals buy the whole Homestead and the first choices only start at Village.

#### Tiers

The village grows through four tiers. The requirements are data (`progression.json`), all must hold together, and the numbers are tuned in playtests. Each tier lists what exists today; a requirement that names a later system (marked later) joins the data when that system exists, and until then the tier asks only for the rest.

| Tier (English, Hungarian) | Requirements | Renown reward |
| --- | --- | --- |
| **Homestead** (*tanya*) | The start: one family. | none |
| **Village** (*falu*) | 2 families, 3 houses, a green | 5 |
| **Large village** (*nagyfalu*) | 5 families, 6 houses, a fonó, a storehouse, 2 festivals held | 10 |
| **Market town** (*mezőváros*) | 10 families, 12 houses, a fonó, 6 festivals held; later: a stone building, and a famous product or the regional fair | 20 |

Why these: the Village tier asks for a green, not a festival held, because the first harvest festival is well over an hour into the game and the opening must not have a gap longer than `maxMinutesBetweenRewards`. Festivals count from Large village on. A church (per culture) joins the Large village list once it exists (until then the fonó stands in for it). Reaching a tier is a big moment: chronicle entry, music sting, the village name sign changes, the Renown reward and the next tier's nodes appear.

**The village's barn (as built).** Every new village has one from the first day, finished and free, in the middle of its first street: the place where the household's goods come together. It grows by itself, in the same spot and on the same ground, when the village reaches a tier, so the player sees the village's standing in one building:

| Tier | The barn is a | Looks like | Extra room for each good |
| --- | --- | --- | --- |
| Homestead | Barn (*csűr*) | Two log-built bays either side of a threshing floor with tall doors, stones under the corners, a steep hipped thatch roof | 0 |
| Village | Village barn (*falusi csűr*) | A boarded timber frame on a stone foot, a half-hipped shingle roof, a hoist gable over the doors | 100 |
| Large village | Village hall (*községháza*) | Whitewashed walls, green shutters, a carved timber veranda along the street, a bell turret | 200 |
| Market town | Town hall (*városháza*) | Two storeys in ochre and white, an arcade at street level, a tiled roof, a clock tower with a copper helmet | 300 |

Decisions: there is exactly one, and it cannot be built, moved or removed (`founding` in `BUILDING_SPECS`), because the drop-off must always exist. Its growth is part of the tier's reward: no cost and no builders. The names and the room are data (`hall` on each tier in `progression.json`); the stage is read from the tier, so it is not saved. The house stays a home: people sleep, eat and heat there. Saves from before the barn get one near the middle of their first street if there is room (save version 10).

**Names are shown in both languages:** the English name leads and the Hungarian one sits beside it, for example "Market town (*mezőváros*)", in the Know-how panel, the Village panel, the name sign and the chronicle. Node names are English only, apart from words that are already Hungarian in the game (fonó). Culture-specific tier names (Romanian *sat*, Saxon *Dorf*) are a possible later addition; the data keeps the name as a pair of strings so it can be added.

#### Branches and nodes

Five branches (columns) and four tiers (rows). A node has an id, branch, tier, deed, Renown cost, optional prerequisite nodes and what it grants (a building, a job, a house part, a rule change). The Homestead rows match buildings that exist today; **placeholders** (marked *later*) are in the data from the start, shown greyed with "coming later", and cannot be taken until their milestone gives them a building or rule.

*Taken from the start (no deed, no cost):* house and field, because the opening (second house and a field in the first five minutes) must not change.

**Homestead nodes (all buildable today):**

| Node | Branch | Deed | Renown |
| --- | --- | --- | --- |
| Woodcutter's hut | Forest & stone | Chop 50 wood | 2 |
| Stone quarry | Forest & stone | Gather 30 stone | 2 |
| Gatherer's hut | Fields & herds | Pick 40 berries | 2 |
| New streets | Pride & building | Build the first new house | 0 (automatic) |
| Storehouse | Pride & building | Build the first new house | 2 |
| Reed bed | Fields & herds | Build the first new house | 1 |
| Clay pit | Forest & stone | Build the first new house | 0 (automatic) |
| Village green | Hearth & festivals | Build the first new house | 2 |
| Kitchen garden, drying rack (less spoilage), whitewash | Fields & herds, Pride & building | *later* | 1–3 |

**Village nodes:**

| Node | Branch | Deed | Renown |
| --- | --- | --- | --- |
| Fonó (spinning house) | Crafts & trade | Build 3 new houses | 3 |
| Fish pond, sheepfold | Fields & herds | *later* | 4–5 |
| Sawpit, tree nursery | Forest & stone | *later* | 4–5 |
| Market stall | Crafts & trade | *later* | 4 |
| Well, seasonal festivals | Hearth & festivals | *later* | 4–6 |
| Larger houses, porches | Pride & building | *later* | 5–6 |

The harvest festival, the market and the existing houses stay free as they are today: the tree gates buildings, jobs, house parts and rules, never the basic loop. Large village and Market town nodes (mill, orchard, carpenter, church, guild hall and the rest of the milestone plan's table) are added with the milestones that build them, with Renown costs inside the ranges above and a deed that is a hand-work or build count, never a market sale (see the Renown rules above).

#### How the tree shows in play

- The build menu keeps its tabs, with locked buildings greyed out. A building whose node is locked shows the deed with progress and "Learn X in Know-how"; one whose node is available has a Learn button instead.
- The **Know-how** panel is a new dock panel (key 7): what can be learned now on top, then the stages of the village and the skills as small tiles by branch, with the details of the picked one beside them. Taking one plays the unlock celebration, a chronicle line and the old small toast.
- Tier progress shows in the Village panel, and as a goal in the goals strip when close.
- The job board lists only jobs whose building exists, as today. A hut's work radius, and the rule that unlocking never takes something away, are unchanged.
- **Old saves** get every node whose building they already have or had unlocked, plus every node of a building that was never locked (reed bed, clay pit, green, fonó), so the buildable set is unchanged, and the tier their village already meets, with no Renown reward (`migrateUnlocksToNodes` in `legacy.ts`; the old `unlocked` list is dropped on load). The fixture `src/sim/fixtures/save-v8-unlocks.json` is a save from before the change.

The first-hour table above still holds, with one reading change: an "unlock" beat means the node is *taken*, so the scripted player in `pacing.test.ts` must spend Renown from its first goal. The starting numbers live in `src/sim/progression.json` (the deeds match the old `balance.unlocks`, which is gone; `progression.ts` has `nodeState`, `deedProgress` and `tierProgress`, and `state.progression` is `{ tier, taken, promoted, toldTier }`; harvest festivals held are counted in `state.festival.held`); they are starting points to tune in playtests.

## Resources, villagers and seasons

You manage six basic resources and your people. That's enough to make choices matter, and few enough that it never feels like a spreadsheet.

| Resource | Where it comes from | Used for |
| --- | --- | --- |
| Wood | Forests (woodcutters) | Houses, tools, fuel for winter |
| Reed | Rivers, ponds, marshes | Thatched roofs |
| Clay | Clay pits | Mud-brick walls, pottery |
| Stone | Loose stones and boulders by hand (finite, gone once harvested); later a quarry on a rock outcrop | Foundations, chimneys and ovens, wells, later stone churches and walls |
| Food | Berry bushes early; later fields, gardens, hunting, animals, fishing | Feeding everyone, especially through winter |
| Coins | Selling at markets | Buying what you can't make, hiring craftspeople |

**Products** like wine, cheese, embroidery, salt and pottery sit on top of these. You don't need them to survive. They're for trade, festivals and fame.

**A new house costs wood + reed + clay + some stone for the foundation and chimney, plus builders.** In regions without much wood, houses lean on clay and need less timber.

### Villagers and jobs

- **Early on there is no job board:** you give each villager orders by hand (see Giving orders).
- Once a job building exists (woodcutter's hut, quarry, gatherer's hut…), it has job slots, and the job board shows how many people are on each job; tap + or − and villagers move themselves.
- You can always step in: click any villager, or drag a box over several (Age of Empires style; only villagers are picked), to give them a direct order, or drag them to a specific job. A direct order takes them off their job until it is done.
- **Villagers get better with practice.** A woodcutter of a few seasons works faster than a beginner, so moving your best potter to the fields is a real decision.
- **Life stages:** kids do small jobs (geese, garden), adults do the main work, and elders teach. An elder next to a young worker helps them learn faster.

### Seasons

- **Spring:** plant, build, cut wood, break stone.
- **Summer:** grow, harvest grain, pick berries, build.
- **Autumn:** big harvests, the last berries, grape picking, storing food and wood for winter.
- **Winter:** no farm work and no berries, but wood and stone can still be gathered by hand (slower in the snow). Villagers gather at the spinning house (*fonó*) for crafts, stories and courtship. Winter is when crafts get made and romances start. The spinning house is a building on the street: it burns 1 wood a day to stay warm in winter, and cloth is only spun there (4 places each). On every winter evening the grown-ups with no winter work, and all unmarried young people, gather there: with a warm fonó, courtship chances over the winter rise with how many young people come, and spun cloth gets a 25% winter boost. With no warm fonó courtship still happens, but much more rarely. A warm fonó that has drawn enough people (3 a night on average over the winter so far, cold evenings counting as empty) makes its families content ("warm evenings at the fonó"), and a cold-but-fed family that goes there grows worried about half as fast. The fonó burns 1 wood a day (one big stove, against 5 for a house) and is heated after the houses, so on a short-wood day a house can go cold while the fonó stays warm. The chronicle tells the first evening of the winter and each couple who met there, and the spring summary tells how the evenings went. All of it comes from templates in `src/sim/fonoStories.json` (tales and songs by culture, no written dialogue). In the view, the fonó's windows glow on winter evenings while it is warm, and its company walk there after work, stand around it until about 21:20, and walk home, the last of them getting in a little after midnight. It never replaces heating: houses still burn their wood and cold still slows work.

The question that runs the whole game is gentle: **do we have enough food and wood for winter?**

### Forests

Forests regrow in seasons, not years: every thinned tree gains stock each night and is full again after `regrowYears` 0.5 (2 seasons, about 80 minutes of play) when real forest (trees holding at least 10 wood) stands within 1.5 world units (`spreadRadius`), and twice as long when none does, so a heavily cut area recovers slowly from its edges (`balance.nodes.tree`). A tree holding less than one load counts as a stump, and is left alone until it is full again (`felled` on the node), or the cutters would nibble it back to a stump every day and no wood would ever return; a cut that would leave less than one load takes the whole tree instead. Cut too much and they shrink, so wood gets scarce. You can plant trees: the Plant trees tool puts a sapling on open meadow for 5 wood (`balance.nodes.plant`), at least 0.8 from any other tree. A sapling cannot be cut for 2 seasons (`cuttableYears` 0.5, about 80 minutes); meanwhile it grows at the full rate (even with no forest beside it), blocks paths and buildings like any tree, and is drawn small and growing. Planted trees carry a `plantedOn` day on their node, so saves need no migration. The woodcutter hut's card shows the wood left in reach, a regrowth estimate against what the cutters take, and a nudge to plant when cutting outpaces regrowth (`forestOutlook`). The season summary adds a line when the forest is shrinking, with the seasons the wood in reach should last; it is advice, never a penalty. Balance (tested in `tenYears.test.ts`): felling is part of the rhythm, so a wood that is planted keeps a busy village in timber for good, and one that is never replanted gets thin and slow when three or more cutters work it hard. After that wood only runs short, and the cold-house rules slow the village; there is no game over. Each tree node is one tree on screen and one stump when cut, never a clump. A tree holds 33 wood (`balance.nodes.tree.amount`), and wild trees stand at least `spacing` (0.7) apart, so woods read thick and crowns overlap a little; the lower stock per tree keeps a denser forest holding about the same wood as before (spacing was 1.0 and trees held 50 until #346). The view draws wild trees by stage: stumps (a short cut trunk), young trees (under 10 wood, the small EZ-Tree models) and mature trees (the medium ones), as realistic EZ-Tree spruces (conifers) and oaks (broadleaf), drawn as instances of a few seeded variants per species (see Art direction). **Species follow the land, never mixed:** oaks grow on low ground and conifers (Norway spruce) above the tree line (`treeSpeciesAt` in `treeSpecies.ts`: the land height from `naturalHeight` against `balance.map.treeLine.height` (1.5), shifted by low-frequency seeded noise (`wobble` 0.5, `scale` 0.035) so the line is a ragged edge between whole stands, not a scatter). Flat maps are oak inside and spruce on the surrounding hills, rolling maps have oak valleys and spruce hills, very hilly maps show both inside the map. Wild trees, hill woods and planted saplings all use the rule, so nothing is stored in the save. Not yet region-dependent (a lower line for Székelyföld, a higher one for Mezőség would be a small follow-up). Planted saplings are small trees of whatever species grows at their spot, and grow with their age. Planning ahead is rewarded, and there are no punishment screens.

### When things go wrong (soft failure)

- Short on food or wood: villagers get cold and grumpy, work slower, and one family might move to a neighbouring village.
- You can always recover. There is no game over.
- **Cozy setting:** nobody ever leaves, and shortages only slow things down.

## Specialise or do a bit of everything (built for bread, cheese and embroidery: #450 to #454)

Any village can make anything. The land just makes some things cheaper, and you can always trade for the rest.

| Product | Easiest in | What it needs | Good for |
| --- | --- | --- | --- |
| Wine | Maros-Küküllő | Vineyard (years to mature), press house, cellar | High-value trade, harvest festival |
| Grain and bread (**built**, #451) | Mezőség | Fields, mill, bakery | Feeding a big population, St Stephen's Day |
| Salt | Mezőség | Salt mine or spring | Trade everyone needs, preserving food for winter |
| Fish | Mezőség, river villages | Ponds or river, fishers | Steady food, Lent |
| Timber and carving | Székelyföld | Forest, carpenters, carvers | Selling to wood-poor villages, carved gates |
| Cheese and wool | Székelyföld, Kalotaszeg | Sheep, shepherds, a sheepfold (cheese: cowshed and dairy, **built** #452) | Food that keeps through winter, textiles |
| Embroidery and textiles | Kalotaszeg | Flax or hemp, wool, winter spinning house (**built**, #450) | Fame, wedding chests, festival prizes |
| Fruit and pálinka | Maros-Küküllő | Orchard, still | Trade, celebrations |

**Two broad styles (and everything between)**

- **Specialist:** make one or two things really well. Quality and price rise the more you make, because your village gets a name for it. You earn more but depend on trade for basics.
- **Jack of all trades:** make a bit of everything and look after yourself. Safer and calmer, with more varied festivals.

**Uses of products and coins (built, #454).** Every finished product has a festival use and a market use. Festivals: bread on the harvest table, cheese at St Martin's, embroidery as decoration, and a famous product on the table adds fame points. Market: each buyer pays 30% more for the product its culture wants (Saxon town: embroidery; Romanian village: cheese; Hungarian village: bread), on top of fame. Coins buy, on market day: better seed (farmers +10% a level, 3 levels), tools (everyone +5% a level, 3 levels), each level costing one more base price, and a craftsperson family of a learned product trade (150 coins, needs an empty house). The goals strip offers product goals (bread, cheese, embroidery in store) once the chain is learned. Numbers in `balance.purchases` and `balance.market`.

**Fame.** Each product has a fame level for your village. Fame grows as you make and sell good batches and win festival prizes. It drops slowly if you stop. High fame brings better prices and draws craftspeople who want to work in a famous village. The levels, growth and decay are set in decision 4 below.

**Decisions for Fun 5 (milestone "Products, fame and resource sinks", #448).** Later issues (#449 to #454) build on these. Numbers are starting points; they go in `balance.json`.

1. **Grain vs food: fields keep giving food directly, plus a little grain.** Fields still pay out `food` exactly as today, so the first winter and every `tenYears` test keep their balance. On top of that each harvest adds a small side stock of `grain` (about 1 grain for every 4 food). Grain is not eaten. Without a mill it sits in the store (it keeps well and sells for a little), so a village that never builds a mill loses nothing. A mill turns grain into flour and a bakery turns flour into bread. Bread feeds about 1.5 times as well as raw food per unit and spoils at about a third of the rate of raw food. The mill and bakery are an upgrade for a larger village, never a requirement for surviving. Rejected: fields giving only grain; it would make the opening harder and force a mill into the first hour.
2. **Product cap: a product exists only once its chain is learned.** A product (and its row in the stock bar) appears when the village learns the chain's first building in the Know-how tree, not before. The basic resources stay as they are (food, wood, reed, clay, stone, cloth, coins). The game has at most **8 products** in total over its whole life, and a village shows at most **4 at once**, because a chain has to be learned and staffed. Intermediates (grain, flour, wool, milk) are shown only inside the workshop card, not in the stock bar. This is the guard against a spreadsheet game: the player never manages a long list.
3. **First three chains.** (a) **Wool → cloth → embroidery**: sheepfold gives wool, the fonó spins cloth, a new embroidery workshop makes embroidery (Kalotaszeg's speciality, easy there). (b) **Grain → flour → bread**: field grain, mill, bakery (Mezőség's speciality). (c) **Milk → cheese**: sheepfold or cowshed gives milk, a dairy makes cheese; it keeps through winter (very low spoilage; Székelyföld's speciality). Each chain has a region that makes it cheaper, as the table above says. Wine, fruit and pálinka and timber carving are later chains.
4. **Fame levels.** Each product has fame from **0 to 5**, shown as whole levels with progress towards the next. Fame points come from: a good batch (a quarter point, `balance.fame.batchPoints`), a sale at the market (+1 for every 5 units sold), and a festival prize (+10). A level needs 10, 25, 50, 90 and 150 points in total. Fame **decays slowly**: after a full year with no output of that product the village loses 5 points a season, and never falls more than one level below the highest it reached. Effects per level: +4% market price per level, one more newcomer family who wants that trade from level 2, and +1 festival point per level when the product is on the table. Fame shows in the Village panel, and the chronicle writes a line each time a level rises.

**How a product framework is built (#449, `src/sim/workshops.ts`).** Products are stocks on `GameState.products`, defined in `balance.products` (`name`, `spoilagePerDay`, `shown`, `learnedWith`); at most `productLimits.total` (8) exist and at most `productLimits.shown` (4) of them may be stock-bar products (a balance test enforces this; the game never drops a learned one to fit), and each shows only once its Know-how node is learned. A workshop is a job in `balance.workshops.<job>` with per-batch `inputs` and `outputs` (resources or products); batches per worker-day come from `balance.jobs.<job>.perDay`, and the places from the workshop building's `jobs`. Workshops run after the day's gathering, in the order of the `workshops` object (so a mill feeds a bakery the same day), are limited by the scarcest input and by room in the stores, and say why on the building card when workers idle. Only as many work as the finished workshops have places (the most productive first), and no workshop takes the food for the day's meals or the wood for the day's fires (#550, #552). The card lists what a batch makes in this village, the region bonus counted. `dailyDelta` forecasts them. Products with a `market.prices` entry can be traded on market day.

**Grain → flour → bread, as built (#451).** Fields still give food as before and add a side stock of `grain` (`food.grainPerFood`, 1 for every 4 food). The mill (a Know-how node of the Large village, after 3 fields; job `miller`, 2 places) turns 1 grain into 1 flour; the bakery (node after the mill; job `baker`, 2 places; beside the street) turns 1 flour into 2 bread. Grain, flour and bread are products; only bread shows in the stock bar (`learnedWith: bakery`). Bread spoils at a third of food's rate (0.001 a day) and feeds `food.breadValue` (1.5) food per loaf: families eat food first, and bread covers what is missing, so it is a buffer for winter, not a requirement. Uses: at a festival with a feast (harvest, St Martin's) up to `festival.breadMax` loaves on the table count `festival.breadPoints` (2) feast points each and are eaten; the festival panel and the result say how many and what they add, and the panel's winter caution counts the bread left after the feast at `food.breadValue`. The field, mill and bakery cards (like every workshop card) show the intermediates waiting in the stores. Grain spoils at 0.0005 a day and flour at 0.001. Bread sells at market (`market.prices.bread`). Not yet built: the region discount for Mezőség, grain sold at market.

**Built: wool → cloth → embroidery (#450).** The first chain is in, all numbers in `balance.json`.

- The **sheepfold** (Know-how node `sheepfold`, 3 houses built) has 2 places for the *shepherd*, who shears wool from no input (2 a day in spring and summer, 1 in autumn, none in winter). Wool is an intermediate (`shown: false`), kept in the stores and shown on the workshop card only. The sheep standing in the meadow stay gatherable food as before; the fold is a separate building.
- The **fonó** gets 2 extra places for the *wool spinner*, who spins 1 wool into 1 cloth (1 a day, 2 in winter). The old *spinner* is unchanged (cloth from flax and hemp, winter only, warm fonó boost), so no village without sheep loses cloth. Wool spinners have their own 2 places, on top of the spinners' 4, and in winter they work only while the fonó can be kept warm (like the spinners, but without the 25% craft boost). Both count the wood brought in that day, and both practise only with a place at the fonó and, in winter, only while it can be warmed. In the first year a hint says when the fonó is cold or the wool has run out.
- The **embroidery workshop** (node `embroidery`, Large village tier, needs the fonó and the sheepfold) has 3 places for the *embroiderer*: 2 cloth make 1 embroidery, 1 batch a day and 2 in winter. In a Kalotaszeg village each batch makes 25% more (`regionBonus` on the recipe, as for cheese).
- Uses: embroidery sells for 20 at market (the 2 cloth in it sell for 12), and each piece on show adds 2 festival decoration points, up to 5 pieces (`festival.embroideryPoints`, `embroideryMax`); it is not used up. It needs no choice: the pieces in store when the day comes are hung up, and the festival panel and the result say how many and what they add (#570). Fame is built (#453); curtains on houses (Fun 7) are still to come.
- View: the sheepfold is a shed with a wattle pen and sheep; the embroidery workshop has red and blue cloths hanging under its windows.

**Built: milk → cheese (#452).** A **cowshed** (Know-how node *Cowshed*, Village tier; deed: two new houses) holds the *milker* job: one batch eats 2 food of fodder and gives 3 milk (2 batches a worker-day, 1 in winter). A **dairy** (node *Dairy*, Large village tier, needs the cowshed built) holds the *cheesemaker* job: 4 milk make 1 cheese (1.5 batches a day). Milk is an intermediate (never in the stock bar) and spoils at 15% a day, so it has to be made into cheese quickly; cheese spoils at 0.2% a day, so a stock made in summer is still 97% there after a winter. The sheepfold stays a placeholder for the wool chain (#450); sheep milk can reuse the same recipe later. Cheese has three uses: **winter food** (when a family's food has run out they eat cheese, each wheel worth `foodValue` 2 food; 2 food of fodder end up as 0.75 cheese, so the chain keeps food rather than making it. Only a learned product is eaten, in the order of `balance.products`, by the family with the longest hardship first, and never while there is food; the top bar forecast shows it), **St Martin's Day** (a "board of cheese" choice, 4 cheese for 35 feast points; festival choices may now cost products, and one that does is listed only once the village has learned to make that product), and the **market** (buy 8 / sell 5 coins; a neighbour can also *want* cheese, because market goods now include the products the village has learned). **Region:** a village in Székelyföld makes 25% more cheese per batch (`workshops.cheesemaker.regionBonus`, read from `state.location`, and shown on the dairy's card); any other region works at the normal rate.

**Built: fame per product (#453, `src/sim/fame.ts`).** Fame is stored per product in `GameState.fame` (`points`, `peak`, `lastMade`, a carry of units sold) and tuned in `balance.fame`. Only finished goods can be famous (`famous: true` in `balance.products`: bread, embroidery, cheese; each has a `trade`). Decision 4 stands, with these readings of it:

- **"Good batch"**: the game has no batch quality yet, so a good batch is a day on which the workshop made its full batch with nothing short (no missing input, no full store): a quarter point (`balance.fame.batchPoints`). Any day it makes something resets the decay clock.
- **Sales**: +1 point for every 5 units sold at market (the remainder is carried). Units bought at the same market earn nothing when sold on; the village's own are counted as sold first. **Prize**: +10 points for each famous product that was on the table at a festival of *great* score or better (bread on a feast table, embroidery on show, a product spent on a prepared choice such as the cheese board).
- **Decay**: at each season's start, a product not made for over a year loses 5 points, never falling below the threshold of one level under the best it reached.
- **Effects per level**: +4% on that product's market sell price; from level 2, a festival that offers families draws one more candidate of that trade and the village may welcome one more (the level the village had when the festival began, so a level won by that day's prize draws from the next one); +1 festival point per level when the product is on the table (shown as `fame` in the score parts).
- **Shown**: the Village panel's Reputation tab lists each learned product's level and progress; the chronicle writes a line when a level rises.
- **Ambition**: "a product famous across Transylvania" (level 5) is now offered.
- From code: read `fameLevel(state, id)` or `fameProgress(state, id)`, raise with `addFame(state, id, points)`.

**Changing direction is allowed, it just takes time.** A new vineyard gives poor wine for a few years. Retraining a woodcutter as a potter takes a season. The world sets the cost, not a rule.

## Culture and identity

Every villager belongs to a culture, and your village's identity comes from who lives there. You can stay a mixed village, lean into one Hungarian regional culture, or become a Romanian village. Each path has real upsides and downsides, and the best choice depends on your neighbours.

### The cultures

- **Hungarian**, with four regional variants: Mezőség, Kalotaszeg, Székely and Maros-Küküllő. Each has its own dress, dances, crafts and festival flavour.
- **Romanian**, with its own dress, crafts, church and festival calendar (for example Christmas carolling, *colindat*).
- **Mixed**, which is not a culture but a village identity. Many real villages in these regions were mixed.

### Population mix

- The village screen shows your mix as percentages, for example 62% Hungarian (Mezőség), 38% Romanian.
- The mix changes only through people's own lives: who moves in, who marries whom, and how children of mixed families grow up. Nobody is ever forced to change or leave.
- **You influence the mix by what you build and welcome:** which church you build, which festivals you host, which newcomers you invite at market days, and which villages you send helpers to.
- **Claiming an identity:** once about 60% of villagers share a culture and the village has that culture's church and a festival, you can declare that identity. Below that, you're a mixed village. (60% is a starting number to tune.)

### Trade and neighbours

Trade runs on trust, and trust runs on shared language, family ties and church. In game terms:

- **Same culture = better trade.** A Romanian village trading with Romanian neighbours, or a Székely village with Székely ones, gets better prices and more families wanting to move in.
- **Different culture = normal trade, not blocked.** Prices are a bit worse and deals take longer. Friendship built through helping each other closes the gap over time.
- **Selling is not free money.** Each unit you sell a neighbour in one market day lowers what they pay for the next (1% a unit, `sellDropPerUnit`), and a full barn weakens your hand: once a good fills more than 70% of the storage cap (`glutStart`) the sell price falls, reaching 40% less at a completely full store (`glutDrop`). Buying is not affected. Sell before the stores are bursting, or build storage.
- **Two market days a season**, on days 7 and 13 (`market.daysOfSeason`; it was one, on day 8), clear of every festival. Each neighbour trades at most 20 of a good a market (`limitPerGood`, 40 before), so a season's trade is worth the same as before: the second market brings another visit and new prices, not more coins.
- **Mixed villages are go-betweens.** They get fair prices with everyone, can host bilingual market days, and can broker deals between villages that don't trade well with each other.

Neighbours are generated for each new map, weighted by region. Most of a Székelyföld map will be Hungarian, while Mezőség and Maros-Küküllő maps roll a real mix. So the smart choice changes from map to map: surrounded by Romanian villages, leaning Romanian pays off; surrounded by Hungarian ones, the opposite. You only learn who your neighbours are by finding them (see Exploring and fog of war), so the mix is something you discover, not something you are told at the start.

- **You can only trade with a village you have discovered.** Before that it does not exist for you.
- **Distance is a real cost.** A neighbour is at least about 25 units away, so a trade trip is a real journey of villagers walking there and back, not a menu click. This is the "a trip to a far stone takes real time" idea (see Time) applied to trade, and it makes where you explore, and which neighbours you bother with, a real choice.

### Upsides and downsides

| Path | Upsides | Downsides |
| --- | --- | --- |
| Mixed village | Fair trade with everyone; go-between deals; both festival calendars; widest choice of newcomers | No big trade bonus with anyone; no culture-specific crafts at full strength |
| Hungarian regional (e.g. Kalotaszeg) | Strong trade with matching villages; that region's signature craft and dress at full strength; fame grows faster in that craft | Weaker trade with Romanian and other-region villages; fewer newcomers from them |
| Romanian | Strong trade with Romanian villages; Romanian crafts, church and festivals at full strength | Weaker trade with Hungarian villages; fewer newcomers from them |

### Design guardrails

This is a real place with a painful history between these communities, so the system stays warm:

- No expulsion, forced conversion or ethnic conflict events. Change only comes from welcoming people and from family life.
- No culture is "better". Every path has the same depth of buildings, crafts and festivals.
- Romanian culture gets the same care and research as Hungarian, ideally with Romanian folklore sources or advisors checking it.
- Mixed villages are a strong, attractive choice, not a halfway state.

## Neighbouring villages

*Planned, not built yet (see the prototype roadmap).* Each map has 3–6 computer-run neighbouring villages, scattered over the big map. They are real places in the world that you find and can visit, not entries in a menu. You can trade, help, compete or mostly ignore them. There is never war.

**How neighbours are made**

- Generated for each new map from your region: a culture mix (weighted by region), a specialty and a personality.
- Examples: a proud wine village on the Küküllő slopes; a busy grain village on the plain; a Székely timber village up the valley that always has spare wood.
- **Placement:** at least about 25 units from the player village, so reaching one takes a real trip. A reachability check keeps each one findable and walkable: a village is never placed behind the lake or in dense forest that villagers cannot cross, and placement is retried until the check passes.
- **Hidden until found.** Neighbours are abstract until discovered: just a culture, specialty, personality and a position, with no scene and no map marker. You do not know how many there are or what they are like (see Exploring and fog of war). A scout or any villager reaching one discovers it at once.
- **A small real scene once found.** A discovered village gets a small scene in its culture's style, built from the same procedural parts as yours: a handful of houses and a church. The player can walk villagers there and look around. It does not need to be a full simulated village; it is there to make the neighbour feel like a place.
- Neighbours grow, have good and bad years, and remember how you treated them.

**Ways to deal with them**

- **Trade:** swap goods directly, once you have discovered the village. Prices depend on culture, friendship and what each side has too much of, and the trip there has a cost in time because of the distance.
- **Market days (*vásár*):** regular regional fairs where every village sells. Prices rise and fall with who brings what.
- **Help each other:** build a shared bridge or road, or send helpers to a neighbour's big build. Friendship grows and trade improves.
- **Friendly competitions** at regional festivals: best wine, best bread, best embroidery, best dance group. Winning brings fame, visitors and new families.

**Competition setting** (chosen at the start, changeable any time)

| Setting | What happens |
| --- | --- |
| Off | Neighbours only trade and help. Pure chill. |
| Friendly | Competitions happen; losing costs nothing. |
| Ambitious | Neighbours compete for market rights, famous craftspeople and new families. The strongest village can become a market town (*mezőváros*) and host the regional fair. |

## Festivals and ambitions

Festivals are the main gentle goal: each one asks for things, and a well-prepared village throws a bigger, happier celebration that draws new families. There are no forced win conditions; players pick ambitions if they want them.

### Festival calendar (first pass, with decisions)

| Season | Festival | What it asks for |
| --- | --- | --- |
| Winter | Christmas carolling (Hungarian *kántálás*, Romanian *colindat*) | Food for visitors, a choir, a warm spinning house |
| Winter | Luca's chair (built bit by bit from 13 December) | A carpenter and a different wood each day |
| Late winter | Carnival before Lent (*farsang*) | Masks, music, a big feast |
| Spring | Easter (two dates in a mixed village: Western and Orthodox) | Decorated eggs, a well, a clean main street (built, see below) |
| Early summer | Midsummer bonfires (Hungarian *Szent Iván*, Romanian *Sânziene*) | Firewood, flowers, an open green |
| Summer | End of harvest | Grain fields, a harvest wreath, a dance |
| Autumn | Grape harvest (*szüret*) | Vineyards, a press house, a parade |
| Autumn | St Martin's Day (11 November) | Geese and a long table |

Each culture brings its own festival flavour. Mixed villages can host both versions, so they get the busiest calendar. The exact list needs checking against folklore sources for each region (see Open questions).

#### Decisions (Fun 4, issue #439)

These settle the shape of the calendar before it is built. The owner can overrule any of them; change this section if so.

1. **At least one festival per season; the Fun 4 set is five.** Winter: Christmas carolling. Spring: Easter. Summer: Midsummer bonfires (early summer) and the harvest festival (end of summer, as today). Autumn: St Martin's Day. Luca's chair, *farsang* and the grape harvest (*szüret*) stay in the table above as later additions: they are not part of Fun 4, so no season gets a third festival yet and each gap stays about 15 days. A second festival in a season is allowed only where it is a different kind of festival (summer's two are).
2. **Homesteads get small festivals.** `festival.minFamilies` (2) keeps applying to the harvest festival only, as today. Every other festival opens at 1 family (a `minFamilies` field per festival in `festivals.json`). With fewer than 2 families the festival is "small": its score tier is capped at *good*, so it pays Renown and mood but no newcomers. This gives a one-family homestead a payoff every season ("chill first") without making the harvest festival's newcomer role trivial.
3. **Newcomers.** The harvest festival keeps its role unchanged (one family at 100+, two at 180+). Midsummer and St Martin's Day can bring one family at tier *legendary* only (visitors who stay). Christmas carolling and Easter bring none: they pay Renown, mood and sometimes a product or fame boost. A small festival (decision 2) never brings newcomers. No two families ever share a surname: a surname stays taken after its family leaves or while it waits for an answer, and when none is left to draw, nobody asks to come (the event option that would bring a family is greyed out).
4. **Folklore check.** Until a reviewer is found, the project owner is the reviewer. Every festival in `festivals.json` carries a `checked` flag, false at first, and cites its source in a comment field. Names, dates and customs ship as "unchecked" and are tracked in one GitHub issue per culture (Hungarian, Romanian) asking for community, museum or folklore-source review. Nothing culture-specific is final until its flag is true. This answers the "Checking" open question for Fun 4 only; the wider question for all regions stays open.

#### Festival framework (Fun 4, issue #440)

The calendar is data in `src/sim/festivals.json`: each festival has an id, season and day of season, `minFamilies`, optional `cultures`, requirements (green, musician, feast), score weights, optional score tiers and Renown, newcomers by tier, names per culture and a `checked` flag. Leaving a number out falls back to `balance.festival`, so the harvest festival keeps its old scoring and newcomer thresholds exactly. `festival.ts` takes a festival id (default `harvest`); the state keeps `festival.history` (every held or missed festival) and `festival.next`. The clock pauses on a festival day, like market day. A village with fewer than 2 families holds a small festival: no newcomers, tier capped at good (decision 2 above).

#### Preparation choices and score tiers (Fun 4, issue #441)

Each festival in `festivals.json` can list 2–3 `choices`: an id, a short label with the price ("A longer table and garlands: 80 wood"), the score `part` it raises (feast, music, houses or decor) and its `points`, and a `cost` in resources (coins count). The harvest festival has three: extra baking (food), travelling musicians (coins) and a longer table (wood). `prepareFestival` spends the cost at once and is refused with a reason if it is unaffordable, already made, unknown, for a festival that is not the next one, or on the festival's day; `unprepareFestival` refunds it in full until the day. A festival that is cancelled (a missing requirement) refunds everything that was prepared, and so does one the village can no longer hold, at once, with a news line; a held one keeps what was spent. A refund is what was paid: the save keeps each choice's price, and a choice that has since left the data is paid back on the festival's day. Worker-days as a cost are not built: the data has no such field yet (decision for later: they need a task system for decorating).

Tiers keep the old thresholds and get names: **poor** (below `poorBelow`, pays nothing), **good** (Renown ×1), **great** (×2, the harvest festival's first family) and **legendary** (×3, its second family). A poor festival costs nothing beyond what was spent. Per-tier rewards are Renown, `newcomers` and `mood`: a list of days all families feel "enjoyed the festival" by tier (harvest: 10 days at great, 20 at legendary). The result card names the tier and shows decorations in the breakdown.

**What a joy lifts (decided, #41).** "Enjoyed the festival" lifts only the worry of still settling in: a child's refused wish, no work in the family's trade and a crowded house keep the family worried. The warm evenings at the fonó lift settling in and a refused wish.

#### Gathering in the view (Fun 4, issue #447)

On the day a festival is held (it is in `festival.history` with `held`), everyone whose job is not a player move order walks to the village green after work, the same pattern as the fonó (arrive by 19:15, stay until about 22:00, walk home), and stands in a ring round it. The festival wins over the fonó on the same evening. The young singles and the musicians dance (arms up, a bounce) while the gathering lasts; the rest stand and watch. The green is dressed per festival (`festivalLookFor` in `view/effects.ts`): sheaves for the harvest, a bonfire for Midsummer, nothing for carolling (nobody gathers there), a long table for St Martin's, eggs for Easter, bunting for any festival added with data only. Nobody gathers when the festival failed for lack of a green, musician or feast.

#### Midsummer bonfires (Fun 4, issue #445)

The first festival added to the new calendar after the harvest festival: *Szent Iván* (Hungarian) and *Sânziene* (Romanian), early summer (day 3 of the season). `minFamilies` is 1, so a homestead holds it as a small festival (decision 2: its tier is capped at great and it brings nobody, even though its own `minFamilies` is 1). **Asks for** a village green, **firewood** (`balance.festival.firewood`, 60 wood in the stores; the bonfire burns it on the day) and **flowers** (a child to pick them in the meadow, or a finished field). It has no feast (`"feast": false`), so it leaves the food set aside for the harvest festival alone. **Score:** the musicians and the families at home, plus three choices: a bigger bonfire (80 wood), flower wreaths (10 food) and a dance band (15 coins). Tiers are lower than the harvest festival's (30 / 70 / 110): good pays Renown and 5 days of joy, great and legendary more, and only *legendary* can bring one family (decision 3). Wood spent on the festival's own bigger bonfire counts as its firewood and is not burnt twice; the stores pay only what is short. **In the view:** the green's bonfire has three flickering flames and rising sparks, low in the day and full after dark (`animateFestivalDecor`); the villagers gather and the young dance as at any festival. A dedicated tune (`FESTIVAL_MUSIC.midsummer`, a fast major-mode dance) replaces the summer tune while it is held. Not built: young people jumping over the fire as their own animation (the dancers bounce for now). The names, date and customs stay unchecked (`checked: false`, with a `source` note) until a Hungarian and a Romanian reviewer have looked at them.

#### Festival panel and result card (Fun 4, issue #442)

The panel shows a **calendar strip** of the next three festivals with days left (the next one marked), then the next festival's **readiness** (each requirement ticked or crossed), its **preparation choices**, and the **expected score by part** with the tier it reaches and how many points the next tier needs ("a poor festival, 12 more for good"). A small village's tier is capped at great, so the next-tier hint stops there. The **result card** is titled by the festival and shows the breakdown, what it paid (Renown, days of joy, families asking to join) or "nothing earned, nothing lost" for a poor one; `festival.result` carries `id`, `name` (as the festival was called when held), `renown` and `joyDays` for it. A festival held (or missed) while the last card is unread does not replace it: it waits in `festival.later` and is shown next; the newcomer offer is shown on the card of the festival that brought it. **Festival goal:** `festivalSoon` in `goals.json` is offered only in the last 5 days before a festival the village can hold, asks for a *good* score at that festival (`Goal.festival` names it) and may be offered again for the next one. It is not offered while another festival goal is active.

#### St Martin's Day (Fun 4, issue #446)

Autumn, day 11 (the harvest festival is day 1). It opens at one family (a small festival, so its tier is capped at *great* and it brings no newcomers there). It needs a **village green** and a **feast** set aside; it needs no musician. The score is the feast (1 point per food set aside) and the **households at the table** (2 × `pointsPerHouse` for each lived-in house), plus three preparation choices: *roast geese from the market* (15 coins, +40 feast), *fresh bread for every household* (25 food, +25 houses) and *a longer table and benches* (30 wood, +30 decor). There is no goose node yet, so geese are bought with coins; *new wine* and *bread* belong to Fun 5 and are not scored yet. It offers two families at the *legendary* tier only, of whom the player welcomes one (decision 3); good, great and legendary give 3, 8 and 15 days of joy. Names: *Márton-nap* (Hungarian), *Sfântul Martin* (Romanian), *Martinstag* (Saxon); unchecked (`checked: false`, source in the data).

On the day the green gets a **long table** (`festivalLookFor('stMartin')` is `table`) whose length grows with the number of families (about 0.7 per family, from a small table to 8 units), with a bench on each side, plates and two roast geese; the village gathers round it as for any festival. The festival has its own **music**: livelier round dances (`FESTIVAL_MUSIC.stMartin` in `audio/folkTunes.ts`, 116 beats per minute) replace the autumn tunes on the day (`AudioEngine.setFestival`). The scripted pacing player feasts only for the harvest festival, because a feast at every festival eats the winter food.

#### Christmas carolling (Fun 4, issue #443)

The winter festival (`carolling`, day 10 of winter; *kántálás* for a Hungarian village, *colindat* for a Romanian one, any mixed village holds both). It asks for **food set aside**, **at least two young singers** (unmarried young people old enough for the fonó, and any musicians) and a **warm spinning house** (a finished one that was heated). Its score has four parts: singers (15 each), food, warmth (30 for a warm fonó, 10 more if the winter's fonó evenings were well attended) and houses visited (every occupied house, 5 each). Choices: cakes for the carollers (food), a fiddler to lead the singing (coins), lanterns and candles (wood). Tiers are lower than the harvest festival's (poor below 40, good 40, great 90, legendary 140) and it brings no newcomers: Renown (5 per tier) and 5/10/15 days of joy. Any village of one family can hold it (small festival: tier capped at good).

In the view nobody gathers at the green: the singers meet at the fonó, then walk from house to house in the evening (`carolRoute` in `positions.ts`) with a lantern each, and walk home. Who sings is settled when the festival is held, and the lanterns burn bigger when the village bought lanterns and candles. The chronicle tells one line per culture among the singers (`carolStories.json`), so a mixed village records both the *kántálás* and the *colindat*. `audio/music.ts` has the carol (`composeCarol`), played when the festival is held. Names and customs are marked `checked: false` with a `source` note until a folklore reviewer confirms them.

#### Easter (Fun 4, issue #444)

Two festivals in spring, both **held at one family** (a small festival below two: tier capped at good, no newcomers; Easter brings none at any size, it pays Renown, days of joy and no families). **Easter** (`easter`, spring day 6) is held by a village with a Hungarian or Saxon family (the Western date). **Orthodox Easter** (`orthodoxEaster`, spring day 12, *Paștele*) is held by a village with a Romanian family. A mixed village holds both, a week apart: the busiest calendar and twice the Renown. A Roma-only village holds neither yet (their festivals wait for the culture work).

Each asks for a **village green, a well, a street and food set aside** (the decorated eggs are the feast). Choices: decorated eggs (20 food), musicians (15 coins), garlands and an egg tree (50 wood). The green is dressed with eggs and the day has its own bell-like jingle (`composeFestivalJingle`, a bright climb; the Orthodox date in a mixolydian mode).

**Decisions.** (1) The **well** is a new building (`well`, 50 wood and 40 stone, beside a street, free to build: no Know-how node yet, the placeholder *Well* node stays a later item). It reuses the sweep-well mesh of the house options. (2) A **clean main street** is met when the beauty score's tidy streets are met: at least `beauty.cleanStreet` finished houses (every house, in a smaller village) stand within `beauty.pathReach` of a street (there is no litter in the game, so no debris check). (3) A homestead (fewer families than the harvest festival asks for) **with no green** lets a small festival pass without a notice, result card or pause, so a new player's first week is not interrupted by "no Easter this year"; with two families it is missed loudly as the harvest festival is. (4) Names, dates and customs are unchecked (`checked: false`, `source` in the data) until a folklore reviewer is found.

### Ambitions (all optional)

Built in Fun 2: *Reach 100 villagers*, *Five generations* (simplified to one family line) and *Never trade* (three years). Built later: famous product, and the beauty ambition (first planned as *prettiest village*). Waiting for its system: market town. Not yet in the data: the dance competition and the go-between ambition. See "Ambitions in the sim (Fun 2)".

- Become a market town and host the regional fair
- Make the region's most famous wine, cheese or embroidery
- Never trade with anyone, fully self-sufficient
- Reach 100 villagers
- Win the regional dance competition
- Build the prettiest village (judged at festivals)
- Five generations on the same family plot
- Become the region's best go-between as a mixed village

### Example players on the same kind of map

- **Anna** turns competition off, does a bit of everything, and decorates houses for hours. Her Kalotaszeg village is small, beautiful and self-sufficient.
- **Bence** goes all in on wine in Maros-Küküllő and trades for everything else. He's rich but watches the market.
- **Csilla** plays on Ambitious in Mezőség. Her neighbours are mostly Romanian, so she welcomes Romanian families, builds an Orthodox church and becomes a market town on good trade.
- **Dávid** stays mixed on purpose and becomes the go-between every other village depends on.

## Events (card UI, Fun 6)

A seasonal event shows as a card (`EventCard.tsx`): an icon, a title, a short text and two buttons, each with its cost; an option the village cannot pay for is disabled with the reason. Decision: short text cards are acceptable, kept to a line or two, with the icon carrying the mood. The clock pauses when an event arrives (like a season summary) and resumes when the player answers. Every answer is written to the chronicle, and a soft three-bell cue plays when the card opens. The engine (rolling, conditions, effects) is #456; the card reads `state.events.pending` and answers with the `answerEvent` command.

### The event cards (#458)

`events.json` holds 35. The first twelve: the *kaláka* barn-raising, mushroom season, a bigger wedding feast, a wandering craftsman, a lost goose, a pedlar with seed, wolves near the sheepfold (winter), the spring flood, a travelling Roma band, a sick child, a storm that fells trees and a rare golden week. Every one has a free option, none can make a family leave, and none is tied to one culture (the band and the *kaláka* are shared customs offered to any village). The golden week keeps two good options so the engine's two-option rule holds. Extra effect kinds: `upgrade` (one level of better seed, the same level the market sells, capped), `riskSheep` (a seeded chance to lose one sheep) and `festivalMusic` (music points for the next festival only; they lapse after its day). Extra conditions: `festivalAhead`, `upgradeOpen` and `people` (child or elder), so a card never takes coins for nothing or talks of a child who is not there.

The other 23 came with the four-minute days, so that two or three cards a season do not repeat: storks, a late frost, berry bushes, a drover's lamb, a dry spell, a swarm of bees, a neighbour's hay, a traveller's tale (word of a hidden place), a timber merchant, a tinker (better tools), plums, wild geese, a neighbour's poor harvest, tales by the fire, a cart in the snow, ice for sliding, sledging snow, fish, a lost purse, an old oak, travellers at dusk, a footrace and a stray dog. They follow the same rules, name no culture, and most need nothing but the season. One more condition: `unheardPlace` (there is still a hidden place to hear of).

Simplifications to revisit: the pedlar's seed is a permanent seed level at a discount, not a one-season bonus; the storm does not block a path (the cost is the lent workers' time); a sick child's worry is a chronicle line, not a mood penalty.

## Events (Fun 6, issue #455)

Small, gentle events give each season a surprise and a choice. These are the decisions the event system (#456), the first set of events (#457) and the event card UI (#458) build on.

**Text cards are allowed.** The "no written dialogue" pillar means villagers do not talk in speech bubbles and there are no dialogue trees or quest text. It does not ban a short card, which the game already uses for settlers, coming of age and festival preparation. Rules for a card:

- A title, one or two short sentences of plain English (about 40 words at most), and exactly two options. Each option is a button with its cost or gain shown in icons and numbers next to a short label (for example "Buy the seed, 20 coins").
- **Every option says what it will do before it is chosen** (built, `src/ui/optionOutcomes.ts`): goods, Renown, happy days, villagers away, skill, sheep and so on, read from the option's effects for the village as it is now. A gamble shows both ways it can go, with their chances. Happy days do not add up, so a village that is already happy is told only how many more days it gets, or "Already happy for N days". An option that changes nothing says "Nothing changes".
- No dialogue, no named speakers, no long lore. A village person may be named only by a name the game already gave them.
- Every event and every choice also writes one line to the chronicle, which is the lasting record. The card is a moment; the chronicle is the story.
- **The News menu (as built)** shows the log in two views. *All news* goes day by day; *Chronicle* keeps the moments worth remembering, year by year, and leaves out daily work, Renown and lessons learned. Every log line has a `kind`, set where it is logged (`addLog` in `state.ts`), which gives its icon and how strongly it shows. Lines of one day that share a `topic` (an event, a festival, a new tier) are told as one row, and so are work notes that say the same of several people (`who`), which is why those are worded in the past tense. Lines in older saves get a kind from their wording as the save loads (`oldNews.ts`).
- Each card has an icon or a picture from the 3D view (a pedlar, a wolf, a flooded stream), never a text-only box.
- Option effects are data in `events.json` (resources, mood, Renown, a villager order, a goal, a newcomer, a node discount, a chronicle line). Words on the card come from the same file, so they can be reviewed without reading code.

**Frequency: two or three events a season** (changed after a playtest; it was at most one, when a season lasted over three hours).

- Events fall on seeded days (through `rng.ts`, so a seed gives the same year every time), one in each window of `events.windows` in `balance.json`: days 3 to 5, days 9 to 11 and, every other season or so, days 14 to 15. The windows lie between the season's start and its two market days (7 and 13), so that there is something new every 15 to 20 minutes at the longest, and cards do not pile up beside a market.
- Not on a festival day or a market day, not before day 4 of the game (`events.firstDay`), and at least three days after the last card (`events.minGapDays`). If the day is blocked, the card moves to the next free day, or is dropped when the season ends first.
- An event is chosen by weighted roll among those whose conditions hold (season, tier, buildings, resources, cultures present). None comes back for about two years (`cooldownDays` of each event). A village with one family and no buildings must still have enough cards for every season; a test plays five years to check it.
- Why not more: a card stops the clock. With 15-day seasons a weekly or daily card turns surprises into interruptions and fights the chill pillar.

**Pause: yes.**

- The store pauses while an event card is open, like the season summary: `elapse` stops, and `resume()` carries the game on when the player answers; a game the player had paused and then skipped to the card stays paused. Nothing is lost by taking time to read.
- Answering is a `Command` (`answerEvent`). An option the village cannot pay is refused with a readable reason and the card stays open. Both options of a card must always be answerable in some way (one is always free or cheap), so the player is never stuck.
- A pending event is saved with the game and restored on load.
- Good-news events with no choice (such as good weather) show a one-button card ("Lovely") and are rare.

**Safety and tone.**

- Cozy mode: no event can make a family leave, take a building, or cost a life. Losses are small (some reed, a sheep, a few days of work) and never a game over.
- No event can leave the village worse off than one that is skipped, in the long run: the worse choice costs a little, the better choice costs time or coins.

**Who checks culturally specific events.**

- Every event follows the Design guardrails above: no conflict, no culture presented as better, every culture treated with the same care.
- Each event in `events.json` has a `culture` field (`null` for a general event) and a `reviewed` field. An event that names a culture (for example a *kaláka* barn raising, a Roma band at a festival, an Orthodox or Reformed custom) ships with `reviewed: false`, and a unit test lists the unreviewed ones so they are visible.
- The project owner (Levente) is the reviewer of record for now, using museum and folklore sources, and records the source in a `source` field. Until a person from the community has looked at an event, it is marked in the file and is the first thing to revisit before a public release.
- Events that touch more than one culture (the Roma band, a neighbouring village) must be written so the group is a guest and a partner, never a stereotype, and are first in line for an outside reader.
- Culture-specific events only roll when that culture is present in the village (or its neighbours).

## Goals, Renown and ambitions

Short-term goals (3 at a time, `balance.goals.count`) give the player something to do next. **Renown** is the reward for them and is spent in the Know-how tree. These rules decide how it can be earned, so it cannot be farmed.

### Where Renown comes from

- **Built:** completing a goal, achieving an ambition, holding a festival (scaled by its score). Each pays once per goal, ambition or festival.
- **Planned, not built:** reaching a village tier and first-time deeds (first market day held, first newcomer family welcomed, and so on), once tiers exist.
- **No: market sales and trade volume.** Renown for sales would turn the market into a grinding loop (buy cheap, sell dear, repeat) and fight the chill feel. Trade can still *lead to* Renown through goals ("Hold a market day with 3 families") and first-time deeds, which pay once.
- **Festival rule:** a held festival pays `renown.festival` × its score tier: 0 (poor) below `festival.poorBelow`, 1 good, 2 great at `oneFamily`, 3 legendary at `twoFamilies`. A cancelled festival pays nothing.
- Renown is never lost and never decays. All amounts live in `balance.json` (`renown.*`).

### Declining and rerolling goals

- Goals have no deadline that hurts: a goal with an `until` lapses with no penalty (at season end or when winter begins) and is replaced; one without never lapses.
- **Planned, not built: the player may swap one goal per season, free.** The new goal is drawn from the same pool (season and tier rules still apply) and pays the same kind of reward, so swapping gains nothing and costs nothing. It only removes a goal the player does not want. It cannot be used to cycle through goals looking for an easy one: the swap is used up for that season, and the replacement is never a goal the player just dismissed.
- Rejected alternative: a Renown cost to reroll. It punishes players for a goal that does not suit their village, which is against "chill first".

### How goals work in the sim

- `src/sim/goals.json` holds the templates (id, kind, text, Renown reward, seasons offered, optional `until`); `goals.ts` picks, checks and expires them. `GameState.goals` is `{ active, completed, notices }`. `balance.goals.count` (3) is how many are active; the draw is seeded from the game seed, the day and the goals done, so it is reproducible.
- Kinds: stockpile (target grows with population), build, people (a new family, a skilled worker), festival (score at the next harvest festival), land (plant trees, explore). A goal is only offered when it makes sense: right season, not already met, a free plot for a house, the building unlocked, a woodcutter for a woodcutter goal. No stockpile goal in winter.
- Checked once a day at the end of `advanceDay` and after every successful command. Completing pays Renown, writes a chronicle line and queues a notice (`goals.notices`) for the UI to celebrate; the replacement is drawn the next day. An unfinished goal lapses with no penalty (`until`: end of its season, or when winter begins) and is replaced. A completed goal is not offered again.
- **Conditions:** templates have no tier condition yet. A festival goal for the harvest festival needs `balance.festival.minFamilies` families. Stockpile targets are rounded to `balance.goals.roundTo`.
- A completed goal pays its `reward` Renown (2–4 in `goals.json`).
- Dev tools: `GameStore.completeGoal(id)`, and a button in the dev menu.

### Ambitions in the sim (Fun 2)

- `goals.json` holds two lists: `goals` (short-term) and `ambitions`. `GameState.goals.ambitions` is `{ pinned?, completed, traded }`. An ambition is **never drawn onto the strip**; the Village panel's Ambitions tab lists every available one with progress, and the player **pins one** (`pinAmbition` command, saved) to show it as an extra row in the goals strip.
- **Built now:** reach 100 villagers; five generations (a baby is `generation` = its latest parent's + 1, founders are 1; anyone born before that was recorded is placed from who their mother is; done when someone of generation 5 lives in the village, and the most ever seen is kept, so the readout never goes back. "On one family plot" is simplified to "in one family line", since a family can hold several houses); never trade (three years without a single trade, counted from the day the market first opened, so it is never won by a village that was never asked; the first trade sets `traded` and breaks it for good, and a broken ambition is hidden). **Waiting for their systems** (in the data, hidden until the system exists, see `SYSTEMS` in `goals.ts`): market town (after Fun 3). Built later: most famous product (Fun 5), the beauty ambition (Fun 7, see "Village beauty score").
- Achieving one pays a large Renown reward (15, or 25 for the later three, in `goals.json`), writes a chronicle line and shows a bigger celebration. Each pays once. Ambitions are checked with the goals, daily and after each command.

### How Renown is shown

- **A number on the Know-how dock button** (star Renown; moved there from the top bar in the HUD declutter pass, since Renown only matters where it is spent), with a tooltip saying it comes from festivals and finished goals and is spent in the Know-how tree. A visible number makes Renown feel like a real reward when a goal completes.
- The Know-how tree shows progress toward the next affordable node, so the player sees what the number is for. Cozy mode hides nothing here: Renown has no threat or deadline attached.

## Events

Small, gentle events give each season a surprise and a choice. They are data (`src/sim/events.json`) run by `src/sim/events.ts`. This is the engine as built in #456; the wording, frequency and text-versus-icons questions of #455 may change the content, not the engine.

- **Roll.** Each season draws its event days from the seed, one in each window of `balance.events.windows` (each with its chance), from `firstDay` on. An event waits for a day with no festival and no market, at least `minGapDays` after the last one, and never comes while another card is open.
- **Event.** Id, title, short text, seasons, weight, optional conditions (village tier, finished buildings, stock, cultures present), a cooldown, and exactly two options. An option may cost resources (refused if they are not in store) and has a list of effects.
- **Effects.** Resource change (never below zero), mood (joy days), Renown, lend workers for N days, put a goal on the strip, a family asks to settle, a chronicle line. No effect makes a family leave, in cozy mode or not; there is no conflict content.
- **Play.** The open card pauses the clock like a season summary. Every event and answer is written to the chronicle. `GameStore.triggerEvent(id)` opens any event for testing.
- **Save.** `state.events` holds the pending card, the history, the season's drawn days still to come and the workers away; older saves get an empty one on load, or have the season drawn anew.

### Photo mode (Fun 7, #464)

Press **P** to hide the whole UI and free the camera (closer in, lower to the ground); **Esc** or **P** leaves. A small panel offers a season preview, a time-of-day slider, optional depth of field (greyed out with a note while the Lighting effects graphics setting is off, since it is a post-processing pass) and **Save PNG**, which draws one frame at 2x the view's size. The previews are view-only: they change how the village is drawn, never the simulation, and are forgotten on leaving. The game keeps running behind the camera.

## Art direction

**Recommendation: a "painted wooden toy" diorama.** The village looks like a hand-carved, hand-painted wooden toy set: low-poly 3D with flat colours, no realistic textures (trees are the exception, see below). Villagers were first drawn like painted wooden peg dolls; they are now more natural figures (see The villagers). It fits the culture (carving and painted furniture are core Transylvanian crafts), it doesn't look AI-generated, and almost all of it can be built by code from rules.

**The menus (pixel art, built for the title screen).** The 3D village stays a painted toy, but the game's menus are pixel art, in the look of the location map on the New Game screen. That map sets the rules: its palette (`PALETTE` in `src/ui/mapPixels.ts`: parchment, maroon ink, sage and olive lowlands, sandy foothills, lilac and white peaks, river blue, signal red) and its technique (flat fills, one-pixel ink outlines, hand-hatched dashes, no gradients). The title screen shows a pixel landscape in that palette (`src/ui/titleScene.ts`: dithered lilac sky; mountains under one wavy snow line for the whole range, so high peaks carry deep caps and low ones and the orange crags stay bare; hatched hills with pines on the high ground and tufted oak woods below; a river with a plank bridge; and a village drawn from the game's own buildings, `src/ui/titleSprites.ts`: long houses with tiled or thatched roofs round a church, a windmill on the hill, a well, a barn, a sheepfold, a carved gate, fields, roads and a blank village sign. The mill's sails turn and the chimney smoke drifts in small pixel steps, eight a second; both hold still for a player who asks for reduced motion), the name FALU in big pixel letters drawn like the map's red circles (`src/ui/PixelTitle.tsx`), and the menus on a parchment panel with a cross-stitch band along its top (Transylvanian needlework is pixel art already). Every control is a pixel block: a one-pixel ink frame with notched corners, lit on top and shaded below, with a hard pixel drop shadow; pressed and chosen controls sink a pixel, and a chosen option fills with ink. All text is a pixel font: Pixelify Sans for letters, with digits and brackets from Silkscreen (Pixelify's 5 reads as an S) and ß and the Hungarian Ő ő Ű ű from our own corrected copies (Pixelify leans their long accents the wrong way and draws ß like a B), and the basic Latin letters from copies without Pixelify's "fi" ligature, which reads as an A, all bundled so they work offline. One art pixel is 3 CSS pixels. The in-game HUD uses the same blocks: the top bar and the dock are ink bars with the cross-stitch band, stocks are small chips, every panel, pop-up and modal is a parchment block, progress bars are framed pixel bars, and on the dark bars a chosen key fills red, since ink would vanish there. HUD icons are 9×9 pixel bitmaps (`src/ui/icons.tsx`) drawn at whole multiples of their size. The pixel tokens (`--px`, the palette, `--frame`, `--pixel`) live on `:root` in `styles.css`. Text is 16 px, with 24 and 32 px for headings; nothing smaller, because the pixel font blurs below 16.

**The pixel look (built, an experiment, off by default).** To see whether the village should follow the menus, **Settings → Pixel look** (also in the ☰ menu) draws the 3D village like the menus without changing a model. The scene renders at one buffer pixel per 3 CSS pixels (the menus' art pixel, `PIXEL_LOOK_SIZE` in `src/view/resolution.ts`; never adaptive), and the browser scales the canvas up with hard edges (`image-rendering: pixelated`). With lighting effects on, the final shader (`FinalShader` in `src/view/postFx.ts`) then, after the grade: cuts each channel to 6 steps with a gentle 4×4 ordered dither, pulls every pixel 40 % of the way to its nearest colour in the menu map's landscape palette plus four village colours the map lacks (earth, dust, bark, stone: `PIXEL_LOOK_EXTRAS`; without them a dirt path turns pink), and draws a one-pixel ink outline (the map's maroon) on the near side of every depth edge where something stands well in front of what is behind it (12 % farther; grass against the ground just behind gets none). The map's ink and signal reds are kept out of the match, or the darkest leaves turn maroon. With lighting effects off it is only the big pixels. The grass sizes its blades by the pixels really drawn, so no blade is thinner than an art pixel. Photos (photo mode) are taken at full resolution, so they keep the colours and outlines but not the big pixels. Whether this becomes the game's look is open: decide after playing with it.

**Scale of the world.** One world unit is 5 m (`METRES_PER_UNIT` in `src/view/scale.ts`; `scale.test.ts` checks the sizes below). Everything is measured against a grown man, 0.345 units (1.7 m): a road is a cart lane of 0.7 units (3.5 m, `paths.width`), house walls are about 2.75 m, trees 8 to 18 m, a sheep 0.7 m at the shoulder. The camera opens 13 units from the village, so villagers read as people, not dots; the player can still zoom out to 45. Before this, a unit was about 6.3 m, the road 7 m wide and the camera 19 units away, and villagers looked like ants. Units stay at 5 m rather than 1 m because relabelling them would change every number and save and nothing on screen. Every building is drawn so that a person can walk in: its door is about 0.38 high (`buildingScale.test.ts` checks it). Houses are drawn 1.45 times their wall sizes (`HOUSE_SCALE`), small buildings by `BUILDING_SCALE` in `buildings.ts` (their footprints in `balance.json` are the same size bigger), and the mill is a real tower (about 6 m, with sails about 5 m long) whose four sails turn (`mill.ts`, driven from `VillageView`). The long house's doors are part of the Blender file; `longHouse.test.ts` measures them there.

**The trees (built, realistic).** Trees are the second realistic element, and no longer toy-like: every forest tree, the planted saplings and the woods on the hills are generated with [EZ-Tree](https://github.com/dgreenheck/ez-tree) (MIT), a three.js tree generator, and shaped into two Carpathian species. Which stands where is decided by elevation (see Forests): oaks low, spruce high. **Spruce (Norway spruce, *Picea abies*):** a dense, dark blue-green cone, widest at the base, with drooping branches starting a little way up the trunk, so a short stretch of bare trunk shows under the cone. It is EZ-Tree's evergreen generator from the 'Pine Large' preset with its own shape laid over it (`SPRUCE` in `treeSpecies.ts`): `levels: 2` so the spokes carry side twigs, spokes starting at 20% of the trunk and drooping gently (angle 106°, a slight negative force), spoke length scaled by what is left of the trunk above them (EZ-Tree does this for evergreens), many needle cards; the twig meshes are dropped after generation (the cards hide them). **Oak (pedunculate oak, *Quercus robur*):** a short, thick trunk, a few heavy limbs spreading sideways and a dense dome crown wider than the tree is tall. It starts from 'Oak Large', keeps `levels: 3` (cutting a level makes a deciduous trunk and limbs about twice as long, so a thinner, taller tree, not a simpler one), and is thinned by fewer limbs and by fewer, bigger leaf cards; its trunk is shortened and its limbs start halfway up it and do not sag (`OAK`), and a crown-spread factor widens it on x and z only (`crownSpread`). Young trees (`small`) use a slimmer preset and fewer branches. **Lighting:** after generation `shadeCrown` (`ezTreeLibrary.ts`) points every leaf normal outward from the crown (out from the trunk axis and slightly up for spruce), so a crown has a sunny side and a shaded side, and darkens a grey vertex colour towards the inside and underside (a cheap ambient occlusion). **A tree stands on its trunk:** `fitToUnit` puts the foot of the trunk at the ground, never the tree's lowest point, and no leaf hangs below a bare stretch of trunk (`bareTrunk`: 10% of the height for spruce, 18% for oak; the few big leaf cards that still reach lower are lifted, `liftLeafCards`). Before that, a low-hanging branch or leaf set the model's base, so trunks floated above the ground and trees read as big bushes. Buildings, people, sheep and stones stay in the painted-toy style (the berry bushes are realistic too, see below), so the realistic trees stand in a toy village on purpose for now; revisit the balance when the terrain mesh lands. Trees follow the season (`recolor`, tints from `FOLIAGE` in `looks.ts`): spruce stays dark blue-green all year and is whitened by snow in winter; oaks are fresh green in spring, a deep, not lime, green in summer, a different autumn colour on every tree, and **bare branches in winter** (the leaf instances are hidden). How it is built: `ezTreeLibrary.ts` lazy-loads EZ-Tree (about 4 MB with its bark and leaf textures, so it loads after the first frame and the old cone-and-blob trees stand until it arrives) and generates three variants per species and tier from seeds taken from the game seed (`variantSeeds`), shaped by `tunedOptions`. Tiers: `small` for saplings and young trees, `medium` for mature ones (about 4,400 vertices for a spruce, 4,900 for an oak), and a `far` model (about 260 to 330 vertices) for the roughly 5,200 hill-wood trees and for wild trees more than 24 units from the camera focus. **The far model is cut down from the medium one, leaves first and branches last** (`FAR_LEAVES`, `treeGeometry.ts`): the same tree with only a short trunk stub and about one leaf card in 9 to 13, each 3.5 to 4 times bigger, so a hill wood keeps the crown outline of the trees up close and reads as forest, not sticks. Each variant and part is one `InstancedMesh`, never one tree object per tree; an invisible pick cylinder per tree, as wide as the species' crown (`pickRadius`), keeps clicking a tree (to chop it) reliable through the alpha-tested leaf cards. EZ-Tree's CC0 bark textures come from Poly Haven and TextureCan (see the README credits).

**The villagers (built, placeholder).** Not peg dolls any more, and not final art either: figures with grown-up proportions (a head about a sixth of the height), a modelled face, hands, boots and clothes with cut and folds, still built in code in flat colours (`people.ts`, shapes in `figureParts.ts`). They have elbows and knees. Someone who walks steps at a pace that follows their speed, with staves, axes and rods over the shoulder; someone who works makes the movement of the work (chopping, hoeing, reaping, picking, hammering, fishing, fiddling…), only during working hours and only once at the spot (`activity.ts`), and otherwise stands, breathes and looks about. The poses are plain data (`personPose.ts`). Whoever is sent to a tree, stone or building site holds the tool for it. Children have bigger heads and no beards; the old are grey and stoop a little. Skin tone runs in the family someone is born into: Hungarians and Saxons share a range, Romanians are fairer, Roma darker.

**The berry bushes (built, realistic).** Berry bushes are EZ-Tree bushes too: the 'Bush 1', 'Bush 2' and 'Bush 3' presets, one model per preset (`buildBushLibrary` in `ezTreeLibrary.ts`, thinned to roughly 1,000 to 2,500 vertices each, the oak leaf tint used for all three), loaded lazily through the same EZ-Tree import as the trees, so the old leafy mound (`bushModel`'s fallback) stands until the models arrive and in Node tests. Each bush node gets one of the three from the game seed and its id (`bushVariant`, through `rng.ts`), so a game always grows the same bushes. They use the oaks' season colours (`bushLeafLook` over `leafLook`): fresh green in spring, deep green in summer, autumn tints (a different one per bush) and **bare twigs in winter**. Berries are still separate small red meshes, now placed on the outer leaf corners of the crown; they show only while `bushLaden` says so, three per quarter of the bush's stock (`berryCount`, so a picked-down bush has fewer) and none when it is picked clean or out of season. Bushes are one small group per node (a few draw calls each) rather than instances, since the measured cost stayed small (numbers in the PR); an invisible pick sphere keeps clicking a bush reliable through the alpha-tested leaf cards.

**The ground (built, placeholder).** The one realistic-textured element so far: the meadow, the packed earth of paths, gardens, shore and clay pit, and the forest floor are three tiling textures, plus a flower-meadow texture and three more meadows (a dry grazed one, a dark lush one, a second wildflower one) that drift into the grass in broad patches so no single pattern covers the field (all generated with fal). The wildflower ones drift into the grass in spring and summer (`FLOWER_AMOUNT` in `groundMaterial.ts`; autumn and winter keep the plain grass) (`public/textures/`). A slow brightness and hue drift over everything hides the repeat. All are blended in the ground shader by a low-resolution weight map built from the paths, trees, lake, clay pit and plots (`src/view/groundWeights.ts`, `src/view/groundMaterial.ts`), and tinted per season from `looks.ts` (autumn tones, whitened and smoothed under winter snow). Garden soil is cut with furrow rows along each plot's own direction: a third weight map (`w3`: row angle, furrow weight) feeds a stripe layer in the shader (`FURROW_AMOUNT`; smooth under snow). The textures are generated placeholders, tinted to the season colours; expect to replace them. **Planned direction:** realistic textured terrain meshes with far more grass, built up from this step. The "no realistic textures" line above describes the buildings and people; the ground is moving away from it, and the art direction should be revisited when the terrain mesh lands.

**The meadow grass (built).** The look to aim for is a Kingdom Come: Deliverance meadow: a thick, deep green field with no bare ground showing, made of very many thin, curved blades with dark roots and lighter, yellower tips. It is built with the techniques of the procedural-grass skill (`.claude/skills/procedural-grass`): tapered blades on a quadratic curve, scattered evenly, bent by three layers of wind (the field leans, gusts roll across it as fronts, each blade flutters), shaded at the foot and lit through by a low sun. The numbers are under `grass` in `src/sim/balance.json`. *Pasture grass* covers the open land (0.08 to 0.135 units in summer; a villager is 0.345). *Hay-meadow grass* (0.13 to 0.2) grows where the land is lush and along the edges of woods and fields. A few blades are yellowed, a few are seed stalks, and wildflowers stand in patches in spring and summer. Heights follow the year: a little lower in spring, tallest in summer, dry and golden in autumn, and in winter only tufts of straw poke through the snow. Paths, plots, water, shore, clay, woods, buildings and the fog are kept clear.

*Grass parts for whoever walks through it.* Villagers and sheep press the blades aside and flat, and the grass closes behind them over a few seconds (`grass.part`), so a walker leaves a trail that fades. This is only a look: it changes nothing in the simulation and is not saved (lasting wear is the paths' business, see `wear`).

*How it is drawn.* The map is laid with 4-unit tiles that all draw the same patch of blades from one buffer, turned by quarters so no pattern shows (`src/view/grass.ts`). The shader (`grassShader.ts`) places each blade: it looks up the ground's height, the tall grass, the flowers and what stands there in two small textures (`grassLand.ts`), the paths and plots in the ground's weight maps, and the trails in a texture that follows the view (`grassBend.ts`). So the grass takes a few megabytes on any map, a new building repaints a few texels, and a new season only changes colours and sizes. *Level of detail:* blades are thinned by the size a unit has on screen at full resolution, always the same blades first, and those that stay grow wider to keep the cover. Flowers grow only on blades that are never thinned (`grass.lod.minKeep` in `balance.json`), so as many show far off as close up; far tiles also use simpler blades. Wind and the contrast between blades fade where blades get too small to show them without shimmering. **☰ → Grass** switches to Reduced (half the blades) for slower machines.

### Options considered

| Style | Looks AI-made? | Easy to build with code? | Can show folk dress clearly? | Verdict |
| --- | --- | --- | --- | --- |
| **Painted wooden toy (low-poly 3D, flat colour)** | No, it reads as handcrafted | Yes: shapes, colours and patterns from data | Yes, through silhouette, colour bands and patterns | **Recommended** |
| Flat folk-art 2D (like painted furniture) | No | Yes (vector shapes) | Very clearly | Strong second choice, good for menus and portraits |
| Pixel art | No | Partly | Too small for dress details | Crowded market; dress gets lost |
| Hand-painted 2D | Often yes, if made with AI image tools | No, needs an artist for consistency | Yes | Too costly and hard to keep consistent |

### How you tell cultures apart at a glance

Every villager is read in three layers, from far away to close up:

1. **Silhouette:** headwear and skirt shape (a beaded crown versus a kerchief, a tall felt hat versus a fur cap).
2. **Colour code:** each culture and age has a palette. In many Transylvanian Hungarian villages young women wore bright red and older women darker colours ([source](https://mek.oszk.hu/02100/02115/html/1-1948.html)).
3. **One signature detail:** a ribbon bow, embroidered boots, a feather in the hat, cord on trousers.

Age and status show through dress too, which is real and makes a great visual system: you can read who is young, married or an elder just by looking at the village.

### Signature looks (first pass, to check with museum photos)

| Culture | Women | Men | Sources |
| --- | --- | --- | --- |
| **Kalotaszeg** | Black finely pleated skirt (*muszuj*) with a coloured hem lining; girls wear a beaded crown (*párta*) and red pointed boots embroidered with flowers and birds; older women wear soft black boots | Black felt hat with an ostrich feather and a beaded posy; ornate neckerchief; grey or brown coat with red trim | [Magyar Néprajzi Lexikon](https://mek.oszk.hu/02100/02115/html/2-1812.html) |
| **Mezőség (Szék)** | Red-and-black dress: red and black skirts over several underskirts, black vest with a red ribbon bow on the shoulders, boots with a tulip pattern at the heel, black kerchief with small flowers | Blue broadcloth vest | [OSZK](https://oszk.hu/printpdf/4819) |
| **Mezőség (wider)** | Bright red skirts for young women at field work, dark for older women; embroidered sheepskin vests | Young men's shirts tied with red at the neck, older men's with black; sheepskin vests with appliqué | [Lexikon](https://mek.oszk.hu/02100/02115/html/1-1948.html), [bunda vests](https://mek.oszk.hu/02100/02115/html/1-969.html) |
| **Székely** | Striped homespun skirt with matching apron; black lace-edged cap tied under the chin, with a kerchief over it; black velvet stripes on the vest; red boots for girls and young wives | Tight white wool trousers (*harisnya*) whose cord colour showed rank; felt hat (fur cap in winter); sleeveless sheepskin vest; wide leather belt | [Lexikon](https://mek.oszk.hu/02100/02115/html/4-1597.html) |
| **Maros-Küküllő** | Needs research | Needs research | Open question |
| **Romanian (Transylvanian)** | Embroidered blouse (*ie*), apron panels front and back (*catrință*), sheepskin coat (*cojoc*), often with red embroidery and tassels in some areas | White shirt and trousers, hat (*clop*), leather sandals (*opinci*) or boots, sheepskin coat | [Romanian dress](<https://en.wikipedia.org/wiki/Clop_(hat)>), [Museum of the Romanian Peasant](https://artsandculture.google.com/story/fQWRO6DgyQfjJQ) |

These are 19th–20th century descriptions and vary by village. Treat this as a starting sheet, then check each look against museum photos before making final art.

### How it's built (mostly code, not AI images)

- **Costumes as data.** Each culture has a small file listing garments, shapes, colours by age and status, and pattern names. The game paints villagers from that file, so adding a culture means adding data, not drawing.
- **Pattern generator.** Embroidery is grid-based, which suits code perfectly. Generate symmetrical stitch motifs (rosettes, tulips, pomegranates, birds) from a small set of rules and a culture's palette, then use them on clothes, pillows and wedding chests. Kalotaszeg pillow ends with pomegranate motifs are a good first reference ([source](https://mek.oszk.hu/02100/02115/html/2-1809.html)).
- **Houses from parts.** Walls (clay or timber), roofs (thatch or shingles), porch, chimney and gate are snapped together by rules, with a style per culture, such as carved gates in Székelyföld.
- **Terrain from noise,** with presets per region (built, except the tree line; see Regions): rolling bare hills for Mezőség, forested mountains for Székelyföld, vineyard slopes for Maros-Küküllő.
- **Where AI helps:** writing the generator code, suggesting pattern variations, and speeding up research. Final art comes from the rules, so everything stays consistent and handcrafted-looking.
- **Light and atmosphere: a warm, painted golden hour.** The toy pieces sit in soft, warm light, like a painted vista. Shade is coloured (warm violet), never grey. **Depth, not flatness:** the sun is the key light and the sky's fill stays weak (hemisphere fill at most about 0.3 of the sun in the green seasons, with a dark green-brown ground bounce), so shadow sides of trees, fences and huts read clearly darker than the lit sides. The noon sun is held at about 45° (`MAX_SHADOW_ELEVATION` in `daylight.ts`) so shadows stay long. The grade is punchy (contrast about 1.13 to 1.15) and ambient occlusion reaches about 1.2 world units so things sit on the ground. Distance goes cooler and bluer, not paler (aerial perspective): the fog colour is a pale blue, the scene fog starts at 90 units (`FOG_RANGE`) and the post haze at 45 so the mid-ground stays crisp. Value layers: the forest floor and tree crowns are darker than the lighter, warmer open meadow, so woods read as masses against the clearing. Haze builds up with distance and glows towards the sun, with gentle light shafts. Highlights bloom slightly, and the frame is split-toned (amber lights, cool-violet darks) with a soft vignette. Subtle ambient occlusion grounds buildings, eaves, people and fence posts. When the sun is behind things, their edges catch a warm rim of light (people, roof edges, tree crowns, bushes), and meadow grass glows through towards the sun; each blade runs from a dark root to a bright tip. The lake ripples, mirrors the sky's colour at grazing angles (Fresnel), and has a soft, broken foam line along the shore; in winter it lies still as ice. Each season has its own grade, haze, bloom, occlusion, rim, grass and water settings in `src/view/looks.ts`. Dawn and dusk push the grade warmer and the rim brighter; night turns the grade blue and grey, switches off every sun-driven effect (rim, grass glow, shafts) and lets lit windows bloom. Code: `shadeTint.ts` (coloured shade in every lit material), `rimLight.ts` (the shared rim chunk and sun uniforms), `grass.ts` and `water.ts` (their shaders), `postLook.ts` (per-moment settings) and `postFx.ts` (ambient occlusion at half resolution → bloom → haze → tone mapping → grade, where the bloom add, haze, tone mapping and grade run as one final full-screen pass). Players on slower machines can switch the screen effects off under **☰ → Lighting effects**; the scene then renders directly, keeping the coloured shade, rim, grass and water shading, which cost little. **☰ → Resolution** sets render sharpness: Auto (the default) renders at up to 1.5x on high-density screens with effects on and lowers it step by step when the frame rate drops, Sharp renders at full screen resolution (up to 2x), Fast at standard resolution (`resolution.ts`).
- **Tech:** React Three Fiber (React for 3D in the browser) fits your current skills. Godot is the alternative if you want a desktop or Steam build later.

## Music

The music is **loosely based on the Hungarian village music of Transylvania**: a small string band, not a fantasy-game synth. The tunes are our own, not transcriptions of real folk songs, and are written out in `src/audio/folkTunes.ts` (three per season, two each for St Martin's and Midsummer). They use four lines of two bars, falling phrases, answers a fifth lower, long-short-short-long rhythms and plain chords (mostly D, A, A minor and C).

- **Spring:** a fresh walking csárdás. **Summer:** a quick csárdás. **Autumn:** a slow, dotted, wistful csárdás. **Winter:** slow songs over held chords.
- **Band:** a lead fiddle, a *kontra* viola on the chords, a bowed bass and a cimbalom.
- **Form:** a verse sings its four lines and then the last two again (1-2-3-4-3-4). The song is sung two to four times over, most often three, plainly first and then with ornaments, before the band moves to the season's next tune. When the season changes, the band finishes the verse and moves on; when a festival begins or ends it fades over to the new tune at once, since a festival lasts only a day.
- **Sound:** still made in code, with no recordings (`src/audio/instruments.ts`): bowed strings heard through a wooden body, with bow hiss, slides and small imperfections, in a small room.

## Sound effects

The effects are made of village things, not of beeps: wood, paper, iron, stone and a cimbalom string, all worked out in code (`src/audio/effects.ts`).

- **Clicks:** the hotbar is a wooden chest opening (and shutting, when a panel closes), a tab is a page turned, a button inside a panel is a small wooden peg, and everything in the main menu is a knock with a note of the cimbalom. One listener for the whole page (`src/ui/clickSounds.ts`) picks the sound, so new buttons have one without asking.
- **Work:** the axe on a trunk, the pick on stone, the builder's hammer and the smith's anvil, each heard at the moment the villager's tool comes down (`blowLands`). Nothing is heard while the game is paused.
- **Quieter work:** every other trade has a sound of its own too, even where two share a movement (`workSounds.ts`): the farmer's hoe in dry soil, the clay digger's spade in wet clay, a sickle through reeds, berries picked into a basket, a fishing line lifted dripping, a sheep's bell by the shepherd, the spinning wheel, combs in wool, needle and thread, the millstones, dough kneaded, milk in a pail and curds stirred. They are softer than the axe and the hammer and have their own few places (`MAX_QUIET`), so a village full of farmers never drowns out a woodcutter, and many of their strokes pass in silence.
- **The musician** plays the very tune the band is playing, on the same beats, with rests, so the village fiddle and the background music never clash, on ordinary days or at a festival. With the music turned off, the musician plays the season's tune (or the festival's) alone. Several musicians are heard as one, from where the nearest stands; the fiddle follows the camera and falls silent with a pause (`AudioEngine.musician`).
- **Where:** the player listens from the middle of the view (`src/audio/hearing.ts`). Work is loud when the camera is close, softer towards the edge of the view and as it zooms out, and silent off screen or from high up; it comes from the left or right as it is seen.
- **Variety:** each sound has six takes, never the same one twice running, with the pitch and loudness of every blow a little different.

## Open questions and next steps

### Open questions

- **Life pace:** decided in the pacing rebalance: people age by the season, a newborn is grown in 3 seasons (see Time). Revisit after playtests.
- **The first winter with only berries:** bushes fruit in summer and autumn, so the first spring is lean. Playtest setting for now: a picker brings in about 3 food a day, and a map's 22–35 bushes (5.5 berries each since seasons are 15 days, `nodes.bush.count`) hold roughly 1.1–1.7× what a family of three eats from summer to the end of winter, so they can just about fill the winter store with sensible play (spring needs the starting food). How much starting food does the family get, and does the first winter need hunting or a small garden to be survivable without being trivial?
- **Do quarries run out?** Loose stones are finite for good. Quarry outcrops are large (800 stone) but finite, three per map, and used-up ones vanish; if a long game runs out of stone, should new outcrops appear, or stone come only from trade?
- **Festivals and markets in a one-family start:** decided for now: both wait until the village has two families (`festival.minFamilies`, `market.minFamilies` in `balance.json`); before that there is no harvest festival (and no "no festival" notice) and no market day. Revisit if the middle game feels empty without them.
- **Era:** Decided: around 1800, no year shown. No serfdom or landlord demands: they would fight the cozy feel and the focus on building. If the middle game needs more goals later, add optional orders from a manor house or market town (for example, deliver 200 wood by autumn for coins and a favour).
- **Maros-Küküllő dress:** needs proper research, along with local Romanian dress variants in Mezőség and along the Küküllő.
- **Saxons and Roma:** Saxon towns were major markets near Maros-Küküllő, and Roma bands played the dance music for many villages. Should they appear as market towns, musician families or full cultures?
- **Churches:** built as six exteriors that add beauty (see Churches). Still open: should a church affect festivals, claiming an identity or the Large village tier?
- **Languages:** should villager names and festival words appear in Hungarian and Romanian, with an English interface?
- **Checking:** who reviews the cultural content? Ideally someone from each community, plus museum and folklore sources. For events, the owner reviews for now and each event carries a `reviewed` flag (see Events); a community reader is still wanted before release.
- **Campaign shape:** one long legacy village, short scenarios, or both?
- **Hidden-village placement:** how do we guarantee every neighbour is reachable (not behind the lake or dense forest) without making the map feel arranged? Retry placement from the seed and test reachability on many seeds.
- **Targeting scout points:** how does the player pick a point in the fog to send a scout to? Clicking the ground is the first answer; a minimap may be a later phase.
- **Walking speed against the day:** on a 100 × 75 map, a trip of 25+ units must be a real journey without eating the short day. Villager walking speed needs tuning (see Time), and trade trips may need to span days.
- **Scene size for found villages:** how much of a neighbour's scene (houses, church, people) should be drawn, and does it need to be rebuilt each visit or can it be cached?

### First prototype (small and playable)

Phase 0: the hands-on rework (Dec 2026)

- [x] Time: 4-minute days (13 until the pacing playtest), 15-day seasons (30 until Fun 1), a day you can see (morning, work, dusk, and a fast-forwarded night)
- [ ] Villager orders: click a villager, then a tree, stone, bush or building site; repeat until it runs out; idle markers
- [x] Stone as a resource and finite stone nodes on the map
- [x] Berry bushes as the early food source
- [x] The bare start: one house, father, wife and adult son
- [x] Learn-by-doing unlocks: woodcutter's hut, quarry, gatherer's hut, then the job board

Phase 1: one village that lives through a year

- [ ] One region (Kalotaszeg or Mezőség), one long house plot
- [x] Terrain from noise: random forest cover, lake, clay pit, stones, bushes, elevation and surrounding hills from each game's seed, shaped by the location's region presets (a lower tree line for Székelyföld and a higher one for Mezőség still to come)
- [ ] House builder from parts: walls, roof, porch, gate
- [ ] One peg-doll villager painted from a costume data file
- [ ] Job board with wood and food; seasons cycling (the job board now arrives with job buildings, see Phase 0)

Phase 2: make it feel like Falu

- [ ] Winter, the spinning house and soft failure
- [ ] One festival from start to finish
- [ ] Embroidery pattern generator

Phase 3: the wider world

- [ ] A second culture's costumes and houses
- [ ] Two generated neighbours, trade and market day (this grows into the exploration phases below)
- [ ] Population mix and the identity screen

Phase 4: a bigger map, fog and visitable villages (planned)

1. [ ] **A bigger map plus a spatial index.** About 100 × 75 units (up from 36 × 26), with a spatial index so queries on trees, stones, bushes and buildings stay fast.
2. [ ] **Camera-following shadows and a chunked view.** Shadows follow the camera and only nearby chunks are drawn, so the big map runs well.
3. [x] **Fog of war.** A coarse explored mask (2.5 units per cell, one 0/1 flag per cell in the save); a clear radius of about 15 units around the village (plus any lake or clay within `fog.waterClayRadius`, 30 units, of it); villagers reveal fog as they walk.
4. [ ] **Hidden villages and the scout order.** 3–6 villages per map, each with culture, specialty and personality, at least about 25 units away with a reachability check; discovered immediately when a villager or scout reaches them.
5. [ ] **Visiting villages and distance-based trade.** A small real scene (a handful of houses and a church in the culture's style) per found village, and trade only with discovered villages, with the trip's cost set by distance.

Open risks for Phase 4: hidden-village placement reachability; a UI for targeting scout points (a minimap may be a later phase); and tuning villager walking speed against the 4-minute day.

### HUD rule: show only what the player must act on

The top bar, dock and panels follow one rule (the HUD declutter pass): show what the player needs next, fold the rest away. **Top bar:** village name (click it to rename the village: a pencil icon shows it is editable; Enter saves, Esc cancels; the signs and panels follow), date, time of day, pause and play, then food and wood always, and any other resource only once the village has some or makes some. A stock shows a rate only when it would run out within a season (15 days), as "−4/day · 6 days left"; steady or growing stocks show just the amount (the full rate is in the tooltip). Idle villagers show as one button; the menu groups Sound, Picture and Game. **Dock:** Build, Jobs and Festival are the big buttons; Village, Families, News and Know-how sit apart and smaller. The Festival button shows days to the next festival when it is 20 or fewer; Know-how shows Renown. **Festival panel:** the verdict ("A good festival, 12 more for great") and the checklist lead; the score sum is folded away. **Build cards:** cost only, plus "no room yet" when that is so. Icons are drawn line icons (`src/ui/icons.tsx`), not emoji.

### Goals strip (UI)

The active goals sit in a compact strip at the left edge of the village view (bottom left, clear of the hints at the top, the dock at the bottom middle and the minimap at the bottom right; narrower and mid-height on a phone). Shut (the default), the strip shows one line: the goal closest to done, with its text, `have / need` and a thin bar, and a "+N more" button. Opened, it lists every goal with its Renown reward and days left. Clicking a goal with a place to go (a free plot for a house, an existing building of the asked kind, the green for a festival goal) slides the camera there (it jumps when the player asks for reduced motion); a house goal with no free plot, or a building goal with none built yet, opens the Build menu on that building's tab; the open or shut choice is kept in the browser. A finished goal reuses the unlock celebration toast with the Renown earned. Toasts show one at a time for 7 seconds each; what arrives meanwhile waits, gathered into one, and ambitions keep their own gold one. In cozy mode the strip never shows a "days left" countdown; otherwise a goal with a deadline shows it.


## Churches (as built)

Six churches, one per denomination, in the build menu's own **Churches** tab: Roman Catholic, Reformed, Unitarian, Lutheran, Orthodox and Greek Catholic. Any village may build any of them, and as many as it likes; none is tied to a culture. They go on any open ground. One Know-how node (*Churches*, Hearth & festivals, Large village, 5 new houses, 8 Renown) opens all six. Each different finished church adds `churchPoints` to the beauty score; a second one of the same denomination adds nothing. Only the outside is drawn: nobody goes in. They do not yet count for tiers, identity or festivals (see Open questions).

| Church | Built of | What it looks like | Drawn after |
| --- | --- | --- | --- |
| Reformed | Stone | White tower with cut-stone corners, a hanging dark timber gallery, four corner turrets, a shingled needle spire and a rooster | Photos of Magyargyerőmonostor (Mănăstireni), Kalotaszeg |
| Lutheran | Stone, the dearest | Saxon fortified church: plank defence storeys, red tiles, a tiled ring wall with a gate | Photos of Deutschweisskirch (Viscri) |
| Greek Catholic | Wood | Silver-grey log church, porch, broad boarded tower with an open belfry, flared two-step spire | Photos of Iara and Târlișua |
| Orthodox | Wood | Brown log church, porch, slender needle spire with four small turrets | The Târlișua photo; the turrets are unchecked |
| Roman Catholic | Stone | Cream baroque church, white pilasters, red tiles, copper onion dome, clock and cross | Unchecked: general knowledge |
| Unitarian | Stone | Plain white church, shingled bell-shaped helmet, a gilt ball and no cross | Unchecked: general knowledge |

The specs are in `balance.json` (`church: "stone"` or `"wood"`), the models in `src/view/churches.ts`. A church goes up in stages: footing, walls, rafters, the tower in scaffolding, then plaster and spire.

## Village beauty score (Fun 7, #463)

One number for how lovely the village is (`src/sim/beauty.ts`, weights in `balance.json` `beauty`). **Parts built now:** trees by the houses (young or mature trees within `treeRadius` of a finished house, at most `treesPerHouseMax` per house, `treePoints` each; a tree counts for one house only, dealt out so that as many as possible count), tidy streets (`pathPoints` for each finished house within `pathReach` of a street) and content families (`contentPoints` for each housed family whose mood is content). Each different finished church adds `churchPoints`. **Parts waiting for their systems:** decorations (#461), house upgrades (#462) and the families' own decorations (#460) add parts to `beautyScore` when they land. The Village panel's Reputation tab lists each part with what raises it.

**Uses.** Easter's "clean street" needs `cleanStreet` tidy houses, or every house of a village with fewer (at least one). A festival offer gains one more family, and one more pick, at beauty `newcomerFrom` or more (like a famous product). The beauty ambition (`prettiestVillage`, "a marvel of beauty") is met at beauty 150 (`goals.json`); it is judged by the score, not yet against other villages at a regional festival, so its text claims no win over the region.

**Village decorations (built, #462).** Six small things the player places to make the village theirs: wayside cross, bench, flower bed, fence, notice board and maypole (the well, a Hearth node, is the seventh and still counts for the Easter festival; it is a street-side building that levels its ground and is not removable with the decoration rule). Each is a building kind with `decoration: true` in `balance.json` and its own Know-how node on the Pride & building branch, with a small deed (a village green built). They go anywhere on open ground (`rule: "open"`, free placement with `snapPose`/`placementProblem`), do not level the ground (on a slope a decoration stands at the highest ground under it, on a stone footing), and have no jobs. Once built, the Remove tool takes one back (`removeDecoration`) and returns the same share of the cost as a called-off site (all of it today) (`placement.cancelRefund`). Removing one also takes it out of the count of things built that Know-how deeds read (a node already taken stays taken). They sit under the Village tab of the build menu. They give no gameplay bonus yet; later festivals may ask for them.
