// Builds fixtures/sample-player.json: fake but realistic data for ?demo=1. Not a real player.
// Run: node scripts/make-fixture.mjs   (needs the network once, for the hero/item name constants)
import { writeFileSync } from 'node:fs';
import { createApi } from '../js/api.js';

let seed = 20261206;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + rnd() * (b - a);
const int = (a, b) => Math.round(between(a, b));
const chance = (p) => rnd() < p;
const weighted = (list) => { let x = rnd() * list.reduce((s, [, w]) => s + w, 0); for (const [v, w] of list) if ((x -= w) <= 0) return v; return list[0][0]; };

const constants = await createApi({ storage: null }).loadConstants();
const itemId = (key) => Number(Object.entries(constants.items).find(([, i]) => i.key === key)?.[0]);
const BIG = ['black_king_bar', 'blink', 'power_treads', 'battle_fury', 'manta', 'butterfly', 'satanic', 'desolator', 'skadi', 'radiance', 'monkey_king_bar', 'heart'].map(itemId);
const CHEAP = ['magic_wand', 'wraith_band', 'tpscroll', 'boots'].map(itemId);
const NEUTRAL = ['enchanters_bauble', 'revenants_brooch', 'serrated_shiv', 'dormant_curio'].map(itemId);

// hero_id: [weight, win chance, archetype]
const HEROES = { 44: [20, 0.62, 'carry'], 104: [14, 0.58, 'off'], 11: [10, 0.5, 'mid'], 94: [8, 0.55, 'carry'], 8: [8, 0.47, 'carry'],
  14: [7, 0.46, 'off'], 5: [7, 0.52, 'support'], 86: [6, 0.44, 'support'], 74: [6, 0.4, 'mid'], 28: [5, 0.6, 'off'], 111: [4, 0.5, 'support'], 34: [3, 0.3, 'mid'] };
const ARCH = {
  carry: { gpm: [520, 720], xpm: [600, 780], k: [7, 13], d: [3, 8], a: [5, 12], lh: [250, 380], dmg: [25000, 45000], tw: [3000, 9000], heal: [0, 0] },
  mid: { gpm: [480, 640], xpm: [620, 760], k: [7, 12], d: [4, 9], a: [8, 15], lh: [200, 320], dmg: [22000, 40000], tw: [1000, 4000], heal: [0, 0] },
  off: { gpm: [400, 540], xpm: [500, 650], k: [4, 9], d: [5, 10], a: [10, 18], lh: [140, 240], dmg: [14000, 28000], tw: [1500, 6000], heal: [0, 3000] },
  support: { gpm: [300, 400], xpm: [400, 520], k: [2, 6], d: [5, 11], a: [15, 26], lh: [30, 80], dmg: [9000, 18000], tw: [0, 800], heal: [3000, 16000] },
};

const YEAR = 2026;
const sec = (y, m, d, h = 0, mi = 0) => Math.floor(new Date(y, m, d, h, mi).getTime() / 1000);
const TODAY = new Date(YEAR, 11, 6, 12);
const matches = [];
let id = 9000000000;
function makeMatch(start) {
  const hero = Number(weighted(Object.entries(HEROES).map(([h, v]) => [h, v[0]])).valueOf() || 44);
  const [, wr, arch] = chance(0.08) ? [0, 0.5, 'mid'] : HEROES[hero];
  const heroId = chance(0.08) ? int(1, 120) : hero;
  const a = ARCH[arch];
  const turbo = chance(0.12);
  const ranked = !turbo && chance(0.88);
  const parsed = chance(0.09);
  const win = chance(wr);
  const radiant = chance(0.5);
  const dur = int(1300, 3500) * (turbo ? 0.55 : 1);
  const gpm = int(...a.gpm) * (turbo ? 2.1 : 1);
  const slots = [weighted(BIG.map((x) => [x, 1])), weighted(BIG.map((x) => [x, 1])), weighted(CHEAP.map((x) => [x, 1])), 0, 0, 0];
  return {
    match_id: id++, hero_id: heroId, start_time: start, duration: Math.round(dur),
    kills: int(...a.k), deaths: int(...a.d), assists: int(...a.a), gold_per_min: Math.round(gpm), xp_per_min: Math.round(int(...a.xpm) * (turbo ? 2.1 : 1)),
    last_hits: int(...a.lh), denies: int(2, 20), hero_damage: int(...a.dmg), tower_damage: int(...a.tw), hero_healing: int(...a.heal),
    lane_role: parsed ? weighted([[1, 5], [2, 2], [3, 3], [4, 1]]) : null,
    party_size: weighted([[null, 50], [1, 25], [2, 15], [3, 7], [5, 3]]),
    player_slot: radiant ? int(0, 4) : int(128, 132), radiant_win: radiant ? win : !win,
    game_mode: turbo ? 23 : 22, lobby_type: turbo ? 0 : ranked ? 7 : 0, cluster: chance(0.85) ? 135 : 111, leaver_status: 0,
    version: parsed ? 21 : null, average_rank: ranked ? null : null,
    item_0: slots[0], item_1: slots[1], item_2: slots[2], item_3: slots[3], item_4: slots[4], item_5: slots[5], item_neutral: weighted(NEUTRAL.map((x) => [x, 1])),
  };
}

// Evening-heavy start times; 2025 gets fewer games so Time Machine shows a change.
function fill(year, count, endMonth, endDay) {
  const out = [];
  const end = sec(year, endMonth, endDay + 1);
  const start = sec(year, 0, 1);
  while (out.length < count) {
    const day = Math.floor(between(start, end) / 86400) * 86400;
    const hour = weighted([[14, 1], [17, 2], [19, 4], [21, 5], [23, 3], [1, 1]]);
    const t = day + hour * 3600 + int(0, 3000);
    if (t >= start && t < end) out.push(makeMatch(t));
  }
  return out;
}
const now = [...fill(YEAR, 430, 11, 5)];
const prev = fill(YEAR - 1, 140, 11, 5);
for (const m of now) matches.push(m);
for (const m of prev) matches.push(m);
matches.sort((a, b) => b.start_time - a.start_time);

// Ranked games climb Crusader -> Legend over the year.
for (const m of matches) {
  if (m.lobby_type !== 7) continue;
  const progress = (m.start_time - sec(m.start_time > sec(YEAR, 0, 1) ? YEAR : YEAR - 1, 0, 1)) / (365 * 86400);
  const base = m.start_time > sec(YEAR, 0, 1) ? 30 + progress * 22 : 25 + progress * 5;
  m.average_rank = Math.max(11, Math.min(75, Math.round(base / 1) + int(-1, 1)));
  m.average_rank = Math.floor(m.average_rank / 10) * 10 + Math.max(1, Math.min(5, m.average_rank % 10 || 1));
}

// Friends: subsets of our 2026 games
const names = ['Rosa', 'Kenji', 'Mika', 'Teo', 'Lena'];
const sizes = [70, 44, 31, 22, 12];
const friends = names.map((personaname, i) => {
  const account_id = 1001 + i;
  const chosen = now.filter(() => chance(sizes[i] / now.length)).slice(0, sizes[i]);
  const row = (m) => ({ match_id: m.match_id, start_time: m.start_time, duration: m.duration, radiant_win: m.radiant_win, player_slot: m.player_slot, party_size: m.party_size, game_mode: m.game_mode, lobby_type: m.lobby_type });
  let mine = chosen.map(row);
  let theirs = null;
  let against = 0;
  if (i === 3) { // Teo has been an opponent a few times: build both lists
    const opp = now.filter((m) => !chosen.includes(m)).slice(0, 3).map(row);
    against = opp.length;
    theirs = [...chosen.slice(1).map((m) => ({ match_id: m.match_id, player_slot: m.player_slot })), ...opp.map((m) => ({ match_id: m.match_id, player_slot: m.player_slot < 128 ? 130 : 1 }))];
    // one of our shared games is missing from his list, one opponent game is on the same side in ours
    mine = [...mine, ...opp];
  }
  const wins = chosen.filter((m) => (m.player_slot < 128) === m.radiant_win).length;
  const vec = Object.keys(HEROES).filter(() => chance(0.7)).map((h) => ({ hero_id: Number(h), games: int(3, 40) }));
  return {
    peer: { account_id, personaname, avatar: null, avatarfull: null, with_games: chosen.length, with_win: wins, against_games: against, against_win: 0, games: chosen.length + against, win: wins, last_played: now[0].start_time },
    mine, theirs, heroes: vec,
  };
});

const heroRows = Object.keys(constants.heroes).map((h) => {
  const mineGames = now.filter((m) => m.hero_id === Number(h));
  const wins = mineGames.filter((m) => (m.player_slot < 128) === m.radiant_win).length;
  const ag = int(0, 25);
  const wg = int(0, 25);
  return { hero_id: Number(h), last_played: 0, games: mineGames.length, win: wins, with_games: wg, with_win: Math.round(wg * between(0.3, 0.8)), against_games: ag, against_win: Math.round(ag * between(0.25, 0.8)) };
});

const bucket = (lo, hi) => [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.99].map((p, i) => ({ percentile: p, value: Number((lo + (hi - lo) * (i / 10) ** 1.4).toFixed(3)) }));
const benchmarks = {};
for (const [h, [, , arch]] of Object.entries(HEROES)) {
  const a = ARCH[arch];
  benchmarks[h] = { hero_id: Number(h), result: {
    gold_per_min: bucket(a.gpm[0] * 0.6, a.gpm[1] * 1.35), xp_per_min: bucket(a.xpm[0] * 0.6, a.xpm[1] * 1.3),
    kills_per_min: bucket(0.08, 0.5), deaths_per_min: bucket(0.1, 0.3), assists_per_min: bucket(0.15, 0.7), last_hits_per_min: bucket(2, 9), denies_per_min: bucket(0, 0.6),
    hero_damage_per_min: bucket(a.dmg[0] / 60 * 0.4, a.dmg[1] / 60 * 1.6), hero_healing_per_min: arch === 'support' ? bucket(40, 300) : bucket(0, 0).map((b, i) => ({ ...b, value: i > 9 ? 8 : 0 })),
    tower_damage: bucket(0, 800),
  } };
}

const raw = {
  id: '0', year: YEAR, today: TODAY.getTime(), demo: true, constants,
  profile: { rank_tier: 52, profile: { personaname: 'Demo Player', avatarfull: null } },
  matches, heroes: heroRows, peers: friends.map((f) => f.peer), friends,
  totals: [
    { field: 'stuns', n: 38, sum: 1210.5 }, { field: 'tower_kills', n: 38, sum: 96 }, { field: 'neutral_kills', n: 38, sum: 5100 },
    { field: 'courier_kills', n: 38, sum: 3 }, { field: 'purchase_ward_observer', n: 12, sum: 41 }, { field: 'purchase_ward_sentry', n: 8, sum: 22 }, { field: 'pings', n: 38, sum: 540 },
  ],
  wordcloud: { my_word_counts: { gg: 61, ggs: 34, wp: 20, noob: 17, report: 15, mid: 14, ward: 12, push: 11, the: 120, you: 90, lol: 25, team: 9 } },
  benchmarks,
};
writeFileSync(new URL('../fixtures/sample-player.json', import.meta.url), JSON.stringify(raw));
console.log(`fixture: ${matches.length} matches, ${friends.length} friends`);
