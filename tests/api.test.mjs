import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../js/api.js';
import * as C from '../js/config.js';

function memoryStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    keys: () => [...m.keys()],
  };
}

// route(path, method) -> body, or a number for an HTTP status, or 'throw' for a network TypeError
function harness(route = () => ({}), storage = memoryStorage()) {
  let t = 1_000_000;
  const calls = [];
  const fetch = async (url, opts = {}) => {
    const path = url.replace(C.API_BASE, '');
    calls.push({ path, method: opts.method || 'GET', at: t });
    const out = route(path, opts.method || 'GET');
    if (out === 'throw') throw new TypeError('Failed to fetch');
    if (typeof out === 'number') return { ok: out < 400, status: out, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => out };
  };
  const api = createApi({ fetch, storage, now: () => t, sleep: async (ms) => { t += ms; } });
  return { api, calls, storage, advance: (ms) => { t += ms; } };
}

test('requests are queued at least REQUEST_GAP_MS apart', async () => {
  const { api, calls } = harness();
  await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
  assert.equal(calls.length, 3);
  assert.ok(calls[1].at - calls[0].at >= C.REQUEST_GAP_MS);
  assert.ok(calls[2].at - calls[1].at >= C.REQUEST_GAP_MS);
});

test('responses are cached until the TTL runs out', async () => {
  const { api, calls, advance } = harness(() => ({ n: 1 }));
  await api.get('/x');
  await api.get('/x');
  assert.equal(calls.length, 1);
  advance(C.CACHE_TTL_MS + 1);
  await api.get('/x');
  assert.equal(calls.length, 2);
});

test('429, network TypeError and other HTTP errors are told apart', async () => {
  await assert.rejects(harness(() => 429).api.get('/x'), (e) => e instanceof ApiError && e.kind === 'rate_limit' && e.message === C.RATE_LIMIT_MESSAGE);
  await assert.rejects(harness(() => 'throw').api.get('/x'), (e) => e.kind === 'rate_limit');
  await assert.rejects(harness(() => 500).api.get('/x'), (e) => e.kind === 'http' && e.status === 500);
});

test('failed requests are not cached, so a retry hits the network again', async () => {
  let fail = true;
  const { api, calls } = harness(() => (fail ? 429 : { ok: 1 }));
  await assert.rejects(api.get('/x'));
  fail = false;
  assert.deepEqual(await api.get('/x'), { ok: 1 });
  assert.equal(calls.length, 2);
});

test('blocked or full storage does not break requests', async () => {
  const broken = {
    get length() { throw new Error('blocked'); },
    key() { throw new Error('blocked'); },
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); },
    removeItem() { throw new Error('blocked'); },
  };
  const { api } = harness(() => ({ fine: true }), broken);
  assert.deepEqual(await api.get('/x'), { fine: true });
  api.clearPlayer('1'); // must not throw
});

test('full storage evicts the oldest entries until the new one fits', async () => {
  const s = memoryStorage();
  const size = () => s.keys().reduce((n, k) => n + k.length + s.getItem(k).length, 0);
  const put = s.setItem;
  s.setItem = (k, v) => { // fake quota of ~2 entries
    const old = s.getItem(k);
    put(k, v);
    if (size() > 600) { if (old == null) s.removeItem(k); else put(k, old); throw new Error('QuotaExceededError'); }
  };
  const { api, advance } = harness(() => ({ pad: 'x'.repeat(150) }), s);
  for (const p of ['/players/1/a', '/players/1/b', '/players/2/c']) { await api.get(p); advance(10); }
  const keys = s.keys().map((k) => k.replace(/^.*opendota\.com\/api/, ''));
  assert.deepEqual(keys.sort(), ['/players/1/b', '/players/2/c']);
});

test('clearPlayer removes that player only', async () => {
  const { api, storage } = harness();
  await api.get('/players/1/matches?x=1');
  await api.get('/players/2/matches?included_account_id=1');
  await api.get('/players/3/matches');
  api.clearPlayer('1');
  assert.deepEqual(storage.keys().map((k) => k.replace(/^.*opendota\.com\/api/, '')), ['/players/3/matches']);
});

test('refresh POSTs then clears that player cache', async () => {
  const { api, calls, storage } = harness();
  await api.get('/players/9');
  await api.refresh('9');
  assert.equal(calls.at(-1).method, 'POST');
  assert.equal(calls.at(-1).path, '/players/9/refresh');
  assert.equal(storage.keys().length, 0);
});

test('constants are trimmed before they are cached', async () => {
  const route = (p) => {
    if (p === '/constants/heroes') return { antimage: { id: 1, localized_name: 'Anti-Mage', img: '/a.png', icon: '/i.png', huge: 'x'.repeat(1000) } };
    if (p === '/constants/items') return { blink: { id: 1, dname: 'Blink Dagger', img: '/b.png', cost: 2250, qual: 'component', abilities: ['x'.repeat(1000)] } };
    return {};
  };
  const { api, storage } = harness(route);
  const c = await api.loadConstants();
  assert.deepEqual(c.heroes, { 1: { name: 'Anti-Mage', img: '/a.png', icon: '/i.png' } });
  assert.equal(c.items[1].name, 'Blink Dagger');
  assert.ok(storage.keys().every((k) => storage.getItem(k).length < 400));
});

test('loadPlayer: friend calls, team check only for former opponents, private friends skipped', async () => {
  const peers = [
    { account_id: 11, personaname: 'Duo', with_games: 50, against_games: 0 },
    { account_id: 22, personaname: 'Mixed', with_games: 30, against_games: 4 },
    { account_id: 33, personaname: 'Private', with_games: 20, against_games: 0 },
    { account_id: 1, personaname: 'Me', with_games: 999, against_games: 0 }, // never list yourself
  ];
  const route = (p) => {
    if (p.startsWith('/players/33/heroes')) return 404;
    if (/\/players\/1\/matches\?date=\d+&significant=0&project/.test(p)) return [{ match_id: 1, start_time: 1 }];
    if (p.startsWith('/players/1/peers')) return peers;
    if (p.startsWith('/players/1/heroes')) return [{ hero_id: 1, games: 3 }];
    if (p.startsWith('/players/1/totals')) return [{ field: 'kills', n: 1, sum: 2 }];
    if (p.includes('/matches?included_account_id=')) return [{ match_id: 1 }];
    if (p.endsWith('/heroes?date=' + p.split('date=')[1])) return [{ hero_id: 2, games: 5 }];
    return {};
  };
  const { api, calls } = harness(route);
  const seen = [];
  const data = await api.loadPlayer(1, { today: new Date(2026, 11, 6, 12), onProgress: (p) => seen.push(p) });

  assert.deepEqual(data.friends.map((f) => f.peer.account_id), [11, 22, 33]);
  const paths = calls.map((c) => c.path);
  assert.equal(paths.filter((p) => p.startsWith('/players/22/matches?included_account_id=1&')).length, 1);
  assert.equal(paths.filter((p) => p.startsWith('/players/11/matches')).length, 0, 'Duo never played against us');
  assert.equal(data.friends[0].theirs, null);
  assert.ok(Array.isArray(data.friends[1].theirs));
  assert.deepEqual(data.friends[2].heroes, [], 'private friend is skipped, not fatal');
  assert.match(paths.find((p) => p.startsWith('/players/1/heroes')), /date=340&significant=0/);
  assert.equal(seen.at(-1).done, seen.at(-1).total, 'progress ends complete');
  assert.ok(calls.every((c, i) => i === 0 || c.at - calls[i - 1].at >= C.REQUEST_GAP_MS));
});

test('loadPlayer surfaces a rate limit instead of hiding it', async () => {
  const { api } = harness((p) => (p.includes('/peers') ? 429 : {}));
  await assert.rejects(api.loadPlayer(1, { today: new Date(2026, 11, 6, 12) }), (e) => e.kind === 'rate_limit');
});
