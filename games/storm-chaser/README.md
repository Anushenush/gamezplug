# Storm Chaser

A 3D storm chase. You drive an armoured truck over the prairie, hold Film while a tornado is in the picture, and get out
before it takes the truck. A season is three chases of a minute and a half: a thin rope, a wide stovepipe and a mile
wide wedge. Closer and steadier film brings more viewers, and so do special shots: a barn torn apart, a power flash, a
lightning strike.

- **The producer.** In a chat, the assistant is the producer of the TV show
  ([Games that talk with the assistant](../../framework/README.md#games-that-talk-with-the-assistant)). It answers between
  the chases, never during one: it gets a report of the footage, writes the headline, names two shots for the next storm
  and dares you to go closer. Its answer opens a new card, which shows your best shot again under that headline. Without
  a chat the game has a producer of its own.
- **The report.** After a chase, "Watch the report" turns your own film into TV news: the reporter, Gale Winters, stands in
  front of the storm and talks over the best moments (`src/js/film.js`). A button switches between a funny and a serious
  report. The lines are always on screen, and the device's own voice reads them where the browser has one that works
  without a network. In a chat, the producer writes one live line for the reporter as well. The film stays in the card:
  it is ten readings a second of the truck and the tornado, played again through the same scene.
- **What travels.** A season is 16 whole numbers (`src/js/desk.js`): the seed of the land, the score, and where the truck
  and the tornado stood in the best shot. The card draws the shot again from those. Nothing about the player is in it.
- **The danger.** The wind pushes the truck, loose boards and branches wear its armour down, and at the wall of the
  tornado it is lifted. The film is saved, with half the viewers.

This is a **page game** ([framework/README.md](../../framework/README.md#page-games)): the chase is a Three.js program,
built from [pages/storm-chaser](../../pages/storm-chaser/) into `data.txt`. `game.js` is the simple chase seen from
above that plays where a browser has no WebGL 2.

Do not edit `data.txt` by hand. After a change in `pages/storm-chaser/src`:

```bash
cd pages/storm-chaser && npm ci && npm run build   # writes data.txt and prints its hash
```

then put the hash in `PAGE_GAMES` in `framework/card.js`, raise `version` in `game.json`, and run
`npm run check -- games/storm-chaser` and `npm test` from the root.

The truck, farm, trees, poles and the reporter are modelled by a Blender script. To change them (Blender's own Python module is
enough, no window needed), then build as above:

```bash
pip install bpy && python pages/storm-chaser/blender/make.py   # writes src/models/models.bin.gz
```

three.js is MIT (its notice is in the packed script). The fonts are Sofia Sans Condensed and Sofia Sans Extra Condensed,
under the SIL Open Font License: `pages/storm-chaser/src/fonts/OFL.txt`. Every model, sound and picture is made in code.

`cover.svg` holds a frame of the game itself, without the title and buttons.
