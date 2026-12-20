# made here (missing.website/made)

An itch.io-style shelf for games made on the site.

- `/made/` — the shelf: every listed game from `games.json`, with search and tags.
- `/made/studio.html` — the owner-only studio. Sign in with the same GitHub token as the blog studio, then
  write a game in the code editor (with live preview and starter templates) or upload one (a .zip, an .html
  file or a whole folder, e.g. a Godot/Unity/GameMaker web export), fill in the page details and press publish.
- Publishing makes one commit on `main`:
  - `<slug>/index.html` — the game's page (title, play button, fullscreen, description, controls, tags),
    built by `page-template.js`. Don't edit it by hand; republish from the studio.
  - `<slug>/play/…` — the game's own files (`play/index.html` for games written in the studio).
  - `<slug>/cover.png` (or .jpg…) — the cover picture.
  - `made/games.json` — the list the shelf reads.
- Edit republishes the same address; unpublish deletes `<slug>/` and its entry (the files stay in git history).
- An address can't be one that the site already uses (any existing top-level folder or page).
