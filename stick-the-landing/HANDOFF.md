# Stick the Landing: handoff (after Phase 3, release candidate)

Phase 1 built the ragdoll and one level; Phase 2 the five-level campaign, stars and the v2 save.
Phase 3, the last planned phase, made the timing fairer, added the front flip and synthesised
sound, and prepared the release. Nothing is committed (see "Release status" at the end).

```
stick-the-landing/
  index.html  README.md  HANDOFF.md  TESTING.md  css/style.css
  js/  config tuning ragdoll player scoring physics levels themes game render hud input save
       settings audio main (.js)
  tools/solve.mjs
  vendor/  planck.mjs  planck-LICENSE.txt
tests/music/stick-the-landing.test.mjs
```

## 1. Timing windows (Stage 1)

**Targets:**
- Singles: success over at least 12 hold lengths, at least 5 of them Perfect.
- Doubles: at least 8, with at least 3 Perfect.
- No double on flat ground with the defaults.

A hold length is ticks of 1/60 s from the press, crouch included. All targets are met; the tests
enforce them.

**What sets the window.** One tick of holding adds roughly (tuck spin − open spin) × 1/60 s of
rotation, plus the tuck torque's share. The success window is about the survivable landing band
divided by the degrees added per tick. Phase 2 added about 7° per tick, so its 68° band (+28 / −40) gave
7–9 ticks. Phase 3 adds 4.6° per tick (backflip) and 4.2° (front flip), with a 57° band.

**Levers, in the brief's order** (level 1's three singles, Phase 2 grades unless noted; "P" =
Perfect ticks):

| Try | Change | Flat max | Flat / box / platform |
| --- | --- | --- | --- |
| Phase 2 | — | 663° | 9 P3 / 9 P3 / 7 P3 |
| Lever 1 | slower Open pose | 663° | 7 / 7 / 6 (narrower: rejected) |
| Lever 2 | `TUCK_TORQUE` 20 → 10 | 628° | 10 / 10 / 8, P3 |
| Lever 2 | `TUCK_TORQUE` 0 | 546° | 11 / 12 / 10, P4; the optional doubles go |
| Lever 2 | looser Tuck (hip 90, knee −100), torque 20 | 520° | 13 P5 / 14 P4 / 11 P4 |
| Lever 2 | looser still (hip 80, knee −90) | 452° | 17 / 13 / 12 (the least rotation of all; not pursued) |
| **chosen** | Tuck hip 100 / knee −112 / chest −18, `TUCK_TORQUE` 0 | 469° | 13 P6 / 12 P5 / 12 P6 (final grades) |
| Lever 3 | Perfect ±12 → ±14 (Good stays ±24) | — | needed for Perfect ≥ 5 everywhere |

Lever 1 made things worse: with a slower Open, the released state turns less, so each held tick
counts for more. The looser Tuck did most of the work. With `TUCK_TORQUE` at 0, a held tick is
worth the same early or late, which helps drops most. Lever 3 was used for Perfect only, and stays
inside the brief's ±16. No mid-air force was added, and no assist cap was raised.

**Before → after** (window, Perfect band in brackets; Phase 2 used ±12 Perfect and −40/+28 fail
limits):

| Level | Objective | Phase 2 | Phase 3 | Override (Phase 3 additions in bold) |
| --- | --- | --- | --- | --- |
| 1 Yard | Flat ground | 45–53 (49–51) | 57–69 (62–67) | — |
| | Up on the box | 48–56 (52–54) | 62–73 (67–71) | — |
| | Off the platform | 40–46 (42–44), double 86–92 | 49–60 (53–58), no double | — |
| 2 Rooftops | Warm-up | 45–53 (49–51) | 57–69 (62–67) | — |
| | **First front flip** | new | 55–68 (60–66) | front |
| | Onto the air-con | 48–57 (53–55) | 63–75 (68–73) | — |
| | Across the alley | 45–53 (49–51) | 59–70 (63–68) | vx 1.6 |
| | Down a floor | 40–47 (43–45), double 87–94 | 50–61 (54–59) | — |
| 3 Site | Onto the blocks | 49–57 (53–55) | 59–70 (64–69) | **vy 6.2** |
| | Land on the ramp | 46–53 (50–52) | 60–71 (64–69) | — |
| | Over the trench | 45–53 (49–51) | 59–70 (63–68) | vx 2.0 |
| | **Front off the scaffold** | new | 43–54 (48–53) | front, vx 1.6 |
| | Off the scaffold | 39–45 (42–44), double 86–92 | 48–59 (52–57) | — |
| | Stick the girder | 42–49 (46–48), double 89–95 | 54–65 (58–63) | — |
| 4 Harbour | Mind the gap | 45–53 (49–51) | 57–69 (62–67) | vx 2.0 |
| | Container top | 46–55 (51–53) | 60–71 (65–70) | vy 6.4 |
| | **Front flip the water** | new | 55–68 (60–66) | front, vx 2.6 |
| | Down the slip | 44–52 (48–50) | 56–68 (61–66) | — |
| | Double off the stack (double required) | 85–91 (87–89) | 94–102 (96–101) | **spin 60** |
| | The last bollard | 45–53 (49–51) | 57–69 (62–67) | vx 1.6 |
| 5 Night | Roof to roof | 45–52 (49–51) | 57–69 (62–67) | vx 2.6 |
| | Up to the sign | 47–53 (50–52) | 58–69 (63–67) | vy 6.6 |
| | Pitched roof | 44–52 (48–50) | 56–69 (61–66) | — |
| | Tower double (required) | 83–88 (85–87) | 94–103 (97–101) | **spin 58** |
| | Double to the ledge (required) | 83–88 (85–87) | 94–103 (97–101) | vx 1.6, **spin 58** |
| | **Front flip the gap** | new | 49–62 (54–60) | front, vx 2.6, vy 6.6 |
| | Flat-ground double (required) | 91–96 (93–95) | 84–91 (86–90) | vy 6.6, **spin 72** |

Singles now succeed over 12–14 holds (about 0.2 s), 5–7 of them Perfect; doubles over 8–10, 5–6
of them Perfect.

**Layout changes:**
- The night sign ledge and its zone are 2.0 m wide (were 1.8): hold 58 landed 0.09 m past the
  edge.
- A harbour crate moved from x 13.3 to 12.6 to clear the front flip's take-off.
- The night's last roof starts at x 49.4 (the gap is 2.4 m, was 3.0) so the front flip clears it
  with margin.
- `JUMP_LIMITS.spin` rose from 55 to 75: the looser tuck needs 58–72 for doubles. Overrides above
  55 had been silently clamped.

**What level 1 keeps and loses:**
- It keeps the same zones and reach, with backflips only and no overrides.
- It loses the optional doubles, which no longer fit at default spin: flat ground tops out at 469°
  (backflip) and 504° (front flip).
- There are now no optional doubles anywhere. A double exists only where it is required and has a
  spin override.

## 2. Landing limits: Sloppy re-measured

Method: the grade limits are widened in memory only. Then many touchdowns are played from fresh
worlds: 20 different stand times × every hold length, at 8 backflip objectives (flat ground,
steps up, drops, a slope, the girder) and 4 front-flip objectives. Survival is counted per 3° bin
of the touchdown angle. Rule: a limit sits where at least 90 % of touchdowns in its bin stay up.

| Bin | Backflip, under | Backflip, over | Front flip, under | Front flip, over |
| --- | --- | --- | --- | --- |
| 18–21° | 113/113 | 83/85 | 69/69 | 56/59 (95 %) |
| 21–24° | 116/116 | 90/93 (97 %) | 51/51 | **26/39 (67 %)** |
| 24–27° | 121/121 | **69/77 (89.6 %)** | 74/74 | 21/55 |
| 27–30° | 116/116 | 44/73 | 66/66 | 14/50 |
| 30–33° | 119/128 (93 %) | 36/74 | 51/56 (91 %) | 6/50 |
| 33–36° | **105/127 (83 %)** | 23/71 | 51/68 (75 %) | 0/42 |

The resulting limits:
- **`GRADE.sloppyUnder` 33** (was 40), for both tricks.
- **`GRADE.sloppyOver` 24** (was 28), so over-rotation goes straight from Good to a fail.
- **The front flip's own `grade.sloppyOver` is 21.** An over-rotated front flip pitches forward
  onto the face.

Changing the Land pose's lean did not move these numbers: the capped landing assist decides. The
Phase 2 problem of −30..−40° "Sloppy" landings staying up only about 60 % of the time is gone.

## 3. Tricks (Stage 2)

A trick is data (`TRICKS` in `tuning.js`):

| Field | Meaning |
| --- | --- |
| `id`, `name` | the name is shown in the HUD |
| `spin` | +1 turns backwards relative to facing, −1 forwards |
| `travel` | −1 pushes backwards, +1 forwards |
| `poses` | `jump` / `tuck` / `open` |
| `jump` | default `{ vy, vx, spin }` |
| `grade` | optional lower fail limits |

`player.js` works with world signs: `spinDir = trick.spin × facing` and
`travelDir = trick.travel × facing`. Rotation, tilt, the spin torque and the take-off all use
them. The front flip reuses the backflip's poses and default jump. As before, the only forces are
the motors, the take-off velocity change and the spin impulse (`TUCK_TORQUE` is 0). Nothing sets
an angle or position mid-air, and the assist still acts only while standing, landing and in
`done`.

**Backflip unchanged:** after the refactor every backflip window was identical to the Stage 1
measurement (0 ticks of difference). The test file pins all 23 windows to ±1 tick.

**Objectives:**
- An objective's optional `trick` field defaults to `'back'`.
- One front flip in each of levels 2–5, as listed in the table above.
- Harbour's front flip crosses 2 m of water, and Night's crosses a 2.4 m gap; both are forward
  jumps across a pit.
- Lessons from placing them:
  - An under-rotated front flip leans back toward its take-off. Off the scaffold this made it fall
    into the wall, until a vx 1.6 take-off moved the landing away from the wall.
  - Over-rotated front flips land about 0.5 m short of the middle ones.

**HUD:** the objective box has a second line: the trick's name, plus an arrow turning the way the
body will turn on screen. The front flip is shown in yellow. The cue is lit at the spawn and
grows during the crouch; in the air it fades, where the live rotation score takes over.

## 4. Stars

Same method as Phase 2:
- **two** = the sum of the lowest Good score in each objective's widest single window (its
  double window where a double is required), rounded down to 100.
- **three** = 90 % of the sum of the lowest Perfect score in each objective's best window,
  rounded down to 100.

| Level | ★★ (Phase 2) | ★★★ (Phase 2) | Good sum | Perfect sum | most possible |
| --- | --- | --- | --- | --- | --- |
| The Yard | 4,300 (4,300) | 5,300 (7,200) | 4,314 | 5,924 | 6,310 |
| Rooftops | 7,100 (5,700) | 8,800 (8,900) | 7,156 | 9,778 | 10,438 |
| Building Site | 8,500 (7,200) | 10,600 (12,500) | 8,595 | 11,784 | 12,570 |
| Harbour at Dusk | 10,000 (8,700) | 12,400 (10,800) | 10,093 | 13,782 | 14,564 |
| Night City | 14,500 (13,100) | 17,700 (16,100) | 14,520 | 19,764 | 20,606 |

Why the thresholds moved:
- Three stars got cheaper where optional doubles disappeared.
- Levels 2–5 have one more objective each, which raises their sums.

**Saved stars are never lowered.** `save.js` stores stars and only ever raises them; it never
recomputes them from a best. A Phase 2 save with 2 stars at a best below the new two-star threshold
still shows 2 stars. This was checked in a test and in the browser. The save format is unchanged
(v2).

## 5. Sound (Stage 3)

`js/audio.js` builds every sound with WebAudio (oscillators, one shared noise buffer, filters,
gains), with no files and no ambient loop. Two buses feed the master volume: `game` (the world) and
`ui` (menu clicks and the result jingles).

| Moment | Sound |
| --- | --- |
| crouch / take-off | low thump / rising noise sweep and tone |
| in the air | a looping filtered-noise whoosh whose pitch and level follow the torso's angular speed |
| touchdown | sub thud + noise, scaled by the hips' speed (2–10 m/s), plus a 4-note chime (Perfect), a 2-note ping (Good) or a scuff (Sloppy) |
| body / crate contacts | a knock scaled by relative speed: at most one per tick from the game, ≥ 60 ms apart and ≤ 8 per second, and held back for 0.1 s after a landing |
| fails | wipeout; a splash in water-themed pits (harbour), a falling whistle in other pits |
| "Not enough spin" / outside the zone | falling two-note figures |
| objective complete | two rising notes |
| level complete / failed | one rising note per star (three stars: a full chord) / a falling three-note jingle |
| menus | a tick when the keyboard moves the focus, a click on a button |

Rules:
- The `AudioContext` is created only by `unlock()`, which is called from the first
  pointerdown / keydown / touchend / click, and only while sound is on.
- Behind every menu the game bus is faded out, world sounds are refused and the whoosh is stopped.
- When the tab is hidden, the context is suspended.
- Every source disconnects its chain when it ends.

The physics and player additions are read-only:
- the impact log in `physics.js`
- the `impact` and `crouch` events
- `impact` on `touchdown`

The solved windows did not change.

**Settings:**
- Key: `stick-the-landing.settings` = `{ "sound": true, "volume": 0.6 }`.
- `settings.js` sanitizes it (booleans only, volume clamped to 0–1) and falls back to the defaults
  if it is unreadable.
- It is a separate key from progress, and neither code path writes the other.
- UI: **Sound: on/off** and a volume slider on the start screen and the pause menu, plus `M`
  anywhere. The volume curve is v² × 0.8.

## 6. Tests and evidence

**Game tests:** `node --test tests/music/stick-the-landing.test.mjs` passes **44/44** in about
45 s, which is well under the 90 s limit, so no split is needed.

New tests:
- the window targets on every objective
- no flat-ground double
- the backflip window table (±1 tick)
- trick data
- front-flip direction and travel (facing either way)
- front flips in levels 2–5, one across a pit
- kept stars
- settings sanitized and kept apart from progress
- audio as a no-op in Node
- audio against a stand-in WebAudio: no context before a gesture, nodes released, the whoosh
  stopped by spin 0 / pause / hidden / mute, impacts rate-limited, jingles allowed over menus
- the sound events

Rewritten tests (Phase 3 changed what they measured on purpose):
- The grade boundaries: over-rotation has no Sloppy band now.
- The scripted jump hold: 47 → 63 ticks.
- "Holding longer rotates more": holds moved to the new window.
- Level 1's optional-double test: replaced by the 12-tick check and the no-flat-double test.
- Level 1's Phase 1 timing pin: replaced by the targets and the window table.
- Objectives per level: 4–6 → 4–7.

**Full suite:** `node --test tests/music/*.test.mjs` passes **790/790**: the Phase 2 baseline of
779 plus 11 new tests.

**Browser** (headless Chromium, local static server; no console errors or warnings in any run):
- **The whole campaign by keyboard** from a fresh save, every objective at the middle of its
  Perfect band. All 27 objectives were landed on the first try (26 Perfect, 1 Good), including the
  four front flips and the four required doubles. The result was 3 stars on every level:
  5,537 / 10,132 / 12,150 / 14,204 / 20,172, saved as v2. The cue read *Backflip* or *Front flip*
  with the right turning direction at every spawn.
- **Sound calls** were instrumented with a wrapper around `audio.play`:
  - crouch, take-off, land and complete fired on every flip;
  - knocks fired, rate-limited;
  - splash in the harbour water, the fall whistle in a night gap, wipeout on fails;
  - "Not enough spin" fired on a single on the tower double;
  - the failed jingle fired on losing all lives;
  - menu select clicks fired.

  The star jingle was refused in the first campaign run because the result screen counts as
  paused. That was fixed (jingles use the ui bus), and a re-run confirmed it plays.
- **Audio lifecycle:**
  - Before any gesture, no context exists.
  - With sound off, a click does not create one.
  - Turning sound on with a click creates it.
  - Pausing mid-flip stopped the whoosh, nothing played while paused, and live nodes dropped to 0.
  - A simulated hidden tab suspended the context, and showing the tab resumed it.
- **Settings:** M and the button toggle sound. A volume of 0.35 with sound off survived a reload
  (start and pause sliders agree), and the progress key was byte-identical throughout.
- **A Phase 2 save** (yard 3★ at 7,300; rooftops 2★ at 6,000; site 3★ at 12,600) loaded with its
  stars kept and was left untouched.
- **Phone** (iPhone 13 emulation, portrait and landscape): menus by tap; a touch-and-hold flip in
  each orientation (one Perfect, one over-rotated: the CDP touch timing is coarse); audio started
  from the tap.
- **5-minute soak on Night City, sound on:**
  - 82 flips (landed, failed and paused mid-air every 9th), 11 level ends.
  - 18,071 frames at 59.9 fps on average: median 16.7 ms, p99 16.8 ms, 10 frames over 20 ms
    (max 83 ms, at level restarts).
  - Live audio sources sampled every 30 s stayed at 0–7 while 1,688 were created, and were 0 at
    the end. The whoosh was never left running while paused. The JS heap was 14 MB.

**Not tested:**
- **Real devices and other browsers** (iPhone Safari, Android Chrome, desktop Firefox and Safari)
  were not tested. Firefox and WebKit are not installed here, and nothing was downloaded.
  `TESTING.md` is the manual checklist for them.
- **Nobody has listened to the sounds.** Headless runs prove that the right calls fire, at the
  right moments, with no leaks. Whether they sound good, and the volume balance between them, are
  untested.

**Screenshots:** in the session scratch folder, not in the repo:
- the cue at the spawn and in the crouch (rooftops, site, harbour, night front flips)
- level complete for every level
- the start screen and pause menu with the sound row
- the level select with a Phase 2 save
- iPhone portrait and landscape: start, in the air, next objective

## 7. Known issues

- **Over-rotation** has no Sloppy band: a Good landing turns into a fail at +24° (+21° for the
  front flip). That is where the body stops surviving, so the grade now says so, but the jump from
  "Good" to "Wipeout" can surprise.
- **Front flips** are a little harder at the margins: their landings survive less when
  over-rotated, and an under-rotated one leans back toward the take-off.
- **Pits rarely kill.** The take-off distance is fixed per objective, so a mistimed flip usually
  still crosses and fails on the far side.
- **A stray one-tick success** exists at hold 27 on the night pitched roof. It is harmless.
- **World history:** outcomes at the very edge of a window can depend on it (earlier ragdolls in
  the same world), so a hold can be one tick off in a long session.
- **iOS audio:** iOS may need the ring switch on to hear web audio. The unlock listens to
  pointerdown, touchend, click and keydown; none of this has been tried on a real iPhone.
- **The sound mix** is untested by ear (see above).
- **The crouch** often lifts the feet slightly (a consistent hop).
- **Portrait on a phone:** the 16:9 game frame is small, with wide bands.

**Is it fair?** By the numbers, yes:
- Every single can be landed over a 0.2 s range of release times, with a Perfect range of
  0.08–0.12 s.
- Grades match what the body survives, at 90 % or better.
- Stars only rise.
- Saves migrate.

Holding for about a second and releasing within a fifth of a second is learnable. The level-1
"feel" was only judged through scripted and headless play, though, not by a person with a finger.
Real-device play is the open question.

## 8. Simplifications and assists (unchanged in Phase 3)

- All 16 parts and 15 hinges are kept. Parts never collide with each other.
- **The balance assist is not pure physics.**
  - Standing, landing and the post-landing pause get a capped whole-body upright torque.
  - Landing and the post-landing pause also get a capped horizontal force that pulls the centre of
    mass over the feet.
  - Nothing is applied in the air beyond the take-off velocity change and the spin impulse.
  - The caps are unchanged.
- The jump is a velocity change on every part, not legs pushing off the ground.

## 9. Tuned values (all in `js/tuning.js`)

None of these come from another game; all were chosen and measured here. The research supplied
only:
- the body size (1.82 × 0.34 m)
- the 16 parts and 15 hinges
- the head (±45°) and lower torso (−15..135°) limits
- gravity
- the 1000-per-360° score
- the camera frame (11.8 × 6.6 m) and offset (1.94 m)

| Value | Setting | Why |
| --- | --- | --- |
| Part masses | 73 kg in total | rough human proportions |
| Motor torque | hip/knee 1500, belly 900, chest 700, ankle 500, shoulder 160, neck 90, elbow 90, wrist 25 N·m | legs at 800–900 buckled on landing |
| P-controller | gain 16, max 18 rad/s, 0.6° deadband | a standing body can sleep |
| Crouch | 0.22 s, weak (×0.6), shallow | consistent take-off state |
| Jump (default) | 5.7 m/s up, 1.15 m/s along the trick's travel | — |
| Spin (default) | 45 N·m·s over 0.12 s | spread so the joints keep up |
| **Tuck pose** | hip 100, knee −112, belly 28, chest −18, shoulder 58, elbow 70 (Phase 2: 110 / −125 / 30 / −20 / 55 / 80) | 4.6° per held tick instead of about 7 |
| **Tuck torque** | 0 (Phase 2: 20) | equal value for every held tick; wider windows on drops |
| Open pose | unchanged (arms overhead) | a slower Open narrowed the windows |
| **Grades** | Perfect ±14 (was ±12), Good ±24, fail beyond +24 / −33 (was +28 / −40); front flip +21 | §1 and §2 |
| **Jump override limits** | vy 4.8–6.6, vx 0.6–2.6, spin 35–75 (spin was 35–55) | doubles need 58–72 |
| Balance assist | kp 900, kd 480, cap 260 standing / 1500 landing; pelvis force cap 520 N | unchanged |
| Camera | follow 0.14 s x / 0.22 s y; frames the zone; parallax per theme | unchanged |
| Timers | land settle 0.5 s, limp 1.5 s, result 1.1 s, rest-on-knees 0.5 s | unchanged |

## planck.js

`planck` **1.5.1** from npm (`registry.npmjs.org/planck/-/planck-1.5.1.tgz`, sha512 checked against
the registry), file `dist/planck.mjs` (ES module, unminified; 1.5.1 ships no minified ES module).
One change: the last line, a `//# sourceMappingURL` comment pointing at a map file that isn't
vendored, was removed (402,646 → 402,610 bytes). License: `vendor/planck-LICENSE.txt` (MIT).

## Release status

Nothing has been committed or pushed. No zips, release or deploy were made. All three phases are
uncommitted on branch `claude/nice-pasteur-ft6e3g`, so the commit holds the whole game.

**Added:**
- `stick-the-landing/index.html`, `README.md`, `HANDOFF.md`, `TESTING.md`, `css/style.css`
- `stick-the-landing/js/`: `audio.js`, `config.js`, `game.js`, `hud.js`, `input.js`, `levels.js`,
  `main.js`, `physics.js`, `player.js`, `ragdoll.js`, `render.js`, `save.js`, `scoring.js`,
  `settings.js`, `themes.js`, `tuning.js`
- `stick-the-landing/tools/solve.mjs`
- `stick-the-landing/vendor/planck.mjs`, `vendor/planck-LICENSE.txt`
- `play/public/banners/stick-the-landing.svg`
- `tests/music/stick-the-landing.test.mjs`

**Modified:**
- `play/public/games.json`: one entry.
- `pages.html`: one link.
- `offline-files.json`: regenerated; it adds the banner and the 22 game files, 990 URLs in all.

**Proposed commit message:**

```
Add Stick the Landing: a one-button ragdoll flip game

A physics ragdoll (planck.js 1.5.1, vendored) backflips and front flips
through a five-level campaign: hold to tuck and spin, let go to open up,
land on your feet in the zone. Original content throughout.

- Five themed levels with pits, slopes and required doubles; 1-3 stars
  per level derived from a solver (tools/solve.mjs); per-level v2 save
  with migration from the first save format
- Timing windows of 12+ ticks for singles (5+ Perfect) and 8+ for doubles;
  landing limits set where 90% of touchdowns stay up
- Tricks as data: a front flip objective in levels 2-5
- Synthesised WebAudio sound (no files), started on the first gesture,
  silent when paused or hidden; on/off and volume saved separately
- Keyboard, mouse and touch; works in portrait and landscape
- Site listing, banner and offline file list
- 44 tests (tests/music/stick-the-landing.test.mjs); manual device
  checklist in stick-the-landing/TESTING.md
```

(When you commit, add your usual trailers.)
