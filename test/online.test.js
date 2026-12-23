import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Room } from '../public/js/engine/room.js';
import { onRequest, MAX_PENDING, STALE } from '../functions/api/[[path]].js';

function site() { // the real schema on SQLite, behind D1's calls
  const sql = new DatabaseSync(':memory:'); sql.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (q, a = []) => ({ bind: (...v) => prepare(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const DB = { prepare, batch: async l => { for (const s of l) await s.run(); } };
  const call = async (method, path, body, key) => { const r = await onRequest({ env: { DB }, request: new Request('https://x/api/rooms' + path, { method, body: body && JSON.stringify(body), headers: key ? { 'x-room-key': key } : {} }) }); return { status: r.status, ...(await r.json()) }; };
  return { call, sql };
}
const SDP = 'v=0 test', build = { a: 1 };

test('room codes connect a guest to the host, and only the host sees offers', async () => {
  const { call, sql } = site(), { code, key } = await call('POST', '');
  assert.match(code, /^[A-Z0-9]{4}$/);
  const { id } = await call('POST', `/${code}/join`, { offer: SDP });
  assert.equal((await call('GET', `/${code}/join/${id}`)).answer, null);
  assert.equal((await call('GET', `/${code}/joins`)).status, 404);
  assert.equal((await call('GET', `/${code}/joins`, null, 'wrong')).status, 404);
  assert.deepEqual((await call('GET', `/${code}/joins`, null, key)).joins, [{ id, offer: SDP }]);
  assert.equal((await call('POST', `/${code}/answer`, { id, answer: SDP }, 'wrong')).status, 404);
  await call('POST', `/${code}/answer`, { id, answer: SDP }, key);
  assert.equal((await call('GET', `/${code}/joins`, null, key)).joins.length, 0);
  assert.equal((await call('GET', `/${code}/join/${id}`)).answer, SDP);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM joins').get().n, 0, 'connection details are removed once used');
  await call('DELETE', `/${code}`, null, key);
  assert.equal((await call('POST', `/${code}/join`, { offer: SDP })).status, 404);
});

test('the room API rejects bad, stale and flooding requests', async () => {
  const { call, sql } = site(), { code } = await call('POST', '');
  assert.equal((await call('POST', `/${code}/join`, { offer: 'nope' })).status, 400);
  for (let i = 0; i < MAX_PENDING; i++) assert.equal((await call('POST', `/${code}/join`, { offer: SDP })).status, 200);
  assert.equal((await call('POST', `/${code}/join`, { offer: SDP })).status, 429);
  sql.prepare('UPDATE rooms SET seen = ?').run(Date.now() - STALE - 1000);
  assert.equal((await call('POST', `/${code}/join`, { offer: SDP })).status, 404);
  assert.equal((await call('GET', '/zz')).status, 404);
});

test('lobby: join, ready, start, relay and leave', () => {
  const got = { host: [], g: [], x: [] }, r = new Room('ABCD', (id, m) => got[id].push(m)), last = (id, t) => got[id].filter(m => m.t === t).at(-1);
  r.message('host', { t: 'hello', name: 'Host', build }); r.message('host', { t: 'start', cfg: {} });
  assert.ok(last('host', 'error')); assert.ok(r.open);
  r.message('g', { t: 'hello', name: '<Guest>', build }); assert.equal(last('g', 'welcome').id, 'g'); assert.ok(!r.open);
  r.message('x', { t: 'hello', build }); assert.equal(last('x', 'error').msg, 'Room is full.');
  assert.deepEqual(last('host', 'lobby').players.map(p => [p.name, p.team]), [['Host', 0], ['Guest', 1]]);
  r.message('g', { t: 'settings', settings: { target: 21 } }); assert.equal(r.settings.target, 11);
  r.message('g', { t: 'ready', v: true }); r.message('host', { t: 'settings', settings: { target: 21 } });
  assert.equal(r.settings.target, 21); assert.equal(r.players.get('g').ready, false);
  r.message('g', { t: 'start', cfg: {} }); assert.equal(r.phase, 'lobby');
  r.message('host', { t: 'start', cfg: { seed: 1 } }); assert.ok(last('g', 'start'));
  r.message('g', { t: 'in', i: { mx: 1 } }); assert.deepEqual(last('host', 'in').i, { mx: 1 });
  r.message('g', { t: 'st', s: 'cheat' }); assert.ok(!last('host', 'st'));
  r.message('host', { t: 'st', s: { a: 1 } }); assert.deepEqual(last('g', 'st').s, { a: 1 });
  r.leave('g'); assert.ok(last('host', 'left')); r.message('host', { t: 'lobby' }); assert.ok(r.open);
});
