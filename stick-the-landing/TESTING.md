# Stick the Landing: manual test checklist

Automated tests (`node --test tests/music/stick-the-landing*.test.mjs`) and headless Chromium cover
the rules, physics, saving and the sound logic. They cannot hear anything, and they do not run on
real phones or in other browsers. Go through this list on each of:

- [ ] iPhone, Safari (portrait and landscape)
- [ ] Android phone, Chrome (portrait and landscape)
- [ ] Desktop Firefox
- [ ] Desktop Safari

Open `/stick-the-landing/` from the live site (or a local static server). Use a private window, or
clear the site's storage first, so you start from a fresh save.

## 1. Sound starts only after a tap

- [ ] The page loads silently: no sound before you touch, click or press a key.
- [ ] Tap **Play**: you hear a click. (iPhone: the ring / silent switch mutes web audio on some
      iOS versions; check with it on ring.)
- [ ] Start level 1 and flip: a crouch thump, a take-off whoosh, a spinning whoosh that rises
      and falls with the spin, a landing thud, then a chime on a Perfect, a two-note ping on a
      Good or a scuff on a Sloppy, and a short "ding" when the objective counts.
- [ ] Fail a landing (tap briefly): a wipeout and knocks as the body hits the ground. Knocks are
      not machine-gun fast and never get loud enough to clip.
- [ ] Falling into a gap between roofs (Night City has the widest) gives a falling whistle; falling
      into the harbour's water (for example overshooting the slip way, Harbour objective 4) gives
      a splash. Pits rarely catch a mistimed flip, so this can take a few tries.
- [ ] Night City, objective 4 ("Tower double"): a single flip in the zone gives "Not enough spin"
      with a falling two-note sound.
- [ ] Finish a level: a jingle with one rising note per star (a fuller chord for three stars).
      Lose all lives: a sad three-note jingle.
- [ ] In menus, moving with Tab / arrow keys ticks, pressing a button clicks.

## 2. Silence when paused or hidden

- [ ] Pause mid-flip (❚❚ or Esc): the whoosh stops at once and the world is silent. Only button
      clicks play in the pause menu.
- [ ] Resume: the sound comes back on the next flip.
- [ ] Switch to another tab or app mid-flip, wait, come back: nothing played meanwhile, the game is
      paused, nothing is stuck (no endless whoosh). Lock the phone and unlock it: same.

## 3. Mute and volume persist (and never touch progress)

- [ ] Start screen: **Sound: on** and the volume slider. Press **M** (keyboard): it reads
      **Sound: off** and the slider greys out. Press M again: on. Tap the button: off.
- [ ] Set the volume to about a third, turn sound off, reload: still off, the slider still at a
      third (start screen and pause menu agree).
- [ ] Turn sound back on from the pause menu: the next flip is heard at the lower volume.
- [ ] Your stars and bests are the same before and after all of this.

## 4. Touch-and-hold timing

- [ ] Hold a finger anywhere on the game (not on a button): the player crouches at once and keeps
      tucking while held; lifting the finger opens up immediately. No zoom, text selection,
      callout menu or scrolling while holding.
- [ ] Level 1, objective 1: a hold of a bit over one second (about 1 s from the press) lands it.
      Landing Perfect a few times in a row feels possible, not like luck.
- [ ] A quick second tap while still in the air re-tucks (you can tuck again).
- [ ] Two fingers at once, or a finger that slides off the screen, do not leave the button stuck
      down.
- [ ] The trick cue under the objective name shows **Backflip** or **Front flip** (yellow) with
      an arrow turning the way the body will; it is bright at the spawn and while crouching.

## 5. Portrait and landscape

- [ ] Rotate during play and in every menu: nothing is cut off; the menus fill the screen. In
      landscape the game frame stays 16:9 with bands; in portrait it fills the screen (section 15).
- [ ] Landscape on a small phone: the level select, the result screen (with stars and the
      objective list) and the pause menu with the sound row all fit or scroll, and every button
      can be reached.
- [ ] The volume slider can be dragged with a finger without starting a flip.

## 6. Saves persist

- [ ] Finish level 1: level 2 unlocks; stars and best show on the level select.
- [ ] Close the tab (or the browser), reopen: same unlocks, stars and bests.
- [ ] If you had a save from before this update (Phase 2): every level keeps the stars it had,
      even where the new thresholds are higher.
- [ ] Safari private window: the game works; it is fine if progress is lost when the window
      closes, but nothing errors.

## 7. The whole campaign

- [ ] Play all five levels through, including the four front flips (Rooftops 2, Building Site 4,
      Harbour 3, Night City 6) and the required doubles. Note anything that feels unfair, any
      objective where you cannot tell why you failed, and any frame drops (Night City is the
      largest level).

## 8. Shapes (Phase 4)

- [ ] A fresh save: the chip under the score shows **Tuck** lit, **Pike 🔒 5★** and
      **Layout 🔒 10★**. Tapping a locked shape, or pressing 2 / 3 / Q / E, changes nothing.
- [ ] Tap **Pike** on the chip with a finger (once you have 5 stars): it lights, the cue reads
      "Pike backflip", and the player does **not** crouch. A press anywhere else still flips.
- [ ] Mid-flip the chip is dimmed and ignores taps and keys; it works again at the next spawn.
- [ ] The level result that takes you past 5 (then 10) stars shows "New trick unlocked" once;
      replaying a level never shows it again.
- [ ] Reload: the chosen shape is still chosen. Stars and bests are unchanged.
- [ ] Each shape, both directions: the pike folds at the hips with straight legs, the layout stays
      straight. Does the layout feel worth choosing? Note where it cannot land (step-ups, the
      3 m scaffold).

## 9. World 2 (Phase 5)

- [ ] A fresh save: the **World 2** tab shows its levels locked and the line "World 2 opens after
      level 5 is finished and with 10 ★ in total". Q / E and tapping the tabs switch worlds.
- [ ] With World 1 done but under 10 stars: level 6 reads "Needs 10 ★ in total".
- [ ] Bounce Park: the bed dips under the crouch and springs back after the take-off, with a
      "boing". The take-off is visibly higher than from the ground.
- [ ] The Quarry: the ferry, lift and cart move smoothly (no jitter on a 120 Hz screen), a faint
      dashed line shows each path, and a low hum follows a moving platform near you and stops in
      the pause menu. Landing on a moving platform keeps you standing. Miss one and fall in: the
      platforms start again from their start.
- [ ] Moon Base: the flight is slow and floaty; a triple and a quadruple are possible; the popup
      says "Triple!" or "Quadruple!".
- [ ] Big Top: on a "Pike only" objective the chip shows only **Pike** and the cue reads "Pike
      backflip · Pike only"; your own shape comes back on the next free objective and after a
      reload.
- [ ] The Summit at 0.8 gravity: everything above together. Note the hardest objective.

## 10. Bonuses (Phase 6)

- [ ] Land two Perfects in a row: the HUD shows "Streak ×2 · next +20%" and the popup adds
      "Streak ×2 +10% → +…". A Good, a miss or a wipeout clears it.
- [ ] Finish a level: the result shows Base score, Streak bonus, Lives bonus (lives × 250) and
      Total; the stars match the base score against the thresholds shown; the best shows the total.
- [ ] An old save (from before this update): its bests stay until beaten; its stars stay.

## 11. Practice (Phase 6)

- [ ] Level select → **Practice: on** → a level → an objective. No hearts, no score; "Practice"
      shows in the HUD. Practice never changes the level select's stars or bests.
- [ ] After a landing or a wipeout the result line appears; **R**, a tap or Space retries at once
      (that tap does not start a flip). Note whether the line ("Released at hold … · Perfect is … ·
      Lands …") helps you hit the window.
- [ ] **S** or the ½× button: slow motion; the whoosh and the timing still feel matched; the frame
      rate stays smooth. A hold that is Perfect in slow motion is Perfect at full speed too (in
      ticks, the line shows the same hold).
- [ ] On The Quarry the line says the timing depends on the platform (outcome only).
- [ ] `Esc` → **Leave practice** returns to the level select.

## 12. Tutorial (Phase 6)

- [ ] A fresh save: **Play** starts the tutorial. The prompts change as you press, hold, pass
      about 200° and let go. Too early / too late / missed are explained. One landing finishes it;
      the last card appears; **Let's go** opens the level select. No life is lost and nothing is
      saved but that the tutorial was done.
- [ ] **Play** again goes straight to the level select. **How to play** replays the tutorial;
      **Skip tutorial** (on screen, and `Esc` → Skip tutorial) leaves it.
- [ ] By touch: the Skip button does not start a flip; a hold anywhere else does.

## 13. Outfits (Phase 6)

- [ ] Start screen and level select: eight swatches; two open on a fresh save, the others show
      🔒 and their stars. Tap, click, and arrow keys inside the row choose an open one; the player
      behind the menu changes colour at once. Locked ones do nothing.
- [ ] Crossing 5, 10, … 30 stars shows "New outfit unlocked" once. Gold (30 ★) looks gold.
- [ ] Reload: the outfit is kept.

## 14. Stats (Phase 6)

- [ ] **Stats** on the start screen: flips, landings by grade, misses, wipeouts, pit falls, best
      rotation, longest streak, levels and time, for Campaign and Practice.
- [ ] Play a little, reload: the numbers are kept. **Reset stats…** asks first; Cancel keeps them;
      Yes zeroes them, and the level select's stars and the sound settings are unchanged.

## 15. Portrait phone pass (Phase 6)

On a phone held upright (iPhone Safari and Android Chrome), with every outfit at least once:
- [ ] The HUD is a band across the top (score / lives, shape chip, ½× in practice, ↺ ❚❚, then the
      objective) and never covers the player at the spawn, the zone or the flag.
- [ ] The Yard 3 (a drop), Rooftops 5, Night City 1 and 6, The Quarry 1–3 (moving zones: the
      whole path is visible), Moon Base 4 (the triple: the flight stays on screen) and The Summit
      1–2: spawn and zone are both visible at the spawn.
- [ ] Tap anywhere below the HUD flips; tapping the chip or a button never does. The safe areas
      (notch, home bar) do not hide anything.
- [ ] Rotate to landscape mid-level: the original framing comes back; rotate again: portrait.
- [ ] The tutorial prompt and the practice line sit under the HUD and stay readable.

## 16. Backgrounds, a visual pass per level (Phase 7)

On a desktop browser (High) and on a phone held upright, visit each level's first objective and
check:
- [ ] The Yard, Rooftops, Building Site, Harbour at Dusk, Night City, Bounce Park, The Quarry, Moon
      Base, Big Top and The Summit each look like their old selves (the same colours and time of
      day), with several layers of background moving at different speeds as the camera moves.
- [ ] Reload: each background is exactly the same as before.
- [ ] The player, the trick cue and the zone (with its flag) are never covered. Foreground
      silhouettes at the bottom edge fade as you pass them.
- [ ] Pits read as dangerous (dark, with a bright lip). Zones are easy to see against every sky.
- [ ] Moving details: blinking windows (Rooftops, Night City), aircraft lights, crane hooks
      (Building Site), glints on the water (Harbour), birds, and weather (rain in Night City, snow
      on The Summit, confetti in the Big Top).
- [ ] Rotate the phone: portrait and landscape both look right, with no gaps at the edges.

## 17. Effects and replays (Phase 7)

- [ ] A fast spin leaves a faint trail. Landings kick up dust in the surface's colour; a hard
      landing shakes the view a little. A Perfect flashes at the feet; a double bursts.
- [ ] In the campaign, a double (Moon Base 2), a triple (Moon Base 4), and the third Perfect in a
      row (The Yard) each show the result, then a slow replay ("Replay" badge, letterbox) with a
      closer camera and a short pause at the top of the flight. The next spawn waits for it.
- [ ] Any key, click or tap skips a replay at once. Pause and the HUD's buttons still work during
      one.
- [ ] Score, lives, stars and the saved best are the same whether you watch or skip.
- [ ] **Replays: off** (start or pause screen) stops automatic replays, and stays off after a
      reload.
- [ ] Practice: no automatic replays. After an attempt, V or **▶ Watch the replay** plays it, and
      the button works again afterwards. The tutorial never replays.
- [ ] With the system's Reduce Motion setting on: no shake and no automatic replays.

## 18. Quality and a phone on Low (Phase 7)

- [ ] **Quality: Low** (start or pause screen): no weather, trail or birds; fewer layers; flat
      terrain colours; the same framing. It stays Low after a reload.
- [ ] On a mid-range phone, play every level on Low: smooth (about 60 fps), with nothing missing
      that matters for play. Try High as well and note whether it stays smooth.
- [ ] On a slow device on High, after a few seconds of stutter the game switches to Low once and
      says so. Choosing High again afterwards is kept.
- [ ] Play for 5 minutes with many replays: no growing slowdown.

## 19. World 3 on a phone (Phase 8)

Reach World 3 (level 10 completed and 20 ★; or load a save with Worlds 1-2 done).
- [ ] The level select has a third tab, **World 3**, locked with "opens after level 10 is finished
      and with 20 ★" until then. The total reads ★ x / 45.
- [ ] Play levels 11-15 on a phone in portrait and in landscape. Every objective can be landed; the
      ceiling and the skylight of an interior objective are in the portrait frame.
- [ ] **The wall fade.** At the spawn of a glass objective (Glass Street 3, Office Block 3 and 4,
      The Atrium 2, Night Shift 3 and 4, Penthouse 2 and 4) the building's outer wall fades to
      see-through within about half a second, so the room is visible before the take-off. It stays
      see-through until the next objective. Objectives outside a building (and Glass Street 4, on
      the shop's roof) show it solid again.
- [ ] **The continuous shot.** From take-off to landing there is no cut, no black frame and no
      pause, live and in the automatic replay that follows. The replay starts from the run-up and
      pans smoothly; it never shows a solid wall in front of the player.
- [ ] The glass breaks with shards that fall and lie on the floor; the shards in the replay look
      the same as live. After a fail and on the retry, the pane is whole again.
- [ ] **The shatter sound**: a crack and a short tinkle as the pane breaks, again when the replay
      reaches the break, and nothing while paused or with the tab hidden.
- [ ] A head or back hitting a ceiling (try a long hold in Office Block 2) is a crash; flying
      through the glass itself never is.
- [ ] On Low quality: fewer shards and no light cones, still smooth.

Write down the device, OS and browser version for each run, and anything that differs from this
list.
