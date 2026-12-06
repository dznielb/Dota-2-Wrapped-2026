import test from 'node:test';
import assert from 'node:assert/strict';
import { parseId, steam64To32, idFromHash, hashForId } from '../js/ids.js';

test('Steam64 to Steam32 uses BigInt and the right offset', () => {
  assert.equal(steam64To32('76561197960265728'), '0');
  assert.equal(steam64To32('76561198083722517'), '123456789');
});

test('plain Steam32 and Steam64 ids', () => {
  assert.deepEqual(parseId('123456789'), { id: '123456789' });
  assert.deepEqual(parseId('  123456789\n'), { id: '123456789' });
  assert.deepEqual(parseId('76561198083722517'), { id: '123456789' });
});

test('pasted profile links', () => {
  assert.deepEqual(parseId('https://www.opendota.com/players/123456789'), { id: '123456789' });
  assert.deepEqual(parseId('https://www.dotabuff.com/players/123456789/matches'), { id: '123456789' });
  assert.deepEqual(parseId('stratz.com/players/123456789'), { id: '123456789' });
  assert.deepEqual(parseId('https://steamcommunity.com/profiles/76561198083722517/'), { id: '123456789' });
});

test('vanity URLs get their own error', () => {
  assert.deepEqual(parseId('https://steamcommunity.com/id/somename'), { error: 'vanity' });
});

test('bad input is rejected, never guessed', () => {
  assert.deepEqual(parseId(''), { error: 'empty' });
  assert.deepEqual(parseId(null), { error: 'empty' });
  assert.deepEqual(parseId('hello'), { error: 'invalid' });
  assert.deepEqual(parseId('0'), { error: 'invalid' });
  assert.deepEqual(parseId('99999999999'), { error: 'invalid' }); // 11 digits
  assert.deepEqual(parseId('9999999999'), { error: 'invalid' }); // 10 digits but > 2^32
  assert.deepEqual(parseId('12345678901234567'), { error: 'invalid' }); // 17 digits, not 7656119...
  assert.deepEqual(parseId('https://example.com/players/123'), { error: 'invalid' });
});

test('deep link hash round trip', () => {
  assert.equal(hashForId('42'), '#id=42');
  assert.equal(idFromHash('#id=123456789'), '123456789');
  assert.equal(idFromHash('#id=76561198083722517'), '123456789');
  assert.equal(idFromHash('#nothing'), null);
  assert.equal(idFromHash(''), null);
});
