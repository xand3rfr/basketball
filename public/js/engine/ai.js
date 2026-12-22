// Opponent brain. It plays through the same inputs a person has, with human reaction delays.
import { isThree, wrapA } from './sim.js';
const hyp = Math.hypot, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const LEVELS = { Rookie: { react: .36, time: .075, iq: .35, steal: .25 }, Pro: { react: .26, time: .048, iq: .6, steal: .5 }, 'All-Star': { react: .19, time: .033, iq: .8, steal: .75 }, 'Hall of Fame': { react: .14, time: .021, iq: 1, steal: 1 } };
export class Brain {
  constructor(sim, i, level = 'Pro') { this.s = sim; this.p = sim.p[i]; this.L = LEVELS[level] || LEVELS.Pro; this.t = 0; this.plan = 'size'; this.planT = .8; this.hist = []; this.side = 1; this.relAt = null; this.r = () => sim.rng.next(); this.jumpAt = 0; this.stealT = 1; }
  think(dt) {
    const { s, p } = this, o = s.other(p), I = p.in; this.t += dt; I.mx = I.mz = 0; I.sprint = false; I.guard = false;
    // what the brain sees is slightly old
    this.hist.push([this.t, o.x, o.z, o.vx, o.vz, o.st, s.poss]); while (this.hist.length > 2 && this.hist[1][0] <= this.t - this.L.react) this.hist.shift(); const v = this.hist[0];
    if (s.phase !== 'live') { I.shoot = false; this.plan = 'size'; this.planT = .5 + this.r() * .9; return; }
    if (s.hasBall(p)) this.offense(dt, o); else { I.shoot = false; if (s.ball.st === 'loose' || s.ball.st === 'shot') this.chase(o); else this.defend(dt, o, v); }
  }
  go(x, z, k = 1) { const { p } = this, d = hyp(x - p.x, z - p.z); if (d < .08) return d; const m = Math.min(1, d * 2.2) * k; p.in.mx = (x - p.x) / d * m; p.in.mz = (z - p.z) / d * m; return d; }
  chase(o) { const { s, p } = this, b = s.ball; let x = b.x, z = b.z; if (b.st === 'shot') { const a = Math.atan2(b.x - 0 || .1, 1), dl = 1.7; x = Math.sin(a + (p.i ? .4 : -.4)) * dl; z = 1.6; if (o.i === b.last) { const oa = Math.atan2(o.x, o.z), od = hyp(o.x, o.z); x = Math.sin(oa) * Math.min(od - .8, 1.9); z = Math.max(.6, Math.cos(oa) * Math.min(od - .8, 1.9)); } } else { x += b.vx * .25; z += b.vz * .25; p.in.sprint = true; } this.go(x, z); if (b.st !== 'dribble' && b.vy < 0 && b.y > 2.5 && b.y < p.reach + p.leap + .3 && hyp(b.x - p.x, b.z - p.z) < .9 && (b.st === 'loose' || b.shot?.hit)) p.in.jump = true; }
  defend(dt, o, [, ox, oz, ovx, ovz, ost]) {
    const { s, p, L } = this, I = p.in, d = hyp(ox, oz), three = o.r('threePoint'), drive = o.r('speedWithBall') * .5 + o.r('drivingLayup') * .5; let gap = 1.0 + .75 * clamp(drive - three + .35) + (isThree(ox, oz) ? .15 : -.1); if (d > 9) gap += 1.2; if (!s.cleared) gap = 1.1; gap = Math.min(gap, d * .7); const px = ox + ovx * .26 * L.iq, pz = oz + ovz * .26 * L.iq, pd = hyp(px, pz) || 1, gx = px - px / pd * gap, gz = pz - pz / pd * gap, e = this.go(gx, gz), beat = hyp(p.x, p.z) > d + .15; I.guard = true; if (e > 1.5 || beat) { I.sprint = true; I.guard = false; }
    const dist = hyp(o.x - p.x, o.z - p.z); if (ost === 'shot' && o.st === 'shot' && !o.shot?.done && dist < 2.3) { this.go(o.x, o.z); if (!this.jumped) { this.jumped = true; this.jumpAt = this.t + this.r() * .10 * (2 - L.iq); } if (this.t >= this.jumpAt && this.jumpAt) { I.jump = true; this.jumpAt = 0; } } else if (o.st === 'finish' && !o.shot?.done && dist < 1.9) { if (o.t > (o.shot?.run || 0) + .06 && this.r() < .10 + .12 * L.iq) I.jump = true; } else if (o.st === 'move') this.jumped = false;
    this.stealT -= dt; if (this.stealT <= 0 && dist < 1.35 && s.ball.st === 'dribble') { this.stealT = 1.4 + this.r() * 2.6; if (this.r() < L.steal * (.18 + p.r('steal') * .6)) I.steal = true; }
  }
  offense(dt, o) {
    const { s, p, L } = this, I = p.in, d = hyp(p.x, p.z), dist = hyp(o.x - p.x, o.z - p.z), hoop = Math.atan2(-p.x, -p.z), aD = wrapA(Math.atan2(o.x - p.x, o.z - p.z) - hoop), open = dist > 2 || Math.abs(aD) > 1.5 || ['fall', 'stumble', 'bump'].includes(o.st), three = isThree(p.x, p.z); this.planT -= dt;
    if (p.st === 'shot') { const S = p.shot; if (this.relAt === null) this.relAt = S.rel + s.rng.n() * L.time * 1.6; I.shoot = p.t < this.relAt; return; } if (p.st === 'finish') { const S = p.shot; if (this.relAt === null) this.relAt = S.rel + s.rng.n() * L.time * 2.2; I.shoot = p.t < this.relAt; return; } this.relAt = null; I.shoot = false; if (p.st === 'dmove') { I.mx = Math.sin(hoop); I.mz = Math.cos(hoop); if (open && p.t > p.dur * .7) I.sprint = true; return; }
    if (!s.cleared) { const a = Math.atan2(p.x, p.z); this.go(Math.sin(a) * 8, Math.max(2.9, Math.cos(a) * 8)); I.sprint = dist < 2.5; return; }
    const shootR = three ? p.r('threePoint') : p.r('midRange'), want = shootR * (three ? .95 : .8) + (open ? .45 : 0) + (s.clock < 4 ? .8 : 0) - (d > 8.2 ? .8 : 0) - s.coverage(p) * 1.1;
    if (s.clock < 1.4 || (this.planT <= 0 && want > .78 + this.r() * .25 && d < 8.4)) { I.shoot = true; return; }
    if (d < 4.6 && this.plan === 'drive' && hyp(p.vx, p.vz) > 2.4 && (d < 3.1 || open)) { I.shoot = true; I.sprint = true; return; } if (d < 1.6) { I.shoot = true; return; }
    if (this.planT <= 0) { const r = this.r(); if (open && this.plan !== 'drive') { this.plan = 'drive'; this.planT = 1.5; } else if (this.plan === 'size') { if (r < .62) { this.move(o); this.plan = r < .3 ? 'size' : 'drive'; this.planT = this.plan === 'drive' ? 1.3 : .35 + this.r() * .4; } else { this.plan = 'drive'; this.planT = 1.2; } } else { if (r < .5) this.move(o); else if (d < 6 && p.r('midRange') > .4 && r > .72) I.move = 'stepback'; this.plan = r < .45 ? 'drive' : 'size'; this.planT = .5 + this.r() * .8; } this.side = Math.abs(aD) > .05 ? -Math.sign(aD) : this.r() < .5 ? -1 : 1; }
    if (this.plan === 'drive') { const w = dist < 2.1 && Math.abs(aD) < 1 ? .85 : .15, a = hoop + this.side * w; I.mx = Math.sin(a); I.mz = Math.cos(a); I.sprint = true; } else { const a = Math.atan2(p.x, p.z) + Math.sin(this.t * .9) * .3, R = d > 8.6 ? 7.9 : Math.max(d, 6.4); this.go(Math.sin(a) * R, Math.cos(a) * R, .55); }
  }
  move() { const r = this.r(), k = this.p.r('ballHandle'); this.p.in.move = r < .45 ? 'cross' : r < .65 + .1 * k ? 'behind' : r < .9 ? 'spin' : 'hesi'; }
}
