// Step 0 probe for Dota Wrapped. Usage:
//   node scripts/probe.mjs            -> only the checks that need no player ID (3, 7, 8 partly)
//   node scripts/probe.mjs <ID>       -> everything (Steam32, Steam64, or a pasted profile URL)
// Makes ~12 requests, 1.1 s apart (OpenDota free limit is ~60/min). Prints a report, writes nothing.

const API = 'https://api.opendota.com/api';
const CDN = 'https://cdn.cloudflare.steamstatic.com';
const YEAR = 2026;
const GAP_MS = 1100;

// --- tiny helpers -------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(path) {
  const wait = last + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  try {
    const res = await fetch(API + path);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: res.ok, status: res.status, json, text };
  } catch (err) {
    return { ok: false, status: 0, json: null, text: String(err) };
  }
}
const head = (t) => console.log(`\n=== ${t} ===`);
const note = (s) => console.log('  ' + s);
const show = (v) => JSON.stringify(v);
const fail = (r) => note(`FAILED: HTTP ${r.status} ${String(r.text).slice(0, 120)}`);

function parseId(raw) {
  const m = String(raw).match(/(\d{5,17})/g);
  if (!m) return null;
  const n = BigInt(m[m.length - 1]);
  return String(n > 76561197960265728n ? n - 76561197960265728n : n);
}

// --- args ---------------------------------------------------------------
const id = process.argv[2] ? parseId(process.argv[2]) : null;
if (process.argv[2] && !id) { console.error('Could not read an ID from: ' + process.argv[2]); process.exit(1); }
console.log(id ? `Probing account ${id}` : 'No ID given: running only the ID-free checks.');

// --- constants (needed for hero images) ---------------------------------
const heroesR = await get('/constants/heroes');
const heroes = heroesR.json || {};
const heroSample = heroes[1] || Object.values(heroes)[0];

// --- 1 + 2 + 9: matches -------------------------------------------------
const BASE_FIELDS = ['match_id', 'hero_id', 'start_time', 'duration', 'kills', 'deaths', 'assists',
  'gold_per_min', 'xp_per_min', 'last_hits', 'denies', 'hero_damage', 'tower_damage', 'hero_healing',
  'lane_role', 'party_size', 'player_slot', 'radiant_win', 'game_mode', 'lobby_type', 'cluster',
  'leaver_status', 'version'];
const EXTRA_FIELDS = ['average_rank', 'item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5', 'item_neutral'];
let matches = [];
let rank_tier = null;
let avatar = null;
let topHero = 1;
const yearStart = Math.floor(new Date(YEAR, 0, 1).getTime() / 1000);
const yearEnd = Math.floor(new Date(YEAR + 1, 0, 1).getTime() / 1000);

if (id) {
  head('0. Profile  GET /players/{id}');
  const p = await get(`/players/${id}`);
  if (!p.ok) fail(p);
  else {
    rank_tier = p.json.rank_tier ?? null;
    avatar = p.json.profile?.avatarfull ?? null;
    note(`name: ${p.json.profile?.personaname ?? '(none - private or unknown)'}`);
    note(`rank_tier: ${show(rank_tier)}  avatarfull: ${show(avatar)}`);
    note(`keys: ${Object.keys(p.json).join(', ')}`);
  }

  head('1. Matches  GET /players/{id}/matches?date=730&significant=0&project=...');
  const qs = [...BASE_FIELDS, ...EXTRA_FIELDS].map((f) => `project=${f}`).join('&');
  const m = await get(`/players/${id}/matches?date=730&significant=0&${qs}`);
  if (!m.ok || !Array.isArray(m.json)) fail(m);
  else {
    matches = m.json;
    const inYear = matches.filter((x) => x.start_time >= yearStart && x.start_time < yearEnd);
    note(`rows returned: ${matches.length} (last 730 days); in ${YEAR}: ${inYear.length}`);
    const keys = new Set(matches.flatMap((x) => Object.keys(x)));
    const missing = [...BASE_FIELDS, ...EXTRA_FIELDS].filter((f) => !keys.has(f));
    note(`requested fields NOT present at all: ${missing.length ? missing.join(', ') : 'none'}`);
    note('per field: non-null count / rows   (non-null = usable)');
    for (const f of [...BASE_FIELDS, ...EXTRA_FIELDS]) {
      const n = matches.filter((x) => x[f] !== null && x[f] !== undefined).length;
      note(`  ${f.padEnd(14)} ${String(n).padStart(6)} / ${matches.length}`);
    }
    const parsed = matches.filter((x) => x.version != null).length;
    note(`parsed (version != null): ${parsed} / ${matches.length}`);
    note(`lane_role among parsed: ${show(Object.fromEntries([...new Set(matches.filter((x) => x.version != null).map((x) => x.lane_role))].map((v) => [v, matches.filter((x) => x.version != null && x.lane_role === v).length])))}`);
    note(`party_size values: ${show([...new Set(matches.map((x) => x.party_size))].sort())}`);
    note(`game_modes seen: ${show([...new Set(matches.map((x) => x.game_mode))].sort((a, b) => a - b))}  lobby_types: ${show([...new Set(matches.map((x) => x.lobby_type))].sort((a, b) => a - b))}`);
    note(`first row: ${show(matches[0])}`);
    // item sanity
    const withItems = matches.filter((x) => x.item_0 != null).length;
    note(`2. item_0..5 / item_neutral usable: ${withItems} rows have item_0 (${show(matches.slice(0, 2).map((x) => [x.item_0, x.item_1, x.item_2, x.item_3, x.item_4, x.item_5, x.item_neutral]))})`);
    // 9. average_rank
    const ar = matches.filter((x) => x.average_rank != null);
    const ranked = matches.filter((x) => x.lobby_type === 7);
    const rankedAr = ranked.filter((x) => x.average_rank != null);
    note(`9. average_rank: ${ar.length}/${matches.length} all matches, ${rankedAr.length}/${ranked.length} ranked matches; sample values: ${show(ar.slice(0, 6).map((x) => x.average_rank))}`);
    // top hero for the benchmark probe
    const cnt = {};
    for (const x of matches) cnt[x.hero_id] = (cnt[x.hero_id] || 0) + 1;
    topHero = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1);
  }
}

// --- 3. benchmarks ------------------------------------------------------
head(`3. Benchmarks  GET /benchmarks?hero_id=${topHero}`);
const b = await get(`/benchmarks?hero_id=${topHero}`);
if (!b.ok) fail(b);
else {
  note(`top-level keys: ${Object.keys(b.json).join(', ')}`);
  const r = b.json.result || {};
  note(`result metrics: ${Object.keys(r).join(', ')}`);
  const first = Object.keys(r)[0];
  if (first) {
    const arr = r[first];
    note(`result.${first}: ${arr.length} buckets; first 3 = ${show(arr.slice(0, 3))}; last = ${show(arr[arr.length - 1])}`);
    const pcts = arr.map((x) => x.percentile);
    note(`percentile scale: min ${Math.min(...pcts)}, max ${Math.max(...pcts)} -> ${Math.max(...pcts) <= 1 ? 'FRACTIONS (0-1)' : '0-100'}`);
  }
}

// --- 4, 5, 6, 10: player endpoints --------------------------------------
if (id) {
  const D = Math.max(1, Math.ceil((Date.now() / 1000 - yearStart) / 86400));
  head(`4. Totals  GET /players/{id}/totals?date=${D}&significant=0`);
  const t = await get(`/players/${id}/totals?date=${D}&significant=0`);
  if (!t.ok || !Array.isArray(t.json)) fail(t);
  else {
    note('field: n / sum   (n = number of matches that had this stat; sum = total across them)');
    for (const f of t.json) note(`  ${String(f.field).padEnd(26)} n=${String(f.n).padStart(5)}  sum=${f.sum}`);
    const want = ['denies', 'stuns', 'tower_kills', 'neutral_kills', 'courier_kills', 'purchase_ward_observer',
      'purchase_ward_sentry', 'pings', 'life_state_dead', 'kills', 'deaths', 'assists'];
    const have = new Set(t.json.map((f) => f.field));
    note(`wanted fields missing: ${want.filter((w) => !have.has(w)).join(', ') || 'none'}`);
  }

  head(`5. Peers  GET /players/{id}/peers?date=${D}&significant=0`);
  const pe = await get(`/players/${id}/peers?date=${D}&significant=0`);
  if (!pe.ok || !Array.isArray(pe.json)) fail(pe);
  else {
    note(`${pe.json.length} peers; keys: ${Object.keys(pe.json[0] || {}).join(', ')}`);
    note(`first: ${show(pe.json[0])}`);
  }

  head(`6. Wordcloud  GET /players/{id}/wordcloud?date=${D}&significant=0`);
  const w = await get(`/players/${id}/wordcloud?date=${D}&significant=0`);
  if (!w.ok) fail(w);
  else {
    note(`top-level keys: ${Object.keys(w.json || {}).join(', ')}`);
    const mine = w.json?.my_word_counts || {};
    note(`my_word_counts: ${Object.keys(mine).length} distinct words; top 5 = ${show(Object.entries(mine).sort((a, c) => c[1] - a[1]).slice(0, 5))}`);
  }

  head('10. Rankings  GET /players/{id}/rankings');
  const rk = await get(`/players/${id}/rankings`);
  if (!rk.ok || !Array.isArray(rk.json)) fail(rk);
  else {
    note(`${rk.json.length} heroes; keys: ${Object.keys(rk.json[0] || {}).join(', ')}`);
    const cards = rk.json.map((x) => x.card).filter((c) => c != null);
    note(`card present on ${cards.length}/${rk.json.length}; min ${Math.min(...cards)}, median ${cards.sort((a, c) => a - c)[cards.length >> 1]}, max ${Math.max(...cards)}`);
    note(`first: ${show(rk.json[0])}`);
  }
}

// --- 7. teammate filter -------------------------------------------------
head('7. Does /matches have a "friend on MY team" filter?');
const spec = await get('');
if (!spec.json?.paths) fail(spec);
else {
  const prm = spec.json.paths['/players/{account_id}/matches'].get.parameters.map((x) => x.name || x.$ref.split('/').pop());
  note(`documented params: ${prm.join(', ')}`);
  const team = prm.filter((n) => /with|team|ally|included|excluded/i.test(n));
  note(`candidates: ${team.join(', ')}`);
  note('-> included_account_id / excluded_account_id match either team; with_hero_id/against_hero_id are heroes, not accounts.');
  note('-> no same-team account filter documented: use the party_size >= 2 rule.');
}

// --- 8. CORS on Steam CDN ----------------------------------------------
head('8. CORS headers for html2canvas (sent with Origin: https://example.github.io)');
const urls = [];
if (heroSample?.img) urls.push(['hero image', CDN + heroSample.img]);
if (heroSample?.icon) urls.push(['hero icon', CDN + heroSample.icon]);
if (avatar) urls.push(['avatar', avatar]);
for (const [label, u] of urls) {
  try {
    const res = await fetch(u, { headers: { Origin: 'https://example.github.io' } });
    note(`${label}: HTTP ${res.status}, access-control-allow-origin = ${show(res.headers.get('access-control-allow-origin'))}  (${u})`);
  } catch (e) { note(`${label}: ${e}`); }
}
if (!avatar) note('(avatar not tested: needs an ID)');
note('Header "*" or the origin echoed back = canvas export works. null = html2canvas needs the names-only fallback.');
console.log('\nDone.');
