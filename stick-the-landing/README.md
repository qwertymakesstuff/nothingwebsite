# Stick the Landing (`/stick-the-landing/`)

A one-button physics game about backflips and front flips, in two worlds of five levels. A ragdoll of 16 rigid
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

A start screen leads to the level select, which shows one world at a time (World 1 / World 2 tabs,
or `Q` / `E`), the stars in each world and the total out of 30. Level 1 is always open; each later
level opens when the one before it has been completed (1 star or more), and World 2 also needs 10
stars in total over every level ("Needs 10 ★ in total" on a locked level). Keyboard (arrow keys,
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

Bests and stars only go up, and stored stars are kept as they are (never recomputed from the
thresholds). The Phase 1 save (`stick-the-landing.best` = `{ "best": n }`) is
migrated into level 1 with its stars computed from the thresholds; the old key is removed only once
the new save has been written and read back. A corrupt or unreadable save starts fresh, without
errors; every storage call is in try/catch.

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
| `js/themes.js` | per-level colours, sky and parallax background |
| `js/game.js` | rules: builds the world from terrain and bounds, objectives, score, lives, pits (`killY`), outcomes, resets |
| `js/render.js` | canvas drawing, interpolation between physics states, follow camera, debug colliders |
| `js/hud.js`, `js/input.js`, `js/save.js`, `js/main.js` | HUD, trick cue and screens, one-button input, per-level progress and migration, the loop, screen flow and sound hooks |
| `js/audio.js`, `js/settings.js` | the WebAudio synthesiser (a silent no-op without WebAudio), the sound settings |
| `tools/solve.mjs` | Node-only level-design helper: hold windows, grades and scores per objective (the game never loads it) |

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

1. Add an entry to `LEVELS` in `js/levels.js` or `WORLD2` in `js/world2.js` (the formats are
   documented at the top of each file). Pick a theme from `js/themes.js` or add one. Give it a new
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
5. Regenerate the offline file list if you added files: `node tools/offline/build-manifest.mjs`.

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
