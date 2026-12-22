import test from 'node:test';
import assert from 'node:assert/strict';
import { TEAMS, kits, playerBy } from '../public/js/engine/league.js';
import * as C from '../public/js/engine/career.js';
import { presetBuilds } from '../public/js/engine/presets.js';
import { defaultBuild, overall } from '../public/js/build.js';
import { ANIMATIONS, BADGES } from '../public/js/data.js';

test('30 teams, 90 players, ratings land on target', () => {
  assert.equal(TEAMS.length, 30); const all = TEAMS.flatMap(t => t.players); assert.equal(all.length, 90); assert.equal(new Set(all.map(p => p.identity.first + p.identity.last)).size, 90);
  for (const p of all) { assert.ok(overall(p) >= 76 && overall(p) <= 99, p.identity.last + overall(p)); for (const b in p.badges) assert.ok(BADGES.some(x => x.id === b), b); }
  assert.equal(playerBy('LAL0').identity.first, 'Fedon'); assert.equal(overall(playerBy('LAL0')), 94); assert.equal(TEAMS.find(t => t.id === 'LAL').name, 'Rivers'); void ANIMATIONS;
});
test('uniforms never clash', () => { const lum = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); for (const a of TEAMS) for (const b of TEAMS) { const k = kits([a.players[0], b.players[0]], [a, b]), d = Math.hypot(...lum(k[0].main).map((v, i) => v - lum(k[1].main)[i])); assert.ok(d >= 100, `${a.id} ${b.id} ${d}`); } });
test('career: streets to champion', () => {
  const c = C.start(defaultBuild()), pool = presetBuilds(), P = (score, extra = {}) => ({ score, stat: { fgm: 8, fga: 14, tpm: 2, tpa: 5, reb: 4, stl: 1, blk: 1, dunk: 1, ank: 1, grn: 4, lay: 4, con: 3, mv: 20, stop: 6, ...extra } }); assert.equal(overall(c.build), 75); assert.ok(C.potOvr(c) > 80, 'room to grow ' + C.potOvr(c));
  const coins = c.coins, before = c.build.attrs.threePoint; if (before < c.pot.threePoint) { assert.ok(C.upgrade(c, 'threePoint')); assert.ok(c.coins < coins); }
  C.finish(c, P(3), P(7), false); assert.equal(c.street, 0, 'a loss does not advance'); for (let i = 0; i < 5; i++) { assert.ok(C.next(c, pool).opp); C.finish(c, P(11), P(7), true); } assert.equal(c.stage, 'offers'); const o = C.offers(c); assert.equal(new Set(o).size, 3); C.sign(c, o[0].id);
  for (let i = 0; i < C.GAMES; i++) { const n = C.next(c, pool); assert.notEqual(n.team.id, c.team); C.finish(c, P(11), P(8), i % 4 !== 0); } assert.equal(c.stage, 'playoffs'); for (let i = 0; i < 4; i++) { assert.ok(C.next(c, pool).opp); C.finish(c, P(11), P(8), true); } assert.equal(c.titles, 1); assert.equal(c.stage, 'over'); C.newSeason(c); assert.equal(c.stage, 'season'); for (let go = true; go;) { go = false; for (const k in c.pot) go = C.upgrade(c, k) || go; } assert.ok(overall(c.build) > 77, 'coins buy growth'); for (const k in c.pot) assert.ok(c.build.attrs[k] <= c.pot[k]); assert.ok(C.badges(c).some(b => b.tier > 0)); assert.ok(JSON.parse(JSON.stringify(c)));
});
