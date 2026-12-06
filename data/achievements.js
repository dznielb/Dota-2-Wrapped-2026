// Editable badge list. Thresholds are guesses for a normal (non-Turbo) game: tune them.
// tier: 'purple' (rare) | 'blue' | 'grey' (common).
// check(ctx) returns null (not earned), a result, or an array of results. A result is
//   { name?, detail?, match? }  - `name` overrides the badge name, `match` is a match row to link.
// ctx: { view, all, totals, heroes, heroName(id), isWin(m), items: { hasItems, bkbGames } }
//   view = matches in the selected mode, all = every match this year, heroes = per-hero stats of view.

const record = (ms, field, min, unit) => {
  let best = null;
  for (const m of ms) if (m[field] != null && (!best || m[field] > best[field])) best = m;
  return best && best[field] >= min ? { detail: `${best[field].toLocaleString('en-US')} ${unit}`, match: best } : null;
};

export const ACHIEVEMENTS = [
  {
    name: "You didn't build it", tier: 'blue',
    description: 'Dealt 12,000+ tower damage in a single match.',
    check: (c) => record(c.view, 'tower_damage', 12000, 'tower damage'),
  },
  {
    name: "You are enjoying it, aren't you?", tier: 'purple',
    description: 'Dealt 60,000+ hero damage in a single match.',
    check: (c) => record(c.view, 'hero_damage', 60000, 'hero damage'),
  },
  {
    name: 'Longevity and Prosperity', tier: 'blue',
    description: 'Healed 15,000+ in a single match.',
    check: (c) => record(c.view, 'hero_healing', 15000, 'healing'),
  },
  {
    name: 'Akke Award', tier: 'purple',
    description: 'Won a 10+ minute game with 0 last hits.',
    check: (c) => {
      const m = c.view.find((x) => x.last_hits === 0 && x.duration >= 600 && c.isWin(x));
      return m ? { detail: '0 last hits, still won', match: m } : null;
    },
  },
  {
    name: 'Hero Enthusiast', tier: 'blue',
    description: '50+ games on one hero.',
    check: (c) => c.heroes.filter((h) => h.games >= 50)
      .map((h) => ({ name: `${c.heroName(h.hero_id)} Enthusiast`, detail: `${h.games} games` })),
  },
  {
    name: 'Turbo Warrior', tier: 'blue',
    description: '100+ Turbo games this year.',
    check: (c) => {
      const n = c.all.filter((m) => m.game_mode === 23).length;
      return n >= 100 ? { detail: `${n} Turbo games` } : null;
    },
  },
  {
    name: 'Fountain Taxi', tier: 'grey',
    description: '2,000+ kills this year.',
    check: (c) => (c.totals && c.totals.kills >= 2000 ? { detail: `${c.totals.kills.toLocaleString('en-US')} kills` } : null),
  },
  {
    name: 'Coin Collector', tier: 'grey',
    description: '50,000+ last hits this year.',
    check: (c) => (c.totals && c.totals.lastHits >= 50000 ? { detail: `${c.totals.lastHits.toLocaleString('en-US')} last hits` } : null),
  },
  {
    name: 'Black King Bar Ambassador', tier: 'blue',
    description: '100+ matches that ended with a Black King Bar in your inventory.',
    check: (c) => (c.items.hasItems && c.items.bkbGames >= 100 ? { detail: `${c.items.bkbGames} matches` } : null),
  },
  {
    name: 'Regular', tier: 'grey',
    description: '100+ matches this year.',
    check: (c) => (c.view.length >= 100 ? { detail: `${c.view.length} matches` } : null),
  },
];
