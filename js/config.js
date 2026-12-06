// Every tunable number lives here. Change YEAR once a year; the rest are thresholds you can tweak.

export const YEAR = 2026;

// --- API ---------------------------------------------------------------
export const API_BASE = 'https://api.opendota.com/api';
export const CDN = 'https://cdn.cloudflare.steamstatic.com';
export const REQUEST_GAP_MS = 1000; // OpenDota free tier: ~60/min, 2,000/day per IP
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
export const CONSTANTS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CACHE_PREFIX = 'dw1:';
export const RATE_LIMIT_MESSAGE = 'OpenDota rate limit reached — wait 60 seconds and try again';
export const TOP_FRIENDS = 5;
export const BENCHMARK_HEROES = 5; // benchmarks prefetched at load; others are fetched when shown

// --- modes -------------------------------------------------------------
export const TURBO_MODE = 23; // game_mode
export const RANKED_LOBBY = 7; // lobby_type
export const NORMAL_LOBBY = 0;
export const MODES = ['standard', 'ranked', 'normal', 'turbo', 'all'];
export const DEFAULT_MODE = 'standard';
export const AUTO_TURBO_MAX_OTHER = 5; // < this many non-Turbo games ...
export const AUTO_TURBO_MIN_TURBO = 5; // ... and >= this many Turbo games => start in Turbo

// --- stats thresholds --------------------------------------------------
export const MIN_GAMES = 5; // minimum games for any win-rate ranking
export const MIN_PARSED = 5; // minimum parsed matches for parsed-only sections
export const CONFIDENCE_WINS = 2.5; // top-hero sort: (wins + 2.5) / (games + 5)
export const CONFIDENCE_GAMES = 5;
export const TOP_HEROES = 5;
export const TOP_HEROES_EXPANDED = 10;
export const CURSED_HEROES = 3;
export const RESPAWN_SECONDS = { normal: 35, turbo: 20 }; // ~average respawn, for "time spent dead"
export const TILT_WINDOW_SECONDS = 60 * 60; // a game starting within 60 min of a loss ending
export const MMR_PER_GAME = 25;
export const RANKED_JOURNEY_MIN_GAMES = 5; // ranked games with average_rank needed in the first/last month
export const COMPARISON_TARGET_COUNT = 40; // fun comparison: prefer the one that gives ~this many viewings
export const PARTY_MIN_LOSS_STREAK = 3; // Tilt Enabler needs a loss streak at least this long
export const STOP_QUEUING_MAX_WINRATE = 0.5; // only call someone "Stop queuing with" below this
export const WORD_PILLS = 7;
export const MIN_WORD_LENGTH = 3;
export const FAVORITE_ITEM_MIN_COST = 1000; // keeps Town Portal Scrolls and boots out of "favorite item"
export const ITEM_IDS = { bkb: 116 };
export const BEST_PERCENTILES_FOR_OVERALL = 3; // overall hero rating = mean of best 3 of 5 percentiles

// Loyalty: share of games on your most-played hero. First match wins, list is editable.
export const LOYALTY = [
  { min: 0.35, label: 'One-trick' },
  { min: 0.2, label: 'Comfort picker' },
  { min: 0.1, label: 'Flex' },
  { min: 0, label: 'Hero pool ocean' },
];

// --- Dota constants ----------------------------------------------------
export const LANES = { 1: 'Safe lane', 2: 'Mid lane', 3: 'Off lane', 4: 'Jungle' };
export const MEDALS = ['Herald', 'Guardian', 'Crusader', 'Archon', 'Legend', 'Ancient', 'Divine', 'Immortal'];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// --- UI ----------------------------------------------------------------
export const SLIDE_SECONDS = 12; // auto-advance; hold to pause
export const SHARE_SIZE = { width: 1080, height: 1920 };
export const HTML2CANVAS_URL = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
export const HTML2CANVAS_SRI = 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H'; // hash of the pinned file above
export const RANK_ICON_URL = 'https://www.opendota.com/assets/images/dota2/rank_icons/rank_icon_';
export const SITE_NAME = 'Dota Wrapped';

// Days between Jan 1 of `year` and `now`, rounded up: the `date=` value OpenDota expects.
export function daysSince(year, now = new Date()) {
  const start = new Date(year, 0, 1).getTime();
  return Math.max(1, Math.ceil((now.getTime() - start) / 86400000));
}
