# made here (missing.website/made)

An itch.io-style shelf for games made on the site.

- `/made/` — the shelf: every listed game from `games.json`, with search and tags.
- `/made/studio.html` — the owner-only studio. Sign in with the same GitHub token as the blog studio, then
  write a game in the code editor (with live preview and starter templates) or upload one (a .zip, an .html
  file or a whole folder, e.g. a Godot/Unity/GameMaker web export), fill in the page details and press publish.
- Publishing makes one commit on `main`:
  - `<slug>/index.html` — the game's page (title, play button, fullscreen, description, controls, tags),
    built by `page-template.js`. Don't edit it by hand; republish from the studio.
    Game pages have their own storefront-style look (`game.css`), separate from the rest of the site;
    after changing the template, rebuild existing pages by republishing them from the studio.
  - `<slug>/play/…` — the game's own files (`play/index.html` for games written in the studio).
  - `<slug>/cover.png` (or .jpg…) — the cover picture.
  - `made/games.json` — the list the shelf reads.
- **Download only** (third tab): for games people download instead of playing in the browser. Its page shows
  download buttons, the cover and screenshots instead of a play area. Any game, web or not, can list downloads
  (files go in `<slug>/downloads/`, under 90 MB each; bigger ones can be added as links) and up to 8 screenshots
  (`<slug>/shots/`). `<slug>/downloads/` is left out of the offline bundles.
- **No build yet** (fourth tab): publishes the page before there's anything to play, with a "not out yet"
  box where the game will go. Later, edit it, pick another tab and add the build; the address stays.
- Every game has a **status** (completed, in development, on hiatus, canceled) and an optional "expected" note,
  shown as a badge on its page and its shelf card. The shelf can filter by status.
- **Keys & locked builds** (bottom of the editor): upload builds only key holders can download, make keys
  and revoke them. These live on the key server (`keys-worker/`, keys.missing.website), never in this public
  repository. Players redeem keys at `/made/library.html` (the game page's "have a key? redeem it" button,
  shown when that option is ticked); the game then stays in their library.
- Edit republishes the same address; unpublish deletes `<slug>/` and its entry (the files stay in git history).
- An address can't be one that the site already uses (any existing top-level folder or page).
