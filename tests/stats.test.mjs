import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/stats.js';
import * as C from '../js/config.js';

// Local-time timestamp, because the app buckets by the visitor's local calendar.
const at = (y, mo, d, h = 12, mi = 0) => Math.floor(new Date(y, mo - 1, d, h, mi).getTime() / 1000);
let nextId = 1;
const WIN = { player_slot: 0, radiant_win: true };
const LOSS = { player_slot: 0, radiant_win: false };
const mk = (o = {}) => ({
  match_id: nextId++, hero_id: 1, start_time: at(2026, 3, 1), duration: 2400, kills: 5, deaths: 5, assists: 5,
  gold_per_min: 400, xp_per_min: 500, last_hits: 200, denies: 10, hero_damage: 20000, tower_damage: 2000, hero_healing: 0,
  lane_role: null, party_size: null, ...WIN, game_mode: 22, lobby_type: 7, cluster: 1, leaver_status: 0, version: null,
  average_rank: null, ...o,
});
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('win detection works for both sides', () => {
  assert.equal(S.isWin(mk({ player_slot: 3, radiant_win: true })), true);
  assert.equal(S.isWin(mk({ player_slot: 3, radiant_win: false })), false);
  assert.equal(S.isWin(mk({ player_slot: 130, radiant_win: false })), true);
  assert.equal(S.isWin(mk({ player_slot: 130, radiant_win: true })), false);
});

test('year filter uses local time and half-open bounds', () => {
  const b = S.yearBounds(2026);
  const ms = [mk({ start_time: at(2026, 1, 1, 0, 0) }), mk({ start_time: at(2026, 12, 31, 23, 59) }),
    mk({ start_time: at(2025, 12, 31, 23, 59) }), mk({ start_time: at(2027, 1, 1, 0, 0) })];
  assert.equal(S.inRange(ms, b).length, 2);
});

test('mode filter: Standard drops Turbo, Ranked/Normal use lobby type, All keeps everything', () => {
  const ms = [mk({ game_mode: 23, lobby_type: 0 }), mk({ game_mode: 22, lobby_type: 7 }), mk({ game_mode: 1, lobby_type: 0 }), mk({ game_mode: 23, lobby_type: 7 })];
  assert.equal(S.filterMode(ms, 'standard').length, 2);
  assert.equal(S.filterMode(ms, 'ranked').length, 2);
  assert.deepEqual(S.filterMode(ms, 'normal').map((m) => m.game_mode), [1]);
  assert.equal(S.filterMode(ms, 'turbo').length, 2);
  assert.equal(S.filterMode(ms, 'all').length, 4);
});

test('auto mode switches to Turbo only for <5 other games and >=5 Turbo games', () => {
  const t = (n) => Array.from({ length: n }, () => mk({ game_mode: 23 }));
  const o = (n) => Array.from({ length: n }, () => mk());
  assert.equal(S.autoMode([...o(4), ...t(5)]), 'turbo');
  assert.equal(S.autoMode([...o(5), ...t(50)]), 'standard');
  assert.equal(S.autoMode([...o(2), ...t(4)]), 'standard');
  assert.equal(S.autoMode([]), 'standard');
});

test('top heroes: >=5 games, confidence-adjusted sort, real win rate shown', () => {
  const games = (hero, wins, n) => Array.from({ length: n }, (_, i) => mk({ hero_id: hero, ...(i < wins ? WIN : LOSS) }));
  const ms = [...games(10, 5, 5), ...games(20, 40, 50), ...games(30, 4, 4), ...games(40, 10, 40)]; // hero 30 has 4 games
  const top = S.topHeroes(ms);
  assert.deepEqual(top.map((h) => h.hero_id), [20, 10, 40]);
  assert.equal(top[1].winRate, 1); // hero 10: 5/5 shown as 100%, ranked below 40/50 on adjusted rate
  near(top[0].adj, 42.5 / 55);
  assert.ok(!top.some((h) => h.hero_id === 30));
  near(top[0].share, 50 / ms.length);
});

test('cursed heroes are the lowest real win rates with >=5 games', () => {
  const games = (hero, wins, n) => Array.from({ length: n }, (_, i) => mk({ hero_id: hero, ...(i < wins ? WIN : LOSS) }));
  const ms = [...games(1, 0, 4), ...games(2, 1, 5), ...games(3, 2, 5), ...games(4, 3, 5), ...games(5, 4, 5)];
  assert.deepEqual(S.cursedHeroes(ms).map((h) => h.hero_id), [2, 3, 4]);
});

test('nemesis and best ally need >=5 games', () => {
  const rows = [
    { hero_id: 1, against_games: 4, against_win: 0, with_games: 4, with_win: 4 },
    { hero_id: 2, against_games: 10, against_win: 2, with_games: 5, with_win: 5 },
    { hero_id: 3, against_games: 8, against_win: 3, with_games: 20, with_win: 12 },
  ];
  const { nemesis, ally } = S.nemesisAndAlly(rows);
  assert.equal(nemesis.hero_id, 2);
  assert.equal(ally.hero_id, 2);
  assert.deepEqual(S.nemesisAndAlly([]), { nemesis: null, ally: null });
});

test('percentile interpolation: linear, clamped, ties stay low', () => {
  const b = [{ percentile: 0.1, value: 100 }, { percentile: 0.5, value: 500 }, { percentile: 0.9, value: 900 }];
  near(S.interpolatePercentile(300, b), 30);
  near(S.interpolatePercentile(500, b), 50);
  near(S.interpolatePercentile(700, b), 70);
  near(S.interpolatePercentile(1, b), 10); // below the first bucket
  near(S.interpolatePercentile(5000, b), 90); // above the last bucket
  const flat = [{ percentile: 0.1, value: 0 }, { percentile: 0.2, value: 0 }, { percentile: 0.3, value: 0 }, { percentile: 0.4, value: 10 }];
  near(S.interpolatePercentile(0, flat), 10);
  near(S.interpolatePercentile(5, flat), 35);
  assert.equal(S.interpolatePercentile(NaN, b), null);
  assert.equal(S.interpolatePercentile(5, []), null);
  assert.equal(S.interpolatePercentile(5, undefined), null);
  near(S.interpolatePercentile(50, [{ percentile: 10, value: 0 }, { percentile: 90, value: 100 }]), 50); // already 0-100
});

// A benchmark that puts a value v at percentile P (needs P > 10) between buckets (10th, 90th).
const bucketsFor = (v, P) => [{ percentile: 0.1, value: 0 }, { percentile: 0.9, value: (v * 80) / (P - 10) }];
test('hero rating: best single stat and the mean of the best 3 of 5', () => {
  const ms = Array.from({ length: 5 }, () => mk({ duration: 1200, gold_per_min: 600, xp_per_min: 700, kills: 10, hero_damage: 20000, hero_healing: 0 }));
  const benchmark = { result: {
    gold_per_min: bucketsFor(600, 80), xp_per_min: bucketsFor(700, 60), kills_per_min: bucketsFor(0.5, 90),
    hero_damage_per_min: bucketsFor(1000, 40), hero_healing_per_min: [{ percentile: 0.1, value: 50 }, { percentile: 0.9, value: 500 }],
  } };
  const r = S.heroRating(ms, benchmark);
  assert.equal(r.best.label, 'kills per minute');
  near(r.best.percentile, 90, 1e-6);
  assert.equal(r.best.topPct, 10);
  near(r.overall.percentile, (90 + 80 + 60) / 3, 1e-6); // healing 10 and damage 40 are left out
  assert.equal(r.overall.topPct, 23);
  // a metric the typical player of the hero never produces (median bucket is 0) is left out entirely
  const carry = { result: { ...benchmark.result, hero_healing_per_min: [{ percentile: 0.1, value: 0 }, { percentile: 0.5, value: 0 }, { percentile: 0.99, value: 7 }] } };
  const healer = S.heroRating(ms.map((m) => ({ ...m, hero_healing: 2400 })), carry);
  assert.ok(!healer.parts.some((p) => p.key === 'hero_healing_per_min'));
  assert.equal(healer.parts.length, 4);
  assert.equal(S.heroRating(ms.slice(0, 4), benchmark), null, 'fewer than 5 games');
  assert.equal(S.heroRating(ms, undefined), null, 'no benchmark loaded');
  assert.equal(S.topPercent(99.9), 1, 'never "Top 0%"');
});

test('no percentile badges when Turbo is in the view', () => {
  const ms = Array.from({ length: 6 }, (_, i) => mk({ game_mode: i % 2 ? 23 : 22, hero_id: 7, duration: 1200 }));
  const bench = { 7: { result: { gold_per_min: bucketsFor(400, 50), xp_per_min: bucketsFor(500, 50), kills_per_min: bucketsFor(0.25, 50), hero_damage_per_min: bucketsFor(1000, 50), hero_healing_per_min: bucketsFor(0.001, 50) } } };
  const raw = { year: 2026, today: at(2026, 12, 6), matches: ms, benchmarks: bench, constants: {}, heroes: [], totals: [], friends: [] };
  assert.equal(S.buildReport(raw, 'standard').heroes.length, 0, 'only 3 standard games, below the minimum');
  const all = S.buildReport(raw, 'all');
  assert.equal(all.heroes[0].games, 6);
  assert.equal(all.heroes[0].rating, null);
  assert.equal(all.ratingsOn, false);
});

test('streaks come out in time order, with dates', () => {
  const pattern = [WIN, WIN, LOSS, WIN, WIN, WIN, LOSS, LOSS];
  const ms = pattern.map((r, i) => mk({ ...r, start_time: at(2026, 4, 1 + i) }));
  const s = S.streaks([...ms].reverse()); // order of the input must not matter
  assert.equal(s.win.length, 3);
  assert.equal(s.win.from, at(2026, 4, 4));
  assert.equal(s.win.to, at(2026, 4, 6));
  assert.equal(s.loss.length, 2);
  assert.equal(S.streaks([mk(WIN)]).loss, null);
});

test('tilt tax counts games starting within an hour after a loss ended', () => {
  const day = (d) => at(2026, 5, d, 10);
  const ms = [];
  for (let d = 1; d <= 6; d++) {
    ms.push(mk({ ...LOSS, start_time: day(d), duration: 1800 }));
    ms.push(mk({ ...(d <= 4 ? WIN : LOSS), start_time: day(d) + 1800 + 600, duration: 1800 })); // 10 min after the loss ended
  }
  const t = S.tiltTax(ms);
  assert.equal(t.games, 6);
  near(t.winRate, 4 / 6);
  near(t.overall, 4 / 12);
  near(t.diff, 4 / 6 - 4 / 12);

  // 61 minutes later does not count; neither does a game after a win
  const late = ms.map((m, i) => (i % 2 ? { ...m, start_time: m.start_time + 3060 } : m));
  assert.equal(S.tiltTax(late), null, 'fewer than 5 tilted games');
  assert.equal(S.tiltTax([mk(WIN), mk({ ...WIN, start_time: at(2026, 3, 1, 14) })]), null);
});

test('cosine similarity and the Dota twin', () => {
  near(S.cosine({ 1: 3, 2: 4 }, { 1: 3, 2: 4 }), 1);
  near(S.cosine({ 1: 1 }, { 2: 1 }), 0);
  near(S.cosine({ 1: 1 }, { 1: 1, 2: 1 }), Math.SQRT1_2);
  assert.equal(S.cosine({}, { 1: 1 }), 0);
  const me = [{ hero_id: 1, games: 10 }, { hero_id: 2, games: 10 }, { hero_id: 3, games: 1 }];
  const friends = [
    { peer: { account_id: 1 }, heroes: [{ hero_id: 9, games: 20 }] },
    { peer: { account_id: 2 }, heroes: [{ hero_id: 1, games: 8 }, { hero_id: 2, games: 12 }, { hero_id: 3, games: 1 }] },
    { peer: { account_id: 3 }, heroes: [] }, // private friend
  ];
  const twin = S.dotaTwin(me, friends);
  assert.equal(twin.peer.account_id, 2);
  assert.ok(twin.percent > 95 && twin.percent <= 100);
  assert.deepEqual(twin.shared.map((s) => s.hero_id), [2, 1, 3]);
  assert.equal(S.dotaTwin(me, [friends[2]]), null);
});

test('Time Machine compares the same calendar window in both years', () => {
  const r = S.sameRange(2026, new Date(2026, 5, 15, 10));
  assert.equal(r.current[0], at(2026, 1, 1, 0));
  assert.equal(r.current[1], at(2026, 6, 16, 0));
  assert.equal(r.previous[0], at(2025, 1, 1, 0));
  assert.equal(r.previous[1], at(2025, 6, 16, 0));
  const done = S.sameRange(2026, new Date(2027, 0, 3));
  assert.equal(done.current[1], at(2027, 1, 1, 0));
  assert.equal(done.previous[1], at(2026, 1, 1, 0));
  const leap = S.sameRange(2028, new Date(2028, 1, 29, 8)); // Feb 29: last year has no Feb 29
  assert.equal(leap.previous[1], at(2027, 3, 1, 0));

  const spring = (y, n) => Array.from({ length: n }, (_, i) => mk({ start_time: at(y, 2, 1 + i), ...(i % 2 ? WIN : LOSS) }));
  const late2025 = Array.from({ length: 30 }, (_, i) => mk({ start_time: at(2025, 11, 1 + i) })); // after the cut-off
  const tm = S.timeMachine([...spring(2026, 8), ...spring(2025, 6), ...late2025], 'all', 2026, new Date(2026, 5, 15));
  assert.equal(tm.current.matches, 8);
  assert.equal(tm.previous.matches, 6, 'Nov 2025 games are outside the Jan 1 to Jun 15 window');
  assert.equal(S.timeMachine([...spring(2026, 8), ...spring(2025, 4)], 'all', 2026, new Date(2026, 5, 15)), null, 'needs >=5 last-year games');
});

test('which friend games were on my team', () => {
  const mine = [mk({ match_id: 1, player_slot: 0 }), mk({ match_id: 2, player_slot: 0 }), mk({ match_id: 3, player_slot: 130, party_size: 2 }), mk({ match_id: 4, player_slot: 1, party_size: 3 })];
  const theirs = [{ match_id: 1, player_slot: 2 }, { match_id: 2, player_slot: 131 }, { match_id: 3, player_slot: 129 }]; // 4 is missing
  assert.equal(S.sameTeamRows({ peer: { against_games: 0 }, mine, theirs: null }).length, 4, 'never an opponent: all rows');
  assert.deepEqual(S.sameTeamRows({ peer: { against_games: 3 }, mine, theirs }).map((m) => m.match_id), [1, 3]);
  assert.deepEqual(S.sameTeamRows({ peer: { against_games: 3 }, mine, theirs: null }).map((m) => m.match_id), [3, 4], 'party_size fallback');
});

test('wrapped party cards respect the minimum games', () => {
  const friend = (id, results, extra = {}) => {
    const rows = results.map((r, i) => mk({ ...(r ? WIN : LOSS), start_time: at(2026, 6, 1 + i), ...extra }));
    return { peer: { account_id: id, against_games: 0, personaname: `f${id}` }, mine: rows, theirs: null, heroes: [] };
  };
  const w = (n) => Array(n).fill(true);
  const l = (n) => Array(n).fill(false);
  const sums = S.friendSummaries([
    friend(1, [...w(20), ...l(20)]), friend(2, [...w(5)]), friend(3, [...l(5)]),
    friend(4, [true, true, true, true]), friend(5, [...l(3), true, true, true, true, true, ...l(1)], { duration: 5000 }),
  ], S.yearBounds(2026));
  const p = S.wrappedParty(sums);
  assert.equal(p.rideOrDie.peer.account_id, 1);
  assert.equal(p.luckyCharm.peer.account_id, 2, '5/5 beats 20/40; the 4-game friend is below the minimum');
  assert.equal(p.stopQueuing.peer.account_id, 3);
  assert.equal(p.marathon.peer.account_id, 5);
  assert.equal(p.tiltEnabler.peer.account_id, 1, 'loss streak of 20 beats 3');
  assert.equal(S.wrappedParty([]), null);
});

test('time played, busiest day, dead time and the fun comparison', () => {
  const ms = [mk({ start_time: at(2026, 3, 1, 9), duration: 3600 }), mk({ start_time: at(2026, 3, 1, 22), duration: 1800, ...LOSS }),
    mk({ start_time: at(2026, 3, 2, 12), duration: 600, deaths: 10, game_mode: 23 })];
  const t = S.timePlayed(ms);
  assert.equal(t.seconds, 6000);
  near(t.hours, 6000 / 3600);
  const b = S.busiestDay(ms);
  assert.equal(b.date, '2026-03-01');
  assert.equal(b.matches, 2);
  assert.equal(b.seconds, 5400);
  assert.equal(b.winRate, 0.5);
  const dead = S.timeDead([mk({ deaths: 10 }), mk({ deaths: 10, game_mode: 23 })]);
  assert.equal(dead.seconds, 10 * 35 + 10 * 20);
  assert.equal(dead.estimated, true);
  assert.equal(S.pickComparison(10, []), null);
  const c = S.pickComparison(40 * 195 * 1, [{ name: 'a', minutes: 195 }, { name: 'b', minutes: 5 }, { name: 'c', minutes: 100000 }]);
  assert.equal(c.name, 'a');
  assert.equal(c.count, 40);
});

test('totals: KDA, per-minute and gold/xp totals', () => {
  const ms = [mk({ kills: 10, deaths: 0, assists: 5, duration: 3600, gold_per_min: 500, xp_per_min: 600 }),
    mk({ kills: 2, deaths: 5, assists: 3, duration: 1800, gold_per_min: 300, xp_per_min: 400, hero_damage: 6000, tower_damage: 0, hero_healing: 900 })];
  const t = S.totalsOf(ms);
  near(t.kda, (12 + 8) / 5);
  assert.equal(S.totalsOf([mk({ kills: 3, deaths: 0, assists: 1 })]).kda, 4, 'zero deaths counts as 1');
  near(t.avgGpm, 400);
  near(t.totalGold, 500 * 60 + 300 * 30); // gold per minute x minutes played
  near(t.heroDamagePerMin, (20000 + 6000) / 90);
  near(t.perMatch.deaths, 2.5);
  assert.equal(S.totalsOf([]), null);
});

test('ranked year: medal names, lobby journey, MMR estimate', () => {
  assert.equal(S.rankName(55), 'Legend 5');
  assert.equal(S.rankName(11), 'Herald 1');
  assert.equal(S.rankName(80), 'Immortal');
  assert.equal(S.rankName(0), 'Uncalibrated');
  assert.equal(S.rankName(null), 'Uncalibrated');
  const month = (m, rank, n, wins) => Array.from({ length: n }, (_, i) => mk({ start_time: at(2026, m, 1 + i), average_rank: rank, ...(i < wins ? WIN : LOSS) }));
  const ms = [...month(1, 22, 6, 3), ...month(6, 41, 2, 2), ...month(12, 53, 6, 5)]; // June has too few games to count
  const r = S.rankedYear(ms, 55);
  assert.equal(r.current.name, 'Legend 5');
  assert.equal(r.journey.from.name, 'Guardian 2');
  assert.equal(r.journey.to.name, 'Legend 3');
  assert.equal(r.months.length, 3);
  assert.deepEqual(r.mmr, { change: (10 - 4) * 25, wins: 10, losses: 4, games: 14 });
  assert.equal(S.rankedYear([mk({ average_rank: 30 }), mk({ average_rank: 30 })], null).journey, null);
  assert.equal(S.rankedYear([mk({ lobby_type: 0 })], 55).mmr, null);
});

test('habits: min-games rule, unknown party sizes ignored, Monday-first weekdays', () => {
  const h4 = (n, win) => Array.from({ length: n }, () => mk({ start_time: at(2026, 3, 2, 21), ...(win ? WIN : LOSS) })); // Mon 2 Mar 2026
  const ms = [...h4(5, true), ...h4(5, false).map((m) => ({ ...m, start_time: at(2026, 3, 3, 3) })), ...h4(4, false).map((m) => ({ ...m, start_time: at(2026, 3, 4, 8) }))];
  const h = S.habits(ms, {});
  assert.equal(h.hour.best.key, 21);
  assert.equal(h.hour.worst.key, 3);
  assert.ok(![8].includes(h.hour.worst.key), 'an hour with 4 games is never ranked');
  assert.equal(h.weekday.buckets[0].games, 5, 'Monday is index 0');
  assert.equal(h.weekday.best.key, 0);
  assert.equal(h.partyKnown, 0);
  assert.equal(h.solo.games, 0);
  const ps = S.habits([mk({ party_size: 1 }), mk({ party_size: 1, ...LOSS }), mk({ party_size: 3 }), mk({ party_size: null })], {});
  assert.deepEqual([ps.solo.games, ps.party.games, ps.partyKnown], [2, 1, 3]);
});

test('roles need parsed matches; sides and server', () => {
  const parsed = (lane, n) => Array.from({ length: n }, () => mk({ version: 21, lane_role: lane }));
  assert.equal(S.roles([...parsed(1, 4)]), null);
  const r = S.roles([...parsed(1, 6), ...parsed(2, 2), mk({ lane_role: 3 })]); // the last one is not parsed
  assert.equal(r.parsedGames, 8);
  assert.equal(r.favorite.label, 'Safe lane');
  const s = S.sides([mk(WIN), mk(WIN), mk({ player_slot: 130, radiant_win: false }), mk({ player_slot: 130, radiant_win: true })]);
  assert.equal(s.radiant.games, 2);
  near(s.gap, 1 - 0.5);
  assert.equal(S.sides([mk(WIN)]).gap, null);
  const consts = { clusters: { 111: 1 }, regions: { 1: 'US WEST' } };
  assert.equal(S.mainServer([mk({ cluster: 111 }), mk({ cluster: 111 }), mk({ cluster: 999 })], consts).name, 'US WEST');
  assert.equal(S.mainServer([mk({ cluster: 999 })], consts).name, 'cluster 999');
});

test('items: favorite ignores cheap items and empty slots, unknown ids are skipped', () => {
  const items = { 116: { name: 'Black King Bar', cost: 4050 }, 41: { name: 'Town Portal Scroll', cost: 100 }, 911: { name: 'Revenant\'s Brooch', cost: 0 } };
  const ms = [mk({ item_0: 116, item_1: 41, item_2: 0, item_3: 5555, item_4: 0, item_5: 0, item_neutral: 911 }),
    mk({ item_0: 41, item_1: 116, item_2: 41, item_3: 0, item_4: 0, item_5: 0, item_neutral: 12422 })];
  const it = S.itemStats(ms, items);
  assert.equal(it.favorite.name, 'Black King Bar');
  assert.equal(it.bkbGames, 2);
  assert.equal(it.neutral.name, 'Revenant\'s Brooch');
  assert.equal(S.itemStats([mk()], items).hasItems, false);
});

test('parsed extras: need >=5 parsed matches, drop filler words', () => {
  const ms = Array.from({ length: 6 }, (_, i) => mk({ version: i < 5 ? 21 : null }));
  const totals = [{ field: 'stuns', n: 5, sum: 100.5 }, { field: 'tower_kills', n: 5, sum: 7 }];
  const wc = { my_word_counts: { ggs: 23, u: 15, to: 11, the: 40, noob: 9 } };
  const p = S.parsedExtras(ms, totals, wc);
  assert.deepEqual(p.words.map((w) => w.word), ['ggs', 'noob']);
  assert.equal(p.stunSeconds, 100.5);
  assert.equal(p.neutrals, 0, 'a missing field is 0, never NaN');
  assert.equal(S.parsedExtras(ms.slice(1, 5), totals, wc), null);
});

test('loyalty labels and era', () => {
  const heroes = (...ids) => ids.map((hero_id) => mk({ hero_id }));
  assert.equal(S.loyaltyOf(heroes(1, 1, 1, 1, 2, 3)).label, 'One-trick');
  assert.equal(S.loyaltyOf(heroes(...Array.from({ length: 40 }, (_, i) => i + 1))).label, 'Hero pool ocean');
  assert.equal(S.dotaEra(heroes(1, 2, 3)).name, 'DotA Allstars classic');
  assert.equal(S.dotaEra(heroes(138, 138, 1)).name, 'Modern');
});

test('a full report never contains NaN or Infinity and survives sparse data', () => {
  const walk = (v, path, bad) => {
    if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'constants') walk(x, `${path}.${k}`, bad);
  };
  const base = { year: 2026, today: at(2026, 12, 6), constants: {}, heroes: [], totals: [], friends: [], peers: [], benchmarks: {}, wordcloud: {}, profile: {} };
  const sizes = [0, 1, 3, 12];
  for (const n of sizes) {
    const matches = Array.from({ length: n }, (_, i) => mk({ start_time: at(2026, 1 + (i % 12), 1 + i), hero_id: 1 + (i % 3), ...(i % 3 ? WIN : LOSS), game_mode: i % 4 === 0 ? 23 : 22 }));
    for (const mode of C.MODES) {
      const bad = [];
      walk(S.buildReport({ ...base, matches }, mode), 'r', bad);
      assert.deepEqual(bad, [], `n=${n} mode=${mode}`);
    }
  }
});
