# Dota Wrapped

To open the website plesae go to https://dznielb.github.io/Dota-2-Wrapped-2026/

A Spotify Wrapped-style year recap for Dota 2 players. Enter a Dota Friend ID and get 20 story-style slides (hours played, top heroes, streaks, friends, a share card and more) built from your public matches on [OpenDota](https://www.opendota.com).

Static site: plain HTML, CSS and JavaScript modules. No backend, no build step, no login, no tracking. The only network calls are to the OpenDota API (data) and, when you press "Download image", to jsDelivr for html2canvas.

Not affiliated with Valve or Spotify.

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
