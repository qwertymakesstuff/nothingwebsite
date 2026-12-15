# Stick the Landing: handoff (after Phase 8: glass, building interiors, the skylight flip, World 3)

Phases 1-6 are live on `main` (37cba38). Phase 7 is committed as 82f8532 on
`claude/stick-the-landing-phase7` (pushed, not merged). **Phase 8** is uncommitted on
`claude/stick-the-landing-phase8` (made from 82f8532), as the brief requires: nothing committed,
pushed or merged, no PR, no zips, no deploy.

## Phase 8 summary

### Acceptance criteria
| # | Criterion | Result |
| --- | --- | --- |
| 1 | Glass: a sensor with no force; breaks on first overlap with a `glass` event; never touching / torsoHit / feet / rest; a head through glass is no crash; never a spawn or landing; reset every spawn; crates pass through and break it | **pass** (tests: identical flights tick by tick on 5 flights, a crate's fall identical, physics-level classification, 8 setpieces with no fail; browser: pane whole after a fail) |
| 2 | Interiors: facade drawn only, floors and ceilings are terrain, interior drawn in code; ceiling hits crash; `surfaceY` ignores ceilings; headroom on every hold of every window | **pass** (tests; headroom on every other hold of every World 3 window: 0.3 m or more on every Good-or-better hold of every main window; least 0.01 m (bounding box, no contact) on one outlying pike hold, see known issues) |
| 3 | Wall fade 1 → 0.15, held while the player or the zone is inside, back to 1 for outside objectives; drawing only | **pass** (tests on the rule and through the renderer; browser strips) |
| 4 | Setpieces: a glass objective in every World 3 level, 2+ roof → skylight → floor flips, 1+ side-window entry; drops survive with the unchanged assist | **pass**: 4 skylight flips (one a double), 4 window entries; drops measured first (below), the assist untouched |
| 5 | World 3: levels 11-15, downtown / interior themes in the Phase 7 scene format, 4-7 objectives (4 each), the window targets, `replay: { from: 'spawn' }` on setpieces, gate level 10 + 20 stars, derived stars, a third tab, x / 45 | **pass** |
| 6 | Deterministic shards from the `glass` event, identical in replays; a synthesised shatter with a tinkle tail, on the game bus | **pass** (tests; browser strips; the sound itself was not heard: TESTING §19) |
| 7 | Replay: pane state per tick, the longer setpiece segment, memory reported, a path camera in one continuous move with the wall kept faded | **pass** |
| 8 | Framing: landscape unchanged; portrait extended to ceilings and skylights; existing objectives frame exactly as before | **pass** (World 1-2 frames hash-identical to Phase 7) |
| 9 | Windows data: new level file in `WINDOW_SOURCES`, `js/windows.js` regenerated once at the end, World 1-2 entries identical | **pass** (regenerated once, 1,479 s; the 10 World 1-2 level entries are identical to 82f8532, compared entry by entry and by the pinned hash `f7b07bca`) |

"Pass" means it was run: Node tests, the solver, or scripted play in headless Chromium. None of
it was checked on a real phone or by hand (TESTING §19 lists what to check).

### Glass and contact rules (`js/physics.js`, `js/game.js`)
- A pane is a static **sensor** box (`addGlass`), with userData `{kind: 'glass', def, broken}`.
  - A sensor exerts no force.
  - The contact listeners skip sensors when counting `touching`, impacts, torso/head hits, feet
    and rest.
  - So glass can never be a crash, a landing, a foot contact or a rest. A head through a pane is
    not a crash.
- On its first overlap with any dynamic body (a player part or a crate), the pane is marked broken
  and queued. `Game.step` then emits `{type: 'glass', id, x, y, vx, vy, crate, tick}` once per
  pane.
- Crates pass through panes and break them, and never bounce off. This is documented in
  `world3.js` and tested, though no World 3 level has a crate near glass.
- Panes are never a spawn or landing surface. `surfaceY` and the spawn helpers read terrain only;
  a test checks every World 3 spawn and zone against terrain.
- `spawn()` resets every pane (`resetGlass`) and the shards. This covers every new objective,
  retry, fail and restart, and was checked in the browser after a crash.
- **Proof of no force:** each of the 5 glass flights is identical tick by tick with and without
  its panes (every part position and velocity), and so is a crate's fall.

### Building format (`js/world3.js`)
- A level may have `buildings: [{id, x, w, floor, roof, wall, interior, skylight?, left?, right?, mezzanine?}]`.
  `shell()` turns each one into:
  - a floor slab (terrain);
  - side walls with an optional opening (the piece above an opening is `ceiling: true`), each
    opening with a pane `${id}-left` or `${id}-right`;
  - a roof (`kind: 'roof', ceiling: true`), split around the skylight, with the pane `${id}-sky`;
  - an optional mezzanine floor.
- Floors and ceilings are terrain, so they collide.
  - A head or torso on a ceiling is a crash, as on any terrain.
  - `surfaceY(level, x)` (an open query) skips ceilings. A query from a point counts a ceiling
    only when the point is on or above it, so a spawn on a roof still finds the roof.
- The facade, the interior (back wall, props, lamps, the light from the skylight) and the panes are
  drawn in code in `js/buildings.js`. Nothing about them is physical.
- Themes gain a `building` look: `{facade, trim, pane, lit, back, floor, light, prop, propEdge, glass, glassEdge}`.
- Objectives through glass carry `glass: [paneId]` and `replay: { from: 'spawn' }`.

### Wall-fade rule (`js/buildings.js`, `js/render.js`)
- Each facade's target opacity is `FADE_MIN = 0.15` while the objective's zone is inside the
  building, or the torso is (with 0.1 m of padding). Otherwise it is 1.
- The opacity eases towards that target (time constant 0.16 s, about 0.5 s from 1 to 0.15).
- Every setpiece's zone is inside, so the wall starts fading at the spawn. The room is visible
  for the whole run-up and stays see-through through the landing. In a replay it is 0.15 on
  every frame.
- For objectives outside a building, the facade fades back to 1 (tested).
- It is display only.

### Drop survival (measured before the levels were built; the assist is unchanged)
Every press time was tried for each shape off a flat drop of the given height, with the stock
jump and the assist as shipped:

| Drop | tuck lands | pike lands | layout |
| --- | --- | --- | --- |
| 2.5 m | 92 % | - | lands (no Perfect) at 3 m |
| 3-5 m | 92-100 % | 100 % | nothing from 4 m |
| 5.5 m | 85 % | | |
| 6 m | edges of the window fail | | |

All World 3 drops into rooms are 4.5 m or less, and tuck or pike only, so no layout through
glass. In a 4.5 m skylight drop, a short pike release could land with almost no hold. Lowering
the skylight jump's `vy` to 5.0 removed this and gave the windows below.

### World 3 (levels 11-15)
Unlock: level 10 finished and 20 ★ in total. 45 ★ in all, shown as a third tab. Stars are
derived as for Worlds 1-2 and re-derived on the final code; they match. Windows are from the
final `js/windows.js`: `canLand` / `canPerfect` are the widest runs at some press time. Each
level has 4 objectives.

| Level (theme) | ★★ / ★★★ / best | Objectives: tuck land / Perfect, pike land / Perfect (ticks) |
| --- | --- | --- |
| 11 Glass Street (downtown) | 5,600 / 6,900 / 8,298 | Rooftop warm-up 15/8, 14/9 · Front flip 17/11, 18/11 · **Shop window** (side window off a balcony, front flip) 17/11, 18/11 · Off the shop 16/10, 15/9 |
| 12 Office Block (offices) | 5,700 / 7,100 / 8,432 | Open plan 15/8, 14/9 · Up on the desk 16/9, 14/9 · **Skylight** (roof → skylight → floor) 23/11, 23/11 · **Fire door** (side window, backflip) 15/8, 14/9 |
| 13 The Atrium (atrium) | 5,600 / 7,000 / 8,336 | Tower top 15/8, 14/9 · **Into the atrium** (skylight → mezzanine) 23/11, 23/11 · Lobby front flip 17/11, 18/11 · Reception desk 15/9, 14/10 |
| 14 Night Shift (nightshift) | 7,200 / 8,900 / 10,418 | Night roof 15/8, 14/9 · Double down (double) 12/8, 13/9 · **Night skylight** 23/11, 23/11 · **Late window** (side window, backflip) 15/8, 14/9 |
| 15 Penthouse (penthouse) | 8,600 / 10,500 / 12,270 | Sky deck 17/11, 18/11 · **Glass balcony** (side window, front flip) 17/11, 18/11 · Roof double 11/7, 12/8 · **Penthouse double** (skylight as a double) 16/10, 12/9 |

- **Setpieces:**
  - 4 skylight flips (Office Block, The Atrium, Night Shift, and the Penthouse double);
  - 4 side-window entries (Glass Street, Fire door, Late window, Glass balcony).
- **Targets:**
  - singles: tuck 12 / 5 and pike 10 / 4;
  - doubles: 8 / 3;
  - the window at every press time is at least 7 ticks for singles and 6 for doubles, in line
    with World 1-2, whose ordinary objectives have 6-10 ticks.

  All are met (test).
- **Layout** was optional on the warm-ups and is not pinned. It is excluded on glass objectives.
- **Scripted play** (headless Chromium, through the real loop, with the hold in the middle of each
  tuck window): all 20 objectives Perfect, every glass objective broke its pane, no lives lost,
  and no errors.

### Replays and the path camera (`js/replay.js`, `js/main.js`)
- **Recording:** the recorder stores a glass bit-mask per tick (head slot 4). Breaks in a replay
  are re-derived from mask gains, with position and speed from the recorded torso
  (`breakFromRecord`). The shards are `shardsAt` (seeded, analytic), so they are identical live
  and in replay.
- **Segment:** setpieces replay from up to `SPAWN_PRE = 90` ticks before take-off. In practice
  that is from the spawn: segments of 185-220 ticks starting at tick 1-2.
- **Memory:** 0.56-0.60 MB per World 3 replay buffer. The largest in the game is still The Yard,
  at 0.74 MB.
- **Path camera:**
  - It follows a smoothed track of the lower torso (±24 frames) at zoom 1.12, keeping the floor
    and the head in view.
  - It eases in from and out to the live view over 1.1 s.
  - The ease-out uses a constant tail rate, a fix that also smooths Phase 7 replays (they had a
    1.5 m jump when the playback speed changed).
- **Continuous-shot verification:**
  - **Test** (the real `Renderer` with a stub canvas, the replay started as in `main.js`):
    - live, the camera moves under 0.25 m per tick from take-off to landing + 30 ticks;
    - the facade is at 0.16 or less from 20 ticks before the break to landing + 30;
    - in the replay, every frame moves under 0.25 m, zoom changes under 0.02 per frame, and the
      facade is at 0.15.
  - **Browser** (all 8 setpieces, 1280×720, final code):
    - largest camera move per frame: 0.06-0.16 m live, 0.06-0.26 m in replay (the 0.26 m is on
      a 33 ms frame, following a fall at about 8 m/s);
    - the facade at 0.15 on every replay frame;
    - every setpiece Perfect, no errors;
    - strips in `/tmp/claude-0/s/115416511889/scratchpad/p8/shots/` (`s<level>-<obj>-*.png`).

  No cut, fade or pause occurs: the simulation runs throughout.
- **Sound:** `shatter` (a crack, a burst and an 8-note tinkle tail) is on the game bus, so it is
  silent while paused or hidden (tested). It plays on live breaks and on each replayed break.
  It has not been heard on a device.

### Framing
- Landscape is unchanged.
- In portrait, an objective whose zone is inside a building extends its box up to the roof, so
  the ceiling or skylight is in frame.
- World 1-2 portrait frames hash identically to Phase 7 (`087577e6`, over five aspects).
- iPhone 13 emulation: every sampled World 3 objective fits, with the run-up, skylight and zone
  in one frame.

### `windows.js` regeneration and the identity check
- `js/world3.js` was added to `WINDOW_SOURCES`, and `node tools/solve.mjs --windows` was run once,
  after the last simulation edit (1,479 s). The new source hash is `ee8a2a52`.
- The 10 World 1-2 entries were compared entry by entry against
  `git show 82f8532:stick-the-landing/js/windows.js`: all identical. A test pins them by hash
  (`f7b07bca`).
- The diff is the header hash plus 5 new entries.

### Performance (headless Chromium, no GPU, software raster)

| Case | Live | Setpiece replay |
| --- | --- | --- |
| Desktop 1280×720, High | 59.5-59.7 fps | 54.0-58.1 fps (p95 frame 17-33 ms) |
| iPhone 13 emulation, Low | 59.7-60.0 fps | 59.9-60.0 fps |
| Phase 7 double replays, High, for comparison | 60.0 | 57.7-58.3 |

Draw cost per frame (offices 3, High):
- live: 10.2 ms;
- replay: 16.8 ms, of which the Phase 7 background (`drawBack`) is 11.4 ms, against 3.4 ms live.
  The replay zoom stops the strips copying 1:1. A Phase 7 double replay is the same at 10.1 ms.
- Phase 8's own drawing: facades, panes and shards 0.2-0.3 ms; interiors about 1 ms.

### Tests
- `node --test tests/music/*.test.mjs`: **863 / 863** (846 before plus 17 in the new
  `stick-the-landing-world3.test.mjs`), 75 s in total.
- Slowest files:
  - `stick-the-landing.test.mjs` 45.5 s;
  - `features` 36.5 s;
  - `world2` 33.4 s;
  - `world3` 8.5 s.
- Changes to existing tests (made because the campaign grew from 10 levels to 15):
  - visuals: the campaign length is 15, and the "replay flag" check covers the first 10 levels;
  - features: the portrait loop covers the first 10 levels, and World 3 portrait is in world3;
  - world2: the WORLDS check covers the first two worlds, and ids are checked as unique over the
    whole campaign.

### Known issues (Phase 8)
- **Setpieces start close to their buildings**, about 2 m away and with no run. The approach is
  the stand and crouch, so the wall is already fading within 0.5 s of the spawn.
- **Skylight windows are the widest in the game** (23 ticks to land, 11 Perfect). The vy 5.0 that
  fixed the short-pike exploit made them generous. The Penthouse double is the harder variant.
- **Pike skylights have a small second Good run** at holds 61-67 (some press times), after
  over-rotation fails at 57-63. At hold 64, the body's bounding box passes 0.01 m under the
  roof edge without touching. Every other landing hold clears a ceiling by 0.3 m or more.
- **Setpiece replays on High desktop** run at 54-58 fps in software raster. Most of the cost is
  the Phase 7 background under the replay zoom (above).
- **The Phase 7 replay ease-out fix** slightly changes how existing replays hand back to the live
  view.
- **Crates through glass** are exercised only in a test level.
- An **open `surfaceY` query** over a building returns the floor inside, not the roof (by design;
  ceilings are skipped).
- The **shard count** follows the quality setting at draw time (16 High, 7 Low). A switch during
  a replay changes the count, not the motion.
- **The warm-ups reuse layouts**: several levels share the same warm-up shapes and windows.
- **No real-device testing**: no phone, GPU desktop or audio check by hand (TESTING §19).

### Does the skylight flip feel like the highlight? (honest view)
This judgement comes from numbers, screenshots and scripted play, not hands-on play.
- **The spectacle carries it.** The wall dissolves to show a lit room, the pane bursts into
  shards with a tinkle, and you land among desks under the hole. The replay then runs the whole
  thing again in one slow, wide move from the roof. It is the most distinctive moment in the game.
- **The difficulty doesn't.** The single skylights are the easiest landings in World 3. The
  Penthouse double is the one that should feel earned.
- **To make it a true highlight**, narrow the skylight windows: a smaller hole or zone, or a
  higher drop within the 4.5 m limit. Re-measure afterwards.

### Release status
- **Uncommitted** on `claude/stick-the-landing-phase8`, as the brief requires.
- **New:**
  - `stick-the-landing/js/buildings.js`
  - `stick-the-landing/js/world3.js`
  - `tests/music/stick-the-landing-world3.test.mjs`
- **Modified:**
  - `stick-the-landing/`: `index.html`, `README.md`, `TESTING.md`, `HANDOFF.md`, `tools/solve.mjs`
  - `stick-the-landing/js/`: `audio.js`, `framing.js`, `game.js`, `levels.js`, `main.js`,
    `physics.js`, `render.js`, `replay.js`, `themes.js`, `worlds.js`, `windows.js` (generated)
  - `tests/music/`: `stick-the-landing-features.test.mjs`, `stick-the-landing-visuals.test.mjs`,
    `stick-the-landing-world2.test.mjs`
  - `play/public/games.json`, `pages.html`
  - `offline-files.json` (regenerated, adding the 2 new files)
- **Proposed commit message:**

  ```
  Stick the Landing Phase 8: glass, building interiors, the skylight flip, World 3

  Breakable glass as a force-free sensor (never a crash, landing or rest; crates pass through;
  reset every spawn), building shells with terrain floors and ceilings (ceiling hits crash;
  surfaceY skips them), code-drawn interiors behind a facade that fades to see-through while the
  player or zone is inside, deterministic shards and a synthesised shatter. Setpieces replay from
  the spawn in one continuous path-camera move. World 3: five levels (11-15) with skylight and
  window entries, gated on level 10 and 20 stars (45 in all). windows.js regenerated; World 1-2
  entries, levels, stars, tuning and the v2 save unchanged. Tests: 863/863.
  ```


## Phase 7 summary (record)

### Theme format and pipeline (`js/themes.js`, `js/backdrop.js`, `js/scenery.js`)
- Each theme has a `scene`: `seed`, `sky`, `light`, `weather`, `layers` (4-6, far to near) and
  `foreground`. Ground and solids gain `texture` / `topTexture`. The format and how to author a
  theme are documented at the top of `themes.js` and in the README.
- `backdrop.js` is pure and seeded (mulberry32). `buildScene(theme)` turns each layer into
  rect / poly / circ / line primitives over an 80 m span (cosine profiles, so it tiles), plus
  moving-detail lists (blink, beacons, hooks, shimmer). It also holds the foreground items, and
  `foregroundAlpha(item, protect, near, far)` (pure geometry).
- `scenery.js` paints the scene:
  - The sky is cached per screen size.
  - Each layer is cached as a strip 1.5 screens wide, redrawn only when the camera leaves it, and
    otherwise copied 1:1 at whole pixels (`depth(L) = size ?? 0.5 + 0.8·factor`, `baseY` relative
    to a standing camera).
  - Clouds and foreground pieces are cached sprites. Stars, lights, flyers and weather (capped,
    High only) are drawn live.
  - Texture tiles are generated at their on-screen size.
  - The foreground is drawn last, faded by `Renderer.protectRects`: the player, spawn, zone with
    its flag, and pit openings.
- `render.js`:
  - Draw order: back, pits, zone back, level, platforms, crates, grade wash (High), zone, trail,
    player, effects, weather, foreground.
  - The player gets an outline in the theme's colour and High-only gradient shading.
  - Terrain is textured, with a top highlight and side shade on High; pit lips are brighter.
  - Read-only towards the game. `setOutfit`, `updateCamera` and the landscape framing are
    unchanged, as pinned by tests.

### Effects (`js/effects.js`)
- Dust: scaled by impact and coloured by the surface (`surfaceColor`).
- A Perfect flash at the feet, and a burst for 700° and up.
- Shake: capped at 0.12 m, on hard landings (impact > 6.5) and non-pit fails, and off under
  `prefers-reduced-motion`.
- Particles: 220 on High, 60 on Low.
- Trail (High): 4 ghosts, 3 ticks apart, read from the recorder. Strength `(spin − 2)/8`.

### Replay (`js/replay.js`, `js/main.js`)
- `Recorder`: a Float64Array ring of 1200 ticks.
  - Stride: 5 + 16 parts × 3 + crates × 4 + platforms × 3. At most 0.74 MB (The Yard).
  - It captures in `main.js` after each `game.step`, reading bodies only.
  - `segment(takeoff, end)` stays within one spawn (serial) and returns null once the take-off
    has left the buffer.
- `Replay`:
  - Speed: the air at 0.35×, or faster for flights longer than 5.5 s (up to about 0.5× on Moon
    Base). The crouch and the tail play at 0.7×, with a 0.45 s apex hold at 0.12×.
  - Every recorded frame is shown in order. `pose(pos)` interpolates between frames and is exact
    at whole frames.
  - Camera: blends from the live camera to a ×1.45 zoom on the torso, and is clamped so the floor
    stays in view.
- Triggers (`autoReplayWanted`):
  - campaign only, on `complete`, with the setting on and motion allowed;
  - and one of: rotation ≥ 700, a Perfect with streak ≥ 3, or `objective.replay === true`.
  The flag is read, never added to data. Practice replays only on request (V or the button). The
  tutorial never replays.
- The replay is queued at the result and starts when `pending.time ≤ RESULT_TIME − 0.6`.
  - While it plays, `main.js` does not step the game, so the spawn waits and results cannot
    change.
  - A skip is a capture listener with `stopImmediatePropagation`, except on UI targets.
  - `endReplay` resets the clock and releases input.
- Display settings: `stick-the-landing.display` `{quality, autoReplay, autoLowDone}`, sanitized,
  in `settings.js`.
  - **This was deliberately a separate key**, so `defaultSettings()` and the test that pins it are
    unchanged.
  - Auto-Low (`slowWatch`): an EMA of frame time over 20 ms for 3 s, after a 1 s grace from each
    level start or return to play. It happens once, with a notice.
  - Low caps the canvas at 1.5 px per CSS px (High: 2). Framing is in canvas pixels, so only the
    sharpness changes.

### Tests and checks (Phase 7)
- **`node --test tests/music/*.test.mjs`: 846 / 846 pass** (the Phase 6 baseline of 834, plus 12
  in the new `tests/music/stick-the-landing-visuals.test.mjs`). No existing test was changed.
- The new tests cover:
  - scene format and seeded determinism (and a different scene per theme);
  - the foreground fade geometry;
  - the ring cap and order;
  - frame-for-frame playback against a copy of the live state;
  - segments within a spawn;
  - **the sim identical** (bodies, events and results) with `renderer.draw`, effects, recording,
    replays and quality switches on or off, on Yard, Quarry and Moon (stub canvas);
  - the simulation files never import render code;
  - the trigger rules;
  - display sanitizing and the unchanged `defaultSettings`;
  - the auto-Low watch;
  - the particle and shake caps.
- Browser tests (headless Chromium in this container, software rendering, no GPU), all with no
  console errors:
  - **Replays**: Yard 65/70/56 gave a streak-3 replay of 6.3 s; tick frozen; result 8,049 /
    3 stars. Moon 66/116/106/104 gave no replay for the single, then replays for the double
    (7.3 s), the front double (7.3 s) and the triple (watched, then also skipped with X: it ended
    at once). Four Perfects, 20,296 either way.
  - **Practice**: no automatic replay; V and the button replay with the tick frozen, and the
    button works again afterwards (a bug fixed this phase). A tap skips without retrying.
  - **Replays off**: no replay, and the setting is saved.
  - **Reduced motion**: no replay, `shakeA` 0.
- **Performance** (fps from rAF; draw cost includes a forced raster flush):

  | Case | Result |
  | --- | --- |
  | Desktop 1280×720 @1×, High | 60.0 fps on all 10 levels, 0 frames over 20 ms (two runs) |
  | Phone (iPhone 13 viewport), Low | 60.0 on all levels |
  | Phone, Low, CPU throttled 4× | 48-60 (Phase 6 High under the same throttle: 44-55) |
  | Desktop @2× (2560×1440), High, no GPU | **30-47** (Phase 6: 55-60) |
  | Desktop @2×, Low | 60.0 on all levels |

  During tuning, copying the strips 1:1 instead of upscaling them took The Quarry from 11.1 ms to 6.9 ms per frame (draw plus raster, @1×). Further
  changes: the haze as sprites, batched snow, the grade cached, the Low canvas cap, and flat
  fills on Low.
- **Auto-Low**: a 20× CPU throttle on High tripped it after 7-10 s, once, with the notice.
  Switching back to High by hand stayed High under throttle and after a reload.
- **Soak**: 5 minutes, 37 replays, all 10 levels.
  - JS heap after GC stayed flat at 6.4-7.5 MB.
  - Live canvases stayed at 14-25 (3.9-7.6 Mpx), with no growth.
  - fps 54-60 per 30 s window, with dips at level switches.
- **Screenshots**, kept outside the repo in the session scratchpad
  (`/tmp/claude-0/s/115416511889/scratchpad/p7/shots/`):
  - `before-*` / `after-*` / `low-*` for every level, desktop and iPhone 13 portrait;
  - contact sheets `cmp-d-1/2.png` and `cmp-p-1/2.png`;
  - replay frames `r1`-`r6`;
  - `q-autolow-notice.png`.

### Looks, honestly
- Best: Harbour at Dusk (a sun on the water, boats, glints), The Summit (moonlit ridges and pines,
  snow), The Quarry (terraced strata), Big Top (tents and confetti) and The Yard.
- Weakest:
  - Night City is the darkest and lowest in contrast; it reads, but the layers are close in value.
  - Moon Base's ground is plain grey.
  - Rooftops' skyline is busy right behind the player, though the outline keeps the player
    readable.

### Known issues (Phase 7)
- No GPU in the test container. A retina desktop rasterising in software runs High at 30-47 fps.
  Real desktops normally rasterise canvas on the GPU, but this wasn't measured; auto-Low catches
  machines that can't keep up. Phone results come from emulation (viewport and CPU throttle), not
  real devices: TESTING §16-18.
- Moon Base replays last about 7.3 s (low-gravity flights are long), even at the faster air rate.
- Strips redraw when the camera leaves their margin (a frame of extra work). This shows as
  occasional slow frames at level starts and switches, which the soak's per-window counts include.
- Low draws at 1.5× on 3× phones: a little softer.
- Weather and stars keep moving during a replay (they are not recorded). This is intentional.

### Release status
- Uncommitted on `claude/stick-the-landing-phase7`, by request. Changed:
  - `stick-the-landing/`: `css/style.css`, `index.html`, `js/hud.js`, `js/main.js`, `js/render.js`,
    `js/settings.js`, `js/themes.js`, `README.md`, `TESTING.md`, `HANDOFF.md`;
  - new in `stick-the-landing/js/`: `backdrop.js`, `scenery.js`, `effects.js`, `replay.js`;
  - new test: `tests/music/stick-the-landing-visuals.test.mjs`;
  - `offline-files.json`, regenerated (+4 files).
- Proposed commit message:

  ```
  Stick the Landing Phase 7: layered backgrounds, effects, instant replays, quality

  Seeded, layered, code-drawn backgrounds for all 10 themes (cached parallax strips, sky, weather,
  foreground that fades near the player and zone), terrain textures and player shading; flip
  trail, landing dust, Perfect flash and burst, capped shake (off with reduced motion); instant
  replays from a ring buffer of recorded frames (doubles+, Perfect streaks of 3+, replay: true
  objectives; skippable, can be switched off, never change results); High/Low quality with a
  one-time automatic switch to Low. The simulation, level data and saves are unchanged; new
  display settings live in their own key. Tests: 846/846.
  ```

### What Phase 8 needs
- **Breakable glass**: a terrain kind whose body breaks on an impact over a threshold (a contact
  callback in `physics.js`), turning into pieces as crates (or render-only shards). That is a
  physics change, so `windows.js` must be regenerated (about 17 minutes) and the hashed sources
  will change.
- **Crashing through a window without it counting as a crash**: `game.js` needs to classify
  contacts with glass separately from head/torso fails. This is a rule change, with tests.
- **Ceilings and headroom**: terrain above the play area. `framing.js` must keep the ceiling in
  view in portrait, and `surfaceY` users must ignore ceilings. The solver must treat a head
  contact with a ceiling as a fail or a bounce.
- **One continuous shot through a building with a see-through wall**:
  - a new layer kind or level-attached "interior" drawn between the back and the level, with a
    wall that turns translucent when the player is inside (`protectRects` can give the rectangle);
  - the live camera may need a wider frame for that objective (`framing.js`, a framing change, so
    ask first);
  - the replay camera must allow a longer segment (raise `REPLAY_CAP` or the segment cap) and
    avoid cutting inside walls.
- **`replay: true` setpieces**: add the flag to the new objectives' data; the triggers already
  read it. Consider `replay: { from: 'spawn' }` for shots longer than take-off to landing.
- **World 3**: new themes reuse the scene format. Possible new layer kinds: interiors, glass
  towers with reflections. A third `worlds.js` entry needs star gates.
- **Render, camera and replay extensions**:
  - the recorder must also capture glass shards (more bodies: the stride grows; the cap may need
    cutting);
  - `Replay.camera` needs a path mode for the continuous shot;
  - `render.js` needs a back-to-front pass for interiors;
  - the effects need a glass-shatter particle kind.
- If Phase 8 changes physics, re-run `node tools/solve.mjs --windows` and re-check every pinned
  window.

## Phase 6 summary (record)

### Bonuses (`js/scoring.js`, `js/game.js`)
- Streak: `streakPercent(n) = min(50, 10 × (n − 1))` for the n-th Perfect in a row in one level
  attempt; `streakBonus(base, n) = round(base × pct / 100)` on that landing. Reset by any landing
  that is not Perfect (Good, Sloppy, outside, short), any fail, and `R` after leaving the ground
  (giving up mid-flip; `R` at the spawn keeps it).
- Lives: `livesBonus(lives) = 250 × lives` at level complete.
- `Game`: `baseScore` (landing points), `bonus.streak`, `bonus.lives`, `score` (the total),
  `streak`, `bestStreak`. A `complete` event keeps `points` = the base points and adds `bonus`,
  `pct`, `streak`, `total`. `levelComplete` carries `score` (total), `base`, `streakBonus`,
  `livesBonus`. Results list entries gain `bonus` and `streak`.
- **Stars from the base score only** (`recordResult(storage, progress, level, total, base)`),
  so the thresholds, their derivation and the tests that pin them are untouched; streaks and lives
  are a reward for the best, not a way to buy stars. The **best is the total**. Bests saved before
  Phase 6 were base-only and stay as they are (accepted; documented in README).
- One existing test changed: "completing all three objectives…" now checks `baseScore` = the sum
  of landing points and `score` = base + streak + lives bonus.

### Practice (`js/practice.js`, `js/game.js` mode `practice`, `js/main.js`)
- Level select toggle "Practice: off/on"; with it on, a level opens an objective list (any
  objective of an open level). `Game({ mode: 'practice', objective })`: no lives, no score, no
  results, never `levelComplete`. After an outcome it emits `attemptOver { outcome, grade,
  reason, rotation, hold, pressAt }` and waits; after `RETRY_DELAY` (0.35 s) a press respawns (that
  press does not flip); `R` respawns at any time. Pause → "Leave practice" → level select.
- Slow motion (`S`, ½× button): `FixedClock.advance(dt, 0.5)`; the same 60 Hz `game.step` runs, so
  ticks are identical (test: a whole Moon attempt through the clock at 1× and 0.5× with uneven
  frames gives the same events and bodies). The 5-step catch-up cap is the same as before.
- Feedback: `game.hold` counts ticks with the button down from the press that crouched (the
  solver's `hold`; a test checks they agree), `pressAt` the ticks after the spawn (the solver's
  `wait`). The line "Released at hold N · Perfect is A–B · Lands C–D" (+ "let go later/earlier")
  comes from `js/windows.js`; moving-zone objectives show the outcome only.

### Window data (`tools/solve.mjs --windows` → `js/windows.js`)
- Found while play-testing: **the windows depend on when you press.** The standing body sways for
  about 6 s after a spawn (it settles near tick 350), so a press at 0.8 s instead of 0.5 s moves a
  window by 1–3 ticks (The Yard 2: Perfect from hold 67 pressing at 0.5 s, from 68 at 0.33 s,
  and 68–69 not Perfect (Sloppy or Good) pressing at 1 s or 2 s). Showing
  only the 0.5 s windows told a player "68 is Perfect" when it graded Good. Fix (data only, no
  simulation change): each entry is solved for presses at 15, 30, 45, 60, 75, 90, 120, 150 and 180
  ticks, and stores `perfect` / `lands` (holds that work at **every** sampled press) and
  `canPerfect` / `canLand` (at **some**). The line shows the "every" ranges, or the "some" ranges
  marked "sometimes" when none work every time; a hold in a "some" range adds "Perfect only for
  some press timings".
- 0.5 s (wait 30) is the reference press that scans every hold; the others scan its landing range
  ± 8 ticks. `WINDOWS_SOURCE` is an FNV-1a hash of config, tuning, levels, world2, worlds, physics,
  player, ragdoll, scoring, game and planck; the features test fails if it is stale and re-solves
  three entries exactly. Generation takes about 17 minutes (1,013 s) (single thread).
- Shapes with no landing hold at any sampled press (the line reads "No hold lands"; pinned as
  `NO_LANDING` in the features test): layout at The Site 4, The Harbour 5, Night City 4 and 5,
  Bounce Park 1, 3 and 4, Moon Base 3 and 4, The Summit 1; pike and layout at Night City 7 (the
  flat-ground double, the known Phase 4 gap). All are the known "no window" cells of the tables;
  every objective still has at least one shape that lands.

### Tutorial (`js/tutorial.js`, `js/game.js` mode `tutorial`)
- First press of Play when `settings.tutorialDone` is false; "How to play" replays; Skip on screen
  and in the pause menu. `Game({ mode: 'tutorial' })` plays The Yard objective 1: no lives
  (fails respawn after the usual limp), `tutorialDone` event after one landing in the zone.
- `Tutorial` is fed events and `{ state, held, rotation }`: press → hold → release (held past
  `LET_GO_AT` = 200°, about 11 ticks before The Yard's sure-Perfect holds, enough to react) →
  land; `explainResult` for every outcome. Writes only `tutorialDone`.

### Outfits (`js/outfits.js`, `render.js` `setOutfit`)
- Classic (the old colours), Teal (0 ★), Lime 5, Berry 10, Storm 15, Violet 20, Sunset 25,
  Gold 30 (`finish: 'gold'`, a gold palette and a gold swatch). Each is seven colours (hoodie,
  pants, shoes, hair, each with a far-side shade); the skin is shared. `PART_COLORS` is built from
  the outfit; nothing else in the renderer changes.
- Settings: `outfit` (sanitized to a known id) and `seenOutfits` (the once-only "New outfit
  unlocked" notice, like `seenUnlocks`). `activeOutfit(id, stars)` falls back to Classic when the
  saved one is locked. Pickers on the start screen and level select (radio buttons; click, tap,
  arrow keys within the row).

### Stats (`js/stats.js`)
- Key `stick-the-landing.stats` = `{ version: 1, campaign, practice }`, each `{ flips, landings:
  { perfect, good, sloppy }, missed, wipeouts, pits, bestRotation, bestStreak, levels, time }`.
  `countEvent` (takeoff, complete, short / outside, fail by reason, levelComplete in the campaign),
  `addTime` (real seconds while the game runs, not menus or pause). Practice and the tutorial count
  under `practice`. Saved every 10 s of play, on every screen change, on hide and on pagehide.
- Sanitized (non-negative finite numbers, wrong version → zeros). Reset from the Stats screen only
  after "Yes, reset stats"; it writes zeros to this key only.

### Portrait camera (`js/framing.js`, `render.js`, `css/style.css`)
- Rule: when the canvas is taller than wide, the world is drawn below the HUD band (its height is
  measured each frame) in a view `w = max(7, box width + 1.2, box height × aspect)` metres wide,
  where the box covers the spawn (±0.5 m, 1.9 m tall) and the zone over its platform's whole path.
  The camera is still sideways on the box (clamped inside the level's walls); vertically the ground
  sits 1.2 m above the bottom, it rises when the head nears the top and follows a pit fall.
- All 46 objectives fit at four phone shapes (test). Widened beyond 7 m: Night City 1 and 6
  (7.3), Moon Base 4 (7.1), The Quarry 1 (8.7) and 3 (9.8), The Summit 1 (8.5) and 2 (8.7). No
  objective needed a fallback.
- HUD in portrait: one wrapped band (mode / score, lives, chip, ½×, ↺, ❚❚; then the objective),
  outside the play area; the trick readout, grade popup, tutorial prompt and practice line sit
  just under it. Landscape: `this.portrait` is false and the camera and scale are the old code
  path (`scale = w / 11.8`, centre at h / 2; a test pins it).

### Tests and checks (Phase 6)
- `node --test tests/music/*.test.mjs`: **834 / 834 pass** (813 before Phase 6 + 21 in the new
  `stick-the-landing-features.test.mjs`), about 55-65 s. Two existing tests were updated (the
  summed score now includes the bonuses; the default settings gained three fields); every pinned
  window, star threshold and physics test is unchanged and passes.
- Browser play-test (headless Chromium, local server, scripted input; screenshots were kept out
  of the repo): tutorial on a fresh save (prompts, explained early fail with 5 lives kept, finish
  card, `tutorialDone`, replay from How to play, skip from pause and by touch); a 3-Perfect streak
  at The Yard (popups "Streak ×2 +10 %" and "×3 +20 %", breakdown 6,182 + 619 + 1,250 = 8,051,
  3 stars from the base, best 8,051); practice (feedback line, let go later / earlier, R and tap
  retry, slow-motion Perfect at 59-61 fps, the moving-zone line, Leave practice, progress
  untouched); outfits with seeded saves (locks, click, arrow keys, persistence, gold at 30 stars,
  unknown id → Classic); stats (counts, persistence, cancel, reset leaves progress and settings);
  iPhone 13 portrait on The Yard 3 and The Rooftops 5 (drops), The Quarry 1 (ferry) and the Moon
  triple at hold 171, plus a campaign HUD and tap-anywhere. No console errors in any run.
- Fixed during the play-test: a quick tap (down and up between two frames) did not retry in
  practice, so `main.js` now retries on the press itself (`retryOnPress`, ignoring UI targets);
  the tutorial prompt showed behind the finish card; a grade popup from the last run carried into
  the next level (`hud.clearPopup()` in `useLevel`).
- The features test's "Good only" holds come from the solver at wait 30, not from `windows.js`.
  `main.js`, `hud.js` and `render.js` are not in `WINDOWS_SOURCE` (they do not touch the
  simulation), so the UI fixes did not invalidate the data.

### Feel, honestly
- The streak is the best addition: chaining Perfects at The Yard gives a clear "one more" pull,
  and judging stars on the base keeps the star rules honest.
- Practice is genuinely useful for learning a hold: the line says exactly how far off you were,
  and slow motion makes the release readable. Its weak spot is that "hold 65" is an abstract
  number; players learn by feel, and the ranges shift a tick or two with press time, which the
  line now admits ("sometimes").
- The tutorial gets a new player through the first flip and explains each failure in one line.
  It teaches one objective only: pike, layout, trampolines and platforms are left to the final
  card and to the levels. Whether its "Let go" prompt timing suits a real thumb was not tested
  on a device.
- Portrait is playable and nothing overlaps, but the player is small at 7+ m wide; the wide
  World 2 objectives (Quarry 3 at 9.8 m) feel distant on a phone.

### Known issues (Phase 6)
- The windows move with the press time (above): the practice line is right for presses 0.25–3 s
  after the spawn; outside that a "Perfect" hold can grade Good. The physics is signed off, so the
  sway stays.
- Bests from before Phase 6 are base-only, so a returning player's first replay usually sets a
  "new best" without playing better.
- Practice slow motion halves the real time only: the sounds (whoosh, landing) play at normal
  speed and pitch, which can feel slightly detached at 0.5×.
- A locked outfit's saved id stays in the settings (it plays as Classic) and comes back by itself
  once its stars are earned.
- Portrait was checked in headless Chromium with iPhone 13 emulation only: Safari's dynamic
  toolbar, the notch and the home bar need a real device.

## Phase 5 record

### World model
- `js/worlds.js`: `WORLDS = [{ id: 1, levels: LEVELS, stars: 0 }, { id: 2, levels: WORLD2, stars: 10 }]`
  and `CAMPAIGN` (every level, World 1 first). `LEVELS` (levels.js) is still World 1 only, so
  World 1's data and every Phase 4 test are untouched.
- Unlocks (`save.js lockReason`): level n+1 needs level n with 1+ star; a world's first level
  also needs the world's `stars` in total. `totalStars` counts every level (shape unlocks stay at
  5 and 10 stars). The reason is returned (`{ level }` / `{ stars }`) and shown on the select.
- Level select: one world at a time with tabs (click / tap, or `Q` / `E`, no wrapping), stars
  per world and in total (x / 30), and a lock line under the tabs while a world is shut.
- The progress save is unchanged (v2, `{ best, stars }` per level id). No new settings.

### Trampolines
- Terrain `kind: 'trampoline'`: an ordinary static box. An objective whose spawn stands on a bed
  (`trampolineAt`) takes off with `source: 'trampoline'`: `jumpParams` uses `TRAMPOLINE.vy` (8.0)
  and clamps `jump.vy` to `TRAMPOLINE.limits.vy` [6.6, 9.0]; vx and spin keep `JUMP_LIMITS`. It
  is the same one velocity change at take-off as from the ground: nothing else is added.
- A bed is never a landing zone (the tests check). **Choice:** a body that comes down on a bed in
  the air treats it as solid ground (it is a plain box); there is no bounce on landing.
- Drawn as a frame, legs, springs and a bed line that dips during the crouch and springs back
  (a damped wobble over the first ~0.5 s of flight); a "boing" plays on a bed take-off. Drawing
  only: the body never moves.
- Measured: from a bed at the default 8 m/s a tuck reaches 660° at most, so no default double.

### Moving platforms
- `level.platforms: [{ id, x, y, w, h, to: { x, y }, speed, pause }]` (x, y = bottom-left).
  A kinematic box going to `to` and back on a half-cosine speed profile with top speed `speed`
  (clamped to `PLATFORM_MAX_SPEED` 1.5 m/s) and `pause` s at each end.
- Its position is a pure function of `game.clock` (ticks since the spawn). Each tick, before the
  physics step, `drivePlatform` sets the velocity that carries it to the path point one tick
  later. It is never teleported, except `resetPlatform` on every spawn / respawn (with the clock
  back to 0). The tests check that every platform is on its path every tick, under the speed
  limit, and runs identically twice.
- `finish.on: '<id>'`: the zone is given at the platform's start and `game.zone` moves it with
  the platform, so the landing is judged in the platform's frame. Every spawn is on static ground.
- A faint dashed path line with dots at its ends, hazard stripes on the deck, and a motor hum
  (`audio.hum`, game bus, stops when paused / hidden / muted) scaled by the speed of a platform
  within ~20 m.
- The balance assist is unchanged; landings on moving platforms survived in every measured window
  (up to 1.3 m/s).

### Gravity
- `level.gravity` (default 1): `createWorld` scales `GRAVITY`, clamped to `GRAVITY_LIMITS`
  [0.4, 1.0]. Moon Base 0.5, The Summit 0.8; World 1 is unchanged (tested).
- `AIR_TIMEOUT` (4 s) is untouched; the longest Moon flight (vy 6.6) is about 2.7 s.
- Rotation of 1060°+ is a triple: objective text "(triple!)", "Not enough spin … needs a triple",
  and the popup tag "Triple!" (1420°+ "Quadruple!"). The trick score is linear (3,000 per 1080°).

### Shape restrictions
- `objective.shapes: ['pike']` (or several). `game.choice` is the player's own shape, `game.shape`
  the one in play: the choice if allowed, else the first allowed one. `setShape` accepts only
  allowed shapes and only updates `choice` (and main.js only saves `settings.shape`) at an
  unrestricted objective, so the player's own shape comes back at the next free objective.
- The chip hides shapes that are not allowed; the cue reads "Pike backflip · Pike only".
- 3 pike-only objectives (Big Top 1 and 3, The Summit 3) and 2 layout-only (Big Top 2 and 4).

### Levels and windows
Holds in ticks from the press (60 Hz), from `tools/solve.mjs` / the tests' tables: window
(P = Perfect run). Timed objectives (zone on a platform): the window at the best press tick, the
press tick, and the run of press ticks (step 3-6 grid) whose windows are all 8+ ticks.

| Level | Objective | Tuck | Pike | Layout |
| --- | --- | --- | --- | --- |
| 6 Bounce Park | First bounce | 43-54 (12) P47-52 | 39-50 (12) P43-48 | — |
| | Bounce up (1.2 m block) | 48-59 (12) P52-57 | 45-56 (12) P49-53 | 1-23, no P |
| | Front bounce (vx 2.0) | 38-49 (12) P43-48 | 26-41 (16) P34-40 | — |
| | Bounce double (vy 9, spin 60) | 85-94 (10) P88-92 | 89-99 (11) P92-97 | — |
| 7 The Quarry | Catch the ferry (1.0 m/s) | 58-70 (13) P63-68 @31, presses 1-52 | 56-67 (12) P60-65 @7, 1-49 | n/m |
| | Going up (lift, 0.8 m/s) | 63-76 (14) P68-74 @217, 1-355 | 60-72 (13) P64-70 @217, 25-349 | n/m |
| | Head to head (cart, 1.3 m/s) | 58-69 (12) P62-67 @157, 139-175 | 55-65 (11) P58-64 @157, 145-169 | n/m |
| 8 Moon Base (0.5 g) | One small step (vy 4.8, spin 35) | 57-72 (16) P63-69 | 49-62 (14) P53-60 | — |
| | Moon double | 110-121 (12) P113-119 | 108-119 (12) P111-117 | 155-161, no P |
| | Front double | **104-111 (8) P104-109** | 100-108 (9) P100-107 | — |
| | Big air (triple; vy 6.6, spin 75) | triple 100-108 (9) P102-106; quadruple 163-173 (11) P167-172 | 135-145 (11) P138-143 | — |
| 9 Big Top | Pike in the ring (pike only) | — | 55-65 (11) P59-64 | — |
| | Layout off the stand (layout only) | — | — | 1-46 (46) P1-41 |
| | Pike bounce double (pike only) | — | 89-99 (11) P92-97 | — |
| | Layout in the ring (layout only) | — | — | 52-87 (36) P70-82 |
| 10 The Summit (0.8 g) | Bounce single (vx 1.6) | 28-40 single, 109-121 (13) P113-119 double | 22-35 (14) P24-32 | — |
| | Last ferry | 52-64 (13) P56-62 @55, 1-91 | 49-60 (12) P52-58 @43, 1-91 | — |
| | Pike off the peak (pike only) | — | 87-97 (11) P90-95 | — |
| | Summit double (vy 8.4, spin 55) | 83-91 (9) P85-89 | 85-95 (11) P88-93 | 150-159, no P (probe) |

Targets met: every tuck single 12+ / 5+ P, pike single 10+ / 4+, doubles and the triple 8+ / 3+,
layout-only 8+ / 3+, every timed objective 10+ press ticks at 8+ ticks. "—" = not allowed or not
needed; "n/m" = not measured; the layout has no target on unrestricted objectives and cannot land
most of World 2 from a bed. The tightest is the Moon front double: exactly 8 ticks (tuck).

### Stars (derived as in World 1; README)
two = Σ lowest Good of each objective's window; three = 90 % of Σ lowest Perfect of its best
window; both rounded down to 100. Tuck, or the first allowed shape; a timed objective at its best
press.

| Level | ★★ | ★★★ | most possible |
| --- | --- | --- | --- |
| Bounce Park | 7,200 | 8,800 | 10,332 |
| The Quarry | 4,300 | 5,300 | 6,336 |
| Moon Base | 11,800 | 16,000 | 18,328 |
| Big Top | 8,500 | 10,300 | 12,135 |
| The Summit | 9,000 | 12,800 | 14,834 |

The Moon Base's best window on Big air is the tuck quadruple, so three stars there want it (or
everything else near its best: the other three at their best plus a Perfect triple is 16,312).

### Tests and checks (Phase 5)
- `node --test tests/music/*.test.mjs`: **813 / 813 pass** (798 before + 15 new), 72 s.
  `stick-the-landing.test.mjs` 52 tests about 57 s (one assertion updated: `audio.stats()` now
  includes `hum`); `stick-the-landing-world2.test.mjs` 15 tests about 39 s.
- World 1 unchanged after the refactor: solver output for all five levels and all three shapes was
  identical to Phase 4 (before the UI work); the pinned World 1 windows still pass (±1 tick).
- Headless Chromium (Playwright), with a save that has World 1 done and 10 stars: all 19 World 2
  objectives played in order by holding Space for the measured hold at the measured press tick
  (timed against the game's clock): every landing Perfect, every level 3 stars, no page errors.
  Big Top kept the saved shape (layout) through its restricted objectives and The Summit's first
  objective came back to it.
- A fresh save: the World 2 tab shows every level locked and "World 2 opens after level 5 is
  finished and with 10 ★ in total (you have 0)"; a click on a locked level does nothing. With
  World 1 done at 5 stars: "Needs 10 ★ in total".
- A pit fall from a platform: tested in Node (a late press at the ferry: `fail` / `pit`, −1 life,
  the ferry restarts its cycle).
- iPhone 13 emulation, by touch: tabs switch worlds, a tap on a level plays it; portrait and
  landscape selects fit.
- Screenshots (session scratchpad, not in the repo): each new theme at its first spawn, a bed
  crouch and launch, a ferry landing, a quadruple and a pike triple popup, the restricted chip,
  the two-world select (desktop, fresh save, 5 stars, phone portrait and landscape).
- Not done: a real phone, other browsers, listening to the sound (the boing and hum were checked
  only against the stand-in WebAudio: they play, stop and release their nodes).

### Feel, honestly (from numbers and scripted play, not by hand)
- Trampolines feel like the ground with more air: the same 12-tick singles, a little later.
- Platforms add a second timing: when to press. The ferry and lift are forgiving (50-350 press
  ticks); the cart coming toward you is the tightest press (about 0.4-0.6 s of good presses).
- The Moon is slow and floaty; holds are long (110-170 ticks), which is a different rhythm.
- Hardest objective: the Moon front double (8 ticks, the minimum) and the Moon triple for the
  tuck (9 ticks, 5 Perfect); the cart is the hardest press.
- Easiest: Big Top's "Layout off the stand" lands from a tap (46 ticks).

### Known issues (Phase 5)
- The layout cannot land most unrestricted World 2 objectives (no target; reported above).
- A tap (very short hold) from a bed still flips once (the spin is set at take-off) and lands
  Sloppy on a few objectives (pike front bounce 1-21, Summit bounce single 1-19).
- The Moon front double is exactly at the 8-tick target: a 1-tick drift fails the tests.
- The Game reuses one world across spawns; the solver uses a fresh one. Platforms and crates are
  reset on spawn, and the scripted browser run matched the solver, but the caveat stands.
- The chip and cue are read by the HUD each frame; nothing else limits shapes, so an objective
  allowing a locked shape would still play it (no World 2 objective can: it needs 10 stars).

### What Phase 6 needs
- **Tutorial and practice mode:** a guided first level (press, hold, release prompts from the
  player state) and a practice toggle that replays one objective without lives (Game already has
  `restartObjective`; lives would need a flag).
- **Streak bonus:** consecutive Perfects could multiply points; the results list already keeps
  grades per objective. Stars must be re-derived if the bonus counts toward them.
- **Lives bonus:** points for lives left at the level end, shown on the result screen; again
  re-derive stars or exclude the bonus from them.
- **Outfits:** colours are in `render.js` (`PART_COLORS`); unlocks could follow the stars like
  shapes, saved in the settings key (not the progress save).
- **Stats screen:** flips, Perfects, best rotation; needs a new sanitized settings or stats key
  (keep the progress save v2).
- **Portrait camera:** the frame is 16:9 with bands; portrait phones would want a taller view
  (`VIEW_W` / `VIEW_H` in config.js and the camera framing in `render.js`).

---

## Phase 4 record

### Shape model
A trick in play is a **direction** (`TRICKS`: back / front, set by the objective) times a
**shape** (`SHAPES`, chosen by the player). Shape fields: `id`, `name`, `pose` (held while the
button is down), optional `release` (default: the direction's `open`), `spinAdd` (added to the
take-off spin, clamped to `JUMP_LIMITS.spin`), optional `grade: { back, front }` (tighter fail
limits), `multiplier`, `unlock` (total stars). The held pose moved from `TRICKS.poses.tuck` to the
shape; nothing else in the direction changed. Release still goes to `Open` for every shape: no
release pose was added (see the layout below for why one would not help).

| Shape | Pose (Neck, Chest, Belly, Shoulder, Elbow, Hip, Knee, Ankle) | spinAdd | grade | × | unlock |
| --- | --- | --- | --- | --- | --- |
| Tuck | -18, -18, 28, 58, 70, 100, -112, 0 (unchanged) | 0 | default | 1 | 0 |
| Pike | -12, -12, 20, 65, 5, **105**, **0**, -20 (hips folded, knees straight, hands to the shins) | +10 | back `sloppyUnder: 30` | 1.1 | 5 |
| Layout | 0, 0, -5, 0, 0, -5, 0, -20 (straight, slight arch, arms by the sides) | +30 (spin 75 = the cap) | default | 1.25 | 10 |

The refactor was done first with only the tuck: the solver output was identical on every level
and all 44 tests passed before the pike and layout were added. The tuck table still holds (the
test pins all 27 objectives to within 1 tick).

### Windows per shape (holds in ticks; widest window; P = Perfect run)

Targets: pike 10+ ticks with 4+ Perfect, layout 8+ with 3+, on every single.

| Objective | Tuck (pinned) | Pike | Layout |
| --- | --- | --- | --- |
| yard Flat ground | 57-69 P62-67 | 55-65 P59-64 | 47-84 P65-81 |
| yard Up on the box | 62-73 P67-71 | 59-70 P64-69 | **74-80, no Perfect** |
| yard Off the platform | 49-60 P53-58 | 45-56 P49-54 | 1-34 P1-23 |
| rooftops Warm-up | 57-69 P62-67 | 55-65 P59-64 | 47-84 P65-81 |
| rooftops First front flip | 55-68 P60-66 | 49-63 P54-61 | 32-93 P53-93 |
| rooftops Onto the air-con | 63-75 P68-73 | 60-71 P64-70 | **73-83, no Perfect** |
| rooftops Across the alley | 59-70 P63-68 | 56-66 P60-64 | 52-87 P70-82 |
| rooftops Down a floor | 50-61 P54-59 | 47-58 P51-56 | 1-44 P1-36 |
| site Onto the blocks | 59-70 P64-69 | 57-68 P61-66 | 68-84 P78-84 |
| site Land on the ramp | 60-71 P64-69 | 57-67 P60-65 | 58-91 P72-84 |
| site Over the trench | 59-70 P63-68 | 56-66 P60-64 | 52-87 P70-82 |
| site Front off the scaffold | 43-54 P48-53 | 35-47 P40-46 | **none** (over-rotates) |
| site Off the scaffold | 48-59 P52-57 | 45-56 P48-53 | **1-23, no Perfect** |
| site Stick the girder | 54-65 P58-63 | 51-61 P54-59 | 1-64 P37-59 |
| harbour Mind the gap | 57-69 P62-67 | 55-65 P59-64 | 47-84 P65-81 |
| harbour Container top | 60-71 P65-70 | 58-68 P61-66 | 68-84 P79-84 |
| harbour Front flip the water | 55-68 P60-66 | 49-63 P54-61 | 32-93 P53-93 |
| harbour Down the slip | 56-68 P61-66 | 53-64 P57-62 | 33-82 P55-76 |
| harbour The last bollard | 57-69 P62-67 | 55-65 P59-64 | 53-84 P65-81 |
| night Roof to roof | 57-69 P62-67 | 55-65 P59-64 | 47-84 P65-81 |
| night Up to the sign | 58-69 P63-67 | 56-66 P60-64 | 63-85 P75-85 |
| night Pitched roof | 56-69 P61-66 | 53-65 P57-63 | 37-82 P55-78 |
| night Front flip the gap | 49-62 P54-60 | 42-56 P47-54 | 1-49 P1-42 |

**Pike meets its targets on all 23 singles** (10-15 ticks, 5-8 Perfect). **The layout meets its
targets on 19 of 23 and misses 4** (bold). Per the brief's "if blocked" rule these are reported,
not forced; see "Layout: the open problem" below.

**Shape versus the required doubles** (`minRotation` 700):

| Double | Tuck | Pike | Layout |
| --- | --- | --- | --- |
| harbour Double off the stack | 94-102 | 98-106 P102-106 | no |
| night Tower double | 94-103 | 98-107 P101-107 | no |
| night Double to the ledge | 94-103 | 98-107 P101-107 | no |
| night Flat-ground double | 84-91 | no | no |

No shape doubles on flat ground with the default jump (tested: tuck, pike and layout all top out
under 600°: measured flat maxima 484°, 477° and 399°).

### Grade limits per shape
Measured as in Phase 3 (section 2): grade limits widened in memory, every second hold from 1 to
110 × 12 stand times on 8 backflip and 4 front-flip objectives, touchdowns binned by |offset| in
3° bins. A limit keeps every bin inside it at 90 %+ survival.
- **Pike back under:** 27-30° 41/41, **30-33° 26/31 (84 %)** → `sloppyUnder: 30` (default 33).
  Pike back over 24-27° 96 %; front over 18-21° 90 %, 21-24° 80 % (the direction's 21 holds);
  front under 30-33° 96 %.
- **Layout:** back over 24-27° 99 %, back under 33-36° 100 %, front over 18-21° 96 %, front under
  100 % to 45°. The defaults hold; no override.
- The tuck was re-binned by the same script: back over 24-27° 100 %, front over 18-21° 95 %. Its
  back under 30-33° came out 88 % on this sample (Phase 3: 90 %+); it was left alone, as the brief
  forbids changing the tuck.

### Multipliers and why
Points = trick score × grade multiplier × shape multiplier. Rule from the brief: a Perfect layout
must never be worth more than the step from Good to Perfect on a tuck. Read as an amount: Perfect
layout − Perfect tuck = 2(m − 1) ≤ 2 − 1.5 = 0.5, so **m ≤ 1.25**. (The brief's starting ×1.3 and
×1.6 both break it.)
- **Layout 1.25**, the cap. It cannot land 4 of 23 singles or any double and cannot be corrected
  in the air, so choosing it is a bet on the objective. Where its spin fits, though, its windows
  are wider than the tuck's (the timing barely matters), so it is not harder there.
- **Pike 1.1.** Its windows match the tuck's within a tick or two. It is a little less forgiving
  under-rotated (30° not 33°) and cannot do the flat-ground double, so it gets a small bonus.
- Stars are unchanged. Bonus points make them easier for a pike or layout player.

### Layout: the open problem
- **Why it misses.** A straight body spins at almost the same rate as the `Open` pose. Holding adds
  only about 1.5° per tick backwards and 0.3-0.6° forwards; the tuck adds 4.5°. So the flip is set
  by the take-off and the air time, not by the player.
- **Where it fails.** With the most spin JUMP_LIMITS allow (75), the layout is still short on
  short-flight step-ups (box, air-con). It is already over on the long-flight scaffold drops.
  Less spin fixes the drops and breaks the step-ups, so no single `spinAdd` fits all four.
- **Release poses tried:** arms overhead and arched (no better: 1.3°/tick) and arms on the chest.
  No straight pose spins much slower than `Open`, so no release pose can give a straight body the
  tuck's control.
- **Options (none applied):**
  1. Accept it as a take-off trick and say so in the HUD (e.g. mark objectives where it cannot
     land).
  2. A "snap" release (let go into a pike to spin faster). Holding would then mean less spin, the
     opposite of the other shapes.
  3. Per-objective shape rules, which are part of Phase 5's "shape-required objectives".
  4. A wider spin range for the layout alone (changes JUMP_LIMITS: not allowed in Phase 4).

### Unlocks and settings
- Unlocks come from the stars already saved (`totalStars`, `shapeUnlocked`, `unlockedShapes`,
  `newUnlocks` in `save.js`): pike at 5, layout at 10. A save that already has them gets them at
  once (and no notice).
- The "New trick unlocked" line shows on the level-complete screen when a result crosses a
  threshold, once per shape.
- Settings key `stick-the-landing.settings` gains two sanitized fields:
  - `shape`: the last chosen shape, any known id; an unknown one becomes `tuck`, and a locked one
    plays as tuck.
  - `seenUnlocks`: known ids only, deduplicated, in `SHAPE_ORDER` order.
- The progress save is still v2 and byte-identical. A test checks it, and a browser run with a
  Phase 3 save showed the same string before and after play.

### Controls
- `Q` / `E` cycle through the open shapes; `1` `2` `3` pick one.
- The Tuck · Pike · Layout chip sits under the score and lives. Its buttons are ignored by the flip
  input (`isUiTarget`, now pure and tested), so a tap on it never flips.
- Changes are allowed only while standing at a spawn (`Game.canChangeShape`); mid-flip the chip
  dims and ignores input. A change plays the menu move (key) or select (tap) sound.
- The cue reads "Pike backflip" and the like. The popup reads "Perfect! / Layout backflip ×2
  ×1.25 / 1,007 → +2,518". The level-complete list names the trick.
- Lives: `LIVES` 3 → 5 (`config.js`, the HUD placeholder).

### Tests and checks (Phase 4)
- `node --test tests/music/*.test.mjs`: **798 tests, 798 pass** after removing three stray probe
  files I had written to the repo root (the first run: 797/798; the offline manifest test saw
  them). Up from 790: the game file has 52 tests (44 + 8 new). The final full run took 69 s; the game
  file alone takes 53 s (52 tests), under 90 s, so no split is needed.
- New tests:
  - shape data and pose validity (the tuck is exactly Phase 3's)
  - the points formula
  - pike and layout windows: targets on paper, edges ±1 tick re-run, a Perfect at each middle
    with the shape multiplier, the layout's four misses pinned, the double table
  - no flat-ground double for any shape
  - unlock thresholds and the one-time notice rule
  - settings sanitizing, with progress byte-identical
  - input: the shape keys, a chip press never holding the button, Input on a stand-in target
  - shape changes only at a spawn, kept across a restart and the next objective
- Updated tests: lives (5), settings defaults (+2 fields), trick poses, the pinned tuck table (+4
  front flips).
- **Browser** (headless Chromium, `127.0.0.1`), all run:
  - From a fresh save: locked chip; the keys and taps refused. The whole of levels 1-4 by keyboard:
    rooftops crossed 5 stars (the pike notice), harbour crossed 10 (the layout notice). A yard
    replay showed no notice. `seenUnlocks` saved, and the shape survived a reload.
  - A Phase 3 save with 11 stars: all shapes open at once, no notice, progress byte-identical.
    Each shape both ways (yard flat, rooftops front flip) landed Perfect with the right popup and
    multiplier. Mid-air key and chip changes were refused. 60 fps by rAF count.
  - iPhone 13 emulation (touch): tapping the chip changed the shape and never crouched; a locked
    tap did nothing; a 120 ms finger press on the chip did not flip, on the canvas it did.
  - No console errors or warnings in any run.
- **Not tested:** real phones and desktop Firefox/Safari, and the feel by a person (see
  `TESTING.md` section 8).
- Screenshots (not in the repo): each shape mid-air, the cue, the chip locked / open / busy, the
  unlock notice, the popups, and phone landscape and portrait.

### Feel, honestly (from the numbers and scripted play)
- **Pike:** plays like the tuck with a slightly different rhythm (about 2 ticks earlier) and a
  different look. It is a fair, low-risk ×1.1.
- **Layout:** relaxed where it works, since almost any hold lands. Where it fails, nothing the
  player does helps. So it is worth choosing on roughly 19 objectives for ×1.25, and a trap on the
  rest. That is a knowledge check, not a skill check. Option 1 or 3 above would make it honest to
  the player.

### Known issues (Phase 4)
- The layout misses its targets on 4 singles (above).
- The chip is in the top-left on every screen size. On a small portrait phone it reaches toward the
  objective box but does not overlap it (checked in iPhone 13 emulation).
- A shape saved in the settings but locked (e.g. the progress save was cleared) plays as tuck. The
  settings still remember it, so it comes back once unlocked.

### What Phase 5 needs
- **Trampolines / moving platforms:**
  - a new terrain kind in `levels.js` and bodies in `physics.js` (kinematic for platforms)
  - the solver's fresh-world assumption breaks with moving parts: attempts must start at a fixed
    phase, and `game.js` reset logic must restore platform phase
  - a trampoline changes the take-off, so `jumpParams` and the JUMP_LIMITS checks in the tests need
    a launch source.
- **Low gravity:**
  - gravity is global in `physics.js` (`createWorld`) and assumed by the tuned spin numbers
  - per-level gravity means re-solving every window, and maybe per-level `spinAdd` scaling.
- **Shape-required objectives:**
  - add `shape: 'pike'` (or a list) to objectives
  - `Game.setShape` / `canChangeShape` and `main.js chooseShape` must force or restrict it
  - the HUD cue and chip must show it
  - the `short` / `outside` style message for the wrong shape
  - the tests' window tables need per-objective shape entries.
  - This is the natural home for the layout (option 3).
- **A second world:**
  - `LEVELS` is one flat list, and stars, unlocks and level select assume one sequence
  - `totalStars` (shape unlocks) and `isUnlocked` would need a world index
  - the save stays v2 if world levels keep unique ids.

---

# Phase 3 record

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

Phases 1-3: `main` (3c02734). Phase 4: 6921846 on `claude/stick-the-landing-phase4`. Phase 5:
bd2862e on `claude/stick-the-landing-phase5` (pushed). **Phase 6 is uncommitted** on
`claude/stick-the-landing-phase6`: nothing committed, pushed or merged; no zips, release or deploy.

**Changed since `main` (Phases 4-6; compare with `origin/main`, as the local `main` ref here is an older commit):**
- `stick-the-landing/`:
  - new in Phase 5: `js/world2.js`, `js/worlds.js`
  - new in Phase 6: `js/practice.js`, `js/tutorial.js`, `js/outfits.js`, `js/stats.js`,
    `js/framing.js`, `js/windows.js` (generated)
  - `index.html`, `css/style.css`, `README.md`, `HANDOFF.md`, `TESTING.md`
  - `js/`: `audio.js`, `config.js`, `game.js`, `hud.js`, `input.js`, `levels.js`, `main.js`,
    `physics.js`, `player.js`, `render.js`, `save.js`, `scoring.js`, `settings.js`, `themes.js`,
    `tuning.js`
  - `tools/solve.mjs`
- `tests/music/stick-the-landing.test.mjs` (Phases 4-6), `tests/music/stick-the-landing-world2.test.mjs`
  (new in Phase 5), `tests/music/stick-the-landing-features.test.mjs` (new in Phase 6)
- `play/public/games.json`, `pages.html`: the description line
- `offline-files.json`: regenerated

**Phase 6 changed** (for its own commit): the six new `js/` files above,
`tests/music/stick-the-landing-features.test.mjs`; `index.html`, `css/style.css`, `README.md`,
`HANDOFF.md`, `TESTING.md`; `js/config.js`, `game.js`, `hud.js`, `main.js`, `render.js`,
`save.js`, `scoring.js`, `settings.js`; `tools/solve.mjs`; `tests/music/stick-the-landing.test.mjs`
(the summed-score test and the default settings); `play/public/games.json`, `pages.html`;
`offline-files.json` (+ the six new files).

**Proposed Phase 6 commit message:**

```
Stick the Landing: tutorial, practice, bonuses, outfits, stats, portrait

- Streak bonus (+10% per Perfect in a row, up to +50%) and 250 per
  life left; the result shows base, streak, lives and total. Stars are
  judged on the base score; the best stores the total
- Practice: any objective, no lives, nothing saved, instant retry, 0.5x
  slow motion (real time only; identical ticks), and a hold readout
  from solver data (tools/solve.mjs --windows -> js/windows.js,
  sampled over press times)
- Tutorial on the first Play (skippable, replayable from How to play):
  prompts follow the player and explain each miss
- Eight outfits unlocking from 0 to 30 stars (colours only; gold last)
- Stats screen on its own key, with a confirmed reset
- Portrait phones: a taller view framing every objective's spawn and
  zone below the HUD; landscape unchanged
- Physics, levels, stars and the v2 progress save unchanged
```

**Before merging, test on real devices** (TESTING.md sections 10-15): portrait on an iPhone
(Safari toolbar, notch, home bar) and an Android phone, including the moving-zone and Moon
objectives; touch retry and Skip in practice and the tutorial; slow-motion smoothness and sound;
outfit swatches and stats on a small screen; whether the practice line helps real players hit
the window; and a returning player's old save (bests, stars, settings carried over).
