// The MyPLAYER builder's live preview: same players, arena and moves as the game.
import * as B from '../build.js';
import { GameView, preload } from './view.js';
import { Sim } from './sim.js';
import { Demo, CLIPS } from './demo.js';
import { kits } from './league.js';
import { presetBuilds } from './presets.js';
import { HEX } from './jersey.js';
export { CLIPS };
const VIEWS = { full: [.52, 5.1, 30], upper: [.77, 2.5, 30], face: [.925, 1.12, 30], arms: [.70, 2.7, 30], legs: [.27, 3.0, 30], shoes: [.07, 1.7, 30] };
export class PlayerStage {
  static async create(box, quality) { await preload(); return new PlayerStage(box, quality); }
  constructor(box, quality) {
    this.view = 'full'; this.yaw = .35; this.zoom = 1; this.box = box; this.cur = [...VIEWS.full]; this.v = new GameView(box, null, { quality }); this.v.hideRing = true; this.v.arena.cheer = .3; this.last = 0; this.pad = { l: 0, b: 0, t: 0 }; const c = this.v.r.domElement, pts = new Map(); let pinch = 0; c.style.touchAction = 'none';
    c.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); pinch = 0; }); const up = e => { pts.delete(e.pointerId); pinch = 0; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointermove', e => { const q = pts.get(e.pointerId); if (!q) return; if (pts.size === 1) this.yaw -= (e.clientX - q[0]) * .009; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoomBy(pinch / d); pinch = d; } });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomBy(Math.exp(e.deltaY * .001)); }, { passive: false }); this.loop = t => this.frame(t);
  }
  zoomBy(k) { this.zoom = Math.max(.6, Math.min(1.5, this.zoom * k)); }
  setBuild(b) {
    const key = JSON.stringify([b.body, b.look, b.identity.first, b.identity.last, b.identity.number]), build = B.clone(b); if (key === this.key) { const f = new Sim([build, build], { seed: 1 }).p[0]; Object.assign(this.sim.p[0], { build, r: f.r, bd: f.bd, pk: f.pk, leap: f.leap }); return; } this.key = key; const sim = this.sim = new Sim([build, presetBuilds()[0]], { seed: 5 }), k = kits(sim.p.map(p => p.build)); k[0] = { ...k[0], ...HEX(b.look.jersey) }; this.v.setPlayers(sim, k, 0); this.v.h[1].root.visible = false; this.demo = new Demo(sim); this.idle(); if (!this.paused) this.v.r.setAnimationLoop(this.loop);
  }
  idle() { const [a, b] = this.sim.p; this.sim.check(1); Object.assign(a, { x: 0, z: 8.6, yaw: 0, vx: 0, vz: 0 }); Object.assign(b, { x: -6.6, z: 12.6 }); this.v.reset(); this.v.posed = true; this.act = false; }
  play(kind) { if (!this.sim || !CLIPS[kind]) return; this.v.posed = false; this.demo.start(kind); this.v.reset(); this.act = true; this.track = null; }
  setView(v) { this.view = v; this.zoom = 1; this.yaw = { full: .35, arms: .8, shoes: 1.0, legs: .5 }[v] ?? .3; } setAutoRotate(on) { this.auto = on; }
  pause() { this.paused = true; this.v.cam.clearViewOffset(); this.v.r.setAnimationLoop(null); } resume() { this.paused = false; this.last = 0; if (this.sim) this.v.r.setAnimationLoop(this.loop); }
  frame(t) {
    const el = Math.min(.4, (t - this.last) / 1000 || .016), dt = Math.min(.05, el); this.v.adapt(t - this.last); this.last = t; if (this.auto) this.yaw += dt * .6; const p = this.sim.p[0]; if (this.act) { this.demo.step(dt); if (this.demo.done) { this.idle(); this.onClipEnd?.(); } }
    this.v.ball.visible = this.act; const K = 1 - Math.exp(-el * 7), T = VIEWS[this.view]; this.cur = this.cur.map((x, i) => x + (T[i] - x) * K);
    this.v.render(dt, { cut: c => { const w = this.box.clientWidth || 2, h0 = this.box.clientHeight || 2, { l, b, t: top = 0 } = this.pad, H = p.H, tall = Math.max(h0 / (h0 - b - top), .62 * h0 / (w - l) * (this.view === 'full' ? 1 : 1.25)); c.setViewOffset(w, h0, -l / 2, (b - top) / 2, w, h0); if (this.act) { const q = this.track ||= [p.x, p.z]; q[0] += (p.x - q[0]) * K; q[1] += (p.z - q[1]) * K; c.fov = 38; c.position.set(q[0] * .5 + 5.2 * tall, 1.9, q[1] * .75 + 3.6 * tall); c.lookAt(q[0] * .55, 1.55 + p.y * .3, q[1] * .72); return; } const [h, d, f] = this.cur, D = d * this.zoom * tall * H / 1.95, y = H * h; c.fov = f; c.position.set(p.x + Math.sin(this.yaw) * D, y + (h < .1 ? .42 : h < .7 ? .25 : .02), p.z + Math.cos(this.yaw) * D); c.lookAt(p.x, y, p.z + (h > .9 ? .05 : 0)); } });
  }
}
