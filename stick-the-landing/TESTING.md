# Stick the Landing: manual test checklist

Automated tests (`node --test tests/music/stick-the-landing.test.mjs`) and headless Chromium cover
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

- [ ] Rotate during play and in every menu: nothing is cut off; the menus fill the screen; the game
      frame stays 16:9 with bands.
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

Write down the device, OS and browser version for each run, and anything that differs from this
list.
