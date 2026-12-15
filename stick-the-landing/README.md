# Stick the Landing (`/stick-the-landing/`)

A one-button physics game about backflips and front flips, in three worlds of five levels. A ragdoll of 16 rigid
parts and 15 motorised hinges jumps, spins and has to land on its feet inside a green zone. The
flip is not animated: joint motors pull the body into poses, a torque on the torso starts the spin,
and tucking or opening up changes how fast it turns. Plain HTML, CSS and ES modules, no build step.
Physics is [planck.js](https://github.com/piqnt/planck.js) 1.5.1 (MIT), vendored in `vendor/`.
Art is drawn in code and every sound is synthesised with WebAudio: there are no image or sound
files.

The name lives in `js/config.js` (`GAME_NAME`, `SLUG`), plus `index.html`'s `<title>`, the banner
and the site listings.

## Playing

- **Press** Space, the mouse button or anywhere on a touch screen: the player crouches and jumps
  into the objective's trick, shown under the objective name at the top (with an arrow that turns
  the way the body will): a **Backflip** (the default) or a **Front flip** (yellow), which turns
  forwards and travels the way the player faces.
- **Hold** to stay in your shape and spin; **let go** to open up and slow the spin for the
  landing. You can close up again in the air.
- **Shapes** (what you hold): **Tuck** (knees in, the default), **Pike** (legs straight, folded
  at the hips, points ×1.1, opens at 5 stars) and **Layout** (body straight, points ×1.25, opens
  at 10 stars). The HUD names the trick: "Pike backflip", "Layout front flip".
  - Tuck: holding speeds the spin a lot, so the timing decides the landing.
  - Pike: the same timing as the tuck, but no flat-ground double.
  - Layout: holding barely changes the spin, so the take-off decides the flip. It lands easily
    where its spin fits and cannot land some step-ups, the 3 m scaffold or any double.
- **Choosing a shape:** `Q` / `E` cycle, `1` `2` `3` pick, or tap the Tuck · Pike · Layout chip
  under the score. It changes only while you stand at a spawn. Tapping the chip never starts a
  flip. The choice is kept across objectives, levels and reloads. A locked shape shows the stars
  it needs, and a level result that crosses 5 or 10 stars shows "New trick unlocked" once.
- **Land on your feet in the green zone.** The landing is graded from the torso's angle when the
  first foot touches: Perfect (±14°, ×2), Good (±24°, ×1.5), Sloppy (24–33° under-rotated, ×1).
  Further over or under is a fail: those landings fall more often than not (measured; see
  `HANDOFF.md`). A front flip fails past 21° over, where its landings start pitching onto the face.
  Points = 1000 per 360° of rotation × the grade multiplier × the shape multiplier (shown in the
  popup: "Perfect! Layout backflip ×2 ×1.25").
- Feet down outside the zone: no points, try again from the same spot.
- Head or torso first, too far over or under, or a fall after landing: the body goes limp, you
  lose one of five lives and start that objective again.
- `Q` / `E` / `1`–`3` choose the shape, `R` (or ↺) restarts the objective, `Esc` / `P` (or ❚❚) pauses, `M` mutes / unmutes (anywhere),
  `F1` shows the debug overlay (state, rotation, angular velocity, landing angle, contacts,
  collider outlines).

**World 2** adds:
- **trampolines**: a take-off from a bed goes up at 8 m/s instead of 6;
- **moving platforms**: when you press matters as well as how long you hold;
- **low gravity** on the Moon Base (half), where a triple is possible;
- **objectives that allow only some shapes** (e.g. "Pike only" by the trick name). The chip shows
  only the allowed shapes, and your own choice comes back at the next objective that allows it.

The timing: on flat ground a single lands over about 12 hold lengths (ticks of 1/60 s, counted from
the press) with about 5 of them Perfect; a required double over about 8, 3–5 of them Perfect.

## Bonuses, practice, tutorial, outfits, stats and portrait (Phase 6)

### Bonuses
- **Streak:** each Perfect in a row within one level attempt adds 10 % to that landing's points,
  up to 50 %: the 2nd Perfect in a row +10 %, the 3rd +20 %, the 6th and later +50 %. Any landing
  that is not Perfect (Good, Sloppy, outside the zone, short of the spin), any fail, and giving up
  on a flip that has left the ground (`R`) resets it. The HUD shows "Streak ×3 · next +30%" from
  the 2nd Perfect; the popup adds "Streak ×3 +20% → +412".
- **Lives:** 250 points for every life left when the level is complete.
- The result screen lists **Base score / Streak bonus / Lives bonus / Total**.
- **Stars are judged on the base score only** (the landing points), so the thresholds and their
  derivation are unchanged. The **best** stores the total. Bests saved before Phase 6 were
  base-only; they are kept as they are, so a replay usually beats them.
- Pure helpers in `js/scoring.js` (`streakPercent`, `streakBonus`, `livesBonus`); the game keeps
  `baseScore`, `bonus.streak`, `bonus.lives` and `score` (the total).

### Practice
- On the level select, **Practice: off / on** toggles practice. With it on, an open level opens
  its objective list; pick any objective.
- No lives, no score, and nothing is written to the progress or the bests. After each attempt
  the game waits: **R**, a press or a tap retries at once (a press only respawns; the next press
  flips). `Esc` → **Leave practice** returns to the level select.
- **Slow motion:** `S` or the ½× button. Real time runs at half speed into the same 60 Hz ticks
  (`FixedClock` in `js/practice.js`), so every tick is the same as at full speed; it only gives you
  twice as long to react.
- After each attempt on an objective whose zone stands still, a line such as
  **"Released at hold 63 · Perfect is 64–67 · Lands 60–69"** for the shape in play, with "let go
  later / earlier" when the hold missed. The numbers come from `js/windows.js` (below). A moving
  zone's timing depends on the platform, so there only the outcome is shown.
- **Press timing and the windows:** the standing player sways slightly for about 6 s after a
  spawn, so a window moves by 1–3 ticks with the time between the spawn and the press. The data is
  solved for presses 0.25 s to 3 s after the spawn: "Perfect is" and "Lands" are the holds that
  work for every one of them; when none do, the holds that work for some are shown as
  "sometimes". A hold the line calls Perfect can still be Good if you pressed outside 0.25–3 s.
- `js/windows.js` is generated: `node stick-the-landing/tools/solve.mjs --windows` (about
  20 minutes). It carries a hash of the simulation's source files; the features test fails when
  they change, asking for a regeneration.

### Tutorial
- The first press of **Play** runs it (once); **How to play** on the start screen replays it.
  **Skip tutorial** (on screen, or `Esc` → Skip tutorial) ends it.
- It is The Yard's first objective with no lives to lose. The prompt follows the player: "Press
  and hold" → "Keep holding to spin" → "Let go to open up" (from 200° of rotation, about 10 ticks
  before the Perfect window) → "Land on your feet in the zone". A miss or a fail is explained
  ("Too early: let go later", "Too late: let go earlier", "Missed the zone", ...) until the next
  press. One landing in the zone finishes it; a last card covers grades, streaks, stars, shapes
  and practice.
- It writes nothing but `tutorialDone` in the settings. Logic: `js/tutorial.js` (pure).

### Outfits
- Eight colour schemes (`js/outfits.js`), opening at 0, 0, 5, 10, 15, 20, 25 and 30 total stars:
  Classic, Teal, Lime, Berry, Storm, Violet, Sunset and Gold (the 30-star finish). Colours only:
  the body, poses and physics are the same.
- Choose one on the start screen or the level select: click / tap a swatch, or arrow keys inside
  the row. Locked ones show the stars they need. A result that crosses an outfit's stars shows
  "New outfit unlocked" once (`seenOutfits` in the settings).
- The choice is saved as `outfit` in the settings; an unknown or locked one plays as Classic.

### Stats
- **Stats** on the start screen: flips attempted, landings by grade, misses, wipeouts, pit falls,
  best rotation, longest Perfect streak, levels completed and time played, in two columns:
  Campaign, and Practice (practice and the tutorial).
- **Reset stats…** asks first; it clears the stats key only, never progress or settings.

### Portrait
- When the screen is taller than wide, the 16:9 frame becomes the whole screen and the HUD a band
  across the top; the world is drawn below it. The view is at least 7 m wide, widened when needed
  so the spawn and the zone (a moving zone's whole path) fit with 0.6 m to spare (`js/framing.js`).
  The camera holds still sideways on that frame, rises for a high flight and follows a fall into a
  pit. Tap-anywhere still flips (the HUD's buttons never do).
- Landscape and desktop keep the original 11.8 m follow camera exactly.

## Backgrounds, effects, replays and quality (Phase 7)

Everything here is drawing only: the render code reads the game but never writes to it, and the
simulation is identical with rendering and recording on or off (a test proves it). All art is
drawn in code: no image or audio files.

### Theme data and how a background is made

Each theme in `js/themes.js` has a `scene` (the full format is documented at the top of that file):

```js
scene: {                                     // the Yard, shortened
  seed: 7,                                   // the same scene on every visit
  sky: { stops: [[0, '#3a78cf'], [0.55, '#86b6e6'], [1, '#ffd9a8']],
         glow: { x: 0.14, y: 0.2, r: 0.035, color: '#fff3c4', halo: 'rgba(255, 236, 180, 0.35)' },
         clouds: { count: 6, color: 'rgba(255, 255, 255, 0.85)', y: [0.08, 0.38], speed: 0.25, size: 1.6 }, birds: 3 },
  light: { dir: -1, tint: '#ffd9a8', grade: ['rgba(255, 220, 160, 0.08)', 'rgba(60, 40, 20, 0.10)'], outline: '#1f2a44' },
  weather: { kind: 'motes', count: 24, color: 'rgba(255, 250, 220, 0.75)' },
  layers: [                                  // 4-6, far first; factor 0 = fixed, 1 = moves with the world
    { kind: 'hills', factor: 0.08, base: 0.2, color: '#b3cbe4', h: [1.6, 3.2], waves: [2, 6] },
    { kind: 'skyline', factor: 0.16, base: 0.4, color: '#9dbbdc', h: [1.5, 3.6], w: [1.2, 2.4],
      windows: { color: 'rgba(255, 245, 220, 0.35)', lit: 0.5, dark: 0.5 } },
    // ... two more layers ...
    { kind: 'trees', factor: 0.5, base: 0.0, color: '#5a86b2', h: [1.4, 2.4], gap: [1.2, 4], detail: true },  // dropped on Low
  ],
  foreground: { kinds: ['grass', 'bush', 'post'], color: '#26402a', factor: 1.35, gap: [5, 10] },
},
ground: { fill: '#5d4a3a', top: '#7cc45a', topH: 0.12, texture: 'soil', topTexture: 'grass' },
```

The pipeline:
1. `js/backdrop.js` (pure, seeded) turns each layer into primitives (rectangles, polygons, circles,
   lines) over an 80 m span that tiles seamlessly, plus lists of moving details: blinking windows,
   beacons, crane hooks, water glints. Layer kinds: hills, ridge, skyline, trees, cranes, masts,
   sea, tents, domes, terraces. Foreground kinds: grass, bush, post, rock, vent, cone, bollard,
   rail, pine, drum.
2. `js/scenery.js` paints them. The sky (its gradient, sun or moon glow) is drawn once into an
   offscreen canvas per screen size. Each layer is drawn once into a strip wider than the screen;
   it is redrawn only when the camera leaves the strip, and is otherwise copied 1:1 each frame.
   Clouds and foreground pieces are small cached sprites. Stars, blinking lights, aircraft, birds,
   weather and water glints are drawn live, from the theme's seed.
3. Depth: far layers are drawn smaller and move less (`factor`). A replay's zoom moves near
   layers more than far ones.
4. The foreground (`factor` > 1) passes in front of the world at the bottom edge. Each piece fades
   out as it nears the player, the spawn, the finish zone (with its flag) or a pit opening
   (`foregroundAlpha` in `backdrop.js`, pure geometry), so it never covers them.
5. Terrain: each ground and solid kind has a procedural texture tile (`TEXTURES` in `scenery.js`:
   soil, grass, tar, brick, concrete, metal, wood, rock, snow, regolith, sand, sawdust, fabric),
   tinted by the theme's light. On High, tops get a highlight and the side away from the light a
   shade.
6. The player keeps the outfit's colours, with an outline in the theme's outline colour and, on
   High, soft shading from the light's side.

To author a layered theme: copy a theme and change its colours and seed. Pick 4-6 layer kinds with
factors rising from about 0.06 to 0.5, keep the nearest layers' tops below the play area, and mark
the busiest layers `detail: true` so Low drops them. Then check every level that uses the theme on
desktop and in portrait. Pits must stay dark and the zone clearly visible.

### Effects

- Trail (High): up to 4 fading copies of the body from recent ticks, stronger the faster the
  spin.
- Landing dust: scaled by the impact speed and coloured by the surface landed on. A hard landing
  also shakes the camera.
- A Perfect gives a white flash at the feet; a double or more gives a bigger burst.
- Camera shake is capped at 0.12 m and is off under `prefers-reduced-motion`.
- Particles are capped: 220 on High, 60 on Low.

### Instant replay

- `js/replay.js` records every body part, crate and platform after each tick into a ring buffer:
  1200 ticks (20 s), at most 0.74 MB (The Yard, with its crates). Nothing is simulated again: a replay only
  plays recorded frames, interpolated between ticks.
- Automatic replays, in the campaign only, after a landing that is:
  - a double or more (700° and up);
  - a Perfect with a streak of 3 or more;
  - on an objective with `replay: true`, or a setpiece with `replay: { from: 'spawn' }` (World 3:
    see "Glass, interiors and World 3" below).
- They start 0.6 s after the result shows. They cover take-off to touchdown plus 40 ticks, played
  at 0.35× (long low-gravity flights at up to 0.5×, so the air part lasts at most 5.5 s). The
  crouch and the tail play at 0.7×, with a brief hold at the apex.
- The camera eases from the live view to a closer one (×1.45) that follows the body and keeps the
  landing surface in view, then eases back.
- During a replay the game is not stepped, so the next spawn waits. A replay never changes a
  result, score, life or save.
- Any key, click or tap skips a replay (the HUD's buttons still work).
- The start and pause screens have a "Replays: on/off" toggle, for automatic replays.
- Under reduced motion there are no automatic replays, and a requested replay has no zoom or pan.
- Practice: no automatic replays. Press V, or "Watch the replay", to replay the last attempt.
- The tutorial has no replays.

### Quality

High or Low, from the "Quality" button on the start and pause screens:
- Low drops the weather, the trail, the flyers, the layers marked `detail`, the texture fills, the
  colour grade and the shading.
- Low draws at most 1.5 canvas pixels per CSS pixel (High: 2). The framing is the same; only the
  sharpness differs.
- If frames on High average over 20 ms for 3 s of play (not counting the first second after a
  level starts), the game switches to Low once and says so. It does not switch again, even if you
  choose High afterwards.

## Glass, interiors and World 3 (Phase 8)

World 3 (levels 11-15, `js/world3.js`) takes the flips downtown and indoors: through skylights,
through windows, and under ceilings.

### The continuous-shot rule

From take-off to landing the player is shown without a cut, a fade to black, a loading pause or a
scene change, and the simulation never stops. A building's outer wall (the facade) is see-through
while the objective's zone is inside it, so the room is in view from the spawn on, before the glass
breaks, and the whole time the player is inside. Replays of these flips are one continuous camera
move that never looks through or past an opaque wall. Tests check this with the real renderer
(`tests/music/stick-the-landing-world3.test.mjs`, "the continuous shot").

### Glass

- A pane `{ id, x, y, w, h }` in a level's `glass` list is a planck **sensor**: it has no physical
  effect at all. A flight through it is identical, tick by tick, to the same flight without it
  (tested).
- The first body part or crate to overlap a pane breaks it: the game emits a `glass` event
  `{ tick, id, x, y, vx, vy, crate }` (where and how fast the body went through). A pane breaks
  once per spawn.
- Contacts with glass never count as touching: not for feet-down, not for `torsoHit` (a head
  through glass is not a crash), not for resting, and they make no impact sound.
- Glass is never a spawn or a landing surface.
- **Crates** fall straight through panes and break them (a crate can be knocked through a skylight).
- Every pane is whole again at every spawn (a retry, a new objective, a restart).

### Interiors and ceilings

- A building is ordinary terrain plus drawing. Its floors, side walls (with openings) and roof are
  terrain boxes. Roof pieces and the wall above an opening are marked `ceiling: true`: solid, and a
  head or torso hit on one is a crash.
- `surfaceY(level, x)` (an open query) skips ceilings, so the ground found inside a room is its
  floor (or a mezzanine or desk), never its roof. A query from a point, `surfaceY(level, x, y)`, counts
  a ceiling only when the point is on or above it, so a spawn on a roof stands on the roof.
- The facade and the room behind it (back wall, lamps, furniture, daylight from a skylight) are
  drawn in code (`js/buildings.js`). The facade has no body.
- Every hold that lands in an interior objective's window was checked to clear its ceiling
  (`tools/solve.mjs` reports the headroom for every hold; the World 3 test checks every other hold
  of every window).

### The wall fade

The facade's opacity eases between 1 and 0.15 (`FADE_MIN`), about 0.5 s from one to the other:
- 0.15 while the objective's zone is inside the building (every setpiece), or while the player is
  inside it;
- 1 otherwise: an objective outside the building fades it back, even when the player stands on its
  roof.
It is drawing only. A replay uses the same rule on its recorded frames, so the wall is already
see-through on its first frame.

### Shards and the shatter

- A break throws 16 shards (7 on Low). Each shard's position is a function of the break (the pane,
  the tick, and the body's position and velocity there, read from the recorded frames) and of the
  game time since. A replay draws exactly the same shards as the live attempt. They fall, land on the
  surface below and lie there until the next spawn.
- The shatter is synthesised: a bright crack, a burst of filtered noise and a tinkle tail of small
  high notes. It is on the game bus, so it is silent while paused or hidden, and it plays again
  when a replay's play head crosses the break.

### Setpiece replays

An objective with `replay: { from: 'spawn' }` (every World 3 glass objective) replays
automatically after a landing in its zone:
- The replay starts up to 90 ticks (1.5 s) before take-off, so the run-up, the break, the room and
  the landing are all in it.
- The **path camera** follows the torso's path, averaged over 24 frames either side, at a gentler
  zoom (×1.12). It eases in from the live view and out to it over 1.1 s: one continuous move, with no
  cut.
- The record already holds every pane's state per tick (a bitmask in the frame header). Memory is
  unchanged by Phase 8: one 1200-tick buffer per level, at most 0.60 MB in World 3 (0.74 MB in
  World 1).

### Authoring a building

`shell()` in `js/world3.js` builds one building's terrain, glass and drawing from a short
description, so the pieces always line up:

```js
...city(
  roof(-3, 12, 7.5),                        // a plain roof block, top at 7.5 m
  shell({ id: 'atrium', x: 10, w: 18, floor: 0, roof: 6.2,
          skylight: [10.5, 13.6],           // an opening in the roof, filled with a pane 'atrium-sky'
          mezzanine: { x: 10.3, w: 6.7, y: 3.0 },
          wall: { color: '#d8cfc0', trim: '#9b8f7c', windows: 'atrium' },
          interior: { kind: 'atrium' } }),
),
```

- `left` / `right: [y0, y1]` open a side wall (a window or a door, with a pane `id-left` /
  `id-right`). `t` is the wall thickness (0.3 m).
- `wall.windows` is the painted style ('shopfront', 'office', 'atrium', 'night', 'tower');
  `interior.kind` picks the furniture ('shop', 'office', 'print', 'stair', 'atrium', 'lab', 'suite',
  'penthouse'). Colours default to the theme's `building` look.
- An objective that should break panes lists them in `glass: [...]` (the solver checks every
  landing hold breaks them) and carries `replay: { from: 'spawn' }`.
- Measure before you place: `node tools/solve.mjs <level id> --shape all` prints each window. Keep
  drops at 4.5 m or less, and long drops to tuck and pike (see HANDOFF.md, "drop survival").

### World 3 patterns

- **Skylight**: take off 1 m from the roof's edge, `jump: { vx: 2.0, vy: 5.0 }`, a 3.1 m skylight
  starting 1.5 m past the edge, the floor 4.5 m below the take-off, the zone 2 m past the edge.
- **Skylight double**: the same with `vx: 2.0, spin: 55` and `minRotation: 700`.
- **Balcony window**: a 2.2 m balcony level with the room's floor, a floor-to-ceiling opening (4.3 m),
  the roof 4.6 m up; a front flip with `vx: 2.0`, or a backflip with `vx: 1.2`. Tuck and pike only.

## Sound

Every sound is made in code with WebAudio (`js/audio.js`): the crouch and take-off, a whoosh that
follows how fast the body spins, a landing thud scaled by how hard the feet come down with a chime
for Perfect (a two-note ping for Good, a scuff for Sloppy), knocks when the body or crates hit
things (scaled and rate-limited), a wipeout, a splash in the harbour water or a falling whistle
into any other pit, "Not enough spin", a miss outside the zone, objective complete, a star jingle
(one note per star) and a sad one when the lives run out, and menu move / select clicks. World 2
adds a "boing" for a take-off from a trampoline and a low motor hum while a moving platform near
the player is moving (louder the faster it goes). There is no music.

- **Settings:** *Sound: on/off* and a volume slider on the start screen and the pause menu, and `M`
  anywhere. Default: on, volume 60 %. Saved in `localStorage` under `stick-the-landing.settings`
  (`{ "sound": true, "volume": 0.6, "shape": "tuck", "seenUnlocks": [] }`: the chosen shape and
  which unlock notices have been shown), apart from the progress save; anything unreadable falls
  back to the defaults. Shape unlocks need no save data: they come from the stars in the save.
- The audio context is created only on the first tap, click or key press (browsers block sound
  before one) and never while sound is off.
- Paused or behind a menu the world is silent (the whoosh and the platform hum stop; only menu
  clicks and the result jingles play). A hidden tab suspends the audio entirely.

## Campaign

A start screen leads to the level select, which shows one world at a time (World 1 / World 2 /
World 3 tabs, or `Q` / `E`), the stars in each world and the total out of 45. Level 1 is always open; each later
level opens when the one before it has been completed (1 star or more). World 2 also needs 10
stars in total over every level ("Needs 10 ★ in total" on a locked level), and World 3 needs level
10 completed and 20 stars. Keyboard (arrow keys,
Enter, Esc to go back), mouse and touch all work, on desktop and on a phone in either orientation.

| # | Level (theme) | Objectives |
| --- | --- | --- |
| 1 | The Yard (afternoon yard) | flat ground · up onto a 1 m box · off a 2.5 m platform |
| 2 | Rooftops (morning roofs) | warm-up · **first front flip** · onto a 0.8 m air-con unit · across a 1 m alley · down a 2 m floor |
| 3 | Building Site (midday site) | onto 1.2 m blocks · land on a 10° plank ramp · over a 1.5 m trench · **a front flip off a 3 m scaffold** · off the 3 m scaffold · a 1.8 m wide girder 1.5 m up |
| 4 | Harbour at Dusk | over a 1.8 m gap to the next pier · a container's 2.4 m top · **a front flip over 2 m of water** · down a 12° slip way to the sea · a double required off a 3.5 m stack · a 1.6 m bollard |
| 5 | Night City | a 2.5 m gap between roofs · up to a 2 m sign ledge 1.5 m high · a 15° pitched roof · a double required off a 4.2 m tower · a double over a gap onto a 2.2 m ledge · **a front flip over a 2.4 m gap** · a double on flat ground |
| 6 | Bounce Park (World 2) | trampolines: a first bounce · up onto a 1.2 m block · **a front flip from a bed** · a double required (bed at 9 m/s) |
| 7 | The Quarry | moving platforms over pits: onto a ferry · onto a lift going up and down · onto a cart coming toward you |
| 8 | Moon Base (half gravity) | a soft single · a double · **a front double** · **a triple** required |
| 9 | Big Top | **pike only** on flat ground · **layout only** off a 2 m stand · **pike only** double from a bed · **layout only** on flat ground |
| 10 | The Summit (0.8 gravity) | a bed single · onto a moving ferry · **pike only** double off a 3 m peak · a double from a bed |
| 11 | Glass Street (World 3, downtown) | rooftop warm-up · a front flip · **through a shop window** off a balcony · off the shop's roof (2.5 m) |
| 12 | Office Block | inside an open-plan office · up onto a desk under the ceiling · **a skylight flip** into the print room (4.5 m) · **a backflip through a fire door** |
| 13 | The Atrium | a tower top · **through the atrium's skylight onto its mezzanine** · a lobby front flip · onto the reception desk |
| 14 | Night Shift | a night roof · a double down to the next roof · **a skylight flip** into the server room · **a backflip through a window** |
| 15 | Penthouse (dusk) | a sky deck front flip · **through a glass balcony door** · a double down onto a tower · **the penthouse skylight as a double** |

Gaps in the ground are pits: falling below the level's `killY` is a fail (limp, −1 life, the
objective resets, and moving platforms go back to their start). An objective with `minRotation` only counts a landing with that much rotation
("Not enough spin" otherwise, no life lost).

### Stars

1 star for completing a level, 2 and 3 at score thresholds (shown on the level-complete screen).
They were derived from `tools/solve.mjs`, which plays every hold length from a fresh world:

- **two stars** = the sum over objectives of the lowest Good score in each objective's widest
  single window (for a double-required objective, its double window), rounded down to 100.
  Landing everything Good earns two stars; a mix of Perfect and Sloppy usually does too.
- **three stars** = 90 % of the sum over objectives of the lowest Perfect score in each objective's
  best window, rounded down to 100: near-Perfect play.

| Level | ★★ | ★★★ | most possible |
| --- | --- | --- | --- |
| The Yard | 4,300 | 5,300 | 6,310 |
| Rooftops | 7,100 | 8,800 | 10,438 |
| Building Site | 8,500 | 10,600 | 12,570 |
| Harbour at Dusk | 10,000 | 12,400 | 14,564 |
| Night City | 14,500 | 17,700 | 20,606 |
| Bounce Park | 7,200 | 8,800 | 10,332 |
| The Quarry | 4,300 | 5,300 | 6,336 |
| Moon Base | 11,800 | 16,000 | 18,328 |
| Big Top | 8,500 | 10,300 | 12,135 |
| The Summit | 9,000 | 12,800 | 14,834 |
| Glass Street | 5,600 | 6,900 | 8,298 |
| Office Block | 5,700 | 7,100 | 8,432 |
| The Atrium | 5,600 | 7,000 | 8,336 |
| Night Shift | 7,200 | 8,900 | 10,418 |
| Penthouse | 8,600 | 10,500 | 12,270 |

World 2 uses the same rule, with the objective's allowed shape where it is restricted and, for an
objective on a moving platform, the window at its best press tick. On the Moon Base the best
window of the triple objective is a quadruple, so three stars there want the quadruple or every
other landing near its best.

The tests re-derive both numbers and fail if a threshold drifts more than 100 from them. Stars
already saved are never taken away when thresholds change (Phase 3 changed them).

### Saving

`localStorage` key `stick-the-landing.progress`:

```json
{ "version": 2, "levels": { "yard": { "best": 8090, "stars": 3 }, "rooftops": { "best": 6100, "stars": 2 } } }
```

Phase 6 changes nothing in this save: the best is now the total with bonuses, the stars still come
from the base score. Bests and stars only go up, and stored stars are kept as they are (never recomputed from the
thresholds). The Phase 1 save (`stick-the-landing.best` = `{ "best": n }`) is
migrated into level 1 with its stars computed from the thresholds; the old key is removed only once
the new save has been written and read back. A corrupt or unreadable save starts fresh, without
errors; every storage call is in try/catch.

Other keys (each sanitized on load; anything missing or malformed falls back to its default):
- `stick-the-landing.settings`: `{ sound, volume, shape, seenUnlocks, tutorialDone, outfit, seenOutfits }`.
- `stick-the-landing.stats` (Phase 6): `{ version: 1, campaign: {...}, practice: {...} }`, each with
  `flips, landings: { perfect, good, sloppy }, missed, wipeouts, pits, bestRotation, bestStreak,
  levels, time`. A corrupt key loads as zeros.
- `stick-the-landing.display` (Phase 7): `{ quality: 'high' | 'low', autoReplay, autoLowDone }`.
  These display settings have their own key rather than joining `.settings`, so the settings
  format (and the tests that pin it) are unchanged.

## Code

| File | Job |
| --- | --- |
| `js/config.js` | name, storage keys, 60 Hz tick and substeps, gravity, lives, camera frame |
| `js/tuning.js` | every feel value: masses, joint limits, motor torques, poses, jump and spin (and the limits for per-objective overrides), the tricks, grade thresholds, balance assist, camera smoothing |
| `js/ragdoll.js` | builds the 16-part / 15-hinge body and runs the joint P-controllers |
| `js/player.js` | state machine (Stand, Crouch, Jump, Air, Landing, Limp, done), the trick's take-off impulses, rotation tracking, landing judgement, balance assist |
| `js/scoring.js` | trick score, landing offset, grade (with a trick's own fail limits), multiplier |
| `js/physics.js` | planck world (per-level gravity), terrain boxes and convex polygons, crates, moving platforms (kinematic, moved by velocity), contact counting per body part, impact speeds for the sound, the fixed step |
| `js/levels.js` | World 1's five levels as data (format documented at the top of the file), `surfaceY`, `starsFor`, `trampolineAt`, `allowedShapes` |
| `js/world2.js`, `js/worlds.js` | World 2's five levels (same format plus trampolines, platforms, gravity, `shapes`); the two worlds, their star gates and `CAMPAIGN` (every level in order) |
| `js/themes.js` | per-level colours and each theme's layered scene (format at the top of the file) |
| `js/backdrop.js`, `js/scenery.js` | Phase 7: seeded scene generation and the foreground fade (pure); painting the sky, layers, weather, foreground and terrain textures with cached canvases |
| `js/effects.js`, `js/replay.js` | Phase 7: dust, flashes, bursts and the capped shake; the replay recorder (ring buffer), playback, cinematic camera and trigger rules |
| `js/game.js` | rules: builds the world from terrain and bounds, objectives, score, lives, pits (`killY`), outcomes, resets |
| `js/render.js` | canvas drawing, interpolation between physics states, follow camera, replay frames, quality, debug colliders |
| `js/hud.js`, `js/input.js`, `js/save.js`, `js/main.js` | HUD, trick cue and screens, one-button input, per-level progress and migration, the loop, screen flow and sound hooks |
| `js/audio.js`, `js/settings.js` | the WebAudio synthesiser (a silent no-op without WebAudio), the sound settings |
| `js/practice.js`, `js/tutorial.js`, `js/outfits.js`, `js/stats.js`, `js/framing.js` | Phase 6, all pure: the fixed-step clock (slow motion) and practice's result line; the tutorial's steps and explanations; the outfit palettes and unlocks; the stats counting and storage; the portrait frame |
| `js/windows.js` | generated by `tools/solve.mjs --windows`: every objective's hold windows per shape, for practice |
| `tools/solve.mjs` | Node-only level-design helper: hold windows, grades and scores per objective (the game never loads it); `--windows` writes `js/windows.js` |

Everything from `physics.js` to `game.js` is free of DOM and canvas, so the tests run it in Node.
The simulation is deterministic: the same input timeline gives the same result.

## Tuning

All tuned numbers are in `js/tuning.js` with comments. None of them are taken from another game.
The research behind this game could not extract landing thresholds, pose angles, torques, jump
strength or camera smoothing, so they were chosen here and tuned with scripted simulations. See
`HANDOFF.md` for what each value does and why it has the value it has. If you change the jump,
spin, poses or grades, run the tests: they solve every objective and fail if a single's window
drops under 12 ticks (5 Perfect) or a double's under 8 (3 Perfect), if a double becomes possible
on flat ground with the default jump, or if any backflip window moves by more than a tick.

## Adding a level

1. Add an entry to `LEVELS` in `js/levels.js`, `WORLD2` in `js/world2.js` or `WORLD3` in
   `js/world3.js` (the formats are documented at the top of each file; buildings and glass: see
   "Authoring a building"). Pick a theme from `js/themes.js` or add one. Give it a new
   `id`: saves are keyed by it. A new world is an entry in `WORLDS` (`js/worlds.js`) with its star
   gate.
2. Place spawns on surfaces and zones where the jump lands. Start from the measured reach: on
   flat ground a default backflip lands the feet 1.9–2.7 m behind the spawn and a default
   front flip about 0.6–1.5 m ahead of it; `jump: { vx: 2.6 }` carries a front flip 2.4–3.2 m
   (3.1–3.8 m with `vy: 6.6`); a step up of 1.5 m needs `jump: { vy: 6.6 }`. A required double
   needs a drop of 2.5 m or more and `jump: { spin: 58–60 }` (on flat ground: `vy: 6.6, spin: 72`).
   On narrow tops, over-rotated flips land shorter, so leave room on the near side. An
   under-rotated front flip leans back toward where it took off: keep walls behind it clear.
3. Run `node stick-the-landing/tools/solve.mjs <id>`. It prints one strip per objective (P perfect,
   G good, S sloppy, o outside, s short of `minRotation`, . fail) and the windows. Move zones,
   terrain, crates or overrides until every single has a window of 12+ ticks with 5+ Perfect
   (doubles 8+ with 3+). Change the layout, never the global values in `tuning.js`.
   `--shape pike` (or `layout`, or `all`) solves for another shape; the tests pin the pike and
   layout windows too (`SHAPE_WINDOWS`), so update them when a level changes.
   World 2 pieces: a spawn on a `kind: 'trampoline'` bed takes off from it (`jump.vy` 6.6–9, default
   8); a zone with `on: '<platform id>'` rides that platform (give it at the platform's start
   position), and the solver then also sweeps the press tick (`best press` and the press
   tolerance: aim for 10+ consecutive press ticks with an 8+ tick window). Spawns are always on
   static ground. `gravity` (0.4–1) changes everything: solve every objective again.
4. Set `stars` from the solver as described above, then run the tests: they check the level data,
   the window targets, and that the thresholds match (World 2: `W2_WINDOWS`, `W2_PRESSES` and
   `W2_STARS` in `tests/music/stick-the-landing-world2.test.mjs`).
5. Regenerate the practice window data: `node stick-the-landing/tools/solve.mjs --windows` (about
   30 minutes for all 15 levels). Add any new level file to `WINDOW_SOURCES` in `tools/solve.mjs`.
6. Regenerate the offline file list if you added files: `node tools/offline/build-manifest.mjs`.

## Adding a trick

A trick is data in `TRICKS` in `js/tuning.js`: `id`, `name` (shown in the HUD), `spin` (+1 turns
backwards relative to the way the player faces, −1 forwards), `travel` (−1 pushes backwards, +1
forwards), `poses` (`jump`, `open`: keys of `POSES`), default `jump: { vy, vx, spin }` and
optionally `grade: { sloppyOver, sloppyUnder }`, lower fail limits where its landings survive
less. Measure that with touchdown-angle runs as in `HANDOFF.md`: a limit should keep at least 90 %
of touchdowns standing. The player uses only the joint motors, the take-off velocity change, the
spin impulse and (if `TUCK_TORQUE` > 0) the tuck torque, for every trick; nothing else pushes the
body in the air. Use it with `trick: '<id>'` on an objective, then solve it as above.

## Adding a shape

The trick in play is a direction (above) times a shape, chosen by the player. A shape is data in
`SHAPES` in `js/tuning.js` (order: `SHAPE_ORDER`): `id`, `name`, `pose` (a key of `POSES`, held
while the button is down), optional `release` (the pose when it is up; default the direction's
`open`), `spinAdd` (added to the take-off spin, clamped to `JUMP_LIMITS.spin`), optional
`grade: { back: {...}, front: {...} }` (tighter fail limits, measured as for tricks),
`multiplier` (on the points) and `unlock` (total stars). Then solve every level with
`--shape <id>`, pin the windows in the tests and add a chip button label if the name is long.

## Testing

`node --test tests/music/stick-the-landing.test.mjs` (52 tests, about 60 s) covers syntax and relative
paths, the 16 / 15 ragdoll, trick score and grade boundaries (with the front flip's limit),
scripted jumps and fails, idle drift, determinism, the Phase 3 window targets on every objective,
no flat-ground double with the default jump, the backflip's windows against a recorded table (±1
tick), the front flip's direction, travel and placement, the star thresholds and kept stars,
terrain building, pit / `killY` fails, crates leaving the world, jump-override limits, level data
sanity, unlock order, the per-level save, migration from the Phase 1 save, corrupt-save fallback,
the sound settings (sanitized, apart from progress) and the audio module (silent without WebAudio;
against a stand-in WebAudio: no context before a gesture, nodes released, no stuck whoosh). The
campaign was also played in headless Chromium by keyboard and by touch (see `HANDOFF.md`). Real
phones and other browsers: see `TESTING.md`.

`node --test tests/music/stick-the-landing-world2.test.mjs` (15 tests, about 40 s) covers World 2:
the world data and unlock order (the 10-star gate), the trampoline take-off limits, platforms (on
their path, by velocity, reset on respawn, deterministic, a pit fall from one), gravity limits,
shape restriction and restore, every objective's windows against a recorded table for each
allowed shape (±1 tick, with the targets), the press tolerance on a coarse grid, no default double
from a bed, triples, the star thresholds, the save staying v2, and the boing and hum.

`node --test tests/music/stick-the-landing-features.test.mjs` covers Phase 6 without a DOM: the
bonus maths and a full level of Perfects (base, streak and lives bonus), streak resets, stars from
the base score, practice (no lives, no score, retry, no progress writes), slow motion giving
identical ticks through the clock, the game's hold count matching the solver's, the feedback line,
the generated window data (source hash, coverage, re-solved samples), the tutorial's steps and a
tutorial game, outfit unlocks and sanitizing, stats counting, isolation, reset and corrupt keys, and
the portrait frame on all 46 World 1-2 objectives.

`node --test tests/music/stick-the-landing-visuals.test.mjs` covers Phase 7 without a DOM:
- every theme's scene: layer count, order and kinds, capped weather, textures;
- seeded generation: the same scene every time and a different one per theme;
- the foreground fade geometry;
- the replay buffer cap and ring order;
- frame-for-frame playback: every frame in order, exactly the recorded state;
- segments that never cross a respawn;
- the simulation identical with rendering, effects, recording and replays on or off, on three
  levels;
- the simulation never importing render code;
- the replay trigger rules;
- the display settings' sanitizing;
- the auto-Low watch;
- the particle and shake caps.

`node --test tests/music/stick-the-landing-world3.test.mjs` covers Phase 8 without a DOM:
- glass as a sensor (flights through panes identical tick by tick to flights without them), crates
  through glass, contact classification at the physics level, a head through glass not crashing;
- panes resetting on every spawn, retry and restart;
- `surfaceY` and ceilings, a ceiling crash, and headroom and broken panes on every other hold of
  every World 3 window;
- the World 3 data, the 20-star and level-10 gate, the window targets and the star thresholds;
- the replay segment from the run-up with the pane bits, its memory, deterministic shards;
- the continuous shot, live and in the replay, through the real renderer on a stub canvas;
- the wall fade rule, the shatter sound, portrait framing (World 3 fits with its ceilings; Worlds
  1-2 hash-identical to Phase 7), and the World 1-2 `windows.js` entries hash-identical to Phase 7.
