// Tiered achievements. Each badge measures one number from your year and awards the highest tier reached.
// Edit freely: rename, retune thresholds, add or remove badges.
//
//   tiers:   thresholds for [Common, Uncommon, Rare, Epic, Legendary, One of One]; null skips a tier
//   lower:   true when a smaller number is better (fastest win)
//   measure: (ctx) => { value, match?, name? } or null when there is no data
//   unit:    word shown after the number
//
// ctx: view (matches in the selected mode), real (view without bot, event and new-player lobbies),
//   normal (real without Turbo), all (every match this year),
//   totals (sums for view), heroes (per-hero stats for view), heroName(id), isWin(m), items, streaks,
//   parsed(field) (OpenDota totals from parsed games, all modes), hours, mmr (ranked estimate or null)
// Gold, XP and last-hit tiers are set against OpenDota's hero benchmarks (a carry's 99th-percentile game is
// about 930 GPM and 1,600 XPM), since a best-of-the-year game sits above a player's average.
// Single-game badges use real games only (no bots, events or new-player lobbies); gold, XP and farm badges
// also ignore Turbo. Thresholds assume a normal-length game.

export const TIERS = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'One of One'];

const best = (pool, field, scale = 1) => (c) => {
  let top = null;
  for (const m of c[pool]) if (m[field] != null && (!top || m[field] > top[field])) top = m;
  return top && { value: Math.round(top[field] / scale), match: top };
};
const count = (fn) => (c) => ({ value: fn(c) });

export const ACHIEVEMENTS = [
  // ---- one game
  { name: "You are enjoying it, aren't you?", what: 'Most hero damage in one game', unit: 'hero damage',
    measure: best('real', 'hero_damage'), tiers: [20000, 35000, 50000, 75000, 100000, 150000] },
  { name: "You didn't build it", what: 'Most tower damage in one game', unit: 'tower damage',
    measure: best('real', 'tower_damage'), tiers: [3000, 6000, 10000, 15000, 22000, 32000] },
  { name: 'Longevity and Prosperity', what: 'Most healing in one game', unit: 'healing',
    measure: best('real', 'hero_healing'), tiers: [3000, 6000, 10000, 16000, 25000, 40000] },
  { name: 'Killing Spree', what: 'Most kills in one game', unit: 'kills',
    measure: best('real', 'kills'), tiers: [10, 15, 20, 25, 30, 40] },
  { name: 'Helping Hand', what: 'Most assists in one game', unit: 'assists',
    measure: best('real', 'assists'), tiers: [20, 28, 36, 45, 55, 70] },
  { name: 'Gold Rush', what: 'Best GPM in a normal game', unit: 'GPM',
    measure: best('normal', 'gold_per_min'), tiers: [600, 700, 800, 900, 1050, 1250] },
  { name: 'Fast Learner', what: 'Best XPM in a normal game', unit: 'XPM',
    measure: best('normal', 'xp_per_min'), tiers: [900, 1100, 1300, 1500, 1700, 2000] },
  { name: 'Farming Simulator', what: 'Most last hits in a normal game', unit: 'last hits',
    measure: best('normal', 'last_hits'), tiers: [300, 450, 600, 800, 1100, 1500] },
  { name: 'Deny Everything', what: 'Most denies in one game', unit: 'denies',
    measure: best('real', 'denies'), tiers: [10, 18, 25, 35, 50, 70] },
  { name: 'The Long Game', what: 'Longest game', unit: 'minutes',
    measure: best('real', 'duration', 60), tiers: [50, 60, 70, 80, 95, 120] },
  { name: 'Speedrunner', what: 'Fastest win in a normal game (10+ minutes)', unit: 'minutes', lower: true,
    measure: (c) => {
      const wins = c.normal.filter((m) => c.isWin(m) && m.duration >= 600); // shorter ones are abandons
      const m = wins.reduce((a, b) => (!a || b.duration < a.duration ? b : a), null);
      return m && { value: Math.round(m.duration / 60), match: m };
    },
    tiers: [25, 22, 20, 18, 16, 13] },
  { name: 'Untouchable', what: 'Kills + assists in a win without dying', unit: 'kills + assists',
    measure: (c) => {
      const m = c.real.filter((x) => c.isWin(x) && x.deaths === 0).reduce((a, b) => (!a || b.kills + b.assists > a.kills + a.assists ? b : a), null);
      return m && { value: m.kills + m.assists, match: m };
    },
    tiers: [8, 14, 20, 26, 34, 45] },
  { name: 'Feeding Frenzy', what: 'Most deaths in one game', unit: 'deaths',
    measure: best('real', 'deaths'), tiers: [10, 13, 16, 19, 23, 28] },
  { name: 'Akke Award', what: 'Wins with 0 last hits (10+ minutes)', unit: 'wins',
    measure: count((c) => c.real.filter((m) => m.last_hits === 0 && m.duration >= 600 && c.isWin(m)).length),
    tiers: [null, null, 1, 3, 6, 10] },

  // ---- the whole year
  { name: 'Fountain Taxi', what: 'Kills this year', unit: 'kills',
    measure: (c) => c.totals && { value: c.totals.kills }, tiers: [500, 1000, 2000, 4000, 7000, 12000] },
  { name: 'Coin Collector', what: 'Last hits this year', unit: 'last hits',
    measure: (c) => c.totals && { value: c.totals.lastHits }, tiers: [10000, 25000, 50000, 100000, 200000, 400000] },
  { name: 'Damage Dealer', what: 'Hero damage this year', unit: 'hero damage',
    measure: (c) => c.totals && { value: c.totals.heroDamage }, tiers: [1e6, 3e6, 7e6, 15e6, 30e6, 60e6] },
  { name: 'Siege Engine', what: 'Tower damage this year', unit: 'tower damage',
    measure: (c) => c.totals && { value: c.totals.towerDamage }, tiers: [1e5, 3e5, 7e5, 1.5e6, 4e6, 8e6] },
  { name: 'Field Medic', what: 'Healing this year', unit: 'healing',
    measure: (c) => c.totals && { value: c.totals.healing }, tiers: [5e4, 1.5e5, 4e5, 8e5, 1.5e6, 3e6] },
  { name: 'No Life', what: 'Hours played this year', unit: 'hours',
    measure: (c) => ({ value: Math.round(c.hours) }), tiers: [50, 100, 200, 400, 700, 1100] },
  { name: 'Regular', what: 'Games this year', unit: 'games',
    measure: count((c) => c.view.length), tiers: [50, 100, 250, 500, 800, 1300] },
  { name: 'Hero Enthusiast', what: 'Games on one hero', unit: 'games',
    measure: (c) => {
      const h = [...c.heroes].sort((a, b) => b.games - a.games)[0];
      return h && { value: h.games, name: `${c.heroName(h.hero_id)} Enthusiast` };
    },
    tiers: [15, 30, 50, 80, 120, 200] },
  { name: 'Hero Pool Ocean', what: 'Different heroes played', unit: 'heroes',
    measure: count((c) => c.heroes.length), tiers: [15, 30, 50, 70, 90, 115] },
  { name: 'On Fire', what: 'Longest win streak', unit: 'wins in a row',
    measure: (c) => c.streaks.win && { value: c.streaks.win.length }, tiers: [4, 6, 8, 10, 13, 17] },
  { name: 'Night Shift', what: 'Games started between midnight and 6am', unit: 'games',
    measure: count((c) => c.view.filter((m) => new Date(m.start_time * 1000).getHours() < 6).length),
    tiers: [10, 30, 60, 120, 220, 400] },
  { name: 'Turbo Warrior', what: 'Turbo games this year', unit: 'Turbo games',
    measure: count((c) => c.all.filter((m) => m.game_mode === 23).length), tiers: [25, 50, 100, 200, 400, 700] },
  { name: 'Black King Bar Ambassador', what: 'Games that ended with a BKB in your bag', unit: 'games',
    measure: (c) => c.items.hasItems && { value: c.items.bkbGames }, tiers: [20, 50, 100, 200, 350, 550] },
  { name: 'Ladder Climber', what: 'Estimated MMR gained in ranked', unit: 'MMR',
    measure: (c) => c.mmr != null && { value: c.mmr }, tiers: [100, 250, 500, 800, 1200, 2000] },

  // ---- parsed games only (OpenDota analysed the replay), every mode
  { name: 'Stun Lord', what: 'Enemy stun time in parsed games', unit: 'minutes',
    measure: (c) => ({ value: Math.round(c.parsed('stuns') / 60) }), tiers: [2, 5, 10, 20, 40, 80] },
  { name: 'Jungle Raider', what: 'Neutral creeps killed in parsed games', unit: 'neutrals',
    measure: (c) => ({ value: c.parsed('neutral_kills') }), tiers: [500, 1500, 3000, 6000, 12000, 25000] },
  { name: 'Courier Hunter', what: 'Couriers killed in parsed games', unit: 'couriers',
    measure: (c) => ({ value: c.parsed('courier_kills') }), tiers: [1, 2, 4, 7, 12, 20] },
  { name: 'Eyes Everywhere', what: 'Observer wards bought in parsed games', unit: 'wards',
    measure: (c) => ({ value: c.parsed('purchase_ward_observer') }), tiers: [5, 15, 30, 60, 120, 250] },
  { name: 'Ping Spammer', what: 'Map pings in parsed games', unit: 'pings',
    measure: (c) => ({ value: c.parsed('pings') }), tiers: [100, 300, 700, 1500, 3000, 6000] },
];
