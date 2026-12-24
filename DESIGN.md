---
name: Falu
description: A village in the Transylvanian hills, 1800. Menus and HUD drawn as pixel art in the location map's own palette.
colors:
  parchment: "#f0e3b8"
  parchment-shadow: "#e0cf9c"
  ink: "#4a1210"
  red: "#d62a1e"
  red-highlight: "#ff8a6a"
  mountain-shadow: "#6e1d16"
  snow: "#f6f4f0"
  snow-shade: "#b8bfe6"
  river: "#4f78c8"
  forest: "#3f7d44"
  forest-light: "#64a35c"
  forest-shade: "#2c5a34"
  foothill: "#efc073"
  upland: "#ebcf7e"
  meadow: "#c2c680"
  plain: "#afc68f"
  plain-tick: "#93b483"
  lowland: "#8db38b"
  lowland-tick: "#7ba57c"
  mountain: "#f3a66c"
  peak-light: "#e2784a"
typography:
  display:
    fontFamily: "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0"
  headline:
    fontFamily: "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.1
  title:
    fontFamily: "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.35
  label:
    fontFamily: "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.2
rounded:
  none: "0"
spacing:
  px: "3px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  panel: "22px"
components:
  button:
    backgroundColor: "{colors.parchment}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "10px 16px"
  button-hover:
    backgroundColor: "{colors.snow}"
  button-chosen:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.parchment}"
  button-disabled:
    backgroundColor: "{colors.parchment-shadow}"
  button-primary:
    backgroundColor: "{colors.red}"
    textColor: "{colors.snow}"
    typography: "{typography.headline}"
    rounded: "{rounded.none}"
    padding: "14px 16px"
  panel:
    backgroundColor: "{colors.parchment}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 22px 22px"
  map-label:
    backgroundColor: "{colors.parchment}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    padding: "4px 7px"
  text-field:
    backgroundColor: "{colors.snow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "8px 10px"
  switch-on:
    backgroundColor: "{colors.forest}"
    width: "48px"
    height: "24px"
---

# Design System: Falu

## Overview

**Creative North Star: "The Hand-Drawn Map, Made of Pixels"**

The title screen and its menus are drawn with the same tools as the location map on the New village screen. The map is pixel art in a small, warm palette: parchment, dark red-brown ink, red circles, sage and yellow hills, lilac mountains, a blue river. The menus use only that palette and only that technique. A button is a little block of parchment drawn in pixels, not a soft web button. Text is pixel lettering, not a serif book face.

Everything sits on a grid of art pixels. One art pixel is 3 screen pixels. Frames, light edges, shadows and the "press" movement are all whole art pixels. Nothing is blurred, rounded or faded with a gradient. Where the sky needs to fade, it fades with a dither pattern, the way old pixel games did it.

This style was chosen to replace soft cream-gradient menus with serif type. It covers the title screen, New village and Settings, and the in-game HUD: the top bar and the dock (ink bars with the stitch band), the panels, pop-ups, modals, toasts, goals and the build list. The tokens live on `:root` in `src/ui/styles.css`. On the dark bars (top bar, dock, dev menu) a chosen key fills red instead of ink, so it stays visible. HUD icons are 9×9 pixel bitmaps in `src/ui/icons.tsx`, drawn only at whole multiples of 9. There are no emoji, ticks, crosses or arrows typed as text anywhere in the interface (`src/ui/noEmoji.test.ts` checks this). Building pictures are small renders of the real model; until one is drawn, a 36px pixel icon stands in (`KIND_ICONS` in `src/ui/BuildMenu.tsx`).

**Key Characteristics:**
- Only colours from the map palette (`PALETTE` in `src/ui/mapPixels.ts`).
- One art pixel is 3px; every edge, shadow and movement is a whole art pixel.
- Every frame is a 1-pixel ink outline with notched (cut) corners.
- Lit top edge, shaded bottom edge, hard pixel drop shadow below.
- Pressed and chosen controls sink by one art pixel; chosen ones fill with ink.
- Pixel lettering at three sizes only: 16, 24 and 32px.
- All art is drawn in code. There are no image files in the menus.

## Colors

A small, warm map palette: parchment and dark red-brown ink for nearly everything, red for the one main action, and the landscape colours kept for the drawn scenery.

`PALETTE` in `src/ui/mapPixels.ts` is the source of truth. The menu stylesheet copies the colours it needs into custom properties on `.main-menu` (`--parch`, `--parch-shade`, `--ink`, `--red`, `--red-lit`, `--shadow`, `--snow`, `--lilac`, `--river`, `--forest`, `--forest-light`, `--foothill`).

### Primary
- **Map Red** (#d62a1e): the main action (Found the village), the chosen place on the map, the red circles, the stitch band, the text caret. Also the fill of the FALU title letters.
- **Red Highlight** (#ff8a6a): the lit top edge of red things, and the blink of the chosen map circle.
- **Mountain Shadow** (#6e1d16): the shaded bottom edge of red things, and the pixel shadow under red-button text.

### Secondary
- **River Blue** (#4f78c8): the keyboard focus ring, and the river in the drawings. Used for nothing else in the menus.
- **Forest Green** (#3f7d44) and **Forest Light** (#64a35c): an "on" state (the checked Cozy mode box, a switch that is on), with Forest Light as its lit top edge. Also woods in the drawings.

### Neutral
- **Parchment** (#f0e3b8): panels, buttons, labels. The ground colour of the whole menu.
- **Parchment Shadow** (#e0cf9c): the shaded bottom edge of parchment, flat trays (Advanced, Cozy mode), disabled buttons.
- **Ink** (#4a1210): all text, every frame outline, and the fill of a chosen option. The drop shadow is this ink at 38% opacity (`--drop`), and soft hint text is this ink at 78% (`--ink-soft`).
- **Snow** (#f6f4f0): the lit top edge of parchment, the hover fill of a button, text-field and checkbox slots, text on red.
- **Lilac** (#b8bfe6, `snowShade` in the palette): the high mountains and the sky. The menu's backdrop colour behind the landscape.
- **Landscape colours** (lowland #8db38b, plain #afc68f, meadow #c2c680, upland #ebcf7e, foothill #efc073, mountain #f3a66c, peak light #e2784a, and their tick shades): used only inside the drawn map and title landscape. Foothill is also the text-selection colour.

### Named Rules
**The One Palette Rule.** Every colour in the menus comes from `PALETTE`, or is Ink at a set opacity. If a colour is not in `PALETTE`, it does not belong in a menu.

**The One Red Rule.** Only one red button per screen: the main action. Everything else is parchment.

## Typography

**Letters:** Pixelify Sans (400, 600, 700), bundled with the game, so it works offline. Latin Extended and Cyrillic come from `@fontsource`. Basic Latin (without ligatures, since its "fi" reads as an A) and ß Ő ő Ű ű (which it draws wrongly; the face "Falu Pixel Accents") come from our copies in `src/ui/fonts/`, built by `tools/fonts/pixel_accents.py`: run it again after upgrading `@fontsource/pixelify-sans`.
**Digits and brackets:** Silkscreen, loaded as the face "Falu Pixel Digits" for `0-9` and `( )` only (`unicode-range: U+0028-0029, U+0030-0039`, `size-adjust: 94%`). Pixelify Sans draws a 5 that reads as an S, and brackets that look like braces; Silkscreen draws them plainly.

All are set in one stack, `'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif`, held in `--pixel`. Font smoothing is turned off so the letters stay crisp.

The big FALU title is not a font. It is drawn cell by cell in `src/ui/PixelTitle.tsx` from 6 x 8 glyphs, in red with a lit top, shaded bottom and ink outline, like the circles on the map. A screen-reader-only "Falu" sits inside the `h1` next to it.

### Hierarchy
- **Display** (700, 32px, line-height 1): screen names (New village, Settings).
- **Headline** (700, 24px, 1.1): the red main button, Settings section heads.
- **Title** (600, 24px, 1.2): main-menu buttons, row titles (Cozy mode, switch rows), text in text fields (400).
- **Body** (400, 16px, 1.35): hints, captions, choice options, the tagline.
- **Label** (600, 16px): field labels, button text, map place names.

**The Three Sizes Rule.** Type comes in 16, 24 or 32px and nothing else. These are whole steps of the pixel fonts, so they stay sharp.

## Layout

The menu fills the screen (`position: fixed; inset: 0`). Behind it, the title landscape (`src/ui/titleScene.ts`, 480 x 270 logical pixels, 16:9) is stretched to cover with `image-rendering: pixelated`, anchored at 50% 70% (78% 70% on narrow screens).

Content is one centred card:
- Main menu: up to 372px wide.
- Settings and Load game: up to 500px wide.
- New village: up to 1080px wide, in two columns. The map takes the left column; name, options and the action stack on the right (right column at least 420px, column gap 30px, row gap 20px).

Below 860px, New village becomes one column (basics, map, options, actions), and the action area sticks to the bottom of the panel. Below 640px, the main card moves up (12vh from the top) and the title and map labels get smaller.

Spacing steps observed in the build: 3px (one art pixel), 6, 8, 12, 14, 16 and 22px. The panel has 22px side and bottom padding (16px on narrow screens). Stacked controls are 14 to 16px apart. Choice buttons are 6px apart vertically and 8px horizontally. Every framed element has a 3px margin so its outline is never clipped.

## Elevation & Depth

Depth is drawn, not lit. There are no blurred shadows in the menu world. Every shadow is a hard, offset block, a whole number of art pixels, in Ink at 38%.

### Shadow Vocabulary
- **Frame** (`--frame`): `0 -3px 0 0 ink, 0 3px 0 0 ink, -3px 0 0 0 ink, 3px 0 0 0 ink`. Four offset shadows draw a 1-pixel outline with the corners cut out (a notched corner). Used on every panel, button, label, field, tray and the map.
- **Lit edge**: `inset 0 3px 0 0 snow` on parchment (`red-highlight` on red, `forest-light` on green).
- **Shaded edge**: `inset 0 -3px 0 0 parchment-shadow` on parchment (`mountain-shadow` on red). The panel uses a 6px shaded edge.
- **Drop**: `0 6px 0 0 drop` under buttons and labels, `0 9px 0 0 drop` under the panel. A pressed or chosen control drops to `0 3px`.
- **Title drop**: `drop-shadow(0 6px 0 drop)` under the FALU title (4px on the small title).

### Named Rules
**The Sink-a-Pixel Rule.** A pressed or chosen control moves down 3px (`translateY(var(--px))`), loses its lit top edge (it becomes the shaded edge) and its drop shadow shrinks to one pixel. A switch row is the exception: it is a toggle, so it stays up, and its switch shows the state.

**The Hard Edge Rule.** No blur, no gradient, no soft shadow. If a shadow has a blur radius, it is not from this world.

## Shapes

All corners are square (`border-radius: 0`) and then notched by the frame: the four offset shadows leave the corner pixel empty, which gives a cut, drawn corner instead of a round one. Icons (back arrow, open/closed arrow, the tick, the die, the pennant) are tiny SVG pixel drawings with `shape-rendering: crispEdges`, scaled by whole steps.

The **cross-stitch band** across the top of the panel repeats a small pattern of a red cross with an ink centre and a green sprig, 12 x 7 art pixels per repeat, with an ink line under it. Transylvanian needlework is a grid of stitches, so it is pixel art already.

Dividers inside a panel are 3px dashed lines in Ink at 35%.

## Components

### Buttons
*A parchment block that lights up on hover and sinks a pixel when pressed.*
- Parchment fill, Ink text (600, 16px), padding 10px 16px. Main-menu buttons are 24px, padding 12px 16px.
- Lit top edge (snow), shaded bottom edge, frame, 6px drop.
- Hover: fill turns Snow. No transition; state changes are instant, like a sprite.
- Pressed: sinks one pixel (The Sink-a-Pixel Rule).
- Focus: 3px River Blue outline, 6px away from the frame.
- Disabled: Parchment Shadow fill, Ink at 50% text, a frame in the drop colour, no drop shadow, does not move.

### Primary Button
*The one big action, in Map Red.*
- Red fill, Snow text (700, 24px) with a 2px Mountain Shadow text shadow, padding 14px 16px.
- Red Highlight lit top edge, Mountain Shadow bottom edge, frame, 6px drop. Sinks when pressed.

### Saved Village Row
*One key per village on Load game (`src/ui/LoadGame.tsx`), latest first.*
- A full-width Button, text left: the village name (600, 24px), then date and people (400, 16px), then region and when it was played (16px, soft ink). The latest carries a "Latest" tag, Parchment on Ink.
- Beside it a 45px Button with a pixel cross deletes. It turns the row into a tray that asks, with "Keep it" (focused) and a red "Delete for good"; the only red on that screen.
- The list scrolls inside the panel past about 58vh.
- On the main menu, Continue is the red Primary Button once there is a save, with the village's name and date on a second line (400, 16px).

### Choice Group (radio)
*A row of small buttons; the chosen one is pushed in and filled with ink.*
- 16px, weight 400, padding 6px 5px, buttons grow to fill the row.
- Chosen (`aria-checked="true"`): Ink fill, Parchment text (600), sunk one pixel. The map's Random button uses the same chosen look.

### Text Field
*A sunken white slot in an ink frame, with a red caret.*
- Snow fill, Ink text (400, 24px), padding 8px 10px, a shaded top edge (it is sunk, so the shade is on top), frame, no drop. Placeholder is Ink at 55%.

### Drop-down Menu
*A parchment key that stays pressed while its list hangs under it (`src/ui/PixelSelect.tsx`; used for every choice from a list in the game: a villager's job, a house's size and roof, the whitewash).*
- Shut: a Button with the choice's pixel icon (or, for a colour, an 18px square of it in an Ink outline; none for plain words), its name (600, 16px) and a pixel arrow at the right end.
- Open: the key turns Snow and stays sunk one pixel, and its arrow points up. The list hangs 9px below (above when there is more room there): Parchment, frame, lit top edge, 9px drop, above every panel but under the modals.
- Each row: 18px pixel icon and name (400, 16px), padding 6px 9px. The row under the pointer or the keys turns Snow inside an Ink outline. The current choice is filled with Ink (Parchment text, 600), with a Foothill outline while it is the marked row.
- Keys: arrows, Home, End and first letters move, Enter or Space picks, Esc or Tab shuts. While it is open the game hears none of them.
- It opens and shuts at once, with no animation.

### Checkbox and Switch
*Pixel controls that show "on" in Forest Green, never by colour alone.*
- Checkbox: a 21px Snow slot; checked turns Forest Green with a Snow pixel tick.
- Switch: a 48 x 24px track with an 18px Snow knob. On: Forest Green track, knob moves 24px in three steps (`steps(3)`, 0.12s). Reduced motion: no movement animation.

### Slider
*A groove in the parchment that fills up to a square knob.*
- A 12px Parchment Shadow track in a frame, filled Forest Green up to an 18 x 24px Snow knob. The value is written beside the label as a percent. When all sound is off the fill turns to the drop colour, and the slider still moves.

### Progress Meter
*A groove that fills up, with the number beside it (`src/ui/PixelMeter.tsx`).*
- A 12px Parchment Shadow track in an Ink frame with a flat Forest Green fill (no lit edge). The value stands to its right as `have/need` (600, 16px), right-aligned in a column, so the colour is never the only signal. In a list every track has the same length.

### Village Menu
*One panel, four tabs, one question each (`src/ui/VillagePanel.tsx`, `src/ui/villagePanel.css`): Growth (how do we grow), People (who are we), Reputation (what are we known for), Ambitions (what do we aim at).*
- 600px wide. The height is the same on every tab, so the tabs never move under the pointer; only the part below them scrolls. It opens on Growth and remembers its tab.
- Tabs are Buttons with an 18px icon; the open one is filled with Ink and sunk. A small red square in the corner of a tab means something waits there.
- Tiers are four flat trays in a row: reached ones carry a pixel tick, the present one is filled with Ink.
- Every list is a table of rows in fixed columns: icon, name, soft ink source or hint, value or Progress Meter at the right.
- Section names are 24px (600). An explanation hides behind a small "?" Button beside the name and opens in a tray under it; it is never shown unasked.
- Below 620px the tabs and tiers stand two by two and hints go under their names. Below 1160px the open menu lies over the goals strip and the map corner. When a card stands on the right (a villager, settlers), the menu moves left to clear it.

### Know-how Menu
*A list of small tiles on the left, all about the picked one on the right (`src/ui/KnowHow.tsx`, `knowHow.css`). It answers, in this order: what can I learn now, what does it give, what do I still have to do.*
- Head: the name (32px) and the Renown to spend, on a Foothill (gold) label with the star. Gold means Renown throughout this menu.
- "You can learn now": one gold key per skill the village can learn and pay for, with its price. The menu opens on the first of them, so Learn is one click away.
- Stages: four equal keys, one per tier, each with a tick (reached), a pin (you are here) or a lock and how many of its needs are met. Picking one lists the needs with meters.
- Tiles: all 66px high and one width, grouped by branch, three to a row (two below 1100px, one below 560px). A 48px picture square with a 36px icon, the name (two lines at most) and one state line. An arrow joins a skill to the one it follows.
- States, each with its own icon and words: Learned (tick, green picture square), Learn (star, gold tile), Renown 3/5 (hollow star), To do 32/50 (hammer), After Cowshed (two joined boxes), Not possible yet (hourglass, flat Parchment Shadow tile with no edges). The picked tile is filled with Ink, like any chosen option.
- Details: picture, name (24px), state, what it gives, what to learn first and the work to do, what it leads to. Skills named there are keys that go to them. The price and the red Learn button stay in sight below; it is the only red button of the menu.
- Below 860px the details take the place of the list, with an "All skills" key back.
- Keys: the tiles are one tab stop; the arrow keys, Home and End move between them, Enter or Space picks.
- While it is open it lies over the goals and the minimap.

### Audio Window
*One Panel in the middle of the screen (`src/ui/AudioDialog.tsx`), over the title screen or the village.*
- Stitched band, the name "Audio" (32px), the master switch row, one labelled slider per kind of sound between dashed dividers, and a red Done button. Changes are heard and saved at once, so there is no Cancel. Esc, Done or a click outside closes it.

### News Menu
*The village's log as a ledger (`src/ui/VillageLog.tsx`, `src/ui/villageLog.css`; what makes a row is in `src/ui/newsRows.ts`).*
- Up to 492px wide. The name, a Choice Group of two equal keys (All news, Chronicle) and one line saying what the chosen view holds stay put; the list below scrolls.
- The list is in sections, latest first: a season in All news, a year in the Chronicle. Each has a Parchment Shadow bar (600, 16px) that sticks to the top while its rows pass.
- Rows have three fixed columns: the date (72px, soft ink, written once per day or season), a 30px picture, then the words. Dashed lines at 18% part the dates.
- Three strengths, never by colour alone. Important: bold words, the icon in Parchment on an Ink square (Snow on Map Red for a warning, with its own triangle icon). Routine: plain words, bare icon. The day's work: soft ink, bare icon. A second line is always soft ink.
- Each kind of news has one icon, listed in `NEWS_KINDS`.
- "Older news: Summer, year 1" is a full-width Button under the last section and opens one more section.
- Below 640px the goals, hidden places and minimap step aside while the menu is open.

### Market Day
*One dialog, one village at a time (`src/ui/MarketDay.tsx`). It answers: what can I buy and sell here, for how much, and where is it best.*
- 880px wide. The head holds the name, the low stocks and the purse (a coin and the number at 32px), and stays put if the dialog has to scroll.
- The villages are vertical tabs down the left, each with the picture of what it has plenty of and what it wants. "Upgrades and hiring" is the last tab; its rows are full-width Buttons (picture, name, effect or why not, coins).
- Prices are a table: picture and name, how much you have, the Buy and Sell keys, how much is left today. Rows stripe in Ink at 7%, and the keys have a 1px drop so ten rows stay calm.
- What the village is short of (`src/sim/stockWarnings.ts`: runs out within a season, not enough for the winter, or not enough reed, clay or stone for a house) stands in the head as small keys, picture and amount in red; one press opens the cheapest village with the focus on its Buy key. The same amounts are red with a warning triangle in the table. A refusal is said over this strip.
- Money always wears the coin (`Coin` in `icons.tsx`: Foothill with an Ink rim). What you pay is red with a minus, what you get is green with a plus.
- Every good has its own icon on its own colour plate (`.good-icon[data-good]`). Food (a roast leg), wood (three trunks seen from a corner), cloth (striped weave over a rail) and wine (a bottle) are coloured pictures on a 12 x 12 grid that fills the plate (`src/ui/goodPictures.tsx`), because one colour on 9 x 9 could not tell them apart.
- "Plenty" (Forest) and "Wanted" (Ink) tags name the village's surplus and want. A star marks a price no other village betters. Longer explanation sits behind the "?" key.

### Panel
*A parchment sheet with a stitched band on top.*
- Parchment, 22px padding at the sides and bottom, a Snow inner line, a 6px shaded bottom edge, frame, 9px drop. The cross-stitch band runs edge to edge across the top.

### House Card
*The card for a clicked house (`src/ui/HouseCard.tsx`, `houseCard.css`), in the right column. It answers: who lives here, what is it like, what can it still get.*
- Top: the family (700), then soft ink lines for how many people and how much room, what the house has, and its gate inscription.
- Upgrades: one full-width Button per thing the house does not have yet: an 18px icon (a lock if not learned), the name, the cost and, when it cannot be ordered, why (700, Mountain Shadow). The reason is written on the row, never only in a tooltip.
- A choice that belongs to an upgrade (whitewash colour, gate words) sits under its row, indented; it is hidden while the skill is locked.
- While builders work, the list gives way to the upgrade's name, a Progress Meter and a key to call it off.

### Family Row
*One key per family in the Families panel (`src/ui/FamilyRoster.tsx`), shut until clicked.*
- A full-width Button: an 18px colour square in an Ink outline, the surname (700), a pixel icon per trade, the number of people and a pixel arrow. Trouble (Worried, Thinking of leaving) adds a second line; a content family says nothing until opened.
- Open, it lists its people flat on the panel: job icon, name, job and age. The one the camera follows is filled with Ink and says "Following" with the eye icon.
- The panel stands at the left of the screen, not in the middle, so the followed villager is never behind it.

### Trays (Advanced, Cozy mode)
*A flat Parchment Shadow box in a frame, with no lit edge and no drop.* Advanced opens with a pixel arrow that turns 90 degrees.

### Map Label
*A place name written on the map: parchment in an ink frame.*
- Parchment, Ink text (600, 16px), padding 4px 7px, frame, 6px drop. The tagline under the title uses the same look (padding 4px 12px).
- Hover or focus on a place: Ink fill, Parchment text. Chosen place: Red fill, Snow text, and its circle blinks between Red and Red Highlight in hard steps (no blink with reduced motion).

### Signature: the pixel landscape and FALU title
The title backdrop and the FALU title are drawn in code from `PALETTE`: a dithered lilac sky, snowy peaks with orange crags, hatched hills, woods, a river and a small village. The scene is the same for the same seed.

## Do's and Don'ts

### Do:
- **Do** take every colour from `PALETTE` in `src/ui/mapPixels.ts` (or Ink at a set opacity).
- **Do** size every edge, shadow, gap that touches a frame, and movement in whole art pixels (`var(--px)`, 3px).
- **Do** draw every frame with `--frame` (four offset shadows, notched corners), a lit top edge and a hard drop shadow.
- **Do** sink a pressed or chosen control by one art pixel, and fill a chosen option with Ink.
- **Do** use the River Blue outline (3px, offset 6px) for keyboard focus.
- **Do** set type at 16, 24 or 32px in the `--pixel` stack, with font smoothing off.
- **Do** draw new icons and art as crisp pixel SVG or canvas in code, scaled by whole steps.
- **Do** keep one red button per screen.
- **Do** honour reduced motion: blinking and sliding stop.

### Don't:
- **Don't** use rounded corners, gradients, blurred shadows or `backdrop-filter` in a menu.
- **Don't** use a serif face, system font or any font outside the `--pixel` stack in a menu.
- **Don't** use type sizes other than 16, 24 and 32px.
- **Don't** add colours that are not in `PALETTE`.
- **Don't** add smooth easing animations; change state at once, or in hard steps.
- **Don't** bring back rounded corners, blur, gradients or soft glows in the HUD. Use the pixel frame, a hard drop shadow and flat fills.
- **Don't** set HUD text below 16 px. The pixel font blurs at smaller sizes.
- **Don't** add small uppercase "eyebrow" labels above headings.
