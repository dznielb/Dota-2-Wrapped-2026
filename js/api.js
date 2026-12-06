// OpenDota access: one request at a time, >= REQUEST_GAP_MS apart, cached in localStorage.
// createApi() takes its fetch/storage/clock so tests can fake them; main.js uses the defaults.

import * as C from './config.js';

export class ApiError extends Error {
  constructor(kind, message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind; // 'rate_limit' | 'http'
    this.status = status;
  }
}

const MATCH_FIELDS = ['match_id', 'hero_id', 'start_time', 'duration', 'kills', 'deaths', 'assists',
  'gold_per_min', 'xp_per_min', 'last_hits', 'denies', 'hero_damage', 'tower_damage', 'hero_healing',
  'lane_role', 'party_size', 'player_slot', 'radiant_win', 'game_mode', 'lobby_type', 'cluster',
  'leaver_status', 'version', 'average_rank',
  'item_0', 'item_1', 'item_2', 'item_3', 'item_4', 'item_5', 'item_neutral'];
// Friend lists only need these. game_mode/lobby_type are extra so the mode filter could use them.
const FRIEND_FIELDS = ['match_id', 'start_time', 'duration', 'radiant_win', 'player_slot', 'party_size', 'game_mode', 'lobby_type'];

export const project = (fields) => fields.map((f) => `project=${f}`).join('&');

function browserStorage() {
  try {
    const s = globalThis.localStorage;
    s.getItem(C.CACHE_PREFIX); // throws when storage is blocked
    return s;
  } catch {
    return null; // no caching, everything still works
  }
}

const TRIM = {
  heroes: (raw) => Object.fromEntries(Object.values(raw).map((h) => [h.id, { name: h.localized_name, img: h.img, icon: h.icon }])),
  items: (raw) => Object.fromEntries(Object.entries(raw).map(([key, i]) => [i.id, { key, name: i.dname || key, img: i.img, cost: i.cost || 0, qual: i.qual || '' }])),
};

export function createApi({
  fetch: fetchFn = globalThis.fetch?.bind(globalThis),
  storage = browserStorage(),
  now = () => Date.now(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  let tail = Promise.resolve();
  let lastStart = -Infinity;
  const inflight = new Map();

  // --- storage (every call guarded: full or blocked storage must not break anything) ---
  function readCache(url, ttl) {
    if (!storage) return undefined;
    try {
      const raw = storage.getItem(C.CACHE_PREFIX + url);
      if (!raw) return undefined;
      const { t, d } = JSON.parse(raw);
      return now() - t < ttl ? d : undefined;
    } catch {
      return undefined;
    }
  }

  function oldestKeys() {
    try {
      const entries = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k?.startsWith(C.CACHE_PREFIX)) entries.push([JSON.parse(storage.getItem(k))?.t ?? 0, k]);
      }
      return entries.sort((a, b) => a[0] - b[0]).map(([, k]) => k);
    } catch {
      return [];
    }
  }

  // A player with many matches caches ~1 MB, so storage fills after a few players. When full, drop our
  // oldest entries (earlier players before this load's) until the new one fits; if nothing helps, run uncached.
  function writeCache(url, data) {
    if (!storage) return;
    const value = JSON.stringify({ t: now(), d: data });
    for (const victim of [null, ...oldestKeys()]) {
      try {
        if (victim) storage.removeItem(victim);
        storage.setItem(C.CACHE_PREFIX + url, value);
        return;
      } catch { /* full: evict the next oldest */ }
    }
  }

  // Removes every cached response that belongs to this player (their own and friend lists naming them).
  function clearPlayer(id) {
    if (!storage) return;
    try {
      for (let i = storage.length - 1; i >= 0; i--) {
        const k = storage.key(i);
        if (k?.startsWith(C.CACHE_PREFIX) && (k.includes(`/players/${id}`) || k.includes(`included_account_id=${id}`))) {
          storage.removeItem(k);
        }
      }
    } catch { /* ignore */ }
  }

  // --- the queue ---
  function enqueue(task) {
    const run = tail.then(async () => {
      const wait = lastStart + C.REQUEST_GAP_MS - now();
      if (wait > 0) await sleep(wait);
      lastStart = now();
      return task();
    });
    tail = run.catch(() => {});
    return run;
  }

  async function request(url, method = 'GET') {
    let res;
    try {
      res = await fetchFn(url, { method });
    } catch {
      // A 429 can arrive without CORS headers, which the browser reports as a TypeError.
      throw new ApiError('rate_limit', C.RATE_LIMIT_MESSAGE);
    }
    if (res.status === 429) throw new ApiError('rate_limit', C.RATE_LIMIT_MESSAGE, 429);
    if (!res.ok) throw new ApiError('http', `OpenDota returned HTTP ${res.status}`, res.status);
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  function get(path, { ttl = C.CACHE_TTL_MS, transform } = {}) {
    const url = C.API_BASE + path;
    const hit = readCache(url, ttl);
    if (hit !== undefined) return Promise.resolve(hit);
    if (inflight.has(url)) return inflight.get(url);
    const p = enqueue(() => request(url))
      .then((data) => {
        const out = transform && data ? transform(data) : data;
        writeCache(url, out);
        return out;
      })
      .finally(() => inflight.delete(url));
    inflight.set(url, p);
    return p;
  }

  // --- domain calls ---
  async function loadConstants() {
    const opts = { ttl: C.CONSTANTS_TTL_MS };
    const heroes = await get('/constants/heroes', { ...opts, transform: TRIM.heroes });
    const items = await get('/constants/items', { ...opts, transform: TRIM.items });
    const gameModes = await get('/constants/game_mode', opts);
    const lobbyTypes = await get('/constants/lobby_type', opts);
    const regions = await get('/constants/region', opts);
    const clusters = await get('/constants/cluster', opts);
    return { heroes, items, gameModes, lobbyTypes, regions, clusters };
  }

  const benchmark = (heroId) => get(`/benchmarks?hero_id=${heroId}`);

  async function refresh(id) {
    await enqueue(() => request(`${C.API_BASE}/players/${id}/refresh`, 'POST'));
    clearPlayer(id);
  }

  // Everything about one player. onProgress({ done, total, label }) fires as calls finish.
  // Cached responses make a retry after a rate-limit error resume where it stopped.
  async function loadPlayer(id, { onProgress = () => {}, year = C.YEAR, today = new Date() } = {}) {
    const D = C.daysSince(year, today);
    const q = `date=${D}&significant=0`;
    const progress = { done: 0, total: 7 };
    const step = async (label, promise) => {
      const value = await promise;
      progress.done += 1;
      onProgress({ ...progress, label });
      return value;
    };
    onProgress({ ...progress, label: 'Starting' });

    const constants = await step('game data', loadConstants());
    const profile = await step('profile', get(`/players/${id}`));
    const matchDays = Math.max(730, C.daysSince(year - 1, today)); // also covers last year for Time Machine
    const matchesRaw = await step('matches', get(`/players/${id}/matches?date=${matchDays}&significant=0&${project(MATCH_FIELDS)}`));
    const heroes = await step('heroes', get(`/players/${id}/heroes?${q}`));
    const peersRaw = await step('friends', get(`/players/${id}/peers?${q}`));
    const totals = await step('totals', get(`/players/${id}/totals?${q}`));
    const wordcloud = await step('chat', get(`/players/${id}/wordcloud?${q}`));

    const matches = Array.isArray(matchesRaw) ? matchesRaw : [];
    const peers = Array.isArray(peersRaw) ? peersRaw : [];
    const top = peers
      .filter((p) => p.with_games > 0 && String(p.account_id) !== String(id))
      .sort((a, b) => b.with_games - a.with_games)
      .slice(0, C.TOP_FRIENDS);

    // Per friend: our games with them, their own list when they were ever an opponent, and their heroes.
    progress.total += top.reduce((n, p) => n + (p.against_games > 0 ? 3 : 2), 0);
    const friends = [];
    for (const peer of top) {
      const F = peer.account_id;
      const mine = await step(`${peer.personaname || F}: games together`,
        get(`/players/${id}/matches?included_account_id=${F}&${q}&${project(FRIEND_FIELDS)}`));
      let theirs = null;
      if (peer.against_games > 0) {
        theirs = await step(`${peer.personaname || F}: team check`,
          get(`/players/${F}/matches?included_account_id=${id}&${q}&${project(['match_id', 'player_slot'])}`).catch(softFail));
      }
      const theirHeroes = await step(`${peer.personaname || F}: heroes`,
        get(`/players/${F}/heroes?${q}`).catch(softFail));
      friends.push({
        peer,
        mine: Array.isArray(mine) ? mine : [],
        theirs: Array.isArray(theirs) ? theirs : null,
        heroes: Array.isArray(theirHeroes) ? theirHeroes : [],
      });
    }

    return { id: String(id), year, today: today.getTime(), constants, profile, matches, heroes: Array.isArray(heroes) ? heroes : [],
      peers, friends, totals: Array.isArray(totals) ? totals : [], wordcloud: wordcloud || {}, benchmarks: {} };
  }

  return { get, loadConstants, benchmark, refresh, clearPlayer, loadPlayer };
}

// A private or missing friend must not break the load, but a rate limit must still surface.
function softFail(err) {
  if (err instanceof ApiError && err.kind === 'rate_limit') throw err;
  return null;
}
