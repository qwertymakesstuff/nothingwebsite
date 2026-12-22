# missing-keys (keys.missing.website)

The key server for the game studio. It keeps the **locked builds** of games (files only people with a
key can download), makes and checks **keys**, and holds **player accounts and libraries**.

The website repository is public, so nothing secret can go there: locked builds live in a private R2
bucket, and keys and accounts live in a KV store. The website talks to this Worker from
`/made/library.html`, the game pages' "redeem a key" button and the studio's keys section.

## How keys work

- A key is 20 random characters (`ABCDE-FGHJK-LMNPQ-RSTUV`, 100 random bits), so it can't be guessed.
- Only a SHA-256 fingerprint of each key is stored, never the key itself; the studio shows new keys once.
- Redeeming needs an account. The first account to redeem a key owns it for good: the game joins that
  library and can be downloaded again any time. Anyone else gets "already redeemed".
- Redeeming, logging in and signing up are rate-limited per IP address and per account.
- Revoking a key in the studio also removes the game from the library it went into.
- Passwords are stored as PBKDF2-SHA-256 hashes (100,000 rounds, random salt). Sessions are an
  HttpOnly cookie on keys.missing.website, so scripts on missing.website (games included) can't read it.
- Downloads are checked on every request. A key only controls who can download: once someone has the
  file they can still pass the file itself around, as with any download.

## Setting it up (once)

1. **R2**: Cloudflare dashboard → R2 → enable it (Cloudflare asks for a payment method; the first
   10 GB a month are free and downloads are free) → **Create bucket** named `missing-keys-files`.
   Leave public access off.
2. **KV**: Workers & Pages → KV → **Create namespace** named `missing-keys`. Copy its **ID** into
   `wrangler.jsonc` in place of `REPLACE_WITH_KV_NAMESPACE_ID`.
3. **Worker**: Workers & Pages → Create → import this repository, name it `missing-keys`, and set
   **Root directory** to `keys-worker`. Deploying attaches `keys.missing.website`.

The owner check uses the studio's own GitHub token, so nothing else is needed for R2 builds and keys.

## Big builds from GitHub releases (free, any total size)

R2's free tier is 10 GB. For bigger games, builds can also live in the releases of a **private**
repository, `qwertymakesstuff/nothingwebsite-builds` (`BUILDS_REPO` in `wrangler.jsonc`). GitHub takes
files up to 2 GB each, with no limit on how many or on downloads, and releases cost nothing.

1. Make the private repository `nothingwebsite-builds` on GitHub.
2. Make a fine-grained GitHub token: *Only select repositories* → `nothingwebsite-builds`;
   *Repository permissions* → **Contents: Read-only**. No expiry, or a long one.
3. Cloudflare → Workers & Pages → `missing-keys` → Settings → Variables and Secrets → add a
   **Secret** named `GITHUB_BUILDS_TOKEN` with that token.

For each big game: split it into parts under 2 GB (7-Zip → Add to archive → *Split to volumes*:
`1900M`, giving `game.7z.001`, `game.7z.002`…), make a release in `nothingwebsite-builds` (any tag,
e.g. `my-game-v1`), drag the parts in and publish it. Then in the studio pick that release for the game,
either as a **locked build** (keys only: it shows in the owners' libraries) or as **free downloads**
(the game's page gets a download button per part). Players open the `.001` file with 7-Zip.

Downloads go through this Worker either way, so the repository stays private, and they can be resumed
if they break partway (R2 files too).
To test from somewhere other than missing.website, add its origin to an `EXTRA_ORIGINS` variable
(comma-separated, e.g. `http://localhost:8765`).
