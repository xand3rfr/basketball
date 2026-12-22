// Runs one 1v1: tip-off cameras, fixed-step play, HUD, replays, sound, and the online host/guest loop.
import * as THREE from 'three';
import { Sim, DT, MOVES } from './sim.js';
import { Brain } from './ai.js';
const $ = id => document.getElementById(id), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const cover = c => c < .10 ? 'WIDE OPEN' : c < .28 ? 'OPEN' : c < .50 ? 'CONTESTED' : c < .72 ? 'HEAVILY CONTESTED' : 'SMOTHERED';
import { kits } from './league.js';

export class Match {
  constructor({ view, input, sfx, builds, names, me = 0, level = 'Pro', target = 11, makeTake = false, seed, prefs, teams = null, intro = '', net = null, host = true, onEnd, onPause }) {
    Object.assign(this, { teams, introText: intro, view, input, sfx, builds, names, me, prefs, net, host, onEnd, onPause }); this.sim = new Sim(builds, { target, makeTake, seed }); this.brain = net ? null : new Brain(this.sim, 1 - me, level); this.mode = 'intro'; this.t = 0; this.acc = 0; this.slow = 0; this.paused = false; this.rec = []; this.queue = null; this.rq = { move: null, steal: false, jump: false }; this.rin = null; this.rtt = .08; this.out = []; this.sendT = 0; this.last = 0; this.fb = 0; this.bannerT = 0; this.streak = [0, 0]; this.missT = 0;
    view.camMode = prefs.camera; this.kits = kits(builds, teams); view.setPlayers(this.sim, this.kits, me);
    const sbC = [this.kits[me], this.kits[1 - me]], ink = c => { const n = parseInt(c.slice(1), 16); return (.3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255)) / 255 > .6 ? '#131318' : '#fff'; }; sbC.forEach((k, i) => { const c = parseInt(k.main.slice(1), 16) > 0xd0d0d0 ? k.trim : k.main; $('scorebug').style.setProperty('--t' + i, c); $('scorebug').style.setProperty('--i' + i, ink(c)); }); view.onBounce = (x, z, v) => { if (this.mode !== 'end') this.sfx.dribble(clamp(v * (this.mode === 'intro' ? .5 : .8), .2, 1)); };
    $('sbN0').textContent = names[me]; $('sbN1').textContent = names[1 - me]; $('sbTo').textContent = `TO ${target}`; $('meName').textContent = names[me]; this.hud(true); $('hud').classList.add('intro'); $('meter').className = ''; $('fb').className = ''; $('banner').className = ''; view.arena.score(0, 0, names[0], names[1]); view.arena.cheer = .5; if (prefs.sound) sfx.startAmbience(.17); sfx.cheer();
    input.clear(); input.on = true; this.loop = t => this.frame(t); view.r.setAnimationLoop(this.loop);
    if (net) this.ping = setInterval(() => net.send({ t: 'ping', at: performance.now() }), 2000);
  }
  dispose() { this.dead = true; clearInterval(this.ping); this.view.r.setAnimationLoop(null); this.view.onBounce = null; this.input.on = false; this.input.clear(); this.sfx.stopAmbience(); $('lower').className = ''; $('replay').className = ''; }
  setPaused(p) { if (this.net) { this.menu = p; this.input.clear(); return; } this.paused = p; this.input.clear(); this.last = 0; }
  frame(now) {
    if (this.dead) return; const raw = this.last ? (now - this.last) / 1000 : DT; this.last = now; const dt = Math.min(raw, .05); this.view.adapt(raw * 1000); const taps = this.input.taps(); if (taps.includes(9)) this.onPause?.(); if (this.paused) return; this.advance(dt, taps);
  }
  advance(dt, taps = []) {
    const { view, sim } = this; this.t += dt; if (this.mode === 'intro') return this.intro(dt, taps); if (this.mode === 'replay') return this.replay(dt, taps); if (this.mode === 'end') return this.ending(dt);
    let k = 1; if (this.slow > 0) { this.slow -= dt; k = lerp(.32, 1, clamp(1 - this.slow / .25)); } const p = sim.p[this.me], I = this.menu ? { mx: 0, mz: 0 } : this.input.read(p, sim.hasBall(p), dt, taps);
    if (this.net && !this.host) this.guest(dt, I); else { this.give(p, I); this.acc += dt * k; while (this.acc >= DT) { this.acc -= DT; if (this.brain) this.brain.think(DT); else this.remote(); sim.step(DT); this.record(); if (sim.ev.length) { for (const e of sim.ev) { this.event(e); if (this.net) this.out.push(e); } sim.ev.length = 0; } } if (this.net) { this.sendT += dt; if (this.sendT > 1 / 30) { this.sendT = 0; this.net.send({ t: 'st', s: { ...sim.snapshot(), ev: this.out } }); this.out = []; } } }
    view.render(dt * k); this.hud(); this.flow(dt);
  }
  give(p, I) { const q = p.in; q.mx = I.mx; q.mz = I.mz; q.sprint = !!I.sprint; q.shoot = !!I.shoot; q.guard = !!I.guard; if (I.move) q.move = I.move; if (I.steal) q.steal = true; if (I.jump) q.jump = true; }
  // ---------------------------------------------------------------- online
  onInput(i) { if (!i || typeof i !== 'object') return; const n = v => clamp(+v || 0, -1, 1); this.rin = { mx: n(i.mx), mz: n(i.mz), sprint: !!i.sprint, shoot: !!i.shoot, guard: !!i.guard }; const p = this.sim.p[1 - this.me]; if (typeof i.relT === 'number' && p.shot?.held) p.relT = clamp(i.relT, p.t - .5, p.t + .1); if (MOVES[i.move]) this.rq.move = i.move; if (i.steal) this.rq.steal = true; if (i.jump) this.rq.jump = true; }
  remote() { const p = this.sim.p[1 - this.me]; p.lag = Math.min(.3, this.rtt + .05); if (this.rin) this.give(p, { ...this.rin, ...this.rq }); this.rq = { move: null, steal: false, jump: false }; }
  pong(at) { this.rtt = lerp(this.rtt, (performance.now() - at) / 1000, .4); }
  aiTakeover() { this.net = null; clearInterval(this.ping); this.brain = new Brain(this.sim, 1 - this.me, 'Pro'); this.sim.p[1 - this.me].lag = 0; }
  onState(s) { if (this.mode === 'intro') { this.mode = 'play'; $('hud').classList.remove('intro'); $('lower').className = ''; this.view.snap = true; } this.sim.apply(s); for (const e of s.ev || []) this.event(e); }
  guest(dt, I) { const p = this.sim.p[this.me]; this.sim.coast(dt); this.sendT += dt; const edge = I.move || I.steal || I.jump || !!I.shoot !== !!this.ps; if (edge || this.sendT > .033) { this.sendT = 0; this.net.send({ t: 'in', i: { mx: +I.mx.toFixed(2), mz: +I.mz.toFixed(2), sprint: !!I.sprint, shoot: !!I.shoot, guard: !!I.guard, move: I.move || undefined, steal: I.steal || undefined, jump: I.jump || undefined, relT: this.ps && !I.shoot && p.shot ? +p.t.toFixed(3) : undefined } }); } this.ps = I.shoot; }
  // ---------------------------------------------------------------- presentation
  intro(dt, taps) {
    const { view, sim } = this, t = this.t, any = taps.length || this.input.keys.size || this.input.t.shoot; const who = t < 1.9 ? null : t < 4.1 ? this.me : 1 - this.me, L = $('lower'); if (who === null) L.className = ''; else if (L.dataset.w !== String(who) || !L.className) { L.dataset.w = who; const b = this.builds[who]; L.style.setProperty('--red', parseInt(this.kits[who].main.slice(1), 16) > 0xd0d0d0 ? this.kits[who].trim : this.kits[who].main); $('loN').textContent = this.names[who]; $('loM').textContent = `${b.position}  /  ${Math.floor(b.body.height / 12)}'${b.body.height % 12}"  /  ${b.body.weight} LBS${this.teams?.[who] ? '  /  ' + this.teams[who].name.toUpperCase() : ''}`; $('loNum').textContent = b.identity.number; L.className = 'on'; }
    if (t > 6.2 || (any && t > .5)) { if (!this.net || this.host) { this.mode = 'play'; $('hud').classList.remove('intro'); L.className = ''; view.snap = true; this.sfx.whistle(); } else if (t > 6.2) this.t = 6.2; }
    view.render(dt, { cut: c => { if (who === null) { const u = t / 1.9; c.fov = 44; c.position.set(lerp(-9, -5, u), lerp(7.5, 5.2, u), lerp(17, 14.5, u)); c.lookAt(0, 1.9, 2); } else { const p = sim.p[who], u = (t - (who === this.me ? 1.9 : 4.1)) / 2.2, a = p.yaw + (who === this.me ? 1 : -1) * lerp(.75, .5, u), h = p.H; c.fov = 27; c.position.set(p.x + Math.sin(a) * 3.0, h * .66, p.z + Math.cos(a) * 3.0); const s = who === this.me ? .42 : -.42; c.lookAt(p.x + Math.cos(a) * s, h * .80, p.z - Math.sin(a) * s); } } });
  }
  record() { const s = this.sim.snapshot(); for (const a of s.p) if (a[16]) a[16] = { ...a[16] }; this.rec.push(s); if (this.rec.length > 300) this.rec.shift(); }
  flow(dt) { // cut to a replay in the dead time after a big play
    if (this.queue) { this.queue.d -= dt; if (this.queue.d <= 0 && this.sim.phase === 'scored') { const q = this.queue; this.queue = null; const at = this.rec.findIndex(s => s.t >= q.at - q.pre), end = this.rec.findIndex(s => s.t >= q.at + q.post); if (at >= 0) { this.mode = 'replay'; this.rp = { i: at, end: end < 0 ? this.rec.length - 1 : end, ...q, frames: this.rec }; this.shadow = new Sim(this.builds, { seed: 1 }); this.shadow.apply(this.rec[at]); this.view.reset(this.shadow); $('replay').className = 'on'; $('hud').classList.add('intro'); } } }
    if (this.sim.over && this.mode === 'play') { this.mode = 'end'; this.t = 0; const w = this.sim.p[0].score > this.sim.p[1].score ? 0 : 1; this.winner = w; this.sfx.whistle(); this.sfx.cheer(); $('hud').classList.add('intro'); this.view.arena.react(1); }
  }
  replay(dt, taps) {
    const r = this.rp, f = r.frames, n = Math.min(r.end, Math.floor(r.i)), rate = Math.abs(f[n].t - r.at) < .35 ? .35 : .7; r.i += dt * rate / DT; const skip = taps.includes(0) || this.input.keys.has('Space') || this.input.keys.has('Enter') || this.input.keys.has('KeyE'); if (r.i >= r.end || skip) { $('replay').className = ''; $('hud').classList.remove('intro'); this.mode = 'play'; this.view.reset(this.sim); this.input.clear(); return; }
    this.shadow.apply(f[n]); this.shadow.coast((r.i - n) * DT); const v = this.view, u = (r.i - n) / 60; void u; v.render(dt * rate, { cut: c => { const p = this.shadow.p[r.who], q = v.vs[r.who], k = clamp((f[n].t - r.at + r.pre) / (r.pre + r.post)); if (r.kind === 'dunk') { const sd = r.sx; c.fov = 37; c.position.set(sd * lerp(4.6, 3.5, k), lerp(1.1, 2.2, k), lerp(4.2, 2.6, k)); c.lookAt(lerp(q.x ?? p.x, 0, .5), 1.9 + p.y * .5, lerp(q.z ?? p.z, 0, .5)); } else { const o = this.shadow.p[1 - r.who], mx = (p.x + o.x) / 2, mz = (p.z + o.z) / 2, a = r.sx * lerp(1.1, .75, k); c.fov = 34; c.position.set(clamp(mx + Math.sin(a) * 5, -9.6, 9.6), 1.15, mz + Math.cos(a) * 5); c.lookAt(mx, 1.05, mz); } } });
  }
  ending(dt) { const p = this.sim.p[this.winner], t = this.t, v = this.view; p.in.mx = p.in.mz = 0; for (const q of this.sim.p) { q.vx *= .9; q.vz *= .9; } v.arena.cheer = Math.max(v.arena.cheer, .8); v.render(dt, { cut: c => { const a = p.yaw + .7 - t * .13; c.fov = 30; c.position.set(p.x + Math.sin(a) * 3.3, p.H * .62, p.z + Math.cos(a) * 3.3); c.lookAt(p.x + Math.cos(a) * -.62, p.H * .72, p.z + Math.sin(a) * .62); } }); if (t > 1.6 && !this.done) { this.done = true; this.onEnd?.(this); } }
  banner(t, sub = '', cls = '') { const b = $('banner'); b.innerHTML = ''; const m = document.createElement('b'), s = document.createElement('span'); m.textContent = t; s.textContent = sub; b.append(m, s); b.className = ''; void b.offsetWidth; b.className = 'on ' + cls; clearTimeout(this.bt); this.bt = setTimeout(() => (b.className = ''), 1700); }
  event(e) {
    const { sfx, view, sim } = this, mine = e.i === this.me, A = view.arena, nm = this.names, off = !this.net, big = this.prefs.replays && off; switch (e.type) {
      case 'live': this.streakQuiet = 0; break;
      case 'dmove': sfx.squeak(); break; case 'reach': sfx.noise(.08, .05, 1800); break;
      case 'stumble': sfx.squeak(); A.react(.35); if (off) this.slow = Math.max(this.slow, .25); break;
      case 'ankles': sfx.ooh(); A.react(1); view.shake(.3); this.banner('ANKLE BREAKER', nm[e.i], 'hot'); if (off) this.slow = .7; this.ank = { at: sim.time, who: e.i }; if (mine) this.input.rumble(300); break;
      case 'bump': sfx.tone(70, .12, 'sine', .3, -25); view.shake(.22); if (e.i === this.me || e.by === this.me) this.input.rumble(110, .5, .3); break;
      case 'jump': sfx.squeak(); break; case 'pumpfake': sfx.squeak(); break;
      case 'release': if (mine) this.feedback(e); if (e.green && mine) { sfx.green(); this.input.rumble(70, .1, .5); } break;
      case 'block': sfx.block(); sfx.ooh(); A.react(.9); view.shake(.5); this.banner('BLOCKED', nm[e.i]); this.input.rumble(180); if (off) this.slow = .45; this.missT = 0; break;
      case 'steal': sfx.steal(); A.react(.45); this.banner('STEAL', nm[e.i]); break;
      case 'dunk': sfx.dunk(); sfx.cheer(); A.react(1); A.hit(2.6); view.shake(1); this.input.rumble(320, 1, .7); this.banner(e.on != null ? 'POSTERIZED' : 'SLAM DUNK', nm[e.i], 'hot'); if (off) this.slow = .5; if (big) this.queue = { kind: 'dunk', at: sim.time, pre: 1.35, post: .55, who: e.i, sx: sim.p[e.i].x > 0 ? -1 : 1, d: .95 }; break;
      case 'bounce': sfx.dribble(clamp(e.v / 6, .1, 1)); break; case 'board': sfx.backboard(); A.hit(.3); break; case 'rim': sfx.rim(); A.hit(clamp(e.v / 6, .1, .8)); break;
      case 'score': { this.streak[e.i]++; this.streak[1 - e.i] = 0; if (e.swish && !e.dunk) sfx.swish(); if (!e.dunk) { sfx.cheer(); A.react(e.pts === 2 ? .8 : .55); } A.score(sim.p[0].score, sim.p[1].score, nm[0], nm[1]); const el = $(mine ? 'sb0' : 'sb1'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); if (e.win) { this.banner('BALL GAME', nm[e.i], 'hot'); if (off) this.slow = 1; } else if (!e.dunk && e.pts === 2) this.banner('FROM DEEP', nm[e.i]); else if (!e.dunk && this.streak[e.i] === 4) this.banner('ON FIRE', `${nm[e.i]} · 4 straight`, 'hot'); if (big && !this.queue && this.ank && sim.time - this.ank.at < 4 && this.ank.who === e.i) { this.queue = { kind: 'ank', at: this.ank.at, pre: 1, post: .9, who: e.i, sx: 1, d: .8 }; } this.ank = null; break; }
      case 'violation': sfx.whistle(); this.banner('SHOT CLOCK', 'Turnover'); break; case 'out': sfx.whistle(); this.banner('OUT OF BOUNDS', `${nm[e.to]} ball`); break;
      case 'notclear': if (mine) this.banner('TAKE IT BACK', 'Clear the ball past the arc'); break; case 'check': this.ank = null; $('fb').className = ''; break;
    }
  }
  feedback(e) { const f = $('fb'), m = $('meter'); this.fbT = this.view.time + 1.3; m.classList.add(e.green ? 'green' : 'miss', 'rel'); f.replaceChildren(...[[e.timing, 'b'], [e.blocked ? '' : cover(e.contest), 'span']].map(([t, k]) => { const x = document.createElement(k); x.textContent = t; return x; })); f.className = 'on' + (e.green ? ' green' : ''); }
  hud(force) {
    const { sim, view, me } = this, p = sim.p[me], o = sim.p[1 - me], set = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; }; set('sb0', p.score); set('sb1', o.score); const ck = Math.max(0, Math.ceil(sim.clock)); set('sbClock', ck); $('sbClock').classList.toggle('low', ck <= 5 && sim.phase === 'live'); $('scorebug').dataset.poss = sim.poss === me ? 0 : 1; $('stam').style.transform = `scaleX(${p.stam.toFixed(3)})`; $('stam').classList.toggle('low', p.stam < .3); const clr = sim.phase === 'live' && sim.hasBall(p) && !sim.cleared; $('clear').className = clr ? 'on' : ''; $('hud').classList.toggle('def', sim.poss !== me); if (force) return;
    const s = p.shot, m = $('meter'), show = s && s.kind !== 'dunk' && (p.st === 'shot' || p.st === 'finish') && (s.held || m.classList.contains('rel')); if (show && this.prefs.meter) { const top = s.rel + .16, y = clamp(p.t / top), w = s.win / top; if (!m.classList.contains('rel') || this.ms !== s.rel + s.dist) { if (this.ms !== s.rel + s.dist) m.className = ''; this.ms = s.rel + s.dist; $('mFill').style.height = `${y * 100}%`; $('mWin').style.bottom = `${(s.rel / top - w) * 100}%`; $('mWin').style.height = `${w * 200}%`; } m.classList.add('on'); } else if (!(this.fbT > view.time)) m.className = '';
    const h = view.headPos(me), a = view.project(h), b = view.project(h.clone().setY(h.y - .75)), sc = clamp((b[1] - a[1]) / 78, .7, 1.9); if (m.classList.contains('on')) m.style.transform = `translate(${a[0] + 44 * sc}px,${a[1] - 34 * sc}px) scale(${sc})`; const f = $('fb'); if (f.className) { f.style.transform = `translate(${a[0]}px,${a[1] - 62 * sc}px) translate(-50%,-100%)`; if (this.fbT < view.time) f.className = ''; }
  }
}
export { THREE };
