// Pure stat functions: no DOM, no network. buildReport() at the bottom assembles everything the slides show.
// Win rates are fractions (0..1) everywhere; percentiles are 0..100. Times are unix seconds.

import * as C from './config.js';
import { eraOf } from '../data/hero-eras.js';
import { COMPARISONS } from '../data/comparisons.js';
import { ACHIEVEMENTS, TIERS } from '../data/achievements.js';
import { TITLES, TYPES } from '../data/titles.js';

// ---------------------------------------------------------------- basics
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);
const ratio = (n, d) => (d ? n / d : 0);
const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const secs = (d) => Math.floor(d.getTime() / 1000);
const byTime = (a, b) => a.start_time - b.start_time;

export const isRadiant = (m) => m.player_slot < 128;
export const isWin = (m) => isRadiant(m) === m.radiant_win;
export const isTurbo = (m) => m.game_mode === C.TURBO_MODE;
export const isParsed = (m) => m.version != null;
// Bot, event and new-player lobbies (and event game modes) have boosted gold/XP or bot opponents, so their
// numbers are not real records: they only count in the All view, and never as a best or a badge.
export const isOddLobby = (m) => [4, 12, 14].includes(m.lobby_type) || m.game_mode === 19;
export const matchUrl = (id) => `https://www.opendota.com/matches/${id}`;
export const heroName = (constants, id) => constants?.heroes?.[id]?.name ?? `Hero ${id}`;

export const yearBounds = (year) => [secs(new Date(year, 0, 1)), secs(new Date(year + 1, 0, 1))];
export const inRange = (ms, [from, to]) => ms.filter((m) => m.start_time >= from && m.start_time < to);
export const yearMatches = (raw) => inRange(raw.matches ?? [], yearBounds(raw.year ?? C.YEAR)).sort(byTime);

export function filterMode(ms, mode) {
  switch (mode) {
    case 'standard': return ms.filter((m) => !isTurbo(m) && !isOddLobby(m)); // event stats (700 last hits, 0 kills) would skew every average
    case 'ranked': return ms.filter((m) => m.lobby_type === C.RANKED_LOBBY);
    case 'normal': return ms.filter((m) => m.lobby_type === C.NORMAL_LOBBY && !isTurbo(m) && !isOddLobby(m));
    case 'turbo': return ms.filter(isTurbo);
    default: return ms;
  }
}

// Players who almost only play Turbo start in Turbo mode; players with only bot or event games start in All.
export function autoMode(yearMs) {
  const turbo = yearMs.filter(isTurbo).length;
  const other = filterMode(yearMs, 'standard').length;
  if (other < C.AUTO_TURBO_MAX_OTHER && turbo >= C.AUTO_TURBO_MIN_TURBO) return 'turbo';
  return other || !yearMs.length ? C.DEFAULT_MODE : 'all';
}

// ---------------------------------------------------------------- ranks
export function rankName(tier) {
  const medal = C.MEDALS[Math.floor((tier ?? 0) / 10) - 1];
  if (!medal) return 'Uncalibrated';
  const stars = tier % 10;
  return stars && tier < 80 ? `${medal} ${stars}` : medal;
}
// Medal + stars as one number so a median of rank tiers makes sense (Herald 1 = 0 ... Divine 5 = 34).
export const tierOrd = (t) => (Math.floor(t / 10) - 1) * 5 + ((t % 10) || 1) - 1;
const ordTier = (o) => {
  const r = Math.round(o);
  const medal = Math.floor(r / 5) + 1;
  return medal >= 8 ? 80 : medal * 10 + (r % 5) + 1;
};

// ---------------------------------------------------------------- simple totals
export function firstMatch(ms) {
  const m = [...ms].sort(byTime)[0];
  return m ? { match: m, win: isWin(m) } : null;
}

export function timePlayed(ms) {
  const seconds = sum(ms, (m) => m.duration);
  return { seconds, hours: seconds / 3600, days: seconds / 86400, matches: ms.length };
}

export const dayKey = (t) => {
  const d = new Date(t * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function busiestDay(ms) {
  const days = new Map();
  for (const m of ms) {
    const k = dayKey(m.start_time);
    const d = days.get(k) ?? { date: k, matches: 0, seconds: 0, wins: 0 };
    d.matches += 1;
    d.seconds += m.duration;
    if (isWin(m)) d.wins += 1;
    days.set(k, d);
  }
  const best = [...days.values()].sort((a, b) => b.matches - a.matches || (a.date < b.date ? -1 : 1))[0];
  return best ? { ...best, winRate: best.wins / best.matches } : null;
}

// The comparison whose repeat count is closest (in ratio) to COMPARISON_TARGET_COUNT.
export function pickComparison(totalMinutes, list = COMPARISONS) {
  const usable = list.map((c) => ({ ...c, count: totalMinutes / c.minutes })).filter((c) => c.count >= 1);
  usable.sort((a, b) => Math.abs(Math.log(a.count / C.COMPARISON_TARGET_COUNT)) - Math.abs(Math.log(b.count / C.COMPARISON_TARGET_COUNT)));
  const best = usable[0];
  return best ? { verb: best.verb, name: best.name, minutes: best.minutes, count: Math.round(best.count) } : null;
}

// OpenDota has no life_state_dead total, so this is always an estimate: deaths x average respawn.
export function timeDead(ms) {
  const seconds = sum(ms, (m) => m.deaths * (isTurbo(m) ? C.RESPAWN_SECONDS.turbo : C.RESPAWN_SECONDS.normal));
  return { seconds, hours: seconds / 3600, estimated: true };
}

export function totalsOf(ms) {
  const n = ms.length;
  if (!n) return null;
  const minutes = sum(ms, (m) => m.duration) / 60;
  const kills = sum(ms, (m) => m.kills);
  const deaths = sum(ms, (m) => m.deaths);
  const assists = sum(ms, (m) => m.assists);
  const heroDamage = sum(ms, (m) => m.hero_damage);
  const towerDamage = sum(ms, (m) => m.tower_damage);
  const healing = sum(ms, (m) => m.hero_healing);
  const lastHits = sum(ms, (m) => m.last_hits);
  const denies = sum(ms, (m) => m.denies);
  return {
    matches: n, minutes, kills, deaths, assists,
    perMatch: { kills: kills / n, deaths: deaths / n, assists: assists / n },
    kda: (kills + assists) / Math.max(deaths, 1),
    heroDamage, heroDamagePerMin: heroDamage / minutes,
    towerDamage, towerDamagePerMin: towerDamage / minutes,
    healing, healingPerMin: healing / minutes,
    avgGpm: mean(ms.map((m) => m.gold_per_min)), avgXpm: mean(ms.map((m) => m.xp_per_min)),
    totalGold: sum(ms, (m) => (m.gold_per_min * m.duration) / 60),
    totalXp: sum(ms, (m) => (m.xp_per_min * m.duration) / 60),
    lastHits, lastHitsPerMatch: lastHits / n, denies, deniesPerMatch: denies / n,
  };
}

// ---------------------------------------------------------------- heroes
export function heroStats(ms) {
  const map = new Map();
  for (const m of ms) {
    const h = map.get(m.hero_id) ?? { hero_id: m.hero_id, games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
    h.games += 1;
    if (isWin(m)) h.wins += 1;
    h.kills += m.kills; h.deaths += m.deaths; h.assists += m.assists;
    map.set(m.hero_id, h);
  }
  return [...map.values()].map((h) => ({
    ...h,
    winRate: h.wins / h.games,
    adj: (h.wins + C.CONFIDENCE_WINS) / (h.games + C.CONFIDENCE_GAMES), // sort key only, never displayed
    share: h.games / ms.length,
    avg: { kills: h.kills / h.games, deaths: h.deaths / h.games, assists: h.assists / h.games },
  }));
}

// Sorted by confidence-adjusted win rate; the real win rate is what gets shown.
export function topHeroes(ms, n = C.TOP_HEROES_EXPANDED) {
  return heroStats(ms).filter((h) => h.games >= C.MIN_GAMES)
    .sort((a, b) => b.adj - a.adj || b.games - a.games).slice(0, n);
}

export function cursedHeroes(ms, n = C.CURSED_HEROES) {
  return heroStats(ms).filter((h) => h.games >= C.MIN_GAMES)
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games).slice(0, n);
}

export const mostPlayedHero = (ms) => heroStats(ms).sort((a, b) => b.games - a.games || b.wins - a.wins)[0] ?? null;
export const heroMatches = (ms, heroId) => ms.filter((m) => m.hero_id === heroId).sort((a, b) => byTime(b, a));

// Nemesis/ally come from /players/{id}/heroes (all modes), not from the match list.
export function nemesisAndAlly(heroRows = []) {
  const against = heroRows.filter((h) => h.against_games >= C.MIN_GAMES)
    .map((h) => ({ hero_id: h.hero_id, games: h.against_games, wins: h.against_win, winRate: h.against_win / h.against_games }))
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games);
  const together = heroRows.filter((h) => h.with_games >= C.MIN_GAMES)
    .map((h) => ({ hero_id: h.hero_id, games: h.with_games, wins: h.with_win, winRate: h.with_win / h.with_games }))
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  return { nemesis: against[0] ?? null, ally: together[0] ?? null };
}

// ---------------------------------------------------------------- benchmarks
export const BENCH_METRICS = [
  { key: 'gold_per_min', label: 'GPM', value: (m) => m.gold_per_min },
  { key: 'xp_per_min', label: 'XPM', value: (m) => m.xp_per_min },
  { key: 'kills_per_min', label: 'kills per minute', value: (m) => m.kills / (m.duration / 60) },
  { key: 'hero_damage_per_min', label: 'hero damage', value: (m) => m.hero_damage / (m.duration / 60) },
  { key: 'hero_healing_per_min', label: 'healing', value: (m) => m.hero_healing / (m.duration / 60) },
];

// Linear interpolation of `value` against benchmark buckets [{percentile, value}] -> 0..100.
// Outside the bucket range it clamps (the API only gives the 10th to 99th percentile). Inside a run of
// equal bucket values it returns the lowest percentile, so a flat zero never looks impressive.
export function interpolatePercentile(value, buckets) {
  if (!Array.isArray(buckets) || !buckets.length || !Number.isFinite(value)) return null;
  const b = [...buckets].sort((x, y) => x.percentile - y.percentile);
  const scale = b[b.length - 1].percentile <= 1 ? 100 : 1; // the API uses fractions
  const pct = (x) => x.percentile * scale;
  if (value <= b[0].value) return pct(b[0]);
  const j = b.findIndex((x) => x.value >= value);
  if (j === -1) return pct(b[b.length - 1]);
  if (b[j].value === value) return pct(b[j]);
  const lo = b[j - 1];
  return pct(lo) + ((value - lo.value) / (b[j].value - lo.value)) * (pct(b[j]) - pct(lo));
}

export const topPercent = (percentile) => Math.max(1, Math.round(100 - percentile));

// ms = the player's games on ONE hero (non-Turbo only). Returns the single best metric and the overall
// rating (mean of the best 3 of the 5 percentiles), or null when there is not enough to say.
export function heroRating(ms, benchmark) {
  if (ms.length < C.MIN_GAMES || !benchmark?.result) return null;
  const parts = [];
  for (const metric of BENCH_METRICS) {
    const buckets = benchmark.result[metric.key];
    // Skip a metric the typical player of this hero never produces (a carry's healing is 0 up to the 95th
    // percentile, so any healing at all would read as "top 5%"). The info text on the slide says so.
    if (!(buckets?.find((b) => b.percentile >= 0.5)?.value > 0)) continue;
    const avg = mean(ms.map(metric.value));
    const percentile = interpolatePercentile(avg, buckets);
    if (percentile != null) parts.push({ key: metric.key, label: metric.label, percentile, average: avg });
  }
  if (parts.length < C.BEST_PERCENTILES_FOR_OVERALL) return null;
  parts.sort((a, b) => b.percentile - a.percentile);
  const overall = mean(parts.slice(0, C.BEST_PERCENTILES_FOR_OVERALL).map((p) => p.percentile));
  return {
    best: { ...parts[0], topPct: topPercent(parts[0].percentile) },
    overall: { percentile: overall, topPct: topPercent(overall) },
    parts,
  };
}

// ---------------------------------------------------------------- roles, journey, modes
export function roles(ms) {
  const parsed = ms.filter((m) => isParsed(m) && C.LANES[m.lane_role]);
  if (parsed.length < C.MIN_PARSED) return null;
  const rows = Object.keys(C.LANES).map((id) => {
    const g = parsed.filter((m) => m.lane_role === Number(id));
    return {
      role: Number(id), label: C.LANES[id], games: g.length, wins: g.filter(isWin).length,
      winRate: ratio(g.filter(isWin).length, g.length), share: g.length / parsed.length,
      heroes: heroStats(g).sort((a, b) => b.games - a.games).slice(0, 3),
    };
  }).filter((r) => r.games > 0);
  rows.sort((a, b) => b.games - a.games);
  return { parsedGames: parsed.length, rows, favorite: rows[0] };
}

export function heroJourney(ms, heroId) {
  const g = ms.filter((m) => m.hero_id === heroId);
  return C.MONTHS.map((label, month) => {
    const inMonth = g.filter((m) => new Date(m.start_time * 1000).getMonth() === month);
    const wins = inMonth.filter(isWin).length;
    return { month, label, games: inMonth.length, wins, winRate: ratio(wins, inMonth.length) };
  });
}

const prettyName = (name, prefix) => String(name ?? '').replace(prefix, '').split('_').filter(Boolean)
  .map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export function modeBreakdown(ms, constants = {}) {
  const group = (keyFn, labelFn) => {
    const map = new Map();
    for (const m of ms) {
      const k = keyFn(m);
      const e = map.get(k) ?? { id: k, label: labelFn(k), games: 0, wins: 0 };
      e.games += 1;
      if (isWin(m)) e.wins += 1;
      map.set(k, e);
    }
    return [...map.values()].map((e) => ({ ...e, share: e.games / ms.length, winRate: e.wins / e.games }))
      .sort((a, b) => b.games - a.games);
  };
  return {
    modes: group((m) => m.game_mode, (id) => prettyName(constants.gameModes?.[id]?.name, 'game_mode_') || `Mode ${id}`),
    lobbies: group((m) => m.lobby_type, (id) => prettyName(constants.lobbyTypes?.[id]?.name, 'lobby_type_') || `Lobby ${id}`),
  };
}

export function rankedYear(ms, currentTier) {
  const ranked = ms.filter((m) => m.lobby_type === C.RANKED_LOBBY);
  const wins = ranked.filter(isWin).length;
  const losses = ranked.length - wins;
  const months = [];
  for (let month = 0; month < 12; month++) {
    const ranks = ranked.filter((m) => m.average_rank > 0 && new Date(m.start_time * 1000).getMonth() === month).map((m) => tierOrd(m.average_rank));
    if (ranks.length) months.push({ month, label: C.MONTHS[month], games: ranks.length, tier: ordTier(median(ranks)) });
  }
  const enough = months.filter((x) => x.games >= C.RANKED_JOURNEY_MIN_GAMES);
  const point = (x) => ({ month: x.label, tier: x.tier, name: rankName(x.tier) });
  return {
    current: currentTier ? { tier: currentTier, name: rankName(currentTier) } : null,
    journey: enough.length >= 2 ? { from: point(enough[0]), to: point(enough.at(-1)) } : null,
    months,
    mmr: ranked.length ? { change: (wins - losses) * C.MMR_PER_GAME, wins, losses, games: ranked.length } : null,
  };
}

// ---------------------------------------------------------------- habits
function buckets(ms, size, keyFn) {
  const out = Array.from({ length: size }, (_, key) => ({ key, games: 0, wins: 0, winRate: 0 }));
  for (const m of ms) {
    const b = out[keyFn(new Date(m.start_time * 1000))];
    b.games += 1;
    if (isWin(m)) b.wins += 1;
  }
  for (const b of out) b.winRate = ratio(b.wins, b.games);
  const ok = out.filter((b) => b.games >= C.MIN_GAMES);
  const best = [...ok].sort((a, b) => b.winRate - a.winRate || b.games - a.games)[0] ?? null;
  const worst = [...ok].sort((a, b) => a.winRate - b.winRate || b.games - a.games)[0] ?? null;
  return { buckets: out, best, worst: worst && worst !== best ? worst : null };
}

export function mainServer(ms, constants = {}) {
  const counts = new Map();
  for (const m of ms) {
    if (m.cluster == null) continue;
    const region = constants.clusters?.[m.cluster];
    const name = region != null && constants.regions?.[region] ? constants.regions[region] : `cluster ${m.cluster}`;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? { name: top[0], games: top[1] } : null;
}

export function habits(ms, constants) {
  // party_size is null for many matches: "unknown" is neither solo nor party.
  const known = ms.filter((m) => m.party_size != null);
  const solo = known.filter((m) => m.party_size <= 1);
  const party = known.filter((m) => m.party_size >= 2);
  const wr = (g) => ({ games: g.length, wins: g.filter(isWin).length, winRate: ratio(g.filter(isWin).length, g.length) });
  return {
    hour: buckets(ms, 24, (d) => d.getHours()),
    weekday: buckets(ms, 7, (d) => (d.getDay() + 6) % 7), // Monday first
    month: buckets(ms, 12, (d) => d.getMonth()),
    solo: wr(solo), party: wr(party), partyKnown: known.length,
    server: mainServer(ms, constants),
  };
}

export function sides(ms) {
  const side = (g) => ({ games: g.length, wins: g.filter(isWin).length, winRate: ratio(g.filter(isWin).length, g.length), share: ratio(g.length, ms.length) });
  const radiant = side(ms.filter(isRadiant));
  const dire = side(ms.filter((m) => !isRadiant(m)));
  return { radiant, dire, gap: radiant.games && dire.games ? radiant.winRate - dire.winRate : null };
}

// ---------------------------------------------------------------- streaks and tilt
export function longestStreak(ms, wantWin) {
  let best = null;
  let run = [];
  const close = () => {
    if (run.length && (!best || run.length > best.length)) best = { length: run.length, from: run[0].start_time, to: run.at(-1).start_time };
    run = [];
  };
  for (const m of [...ms].sort(byTime)) {
    if (isWin(m) === wantWin) run.push(m);
    else close();
  }
  close();
  return best;
}
export const streaks = (ms) => ({ win: longestStreak(ms, true), loss: longestStreak(ms, false) });

// Win rate of games that start within TILT_WINDOW_SECONDS after a lost game ended.
export function tiltTax(ms) {
  const s = [...ms].sort(byTime);
  const tilted = s.filter((m, i) => i > 0 && !isWin(s[i - 1]) && m.start_time - (s[i - 1].start_time + s[i - 1].duration) <= C.TILT_WINDOW_SECONDS);
  if (tilted.length < C.MIN_GAMES) return null;
  const winRate = ratio(tilted.filter(isWin).length, tilted.length);
  const overall = ratio(s.filter(isWin).length, s.length);
  return { games: tilted.length, winRate, overall, diff: winRate - overall };
}

// ---------------------------------------------------------------- records, items
const BEST_FIELDS = [
  ['gold_per_min', 'Best GPM'], ['xp_per_min', 'Best XPM'], ['kills', 'Most kills'], ['hero_damage', 'Most hero damage'],
  ['tower_damage', 'Most tower damage'], ['hero_healing', 'Most healing'], ['duration', 'Longest game'],
];
export function personalBests(games) {
  const ms = games.filter((m) => !isOddLobby(m));
  return BEST_FIELDS.map(([field, label]) => {
    const m = ms.reduce((best, x) => (x[field] != null && (!best || x[field] > best[field]) ? x : best), null);
    return m && m[field] > 0 ? { field, label, value: m[field], match: m, win: isWin(m) } : { field, label, value: null };
  });
}

const SLOTS = ['item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5'];
export function itemStats(ms, items = {}) {
  const hasItems = ms.some((m) => SLOTS.some((s) => m[s] != null));
  if (!hasItems) return { hasItems: false, bkbGames: 0, favorite: null, neutral: null };
  const top = (ids, accept) => {
    const counts = new Map();
    for (const id of ids) if (id > 0 && accept(items[id])) counts.set(id, (counts.get(id) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return best ? { id: best[0], count: best[1], ...items[best[0]] } : null;
  };
  return {
    hasItems,
    bkbGames: ms.filter((m) => SLOTS.some((s) => m[s] === C.ITEM_IDS.bkb)).length,
    favorite: top(ms.flatMap((m) => SLOTS.map((s) => m[s])), (i) => i && i.cost >= C.FAVORITE_ITEM_MIN_COST),
    neutral: top(ms.map((m) => m.item_neutral), (i) => !!i), // an id missing from the item constants is skipped
  };
}

// Index of the highest tier the value reaches (beats, for lower-is-better badges), or -1. null tiers are skipped.
export function tierFor(value, tiers, lower = false) {
  let reached = -1;
  tiers.forEach((t, i) => { if (t != null && (lower ? value <= t : value >= t)) reached = i; });
  return reached;
}

// Every badge the player reached, highest tier first, with the next threshold to chase.
export function achievements(ctx, list = ACHIEVEMENTS) {
  const out = [];
  for (const a of list) {
    const m = a.measure(ctx);
    if (!m || !Number.isFinite(m.value)) continue;
    const tier = tierFor(m.value, a.tiers, a.lower);
    if (tier < 0) continue;
    const next = a.tiers.slice(tier + 1).find((t) => t != null) ?? null;
    out.push({ name: m.name ?? a.name, what: a.what, unit: a.unit, value: m.value, tier, tierName: TIERS[tier], next, tiers: a.tiers, lower: !!a.lower, match: m.match ?? null });
  }
  return out.sort((x, y) => y.tier - x.tier);
}

// ---------------------------------------------------------------- parsed extras
const STOPWORDS = new Set(['the', 'and', 'you', 'for', 'are', 'that', 'with', 'this', 'have', 'not', 'but', 'was', 'can', 'your',
  'from', 'they', 'just', 'what', 'its', 'his', 'her', 'she', 'him', 'who', 'all', 'one', 'out', 'get', 'got', 'did', 'has',
  'had', 'how', 'why', 'now', 'than', 'then', 'them', 'there', 'were', 'will', 'would', 'when', 'dont', 'cant', 'too', 'also']);
const fieldSum = (totals, f) => Number(totals?.find((t) => t.field === f)?.sum) || 0;

export function parsedExtras(yearAll, totals, wordcloud) {
  const parsed = yearAll.filter(isParsed).length;
  if (parsed < C.MIN_PARSED) return null;
  const words = Object.entries(wordcloud?.my_word_counts ?? {})
    .filter(([w]) => w.length >= C.MIN_WORD_LENGTH && !STOPWORDS.has(w.toLowerCase()))
    .sort((a, b) => b[1] - a[1]).slice(0, C.WORD_PILLS).map(([word, count]) => ({ word, count }));
  return {
    parsed, total: yearAll.length, share: parsed / yearAll.length, words,
    stunSeconds: fieldSum(totals, 'stuns'), towers: fieldSum(totals, 'tower_kills'),
    neutrals: fieldSum(totals, 'neutral_kills'), couriers: fieldSum(totals, 'courier_kills'),
    observers: fieldSum(totals, 'purchase_ward_observer'), sentries: fieldSum(totals, 'purchase_ward_sentry'),
    pings: fieldSum(totals, 'pings'),
  };
}

// ---------------------------------------------------------------- friends
// Which of our games with a friend had them on OUR team?
// - never an opponent (against_games === 0): every shared game was a team game;
// - otherwise compare sides using the friend's own list of games with us;
// - friend's list unavailable: fall back to party_size >= 2 (undercounts, party_size is often null).
export function sameTeamRows({ peer, mine, theirs }) {
  if (peer.against_games === 0) return mine;
  if (!theirs) return mine.filter((m) => (m.party_size ?? 0) >= 2);
  const friendSide = new Map(theirs.map((t) => [t.match_id, t.player_slot < 128]));
  return mine.filter((m) => friendSide.has(m.match_id) && friendSide.get(m.match_id) === isRadiant(m));
}

export function friendSummaries(friends, range) {
  return friends.map((f) => {
    const rows = inRange(sameTeamRows(f), range).sort(byTime);
    const wins = rows.filter(isWin).length;
    return {
      peer: f.peer, rows, games: rows.length, wins, winRate: ratio(wins, rows.length),
      longest: rows.reduce((best, m) => (!best || m.duration > best.duration ? m : best), null),
      lossStreak: longestStreak(rows, false),
    };
  }).filter((f) => f.games > 0).sort((a, b) => b.games - a.games);
}

const pick = (list, cmp) => [...list].sort(cmp)[0] ?? null;

export function wrappedParty(summaries) {
  if (!summaries.length) return null;
  const enough = summaries.filter((f) => f.games >= C.MIN_GAMES);
  const lucky = pick(enough, (a, b) => b.winRate - a.winRate || b.games - a.games);
  const unlucky = pick(enough.filter((f) => f.winRate < C.STOP_QUEUING_MAX_WINRATE && f !== lucky), (a, b) => a.winRate - b.winRate || b.games - a.games);
  const marathon = pick(summaries.filter((f) => f.longest), (a, b) => b.longest.duration - a.longest.duration);
  const tilt = pick(summaries.filter((f) => f.lossStreak?.length >= C.PARTY_MIN_LOSS_STREAK), (a, b) => b.lossStreak.length - a.lossStreak.length);
  return { rideOrDie: summaries[0], luckyCharm: lucky, stopQueuing: unlucky, marathon, tiltEnabler: tilt };
}

export function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function dotaTwin(myHeroes = [], friends = []) {
  const vec = (rows) => Object.fromEntries(rows.filter((h) => h.games > 0).map((h) => [h.hero_id, h.games]));
  const mine = vec(myHeroes);
  const scored = friends.filter((f) => f.heroes?.length)
    .map((f) => ({ peer: f.peer, similarity: cosine(mine, vec(f.heroes)), theirs: vec(f.heroes) }))
    .filter((f) => f.similarity > 0).sort((a, b) => b.similarity - a.similarity);
  const best = scored[0];
  if (!best) return null;
  const shared = Object.keys(mine).filter((id) => best.theirs[id])
    .map((id) => ({ hero_id: Number(id), mine: mine[id], theirs: best.theirs[id] }))
    .sort((a, b) => Math.min(b.mine, b.theirs) - Math.min(a.mine, a.theirs)).slice(0, 3);
  return { peer: best.peer, similarity: best.similarity, percent: Math.round(best.similarity * 100), shared };
}

// ---------------------------------------------------------------- time machine
const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();

// Same calendar window in both years: Jan 1 to today's month/day (or the whole year once it has ended).
export function sameRange(year, today) {
  const ended = today.getTime() >= new Date(year + 1, 0, 1).getTime();
  const month = ended ? 11 : today.getMonth();
  const day = ended ? 31 : today.getDate();
  const bounds = (y) => [secs(new Date(y, 0, 1)), secs(new Date(y, month, Math.min(day, daysInMonth(y, month)) + 1))];
  return { current: bounds(year), previous: bounds(year - 1), month, day, ended };
}

function yearSummary(ms, currentTier) {
  if (!ms.length) return null;
  const t = totalsOf(ms);
  const ranked = rankedYear(ms, currentTier);
  return {
    hours: t.minutes / 60, matches: ms.length, winRate: ms.filter(isWin).length / ms.length, kda: t.kda,
    gpm: t.avgGpm, mainHero: mostPlayedHero(ms)?.hero_id ?? null, mmr: ranked.mmr?.change ?? null,
  };
}

export function timeMachine(allMatches, mode, year, today) {
  const range = sameRange(year, today);
  const select = (r) => filterMode(inRange(allMatches, r), mode);
  const prev = select(range.previous);
  if (prev.length < C.MIN_GAMES) return null;
  const cur = select(range.current);
  if (!cur.length) return null;
  return { range, current: yearSummary(cur), previous: yearSummary(prev), year };
}

// ---------------------------------------------------------------- identity
export function loyaltyOf(ms) {
  const top = mostPlayedHero(ms);
  if (!top) return null;
  const share = top.games / ms.length;
  return { hero_id: top.hero_id, share, label: C.LOYALTY.find((l) => share >= l.min).label };
}

export function dotaEra(ms) {
  const counts = new Map();
  for (const m of ms) counts.set(eraOf(m.hero_id), (counts.get(eraOf(m.hero_id)) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? { name: top[0], share: top[1] / ms.length } : null;
}

export function yearTitle(f) {
  const best = (list) => list.map((r) => ({ ...r, value: r.score(f) })).sort((a, b) => b.value - a.value)[0];
  const title = best(TITLES);
  return { title: title.text, quote: title.quote ?? '', type: best(TYPES).text };
}

// Candidate lists: each entry scores 0..1 and the top scorer is shown.
export function boastAndRoast(r) {
  const boasts = [];
  const roasts = [];
  const name = (id) => heroName(r.constants, id);
  const best = r.heroes.filter((h) => h.rating).sort((a, b) => b.rating.overall.percentile - a.rating.overall.percentile)[0];
  if (best) {
    boasts.push({ score: best.rating.overall.percentile / 100, text: `Top ${best.rating.overall.topPct}% overall on ${name(best.hero_id)}`, sub: 'Compared with OpenDota benchmarks for that hero.' });
    const b = best.rating.best;
    boasts.push({ score: b.percentile / 100 - 0.02, text: `Top ${b.topPct}% ${b.label} on ${name(best.hero_id)}`, sub: 'Your best stat against OpenDota benchmarks.' });
  }
  if (r.streaks?.win?.length >= 3) boasts.push({ score: Math.min(1, r.streaks.win.length / 20) * 0.8, text: `${r.streaks.win.length} wins in a row`, sub: 'Your longest win streak this year.' });
  const star = r.heroes[0];
  if (star && star.winRate > 0.5) boasts.push({ score: (star.winRate - 0.5) * 2, text: `${Math.round(star.winRate * 100)}% win rate on ${name(star.hero_id)}`, sub: `Over ${star.games} games.` });
  if (r.habits?.hour.best && r.habits.hour.best.winRate > 0.5) boasts.push({ score: (r.habits.hour.best.winRate - 0.5) * 1.5, text: `You win ${Math.round(r.habits.hour.best.winRate * 100)}% of games at ${String(r.habits.hour.best.key).padStart(2, '0')}:00`, sub: 'Your best hour of the day.' });

  const worstHour = r.habits?.hour.worst;
  if (worstHour && worstHour.winRate < 0.5) roasts.push({ score: (0.5 - worstHour.winRate) * 2, text: `Only ${Math.round(worstHour.winRate * 100)}% wins at ${String(worstHour.key).padStart(2, '0')}:00`, sub: 'Your worst hour of the day. Maybe do something else then.' });
  if (r.tilt && r.tilt.diff < 0) roasts.push({ score: -r.tilt.diff * 4, text: `Tilt tax: ${Math.round(-r.tilt.diff * 100)} points`, sub: `You win ${Math.round(r.tilt.winRate * 100)}% when you queue within an hour of a loss, against ${Math.round(r.tilt.overall * 100)}% overall.` });
  const deathWin = r.view.filter(isWin).sort((a, b) => b.deaths - a.deaths)[0];
  if (deathWin && deathWin.deaths >= 15) roasts.push({ score: Math.min(1, deathWin.deaths / 30) * 0.7, text: `${deathWin.deaths} deaths in a win`, sub: `On ${name(deathWin.hero_id)}. Carried by your team.`, match: deathWin });
  const cursed = r.cursed[0];
  if (cursed && cursed.winRate < 0.5) roasts.push({ score: (0.5 - cursed.winRate) * 2, text: `${Math.round(cursed.winRate * 100)}% win rate on ${name(cursed.hero_id)}`, sub: `Over ${cursed.games} games. It is not your hero.` });
  if (r.streaks?.loss?.length >= 3) roasts.push({ score: Math.min(1, r.streaks.loss.length / 20) * 0.8, text: `${r.streaks.loss.length} losses in a row`, sub: 'Your longest loss streak this year.' });
  if (r.dead) roasts.push({ score: Math.min(1, r.dead.hours / 150) * 0.5, text: `About ${Math.round(r.dead.hours)} hours spent dead`, sub: 'Estimated from your deaths and average respawn time.' });

  const top = (l) => l.sort((a, b) => b.score - a.score)[0] ?? null;
  return { boast: top(boasts), roast: top(roasts) };
}

// ---------------------------------------------------------------- the report
// raw: what api.loadPlayer returned (+ benchmarks filled in by main.js). mode: one of C.MODES.
export function buildReport(raw, mode = C.DEFAULT_MODE) {
  const year = raw.year ?? C.YEAR;
  const today = new Date(raw.today ?? Date.now());
  const constants = raw.constants ?? {};
  const range = yearBounds(year);
  const yearAll = yearMatches(raw);
  const view = filterMode(yearAll, mode);
  const r = { year, mode, constants, today, yearAll, view, count: view.length };
  r.profile = {
    name: raw.profile?.profile?.personaname ?? null, avatar: raw.profile?.profile?.avatarfull ?? null,
    tier: raw.profile?.rank_tier ?? null, id: raw.id,
  };
  if (!view.length) return r;

  const badges = ['standard', 'ranked', 'normal'].includes(mode); // percentile badges never mix in Turbo
  r.first = firstMatch(view);
  r.played = timePlayed(view);
  r.busiest = busiestDay(view);
  r.comparison = pickComparison(r.played.seconds / 60);
  r.dead = timeDead(view);
  r.totals = totalsOf(view);
  r.heroes = topHeroes(view).map((h) => ({
    ...h, rating: badges ? heroRating(heroMatches(view, h.hero_id), raw.benchmarks?.[h.hero_id]) : null,
  }));
  r.ratingsOn = badges;
  r.bestOverall = r.heroes.filter((h) => h.rating).sort((a, b) => b.rating.overall.percentile - a.rating.overall.percentile)[0] ?? null;
  r.cursed = cursedHeroes(view);
  r.nemesisAlly = nemesisAndAlly(raw.heroes);
  r.roles = roles(view);
  r.main = mostPlayedHero(view);
  r.journey = r.main && r.main.games >= C.MIN_GAMES ? { hero_id: r.main.hero_id, months: heroJourney(view, r.main.hero_id), main: r.main } : null;
  r.modes = modeBreakdown(view, constants);
  r.ranked = rankedYear(view, r.profile.tier);
  r.habits = habits(view, constants);
  r.sides = sides(view);
  r.streaks = streaks(view);
  r.tilt = tiltTax(view);
  r.bests = mode === 'turbo' || mode === 'all'
    ? { standard: personalBests(filterMode(yearAll, 'standard')), turbo: personalBests(filterMode(yearAll, 'turbo')) }
    : { standard: personalBests(view), turbo: personalBests(filterMode(yearAll, 'turbo')) };
  r.items = itemStats(view, constants.items);
  r.achievements = achievements({
    view, real: view.filter((m) => !isOddLobby(m)), normal: view.filter((m) => !isOddLobby(m) && !isTurbo(m)), all: yearAll, totals: r.totals, heroes: heroStats(view), items: r.items,
    heroName: (id) => heroName(constants, id), isWin, streaks: r.streaks, hours: r.played.hours,
    mmr: r.ranked.mmr?.change ?? null, parsed: (f) => fieldSum(raw.totals, f),
  });
  r.parsed = parsedExtras(yearAll, raw.totals, raw.wordcloud);
  const summaries = friendSummaries(raw.friends ?? [], range);
  r.teammates = summaries.slice(0, C.TOP_FRIENDS);
  r.party = wrappedParty(summaries);
  r.twin = dotaTwin(raw.heroes, raw.friends);
  r.timeMachine = timeMachine(raw.matches ?? [], mode, year, today);
  r.loyalty = loyaltyOf(view);
  r.era = dotaEra(view);

  const known = r.habits.partyKnown;
  const features = {
    matches: view.length, hours: r.played.hours, winRate: view.filter(isWin).length / view.length, kda: r.totals.kda,
    deathsPerGame: r.totals.perMatch.deaths, killsPerGame: r.totals.perMatch.kills, assistsPerGame: r.totals.perMatch.assists,
    avgGpm: mean(view.filter((m) => !isTurbo(m)).map((m) => m.gold_per_min)), // Turbo gold is doubled, so it never counts
    avgMinutes: r.totals.minutes / view.length, heroPool: heroStats(view).length,
    towerDamagePerMin: r.totals.towerDamagePerMin, healingPerMin: r.totals.healingPerMin,
    longestWin: r.streaks.win?.length ?? 0, longestLoss: r.streaks.loss?.length ?? 0,
    nightShare: view.filter((m) => new Date(m.start_time * 1000).getHours() < 6).length / view.length,
    morningShare: view.filter((m) => { const hr = new Date(m.start_time * 1000).getHours(); return hr >= 6 && hr < 12; }).length / view.length,
    weekendShare: view.filter((m) => [0, 6].includes(new Date(m.start_time * 1000).getDay())).length / view.length,
    tiltDiff: r.tilt?.diff ?? 0, radiantGap: r.sides.gap ?? 0,
    turboShare: view.filter(isTurbo).length / view.length,
    rankedShare: view.filter((m) => m.lobby_type === C.RANKED_LOBBY).length / view.length,
    loyaltyShare: r.loyalty?.share ?? 0,
    soloShare: known >= C.MIN_GAMES ? r.habits.solo.games / known : 0,
    partyShare: known >= C.MIN_GAMES ? r.habits.party.games / known : 0,
  };
  r.identity = yearTitle(features);
  r.boastRoast = boastAndRoast(r);
  return r;
}

// Hero ids whose benchmarks are not loaded yet (the first `count` heroes shown).
export const missingBenchmarks = (report, raw, count) =>
  (report.heroes ?? []).slice(0, count).map((h) => h.hero_id).filter((id) => !raw.benchmarks?.[id]);
