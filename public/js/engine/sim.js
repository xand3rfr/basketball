// 1v1 half-court rules and physics. No rendering, no DOM: runs in tests, in the page, and on the online host.
// Units: metres, seconds. The rim centre is x=0, z=0; the court runs toward +z.
export const RIM_Y = 3.05, RIM_R = .2286, BALL_R = .121, THREE_R = 7.24, CORNER_X = 6.71, HALF_W = 7.62, BASE_Z = -1.575, MID_Z = 12.75, G = 9.81, DT = 1 / 60;
const BOARD_Z = -.38, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, hyp = Math.hypot;
export const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const isThree = (x, z) => Math.abs(x) > CORNER_X && z < 2.75 || hyp(x, z) > THREE_R;
export const noInput = () => ({ mx: 0, mz: 0, sprint: false, shoot: false, guard: false, move: null, dir: 0, steal: false, jump: false });
// dribble moves: time, sideways and forward speed (m/s), whether the ball changes hands
export const MOVES = {
  cross: { t: .44, side: 3.7, fwd: .9, swap: 1, shake: 1, name: 'Crossover' }, behind: { t: .52, side: 3.3, fwd: 1.7, swap: 1, shake: 1.12, name: 'Behind the Back' },
  spin: { t: .74, side: 2.7, fwd: 2.7, swap: 1, shake: 1.25, name: 'Spin Move' }, stepback: { t: .56, side: 0, fwd: -4.4, swap: 0, shake: 1.05, name: 'Step Back' }, hesi: { t: .38, side: .2, fwd: .3, swap: 0, shake: .9, name: 'Hesitation' },
};
// builder packages: release timing, and small edges for the handle, layup and dunk styles
const RELEASE = { quick_trigger: .52, splash_release: .47, rainmaker: .62, feather_fade: .57, slingshot: .65, sidewinder: .55, big_push: .68, standard: .60 };
const pack = (b, k, list) => Math.max(0, ...[].concat(b.anims?.[k] || []).map(x => list.indexOf(x))) / (list.length - 1), SIZEUP = ['none', 'hesi_hop', 'btl_combo', 'iso_rocker', 'snatch_back', 'behind_back', 'elite_sig'], DRIB = ['fundamental', 'low_tight', 'bouncy', 'shifty', 'lightning'], LAY = ['fundamental', 'reverse_king', 'power_finisher', 'euro_artist', 'floater', 'acrobat'], DUNK = ['', 'basic', 'two_hand_power', 'rim_grazer', 'big_hammer', 'tomahawk', 'posterizer', 'windmill', 'elite_bounce'];
export class Rng { constructor(s = 1) { this.s = s >>> 0; } next() { let a = (this.s = (this.s + 0x6D2B79F5) | 0); let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; } n() { return (this.next() + this.next() + this.next() - 1.5) / 1.5; } }

const mkPlayer = (build, i) => {
  const a = build.attrs, r = k => clamp((a[k] - 25) / 74), H = build.body.height * .0254, wing = build.body.wingspan * .0254;
  const bd = k => ((build.badges?.[k] ?? -1) + 1) / 5; // 0 without the badge, 1 at Legend
  const pk = { size: pack(build, 'sizeUp', SIZEUP), drib: pack(build, 'dribble', DRIB), lay: pack(build, 'layup', LAY), dunk: pack(build, 'dunks', DUNK) };
  return { i, build, r, bd, pk, H, reach: H * .80 + wing * .5 + .0, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, st: 'move', t: 0, dur: 0, hand: 'R', in: noInput(), prevShoot: false, stam: 1, y: 0, vy: 0, combo: 0, comboT: 0, boost: 0, stun: 0, move: null, dir: 1, shot: null, contest: 0, cd: 0, guard: false, score: 0,
    stat: { fgm: 0, fga: 0, tpm: 0, tpa: 0, reb: 0, stl: 0, blk: 0, dunk: 0, ank: 0, grn: 0, lay: 0, con: 0, mv: 0, stop: 0 },
    vmax: lerp(5.2, 7.1, r('speed')), vball: lerp(4.7, 6.6, r('speedWithBall')), acc: lerp(9, 15, r('agility')), slide: lerp(3.5, 5.2, r('perimeterDefense') * .6 + r('agility') * .4) * (1 + .05 * bd('on_ball_menace')), leap: lerp(.48, 1.08, r('vertical')) };
};
export class Sim {
  constructor(builds, { target = 11, seed = Date.now() & 0xffffff, makeTake = false, clock = 20 } = {}) {
    this.rng = new Rng(seed); this.p = builds.map(mkPlayer); this.target = target; this.makeTake = makeTake; this.clockMax = clock; this.time = 0; this.ev = []; this.over = false; this.poss = 0; this.ball = { st: 'held', x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, last: 0, shot: null, touched: false }; this.check(0);
  }
  emit(type, d = {}) { this.ev.push({ type, t: this.time, ...d }); }
  other(p) { return this.p[1 - p.i]; }
  get off() { return this.p[this.poss]; }
  check(i) { // both players set at the top of the key
    this.poss = i; const o = this.p[i], d = this.p[1 - i]; Object.assign(o, { x: 0, z: 8.7, vx: 0, vz: 0, yaw: Math.PI, y: 0, vy: 0, st: 'move', shot: null, boost: 0, combo: 0, stun: 0, move: null }); Object.assign(d, { x: 0, z: 6.6, vx: 0, vz: 0, yaw: 0, y: 0, vy: 0, st: 'move', shot: null, stun: 0, move: null, boost: 0 });
    this.ball.st = 'dribble'; this.ball.shot = null; this.phase = 'check'; this.phaseT = 1.1; this.clock = this.clockMax; this.cleared = true; o.dead = false; d.dead = false; this.emit('check', { i });
  }
  step(dt = DT) {
    if (this.over) return; this.time += dt; this.phaseT -= dt;
    if (this.phase === 'check' && this.phaseT <= 0) { this.phase = 'live'; this.emit('live'); }
    if (this.phase === 'scored' && this.phaseT <= 0) { if (this.p.some(p => p.score >= this.target)) { this.over = true; this.emit('end', { winner: this.p[0].score > this.p[1].score ? 0 : 1 }); return; } this.check(this.next); }
    if (this.phase === 'live' && ['dribble', 'held'].includes(this.ball.st)) { this.clock -= dt; if (this.clock <= 0) { this.emit('violation'); this.phase = 'scored'; this.phaseT = 1.6; this.next = 1 - this.poss; this.ball.st = 'loose'; this.ball.dead = true; this.releaseBall(this.off); } }
    for (const p of this.p) this.player(p, dt); this.collide(dt); this.moveBall(dt);
  }
  hasBall(p) { return this.poss === p.i && (this.ball.st === 'dribble' || this.ball.st === 'held'); }
  releaseBall(p) { const b = this.ball; [b.x, b.y, b.z] = [p.x + Math.sin(p.yaw) * .4, 1, p.z + Math.cos(p.yaw) * .4]; b.vx = p.vx; b.vy = 0; b.vz = p.vz; if (p.st !== 'fall') this.set(p, 'move'); }
  set(p, st, dur = 0) { p.st = st; p.t = 0; p.dur = dur; }
  player(p, dt) {
    const I = p.in, o = this.other(p), ball = this.hasBall(p), live = this.phase === 'live', shootDown = I.shoot && !p.prevShoot; p.t += dt; p.cd = Math.max(0, p.cd - dt); p.boost = Math.max(0, p.boost - dt); p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; const drain = I.sprint && hyp(p.vx, p.vz) > 2 ? .075 : -.085 * (1 + .4 * p.bd('relentless')); p.stam = clamp(p.stam - drain * dt * (1.35 - p.r('stamina') * .7), .12, 1); p.guard = false;
    if (p.st === 'move') this.locomote(p, dt, ball, live);
    if (live && p.st === 'move') {
      if (ball) { if (shootDown) this.startShot(p); else if (I.move && this.ball.st === 'dribble') this.startMove(p, I.move, I.dir); }
      else if (p.cd <= 0) { const b = this.ball; if ((I.jump || shootDown) && (b.st !== 'dribble' || o.st === 'shot' || o.st === 'finish' || hyp(o.x - p.x, o.z - p.z) < 2.2)) { this.set(p, 'jump', .3); p.vy = 0; this.emit('jump', { i: p.i }); } else if (I.steal && (b.st === 'dribble' || b.st === 'held')) { this.set(p, 'steal', .42); p.cd = .75; p.tried = false; this.emit('reach', { i: p.i }); } }
    } else if (p.st === 'dmove') { this.updateMove(p, dt); if (live && ball && shootDown && p.t > p.dur * .55) { p.move === 'stepback' && (p.sb = .5); this.startShot(p); } else if (live && ball && I.move && p.t > p.dur * .62) this.startMove(p, I.move, I.dir); }
    else if (p.st === 'shot') this.updateShot(p, dt);
    else if (p.st === 'finish') this.updateFinish(p, dt);
    else if (p.st === 'jump') { this.air(p, dt, .10); }
    else if (p.st === 'steal') { this.brake(p, dt, 9); if (p.t > .13 && !p.tried) { p.tried = true; this.trySteal(p); } if (p.t >= p.dur) this.set(p, 'move'); }
    else if (p.st === 'stumble' || p.st === 'fall' || p.st === 'land' || p.st === 'bump') { this.brake(p, dt, p.st === 'fall' ? 4 : 7); if (p.t >= p.dur) this.set(p, 'move'); }
    p.prevShoot = I.shoot; I.move = null; I.steal = false; I.jump = false;
    p.x = clamp(p.x + p.vx * dt, -HALF_W + .3, HALF_W - .3); p.z = clamp(p.z + p.vz * dt, BASE_Z + .35, MID_Z - .2);
    if (ball && live && !this.cleared && isThree(p.x, p.z)) { this.cleared = true; this.clock = this.clockMax; this.emit('cleared', { i: p.i }); }
  }
  brake(p, dt, k) { const f = Math.exp(-k * dt); p.vx *= f; p.vz *= f; }
  locomote(p, dt, ball, live) {
    const I = p.in, o = this.other(p), m = Math.min(1, hyp(I.mx, I.mz)), defending = !this.hasBall(p) && (this.ball.st === 'dribble' || this.ball.st === 'held') || (!ball && o.st === 'shot'), sprint = I.sprint && p.stam > .16; let vm = ball ? (sprint ? p.vball : p.vball * .62) : defending ? (sprint ? p.vmax : I.guard ? p.slide : p.slide * .9) : (sprint ? p.vmax : p.vmax * .7);
    vm *= lerp(.78, 1, clamp(p.stam * 2)); if (p.boost > 0 && ball) vm *= 1.14; if (this.phase === 'check') vm *= .0; else if (this.phase === 'scored') vm *= .55;
    p.guard = defending && !sprint; const l = hyp(I.mx, I.mz) || 1, tx = I.mx / l * m * vm, tz = I.mz / l * m * vm, dx = tx - p.vx, dz = tz - p.vz, d = hyp(dx, dz), stop = tx * p.vx + tz * p.vz < 0 || m < .1, A = p.acc * (stop ? 1.25 : 1) * (ball && p.boost > 0 ? 1.35 : 1) * (p.guard && I.guard ? 1.12 : 1), k = Math.min(1, A * dt / (d || 1)); p.vx += dx * k; p.vz += dz * k;
    const s = hyp(p.vx, p.vz), hoop = Math.atan2(-p.x, -p.z), toO = Math.atan2(o.x - p.x, o.z - p.z); let want; if (defending && !sprint) want = toO; else if (s > (ball ? 2.6 : 1.4)) want = Math.atan2(p.vx, p.vz); else if (ball || this.phase !== 'live') want = this.phase === 'scored' && !ball ? toO : hoop; else want = Math.atan2(this.ball.x - p.x, this.ball.z - p.z);
    const da = wrapA(want - p.yaw), mt = (defending ? 11 : 8.5) * dt; p.yaw = wrapA(p.yaw + clamp(da, -mt, mt)); void live;
  }
  startMove(p, name, dir = 0) {
    const M = MOVES[name]; if (!M) return; const o = this.other(p), rt = p.r('ballHandle'), handSide = p.hand === 'R' ? 1 : -1; // local +x is the player's left
    if (!dir) dir = M.swap ? handSide : 0; if (M.swap) dir = handSide; // go away from the ball hand
    const hoop = Math.atan2(-p.x, -p.z), s = hyp(p.vx, p.vz), head = s > 2.4 && name !== 'stepback' ? Math.atan2(p.vx, p.vz) : hoop; p.mYaw = head; p.move = name; p.dir = dir || 1; p.moveFrom = p.hand; p.v0 = Math.max(0, p.vx * Math.sin(head) + p.vz * Math.cos(head)); this.set(p, 'dmove', M.t * lerp(1.16, .88, rt) * (1 - .06 * p.pk.drib)); p.combo = p.comboT > 0 ? p.combo + 1 : 1; p.comboT = 1.5; p.stam = Math.max(.1, p.stam - .035 * (1 - .5 * p.bd('handles_for_days'))); p.stat.mv++; p.shook = false; this.emit('dmove', { i: p.i, move: name, combo: p.combo, dir: p.dir }); void o;
  }
  updateMove(p, dt) {
    const M = MOVES[p.move], u = clamp(p.t / p.dur), env = Math.sin(Math.PI * clamp(u * 1.15)), rt = p.r('ballHandle'), k = lerp(.8, 1.12, rt) * (.75 + .25 * p.stam), fx = Math.sin(p.mYaw), fz = Math.cos(p.mYaw), lx = fz, lz = -fx, side = M.side * p.dir * env * k, fwd = M.fwd * k * env + p.v0 * (M.fwd < 0 ? Math.max(0, 1 - u * 5) : lerp(.55, .85, u)); const tx = lx * side + fx * fwd, tz = lz * side + fz * fwd, q = Math.min(1, dt * 16); p.vx += (tx - p.vx) * q; p.vz += (tz - p.vz) * q; const y = p.move === 'stepback' ? Math.atan2(-p.x, -p.z) : p.mYaw; p.yaw = wrapA(p.yaw + clamp(wrapA(y - p.yaw), -9 * dt, 9 * dt));
    if (M.swap && u > .5 && p.hand === p.moveFrom) p.hand = p.hand === 'R' ? 'L' : 'R';
    if (u > .45 && !p.shook) { p.shook = true; this.shake(p, M); } if (u >= 1) { p.boost = .45 + .35 * rt + .2 * p.bd('lightning_launch'); this.set(p, 'move'); p.move = null; }
  }
  shake(p, M) { // the defender has to be close and leaning the wrong way
    const d = this.other(p), dist = hyp(d.x - p.x, d.z - p.z); if (dist > 2.5 || !['move', 'steal'].includes(d.st) || this.phase !== 'live') return; const lx = Math.cos(p.mYaw), lz = -Math.sin(p.mYaw), lean = -(d.vx * lx + d.vz * lz) * p.dir, wrong = clamp(lean / 3), edge = p.r('ballHandle') - d.r('perimeterDefense') * .55 - d.r('agility') * .35;
    let c = .03 + .17 * M.shake * clamp(.45 + edge) + .30 * wrong + .045 * (p.combo - 1) + (d.st === 'steal' ? .22 : 0) + (d.in.sprint ? .08 : 0); if (d.in.guard) c -= .07; c *= 1 + .35 * p.bd('ankle_assassin') + .15 * p.pk.size; if (p.stam < .35) c *= .5; if (p.combo > 4) c *= .4; const r = this.rng.next(); if (r < c * .23) { this.set(d, 'fall', 1.75); p.stat.ank++; this.emit('ankles', { i: p.i, on: d.i }); } else if (r < c) { this.set(d, 'stumble', .62); d.sdir = -p.dir; this.emit('stumble', { i: p.i, on: d.i }); }
  }
  collide(dt) {
    const [a, b] = this.p; if (a.st === 'fall' || b.st === 'fall') return; let dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz) || .01; const R = (a.y > .3 || b.y > .3) ? .5 : .74; if (d >= R) return; dx /= d; dz /= d; const pen = R - d, sa = .6 + a.r('strength') + a.build.body.weight / 400, sb = .6 + b.r('strength') + b.build.body.weight / 400, wa = sb / (sa + sb); a.x -= dx * pen * wa; a.z -= dz * pen * wa; b.x += dx * pen * (1 - wa); b.z += dz * pen * (1 - wa); const rel = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz; if (rel <= 0) return; a.vx -= dx * rel * wa; a.vz -= dz * rel * wa; b.vx += dx * rel * (1 - wa); b.vz += dz * rel * (1 - wa);
    const o = this.off, D = this.other(o); if (this.hasBall(o) && o.st === 'move' && rel > 2.3 && o.cd <= 0 && D.st === 'move') { const s = o.i ? b : a, front = Math.cos(wrapA(Math.atan2(D.x - o.x, D.z - o.z) - Math.atan2(s.vx + (D.x - o.x) * .01, s.vz + (D.z - o.z) * .01))); const win = this.rng.next() < .5 + .5 * (o.r('strength') - D.r('strength')) - (D.in.guard ? .2 : 0) + .18 * (o.bd('strong_handle') - D.bd('immovable_enforcer')); o.cd = .8; this.emit('bump', { i: win ? D.i : o.i, by: win ? o.i : D.i, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }); const L = win ? D : o; if (L === o) { o.vx *= .3; o.vz *= .3; o.boost = 0; } else { this.set(D, 'bump', .34); } void front; } void dt;
  }
  // ---------------------------------------------------------------- shooting
  coverage(p, fin = false) { const d = this.other(p), dist = hyp(d.x - p.x, d.z - p.z); if (['fall', 'stumble'].includes(d.st) || dist > 2.6) return 0; const a = Math.abs(wrapA(Math.atan2(d.x - p.x, d.z - p.z) - Math.atan2(-p.x, -p.z))), ang = a < 1.1 ? 1 : fin ? .72 : a < 2 ? .6 : .22, close = clamp(1.25 - dist / 2.1), hand = d.st === 'jump' ? 1 : d.in.guard ? .62 : .42, tall = clamp(.8 + (d.reach + d.y * .8 - p.reach - p.y * .8) * 1.1, .35, 1.35), rt = Math.max(d.r('perimeterDefense'), d.r('block')); return clamp(close * ang * hand * tall * lerp(.75, 1.2, rt) * (1 + .15 * d.bd('challenger')) * (1 - .22 * p.bd(fin ? 'physical_finisher' : 'deadeye'))); }
  startShot(p) {
    const dist = hyp(p.x, p.z), s = hyp(p.vx, p.vz), toH = s > .3 ? (-(p.vx * p.x + p.vz * p.z) / (s * dist || 1)) : 0; if (!this.cleared) { this.emit('notclear', { i: p.i }); return; }
    if (dist < 5.2 && s > 2.1 && toH > .45 || dist < 1.7) return this.startFinish(p, dist, s);
    const three = isThree(p.x, p.z), rate = three ? p.r('threePoint') : dist < 3.2 ? Math.max(p.r('closeShot'), p.r('midRange') * .8) : p.r('midRange'), sp = RELEASE[p.build.anims?.jumpShot] || .59; this.set(p, 'shot', 1.18); this.ball.st = 'held'; p.shot = { three, dist, rate, rel: sp, held: true, moving: s, sb: p.sb || 0, x0: p.x, z0: p.z }; p.sb = 0; p.move = null; this.window(p); this.emit('shotstart', { i: p.i, rel: sp });
  }
  window(p) { const s = p.shot, c = p.contest = this.coverage(p); s.win = lerp(.022, .062, s.rate) * (1 - c * .72) * (.7 + .3 * p.stam) * (s.dist > 8.3 ? .55 + .4 * p.bd('limitless_range') : 1) * (1 + .12 * p.bd(s.moving > 1.5 || s.sb ? 'shifty_shooter' : 'set_shot_specialist')) * (1 + (p.H < 1.94 ? .1 * p.bd('mini_marksman') : 0)) * (s.moving > 3 && !s.sb ? .8 : 1); }
  updateShot(p, dt) {
    const s = p.shot; this.brake(p, dt, p.t < .2 ? 7 : 3.2); p.yaw = wrapA(p.yaw + clamp(wrapA(Math.atan2(-p.x, -p.z) - p.yaw), -10 * dt, 10 * dt)); const j0 = s.rel - .24, j1 = s.rel + .30; p.y = p.t > j0 && p.t < j1 ? p.leap * .46 * Math.sin(Math.PI * (p.t - j0) / (j1 - j0)) : 0;
    if (s.held) { this.window(p); if (!p.in.shoot && p.t < .2 && p.t > .05 && !s.done) { this.ball.st = 'dribble'; this.set(p, 'move'); p.shot = null; p.y = 0; this.emit('pumpfake', { i: p.i }); return; } if ((!p.in.shoot && p.t >= .2) || p.t > s.rel + .16 + (p.lag || 0)) this.release(p); }
    if (p.t >= p.dur) { this.set(p, 'move'); p.shot = null; p.y = 0; }
  }
  release(p) {
    p.lastKind = 'jumper'; const s = p.shot, err = (p.relT ?? p.t) - s.rel, c = p.contest, d = this.other(p); p.relT = null; s.held = false; s.done = true; s.err = err; const green = Math.abs(err) < s.win && s.dist < 10.5; const base = s.three ? lerp(.16, .48, s.rate) : lerp(.27, .57, s.rate), far = s.dist > 7.9 ? Math.exp(-(s.dist - 7.9) * (.55 - .3 * p.bd('limitless_range'))) : 1, q = Math.exp(-Math.pow(err / .11, 2)); let pr = green ? 1 : clamp(base * q * (1 - c * .85) * far * (.72 + .28 * p.stam));
    p.stat.fga++; if (s.three) p.stat.tpa++; if (green) p.stat.grn++;
    // a jumping defender in front can get a hand on it
    const dd = hyp(d.x - p.x, d.z - p.z), top = p.reach + p.y + .12, bl = d.st === 'jump' && d.y > .15 && dd < 1.25 && d.reach + d.y > top - .16 ? clamp(-.10 + .42 * d.r('block') + .08 * d.bd('high_flying_denier') + (d.reach + d.y - top) * .7 - .25 * (dd - .7)) : 0; const f = [Math.sin(p.yaw), Math.cos(p.yaw)], b = this.ball; b.x = p.x + f[0] * .22; b.z = p.z + f[1] * .22; b.y = top;
    const blocked = this.rng.next() < bl * (green ? .25 : 1); this.emit('release', { i: p.i, green, err, contest: c, three: s.three, blocked, dist: s.dist, timing: green ? 'EXCELLENT' : Math.abs(err) < s.win + .035 ? (err < 0 ? 'SLIGHTLY EARLY' : 'SLIGHTLY LATE') : err < 0 ? 'EARLY' : 'LATE' }); if (blocked) return this.block(d, p); this.launch(p, this.rng.next() < pr, green, s.dist, s.three ? 2 : 1, err);
  }
  launch(p, make, green, dist, pts, err = 0) {
    const b = this.ball, a = Math.atan2(-b.x, -b.z), lat = [Math.cos(a), -Math.sin(a)], fw = [Math.sin(a), Math.cos(a)]; let long, side; if (make) { long = green ? 0 : this.rng.n() * .045; side = green ? 0 : this.rng.n() * .035; } else { const sg = err ? Math.sign(err) : this.rng.next() < .5 ? -1 : 1; long = (this.rng.next() < .75 ? sg : -sg) * lerp(.17, .33, this.rng.next()); side = this.rng.n() * .16; if (Math.abs(long) < .2 && Math.abs(side) < .08) long *= 1.35; }
    const tx = fw[0] * long + lat[0] * side, tz = fw[1] * long + lat[1] * side, D = hyp(tx - b.x, tz - b.z), apex = Math.max(b.y + .35, RIM_Y + lerp(.75, 1.75, clamp(D / 8))), vy = Math.sqrt(2 * G * (apex - b.y)), T = vy / G + Math.sqrt(2 * (apex - RIM_Y) / G); Object.assign(b, { st: 'shot', vx: (tx - b.x) / T, vy, vz: (tz - b.z) / T, last: p.i, shot: { by: p.i, pts, make, green, hit: 0 }, spin: -9 }); b.dead = false;
  }
  block(d, p) { const b = this.ball, a = Math.atan2(p.x - d.x, p.z - d.z) + this.rng.n() * .9; d.stat.blk++; Object.assign(b, { st: 'loose', shot: null, last: d.i, vx: Math.sin(a) * 4.6, vz: Math.cos(a) * 4.6, vy: 1.4 + this.rng.next() * 2, spin: 6 }); this.cleared = false; this.emit('block', { i: d.i, on: p.i, x: b.x, y: b.y, z: b.z }); }
  startFinish(p, dist, s) {
    const d = this.other(p), lane = hyp(d.x - p.x * .5, d.z - p.z * .5), jump = p.leap + .1, need = RIM_Y + .13 - p.reach, driving = s > 2.1, dr = driving ? p.r('drivingDunk') : p.r('standingDunk'), can = need < jump && dr > (driving ? .28 : .42) && dist < (driving ? 4.4 : 1.9), contact = lane < 1.1 && d.st !== 'fall' && d.st !== 'stumble', dunk = can && (p.in.sprint || dist < 2.2) && (!contact || this.rng.next() < dr * .55 + .1 + .25 * p.bd('posterizer') + .1 * p.pk.dunk);
    const T = dunk ? .62 : .56, ang = Math.atan2(p.x, p.z), side = p.x >= 0 ? 1 : -1; let ex, ez; if (dunk) { ex = Math.sin(ang) * .52; ez = Math.cos(ang) * .52; if (ez < .18) { ez = .18; ex = side * .5; } } else { ex = side * lerp(.35, .62, clamp(Math.abs(p.x) / 2)); ez = Math.max(.42, p.z * .16); }
    const run = clamp((dist - .6) / Math.max(3.2, s) - T * .55, 0, .55); // steps before takeoff
    p.move = null; this.ball.st = 'held'; const D = run + T + (dunk ? .72 : .42); this.set(p, 'finish', D); p.shot = { kind: dunk ? 'dunk' : 'layup', run, T, x0: p.x, z0: p.z, ex, ez, need: Math.max(.35, need), hit: run + T, held: true, rel: run + T * .92, dist, rate: dunk ? dr : p.r('drivingLayup'), contact, side, done: false, up: dunk ? need : Math.min(jump * .8, .72), win: .045 * lerp(.6, 1.2, p.r('drivingLayup')) * (1 + .2 * p.bd('layup_mixmaster') + .12 * p.pk.lay), v: s }; this.emit('finish', { i: p.i, kind: p.shot.kind, run, T });
  }
  updateFinish(p, dt) {
    const s = p.shot, u = clamp(p.t / s.hit), e = u * (1.35 - .35 * u); const nx = lerp(s.x0, s.ex, e), nz = lerp(s.z0, s.ez, e); if (p.t < s.hit) { p.vx = (nx - p.x) / dt; p.vz = (nz - p.z) / dt; const v = hyp(p.vx, p.vz); if (v > 9) { p.vx *= 9 / v; p.vz *= 9 / v; } } else this.brake(p, dt, s.kind === 'dunk' ? 14 : 4);
    p.yaw = wrapA(p.yaw + clamp(wrapA(Math.atan2(-p.x * 1.0 + (s.kind === 'layup' ? -s.side * .1 : 0), -p.z) - p.yaw), -8 * dt, 8 * dt)); const a = p.t - s.run; s.air = a; const hang = s.kind === 'dunk' ? .22 : 0; if (a > 0) { if (a < s.T) p.y = s.up * Math.sin(Math.PI / 2 * a / s.T); else if (a < s.T + hang) p.y = s.up; else { const f = a - s.T - hang; p.y = Math.max(0, s.up - .5 * G * f * f); } }
    p.contest = this.coverage(p, true); const d = this.other(p);
    if (!s.done && s.held && !p.in.shoot && p.t > .12) { s.held = false; s.err = (p.relT ?? p.t) - s.rel; p.relT = null; }
    if (!s.done && p.t >= s.hit) { s.done = true; p.lastKind = s.kind; const err = s.held ? .09 : (s.err ?? .1), dd = hyp(d.x - p.x, d.z - p.z), hgt = p.reach + p.y; p.stat.fga++; const bl = d.st === 'jump' && dd < 1.3 && d.y > .12 ? clamp((s.kind === 'dunk' ? -.08 : .02) + .5 * (d.r('block') * .7 + d.r('interiorDefense') * .3) - s.rate * .28 + .08 * d.bd('paint_patroller') + (d.reach + d.y - hgt) * .5) : 0, b = this.ball; b.x = p.x + Math.sin(p.yaw) * .28; b.z = p.z + Math.cos(p.yaw) * .28; b.y = hgt;
      if (this.rng.next() < bl) { this.emit('release', { i: p.i, green: false, blocked: true, kind: s.kind, contest: p.contest, timing: 'BLOCKED' }); this.block(d, p); } else if (s.kind === 'dunk') { Object.assign(b, { st: 'shot', x: 0, y: RIM_Y + .05, z: 0, vx: 0, vy: -5.2, vz: 0, last: p.i, shot: { by: p.i, pts: 1, make: true, dunk: true, hit: 0 }, dead: false }); p.stat.dunk++; this.emit('dunk', { i: p.i, on: s.contact ? d.i : null }); }
      else { const green = Math.abs(err) < s.win, pr = green ? .97 : clamp(lerp(.38, .72, s.rate) * Math.exp(-Math.pow(err / .26, 2)) * (1 - p.contest * .75)), make = this.rng.next() < pr * (green ? 1 - p.contest * .5 : 1); if (green) p.stat.grn++; this.emit('release', { i: p.i, green: green && make, kind: 'layup', err, contest: p.contest, timing: green ? 'EXCELLENT' : err < 0 ? 'EARLY' : 'LATE' }); b.y = Math.max(b.y, RIM_Y + .1); const a_ = b, tx = make ? this.rng.n() * .03 : (this.rng.next() < .5 ? -1 : 1) * .24, tz = make ? 0 : this.rng.n() * .22, ap = a_.y + .42, vy = Math.sqrt(2 * G * (ap - a_.y)), T = vy / G + Math.sqrt(2 * (ap - RIM_Y) / G); Object.assign(b, { st: 'shot', vx: (tx - b.x) / T, vy, vz: (tz - b.z) / T, last: p.i, shot: { by: p.i, pts: 1, make, green, hit: 0 }, spin: 4, dead: false }); } }
    if (p.t >= p.dur && p.y <= 0) { p.y = 0; this.set(p, 'land', .16); p.shot = null; }
  }
  air(p, dt, gather) { this.brake(p, dt, 2); if (p.t >= gather && !p.up) { p.up = true; p.vy = Math.sqrt(2 * G * p.leap * .92); } if (p.up) { p.y += p.vy * dt; p.vy -= G * dt; if (p.y <= 0) { p.y = 0; p.up = false; p.cd = .22 * (1 - .6 * p.bd('pogo_stick')); this.set(p, 'land', .2); } } }
  trySteal(p) { const o = this.other(p), dist = hyp(o.x - p.x, o.z - p.z); if (!this.hasBall(o) || dist > 1.55 || o.st === 'finish') return; const bs = o.hand === 'R' ? -1 : 1, bx = o.x + Math.cos(o.yaw) * bs * .4 + Math.sin(o.yaw) * .3, bz = o.z - Math.sin(o.yaw) * bs * .4 + Math.cos(o.yaw) * .3, bd = hyp(bx - p.x, bz - p.z), face = Math.cos(wrapA(Math.atan2(bx - p.x, bz - p.z) - p.yaw)); if (bd > 1.25 || face < .2) return; let c = .07 + .34 * p.r('steal') + .10 * p.bd('glove') - .10 * o.bd('unpluckable') - .20 * o.r('ballHandle') + (o.st === 'dmove' ? .16 : 0) + (o.in.sprint ? .06 : 0) + clamp(.9 - bd) * .25; if (o.st === 'shot') c *= .3; if (this.rng.next() < clamp(c, .02, .55)) { const b = this.ball, a = p.yaw + Math.PI + this.rng.n() * .7; p.stat.stl++; if (o.st !== 'fall') this.set(o, 'stumble', .3); o.shot = null; o.move = null; o.y = 0; Object.assign(b, { st: 'loose', x: bx, y: .7, z: bz, vx: Math.sin(a) * 2.4, vz: Math.cos(a) * 2.4, vy: 1.3, last: p.i, shot: null }); this.cleared = false; this.emit('steal', { i: p.i, on: o.i }); } }
  // ---------------------------------------------------------------- ball
  moveBall(dt) {
    const b = this.ball; if (b.st === 'dribble' || b.st === 'held') { const p = this.off; b.x = p.x; b.z = p.z; b.y = 1; return; }
    for (let k = 0; k < 3; k++) { const h = dt / 3, py = b.y; b.vy -= G * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; if (py >= RIM_Y && b.y < RIM_Y && hyp(b.x, b.z) < RIM_R - .02 && b.shot && !b.shot.scored) this.score(b.shot); if (!(b.shot?.dunk && b.y > 2.4)) this.hoop(b); if (b.y < BALL_R && b.vy < 0) { b.y = BALL_R; const v = -b.vy; if (v > .8) this.emit('bounce', { v, x: b.x, z: b.z }); b.vy = v > .5 ? v * .74 : 0; b.vx *= .9; b.vz *= .9; if (b.st === 'shot') b.st = 'loose'; } }
    // netting slows a made shot down
    if (b.shot?.scored && b.y < RIM_Y && b.y > RIM_Y - .45) { b.vx *= .86; b.vz *= .86; if (b.vy < -3.4) b.vy *= .93; }
    if (this.phase === 'scored') { if (b.y < BALL_R * 1.1) { b.vx *= .985; b.vz *= .985; } b.x = clamp(b.x, -9, 9); b.z = clamp(b.z, -2.6, 13); return; }
    if (Math.abs(b.x) > HALF_W + .15 || b.z < BASE_Z - .15 || b.z > MID_Z + .3) { this.next = 1 - b.last; this.emit('out', { to: this.next }); this.phase = 'scored'; this.phaseT = 1.1; return; }
    // rebounds and loose balls
    let best = null, bs = 1e9; for (const p of this.p) { if (['fall', 'stumble', 'shot', 'finish'].includes(p.st) && !(p.st === 'shot' && p.shot?.done && p.y <= 0)) continue; const d = hyp(b.x - p.x, b.z - p.z), up = p.reach + p.y + .05; const r = b.y > 1.9 ? .62 : .72; if (d < r && b.y < up && (b.st === 'loose' || (b.vy < 0 && b.shot?.hit) || (b.st === 'shot' && b.shot?.hit && p.st === 'jump'))) { const off = b.last === p.i && !b.wasBlock, w = d - p.y * .25 - (off ? p.r('offensiveRebound') : p.r('defensiveRebound')) * .3 - .1 * Math.max(p.bd('rebound_chaser'), p.bd('boxout_beast')); if (w < bs) { bs = w; best = p; } } } if (best) this.grab(best);
  }
  grab(p) { const b = this.ball, was = this.poss, hit = b.shot?.hit; if (was !== p.i) p.stat.stop++; if (hit && !b.shot.scored) p.stat.reb++; this.poss = p.i; b.st = 'dribble'; b.shot = null; if (was !== p.i || hit || b.st === 'loose') { this.cleared = isThree(p.x, p.z); this.clock = this.clockMax; } if (was === p.i && !hit) this.cleared = true; if (p.st !== 'jump') this.set(p, 'move'); p.hand = 'R'; p.cd = .15; this.emit('grab', { i: p.i, reb: !!hit, change: was !== p.i }); if (!this.cleared) this.emit('clearit', { i: p.i }); }
  hoop(b) {
    if (b.y > 2.88 && b.y < 4.1 && Math.abs(b.x) < .915 + BALL_R * .7) { const d = b.z - BOARD_Z; if (Math.abs(d) < BALL_R && b.vz * Math.sign(d || 1) < 0) { b.z = BOARD_Z + BALL_R * Math.sign(d || 1); b.vz = -b.vz * .62; if (b.shot) b.shot.hit++; this.emit('board', { v: Math.abs(b.vz) }); } }
    const h = hyp(b.x, b.z); if (Math.abs(b.y - RIM_Y) > BALL_R + .02 || h < .001) return; const rx = b.x / h * RIM_R, rz = b.z / h * RIM_R, dx = b.x - rx, dy = b.y - RIM_Y, dz = b.z - rz, d = hyp(dx, dy, dz), R = BALL_R + .009; if (d >= R || d < 1e-4) return; const nx = dx / d, ny = dy / d, nz = dz / d, vn = b.vx * nx + b.vy * ny + b.vz * nz; b.x = rx + nx * R; b.y = RIM_Y + ny * R; b.z = rz + nz * R; if (vn >= 0) return; const e = 1.52; b.vx -= e * vn * nx; b.vy -= e * vn * ny; b.vz -= e * vn * nz; if (b.shot) { b.shot.hit++; if (b.shot.make && b.shot.hit > 1) { b.vx *= .5; b.vz *= .5; b.vx -= b.x * 1.6; b.vz -= b.z * 1.6; } } this.emit('rim', { v: -vn });
  }
  score(s) { s.scored = true; const p = this.p[s.by]; p.score += s.pts; p.stat.fgm++; if (s.pts === 2) p.stat.tpm++; if (p.lastKind === 'layup') p.stat.lay++; if (p.contest > .28 && !s.dunk) p.stat.con++; this.next = this.makeTake ? s.by : 1 - s.by; this.phase = 'scored'; const win = p.score >= this.target; this.phaseT = win ? 2.6 : s.dunk ? 2.5 : 2.0; this.emit('score', { i: s.by, pts: s.pts, green: s.green, dunk: !!s.dunk, swish: !s.hit, win }); }
  // ---------------------------------------------------------------- online
  snapshot() { const f = v => Math.round(v * 1000) / 1000, b = this.ball; return { t: f(this.time), ph: this.phase, po: this.poss, ck: f(this.clock), cl: this.cleared, ov: this.over, b: [b.st, f(b.x), f(b.y), f(b.z), f(b.vx), f(b.vy), f(b.vz), b.shot ? 1 : 0, b.shot?.scored ? 1 : 0], p: this.p.map(p => [f(p.x), f(p.z), f(p.vx), f(p.vz), f(p.yaw), f(p.y), p.st, f(p.t), f(p.dur), p.hand, p.move, p.dir, f(p.stam), p.score, p.guard ? 1 : 0, f(p.contest), p.shot, p.sdir || 0, p.in.guard ? 1 : 0, f(p.mYaw || 0), p.moveFrom || 'R', p.stat, f(p.in.mx), f(p.in.mz)]) }; }
  apply(s) { this.time = s.t; this.phase = s.ph; this.poss = s.po; this.clock = s.ck; this.cleared = s.cl; this.over = s.ov; const b = this.ball, q = s.b; [b.st, b.x, b.y, b.z, b.vx, b.vy, b.vz] = q; b.shot = q[7] ? (b.shot || { hit: 0 }) : null; if (b.shot) b.shot.scored = !!q[8]; s.p.forEach((a, i) => { const p = this.p[i]; [p.x, p.z, p.vx, p.vz, p.yaw, p.y, p.st, p.t, p.dur, p.hand, p.move, p.dir, p.stam, p.score] = a; p.guard = !!a[14]; p.contest = a[15]; p.shot = a[16]; p.sdir = a[17]; p.in.guard = !!a[18]; p.mYaw = a[19]; p.moveFrom = a[20]; p.stat = a[21]; p.in.mx = a[22]; p.in.mz = a[23]; }); }
  /** glide between snapshots on the guest */
  coast(dt) { for (const p of this.p) { p.x += p.vx * dt; p.z += p.vz * dt; p.t += dt; } const b = this.ball; if (b.st === 'shot' || b.st === 'loose') { b.vy -= G * dt; b.x += b.vx * dt; b.y = Math.max(BALL_R, b.y + b.vy * dt); b.z += b.vz * dt; } }
}
