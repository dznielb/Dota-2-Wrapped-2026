import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../js/stats.js';
import * as C from '../js/config.js';
import { SLIDES } from '../js/slides.js';

const raw = JSON.parse(readFileSync(new URL('../fixtures/sample-player.json', import.meta.url), 'utf8'));
const nonFinite = (v, path = 'r', out = []) => {
  if (typeof v === 'number' && !Number.isFinite(v)) out.push(path);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'constants') nonFinite(x, `${path}.${k}`, out);
  return out;
};

test('demo fixture: every mode gives a clean report, Standard fills all 20 slides', () => {
  assert.equal(SLIDES.length, 20);
  for (const mode of C.MODES) {
    const r = S.buildReport(raw, mode);
    assert.deepEqual(nonFinite(r), [], mode);
    for (const s of SLIDES) assert.doesNotThrow(() => s.available(r), `${s.id} in ${mode}`);
  }
  const r = S.buildReport(raw, 'standard');
  assert.deepEqual(SLIDES.filter((s) => !s.available(r)).map((s) => s.id), []);
});

test('demo fixture: Turbo and All views hide percentile badges, Standard and Ranked show them', () => {
  assert.ok(S.buildReport(raw, 'standard').heroes.some((h) => h.rating));
  assert.ok(S.buildReport(raw, 'ranked').heroes.some((h) => h.rating));
  assert.ok(S.buildReport(raw, 'turbo').heroes.every((h) => !h.rating));
  assert.ok(S.buildReport(raw, 'all').heroes.every((h) => !h.rating));
});

test('demo fixture: the friend who was once an opponent is resolved from his own list', () => {
  const teo = raw.friends.find((f) => f.peer.against_games > 0);
  assert.ok(teo.theirs, 'fixture has a friend with a team-check list');
  const same = S.sameTeamRows(teo);
  assert.ok(same.length < teo.mine.length, 'opponent games are removed');
  assert.ok(same.length >= teo.peer.with_games - 1);
});

test('an empty mode still builds a report so the intro can explain it', () => {
  const none = { ...raw, matches: raw.matches.filter((m) => m.game_mode === 23) };
  const r = S.buildReport(none, 'ranked');
  assert.equal(r.count, 0);
  assert.deepEqual(SLIDES.filter((s) => s.available(r)).map((s) => s.id), ['intro']);
});
