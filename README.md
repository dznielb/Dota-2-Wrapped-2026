# Dota Wrapped

A Spotify Wrapped-style year recap for Dota 2 players. Enter a Dota Friend ID and get 20 story-style slides (hours played, top heroes, streaks, friends, a share card and more) built from your public matches on [OpenDota](https://www.opendota.com).

Static site: plain HTML, CSS and JavaScript modules. No backend, no build step, no login, no tracking. The only network calls are to the OpenDota API (data) and, when you press "Download image", to jsDelivr for html2canvas.

Not affiliated with Valve or Spotify.

## Run it locally

ES modules do not load from `file://`, so serve the folder with any static server:

```
node scripts/serve.mjs          # http://localhost:8080
# or: python -m http.server 8080
```

* `http://localhost:8080/?demo=1` shows made-up sample data (works offline apart from hero images).
* `http://localhost:8080/#id=YOUR_FRIEND_ID` loads a real player. The first load makes about 25 requests, one per second, so it takes around 30 seconds. Responses are cached in `localStorage` for 6 hours (constants for 7 days), so reloads are instant.

Tests (tested on Node 24, no dependencies): `npm test` or `node --test`.

## Deploy on GitHub Pages

1. Push this folder to a GitHub repository.
2. Repository Settings, Pages, "Deploy from a branch", pick `main` and `/ (root)`.
3. Open `https://<you>.github.io/<repo>/`. All paths are relative, so a project sub-path works.

Share links look like `https://<you>.github.io/<repo>/#id=123456789`.

## Next year

Change one line in [js/config.js](js/config.js):

```js
export const YEAR = 2027;
```

"This year" is 1 January to 31 December of `YEAR` in the visitor's local time zone. The demo fixture keeps showing 2026 on purpose. Also re-check the achievement thresholds in `data/achievements.js` and the durations in `data/comparisons.js` (marked TODO: they are from memory).

## Where things are

| File | What it does |
| --- | --- |
| `js/config.js` | `YEAR` and every threshold (minimum games, respawn seconds, tilt window, ...) |
| `js/ids.js` | Friend ID / Steam64 / profile-link parsing (BigInt conversion), `#id=` deep links |
| `js/api.js` | Request queue (1 per second), localStorage cache, error handling, the `loadPlayer` call list |
| `js/stats.js` | Pure stat functions and `buildReport()`. No DOM. All the maths lives here |
| `js/slides.js` | The 20 slides and the story player (tap zones, hold to pause, All-slides grid) |
| `js/share.js` | Share card, PNG export, X / Bluesky links, copy link |
| `js/dom.js` | Small DOM and formatting helpers (everything from the API is added as text, never as HTML) |
| `data/*.js` | Editable lists: hero eras, fun comparisons, achievements, year titles and player types |
| `css/style.css` | All colours, fonts and spacing as CSS variables in `:root` |
| `fixtures/sample-player.json` | Fake player for `?demo=1`. Regenerate with `node scripts/make-fixture.mjs` |
| `scripts/probe.mjs` | The Step 0 API probe: `node scripts/probe.mjs <id>` |

## How the numbers work

* **Win** = `(player_slot < 128) === radiant_win`. **Parsed match** = `version` is not null.
* **Modes:** Standard = everything except Turbo (game mode 23), Ranked = lobby type 7, Normal = lobby 0 and not Turbo. A player with fewer than 5 non-Turbo games and at least 5 Turbo games starts in Turbo.
* **Top heroes** need 5+ games and are sorted by `(wins + 2.5) / (games + 5)`. The real win rate is what is shown.
* **Percentile badge and overall rating:** the average of your GPM, XPM, kills per minute, hero damage per minute and healing per minute on a hero, interpolated against OpenDota's benchmark buckets for that hero. The badge is the best of the five. The overall rating is the mean of the best three. Non-Turbo games only, 5+ games, hidden in the Turbo and All views. A stat that the typical player of that hero never produces (a carry's healing is 0 up to the 95th percentile) is left out. The benchmark buckets cover the 10th to 99th percentile, so values outside that range are clamped.
* **Tilt tax:** win rate of games that start within 60 minutes after a lost game ended, against your overall win rate.
* **Estimated MMR change:** `(ranked wins - ranked losses) * 25`. Valve does not publish real MMR history.
* **Lobby journey:** the median `average_rank` (the lobby's average medal) of your ranked games in the first and last month that have at least 5 such games.
* **Friends on your team:** OpenDota has no "friend on my team" filter, and `party_size` is empty for about half of all matches. So: if a friend never appeared against you (`against_games = 0` in `/peers`), every shared game counts; otherwise we also fetch the friend's own list of games with you and compare sides.
* **Time spent dead** is `deaths * ~35 s` (`~20 s` in Turbo). OpenDota has no total for it, so it is always labelled "estimated".

## Known limits

* **Public data only.** Matches played while "Expose Public Match Data" was off, and very recent matches, may be missing. Use "Refresh my matches" and come back in a few minutes.
* **Parsed matches.** Lanes, stun time, towers, neutrals, wards, pings and chat words only exist for matches OpenDota has parsed (about 7% for the account this was built against). These slides say how many games they are based on.
* **Date window.** OpenDota filters by whole days (`date=N`). The nemesis, best ally, friend and chat numbers can include up to a day of late December of the previous year. Everything computed from the match list uses exact timestamps.
* **Rate limits.** OpenDota's free tier allows about 60 requests a minute and 2,000 a day per IP. The app queues one request per second. A rate-limit error offers a retry that resumes from the cache. A blocked request can also show up as a network error in the browser, and is treated the same way.
* **Share image.** Steam only allows `www.dota2.com` to reuse its hero and item images, so the PNG shows names, not portraits. Avatars are included; if they fail, initials are used. Portraits still appear on the slides.
* **Server names.** Newer OpenDota server clusters are missing from OpenDota's cluster table and show as `cluster 378`.
* **Steam vanity URLs** (`steamcommunity.com/id/name`) are not supported: they need Steam's API.
* **Estimates are estimates:** percentile ratings, time spent dead and MMR change are labelled as such on the slides.

## Data sources

* Player data, benchmarks and constants: the [OpenDota API](https://docs.opendota.com).
* Hero release dates for the era label: [leamare/D2-LRG-Metadata](https://github.com/leamare/D2-LRG-Metadata) (`heroes.json`), copied into `data/hero-eras.js`.
* html2canvas 1.4.1 (pinned, with a subresource-integrity hash) from jsDelivr, loaded only when you press Download image.
