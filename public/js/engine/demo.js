// Plays one scripted move in a real Sim. Used by the builder preview and the trailer.
import { DT } from './sim.js';
export const CLIPS = { jumpShot: 'Jumper', dribble: 'Dribble', sizeUp: 'Size-Up', layup: 'Layup', dunk: 'Dunk' };
const START = { jumpShot: [0, 7.5], dribble: [1.4, 9.2], sizeUp: [0, 9], layup: [2.6, 7.4], dunk: [1.2, 9.2] };
export class Demo {
  constructor(sim, { solo = true, i = 0 } = {}) { this.sim = sim; this.solo = solo; this.i = i; this.acc = 0; this.kind = null; }
  start(kind, from) {
    const s = this.sim, p = s.p[this.i], d = s.p[1 - this.i]; s.check(this.i); s.phase = 'live'; s.clock = 99; s.over = false; const [x, z] = from || START[kind]; Object.assign(p, { x, z, yaw: Math.atan2(-x, -z), stam: 1 }); Object.assign(d, this.solo ? { x: -6.6, z: 12.6 } : { x: x * .72, z: z - 1.7, yaw: Math.atan2(x, z) });
    this.kind = kind; this.t = 0; this.n = 0; this.after = 0; this.acc = 0; Object.assign(p.in, { mx: 0, mz: 0, sprint: false, shoot: false, guard: false });
  }
  get done() { return !this.kind; }
  step(dt) { this.acc += Math.min(dt, .1); while (this.kind && this.acc >= DT) { this.acc -= DT; this.tick(); } return this.sim.ev.splice(0); }
  tick() {
    const s = this.sim, p = s.p[this.i], I = p.in, dist = Math.hypot(p.x, p.z), t = this.t += DT, k = this.kind; s.clock = 99; I.mx = I.mz = 0; I.sprint = false;
    if (this.after) { I.shoot = false; if (t > this.after) { this.kind = null; return; } }
    else if (k === 'dribble') { I.mz = -Math.cos(t * 1.7) * .6; I.mx = -Math.sin(t * 1.7) * .8; if (t > 3.7) this.after = t + .3; }
    else if (k === 'sizeUp') { const seq = ['cross', 'behind', 'cross', 'hesi', 'spin', 'stepback']; if (p.st === 'move' && t > .3 + this.n * .12) { if (this.n >= seq.length) this.after = t + .5; else I.move = seq[this.n++]; } }
    else if (p.shot) { I.shoot = p.t < p.shot.rel; if (!I.shoot) p.relT = p.shot.rel; if (p.shot.done) this.after = t + (p.shot.kind ? 1.25 : 1.75); }
    else if (k === 'jumpShot') { I.shoot = t > .5; }
    else { I.mx = -p.x / dist; I.mz = -p.z / dist; I.sprint = k === 'dunk'; I.shoot = dist < (k === 'dunk' ? 4.1 : 4.3) && Math.hypot(p.vx, p.vz) > 2.3; if (t > 5) this.after = t; }
    s.step(DT);
  }
}
