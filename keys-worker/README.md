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

Nothing else is needed: the owner check uses the studio's own GitHub token.
To test from somewhere other than missing.website, add its origin to an `EXTRA_ORIGINS` variable
(comma-separated, e.g. `http://localhost:8765`).
