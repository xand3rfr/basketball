// Motion matching over real basketball mocap (CMU subjects 06, 86, 102, 124...).
// The game moves a simple root; every ~0.12 s the matcher finds the captured frame whose
// feet, speed and future path fit best, and transitions are smoothed with inertialization.
import * as THREE from 'three';
const NB = 19, STRIDE = NB * 4, NF = 26; let DB = null, loading = null;
const SWAP = [0, 1, 2, 3, 4, 12, 13, 14, 15, 16, 17, 18, 5, 6, 7, 8, 9, 10, 11];
// clip -> movement set. ranges are frames at 30 fps (after trimming)
const SETS = {
  ball: { '102_01': 1, '102_02': 1, '102_03': 1, '102_04': 1, '102_05': 1, '102_06': 1, '102_07': 1, '102_08': 1, '102_13': 1, '102_14': 1, '102_16': 1, '102_17': 1, '102_18': [14, 56], '102_19': [10, 55], '102_30': 1, '102_31': 1, '102_32': 1, '102_33': 1, '06_02': 1, '06_03': 1, '06_04': 1, '06_05': 1, '06_06': 1, '06_07': 1, '06_08': 1, '06_09': 1, '06_10': 1, '06_11': 1, '06_12': 1, '06_13': [10, 700], '102_20': [95, 150] },
  free: { '102_10': 1, '127_17': 1, '127_18': 1, '127_19': 1, '127_20': 1, '127_03': 1, '143_02': 1, '143_03': 1, '102_01': 1, '102_02': 1, '102_05': 1, '102_06': 1, '102_07': 1, '102_08': 1, '102_29': [2, 60], '86_14': [560, 700], '102_22': 1 },
  def: { '102_22': 1, '102_23': 1, '102_24': 1, '102_25': 1, '102_26': 1, '102_27': 1, '102_28': 1 },
};
export function loadMotion() {
  return loading ||= (async () => {
    const buf = await fetch(new URL('../../assets/char/motion.bin', import.meta.url)).then(r => { if (!r.ok) throw new Error('motion.bin'); return r.arrayBuffer(); });
    const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, total = h.clips.reduce((a, c) => a + c.len, 0);
    const Q = new Float32Array(total * STRIDE), H = new Float32Array(total * 3), R = new Float32Array(total * 3), F = new Float32Array(total * NF), clips = {}; let at = 0;
    for (const c of h.clips) { const i16 = new Int16Array(buf.slice(base + c.o, base + c.o + c.len * STRIDE * 2)), o2 = base + c.o + c.len * STRIDE * 2, f = new Float32Array(buf.slice(o2, o2 + c.len * 24)), g = new Float32Array(buf.slice(o2 + c.len * 24, o2 + c.len * 24 + c.len * NF * 4)); for (let i = 0; i < i16.length; i++) Q[at * STRIDE + i] = i16[i] / 32767; for (let i = 0; i < c.len; i++) { H.set(f.subarray(i * 6, i * 6 + 3), (at + i) * 3); R.set(f.subarray(i * 6 + 3, i * 6 + 6), (at + i) * 3); } F.set(g, at * NF); clips[c.n] = { start: at, len: c.len }; at += c.len; }
    // normalize features, then weight: feet 1, hips 1, trajectory heavier
    const mean = new Float32Array(NF), std = new Float32Array(NF); for (let i = 0; i < total; i++) for (let k = 0; k < NF; k++) mean[k] += F[i * NF + k] / total; for (let i = 0; i < total; i++) for (let k = 0; k < NF; k++) std[k] += (F[i * NF + k] - mean[k]) ** 2 / total;
    const grp = [[0, 6, .75], [6, 12, .9], [12, 14, 1.6], [14, 20, 1.5], [20, 26, 1.1]], W = new Float32Array(NF); for (const [a, b, w] of grp) { let s = 0; for (let k = a; k < b; k++) s += Math.sqrt(std[k]); s /= b - a; for (let k = a; k < b; k++) W[k] = w / s; }
    const sets = {}; for (const [name, m] of Object.entries(SETS)) { const l = []; for (const [c, r] of Object.entries(m)) { const q = clips[c]; if (!q) continue; const a = r === 1 ? 0 : r[0], b = Math.min(r === 1 ? q.len : r[1], q.len); for (let i = a; i < b - 7; i++) l.push(q.start + i, q.start + b - 1); } sets[name] = new Int32Array(l); }
    DB = { Q, H, R, F, W, clips, sets, bones: h.bones }; return DB;
  })();
}
const MIR = (() => { const m = []; m.push(3, 4, 5, 0, 1, 2, 9, 10, 11, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25); return m; })();
const SGN = [-1, 1, 1, -1, 1, 1, -1, 1, 1, -1, 1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 1];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

/** Pose buffer: 19 local quaternions + hips offset */
export class Pose { constructor() { this.q = new Float32Array(STRIDE); this.h = new Float32Array(3); } copy(o) { this.q.set(o.q); this.h.set(o.h); return this; } }
export function samplePose(out, f, mirror, a0 = 0, last = Infinity) { // f is an absolute, fractional frame
  const i = Math.max(a0, Math.min(Math.floor(f), last)), j = Math.min(i + 1, last), u = Math.max(0, Math.min(1, f - i)), { Q, H } = DB;
  for (let b = 0; b < NB; b++) { const s = (mirror ? SWAP[b] : b) * 4, A = i * STRIDE + s, B = j * STRIDE + s; let x = Q[A] * (1 - u) + Q[B] * u, y = Q[A + 1] * (1 - u) + Q[B + 1] * u, z = Q[A + 2] * (1 - u) + Q[B + 2] * u, w = Q[A + 3] * (1 - u) + Q[B + 3] * u; const l = Math.hypot(x, y, z, w) || 1; if (mirror) { y = -y; z = -z; } out.q[b * 4] = x / l; out.q[b * 4 + 1] = y / l; out.q[b * 4 + 2] = z / l; out.q[b * 4 + 3] = w / l; }
  for (let k = 0; k < 3; k++) out.h[k] = H[i * 3 + k] * (1 - u) + H[j * 3 + k] * u; if (mirror) out.h[0] = -out.h[0]; return out;
}
export const clipInfo = n => DB.clips[n];
/** displacement of a clip root between frames, in the start frame's local space */
export function rootDelta(clip, a, b, mirror) { const { R } = DB, c = DB.clips[clip], at = (f, k) => { f = Math.max(0, Math.min(c.len - 1, f)); const i = Math.floor(f), j = Math.min(i + 1, c.len - 1), u = f - i; return R[(c.start + i) * 3 + k] * (1 - u) + R[(c.start + j) * 3 + k] * u; }, dx = at(b, 0) - at(a, 0), dz = at(b, 1) - at(a, 1), y = -at(a, 2), x = dx * Math.cos(y) + dz * Math.sin(y), z = -dx * Math.sin(y) + dz * Math.cos(y); return [mirror ? -x : x, z, (mirror ? -1 : 1) * (at(b, 2) - at(a, 2))]; }

const qv = (q, i, v) => v.applyQuaternion(_q.set(q[i], q[i + 1], q[i + 2], q[i + 3]));
export class Animator {
  constructor(human) {
    this.h = human; this.pose = new Pose(); this.raw = new Pose(); this.prev = new Pose(); this.prev2 = new Pose();
    this.off = new Float32Array(NB * 3); this.offV = new Float32Array(NB * 3); this.offH = new Float32Array(3); this.offHV = new Float32Array(3); this.half = .11;
    this.frame = DB.sets.free[0]; this.last = DB.sets.free[1]; this.mir = false; this.searchT = 0; this.set = 'free'; this.action = null; this.q = new Float32Array(NF);
    this.lock = { L: { on: false, p: new THREE.Vector3(), w: 0 }, R: { on: false, p: new THREE.Vector3(), w: 0 } }; this.feat = new Float32Array(NF); this.rate = 1; this.first = true;
    this.bones = DB.bones.map(n => human.b[n]); const J = n => new THREE.Vector3(...human.J[human.id[n]]); this.thighLen = J('thighL').distanceTo(J('shinL')); this.shinLen = J('shinL').distanceTo(J('footL')); this.legScale = (this.thighLen + this.shinLen) / .80; this.upLen = J('armL').distanceTo(J('foreL')); this.foLen = J('foreL').distanceTo(J('handL')); this.ankleY = human.J[human.id.footL][1];
    this.shorts = { L: new THREE.Vector3(0, -1, 0), R: new THREE.Vector3(0, -1, 0), Lv: new THREE.Vector3(), Rv: new THREE.Vector3() }; this.look = null; this.lookW = 0; this.crouch = 0;
  }
  /** play a one-shot clip: {clip, from, to, dur, mirror}. phase is driven by time or by setPhase */
  play(a) { this.action = { t: 0, ...a, start: DB.clips[a.clip].start }; this._transition(() => this._sampleRaw()); }
  stop() { if (!this.action) return; this.action = null; this.searchT = 0; this.force = true; }
  _sampleRaw() { const a = this.action; if (a) { const u = Math.min(1, a.t / a.dur), k = a.map ? a.map(u) : u, f = a.start + a.from + (a.to - a.from) * k; samplePose(this.raw, f, a.mirror, a.start, a.start + DB.clips[a.clip].len - 1); } else samplePose(this.raw, this.frame, this.mir, 0, this.last); }
  _transition(change) { // inertialize: keep the visual pose, decay the difference
    const { off, offV } = this, dt = 1 / 60; change(); if (this.first) { this.first = false; return; }
    for (let b = 0; b < NB; b++) { const i = b * 4; _q.fromArray(this.raw.q, i).invert().premultiply(_q2.fromArray(this.prev.q, i)); log(_q, _v); _q.fromArray(this.prev2.q, i).invert().premultiply(_q2.fromArray(this.prev.q, i)); log(_q, _v2); off[b * 3] = _v.x; off[b * 3 + 1] = _v.y; off[b * 3 + 2] = _v.z; for (let k = 0; k < 3; k++) offV[b * 3 + k] = Math.max(-8, Math.min(8, _v2.getComponent(k) / dt * .5)); }
    for (let k = 0; k < 3; k++) { this.offH[k] = this.prev.h[k] - this.raw.h[k]; this.offHV[k] = 0; }
  }
  _match(want) { // want: { vx, vz (local), path: [x,z]*3, face: [sin,cos]*3 }
    const { F, W, sets } = DB, L = sets[this.set], q = this.q, cur = this.frame * NF, m = this.mir;
    for (let k = 0; k < 12; k++) { const v = F[cur + (m ? MIR[k] : k)]; q[k] = m ? v * SGN[k] : v; }
    const s = 1 / this.legScale; q[12] = want.vx * s; q[13] = want.vz * s; for (let k = 0; k < 6; k++) { q[14 + k] = want.path[k] * s; q[20 + k] = want.face[k]; }
    const qm = this._qm ||= new Float32Array(NF); for (let k = 0; k < NF; k++) qm[k] = q[MIR[k]] * SGN[k];
    let best = 1e9, bi = -1, bm = false, bl = 0;
    for (let n = 0; n < L.length; n += 2) { const o = L[n] * NF; let c = 0, d = 0; for (let k = 12; k < NF; k++) { const w = W[k], f = F[o + k], a = (f - q[k]) * w, b = (f - qm[k]) * w; c += a * a; d += b * b; } if (c >= best && d >= best) continue; for (let k = 0; k < 12; k++) { const w = W[k], f = F[o + k], a = (f - q[k]) * w, b = (f - qm[k]) * w; c += a * a; d += b * b; } if (c < best) { best = c; bi = L[n]; bm = false; bl = L[n + 1]; } if (d < best) { best = d; bi = L[n]; bm = true; bl = L[n + 1]; } }
    // stay on the current clip unless the new one is clearly better
    let now = 1e9; if (!this.force && this.frame < this.last - 5) { now = 0; const o = Math.floor(this.frame) * NF; for (let k = 0; k < NF; k++) { const a = (F[o + k] - (m ? qm : q)[k]) * W[k]; now += a * a; } }
    if (bi >= 0 && (now === 1e9 || best < now * .82 - .15) && !(bm === m && Math.abs(bi - this.frame) < 5 && now < 1e9)) { this._transition(() => { this.frame = bi; this.last = bl; this.mir = bm; this._sampleRaw(); }); }
    this.force = false; this.cost = best;
  }
  /** advance. want: desired local velocity and path; set: ball|free|def */
  update(dt, want, set) {
    if (set !== this.set) { this.set = set; this.force = true; this.searchT = 0; }
    this.prev2.copy(this.prev); this.prev.copy(this.pose);
    if (this.action) { this.action.t += dt; if (this.action.t >= this.action.dur && !this.action.hold) { this.action = null; this.force = true; this.searchT = 0; } }
    if (!this.action) {
      this.searchT -= dt; if (this.searchT <= 0 || this.frame >= this.last - 1) { this.searchT = .11; if (this.frame >= this.last - 2) this.force = true; this._match(want); }
      const c = Math.floor(this.frame) * NF, cs = Math.hypot(DB.F[c + 12], DB.F[c + 13]) * this.legScale, ws = Math.hypot(want.vx, want.vz); // match playback to real speed so feet do not skate
      const r = cs > .5 ? Math.max(.75, Math.min(1.35, ws / cs)) : 1; this.rate += (r - this.rate) * Math.min(1, dt * 10); this.frame = Math.min(this.last, this.frame + dt * 30 * this.rate);
    }
    this._sampleRaw();
    const y = Math.LN2 / this.half * 2, e = Math.exp(-y * dt), { off, offV, offH } = this;
    for (let b = 0; b < NB; b++) { for (let k = 0; k < 3; k++) { const i = b * 3 + k, j1 = offV[i] + off[i] * y, x = e * (off[i] + j1 * dt); offV[i] = e * (offV[i] - j1 * y * dt); off[i] = x; _v.setComponent(k, x); } exp(_v, _q).multiply(_q2.fromArray(this.raw.q, b * 4)).toArray(this.pose.q, b * 4); }
    for (let k = 0; k < 3; k++) { const j1 = this.offHV[k] + offH[k] * y, x = e * (offH[k] + j1 * dt); this.offHV[k] = e * (this.offHV[k] - j1 * y * dt); offH[k] = x; this.pose.h[k] = this.raw.h[k] + x; }
  }
  /** write the pose to the skeleton. root: {x,y,z,yaw}. air: metres off the floor */
  apply(root, dt, { air = 0, feetLock = true } = {}) {
    const h = this.h, p = this.pose, s = this.legScale; h.root.position.set(root.x, 0, root.z); h.root.rotation.set(0, root.yaw, 0);
    for (let b = 0; b < NB; b++) this.bones[b].quaternion.fromArray(p.q, b * 4);
    h.b.hips.position.set(p.h[0] * s, p.h[1] * s + (this.h.hipY - .945 * s) * .6 + air - this.crouch, p.h[2] * s);
    h.root.updateMatrixWorld(true);
    // foot planting: when a captured foot is on the floor and slow, pin it in the world
    for (const S of ['L', 'R']) {
      const f = h.b['foot' + S], w = f.getWorldPosition(_a), L = this.lock[S], px = this['fp' + S] ||= w.clone(), sp = dt > 0 ? Math.hypot(w.x - px.x, w.z - px.z) / dt : 0; px.copy(w);
      const low = w.y - air < this.ankleY + .055, want = feetLock && air < .02 && low && (L.on ? w.distanceTo(L.p) < .24 : sp < 1.25); if (want && !L.on) { L.on = true; L.p.copy(w); if (L.w > .1) L.p.lerp(L.last || w, L.w); } else if (!want) L.on = false;
      L.w += ((L.on ? 1 : 0) - L.w) * Math.min(1, dt * (L.on ? 22 : 12)); const t = _b.copy(w); if (L.w > .01) { t.x += (L.p.x - w.x) * L.w; t.z += (L.p.z - w.z) * L.w; } (L.last ||= new THREE.Vector3()).copy(t); t.y = Math.max(t.y, this.ankleY + air * 0); if (L.on) t.y += (this.ankleY - t.y) * L.w * .8;
      if (t.distanceToSquared(w) > 1e-7) { const keep = f.getWorldQuaternion(new THREE.Quaternion()); this.limb('thigh' + S, 'shin' + S, 'foot' + S, t, null, 1); setWorldQ(f, keep); }
      this.flatFoot(S, low ? (L.on ? .85 : .3) : 0);
    }
    this._cloth(dt);
  }
  flatFoot(S, w) { if (w <= 0) return; const f = this.h.b['foot' + S]; f.getWorldQuaternion(_q); _v.set(0, 1, 0).applyQuaternion(_q); _q2.setFromUnitVectors(_v, _v2.set(0, 1, 0)); const t = _q2.multiply(_q); const cur = f.getWorldQuaternion(new THREE.Quaternion()).slerp(t, w); setWorldQ(f, cur); }
  /** analytic two-bone IK. pole: world direction hint for the joint, or null to keep the captured bend */
  limb(a, b, c, target, pole, w) {
    const A = this.h.b[a], B = this.h.b[b], C = this.h.b[c], pa = A.getWorldPosition(new THREE.Vector3()), pb = B.getWorldPosition(new THREE.Vector3()), pc = C.getWorldPosition(new THREE.Vector3());
    const T = w < 1 ? pc.clone().lerp(target, w) : target.clone(), l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc), d = T.clone().sub(pa); let D = d.length(); const mx = (l1 + l2) * .998; if (D > mx) { d.multiplyScalar(mx / D); D = mx; } if (D < Math.abs(l1 - l2) + .01) { D = Math.abs(l1 - l2) + .01; d.setLength(D); }
    const n = d.clone().normalize(), bend = pb.clone().sub(pa); if (pole) bend.lerp(pole, .85); bend.addScaledVector(n, -bend.dot(n)); if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1).addScaledVector(n, -n.z); bend.normalize();
    const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), yy = Math.sqrt(Math.max(0, l1 * l1 - x * x)), nb = pa.clone().addScaledVector(n, x).addScaledVector(bend, yy), nc = pa.clone().add(d);
    rotW(A, pb.sub(pa), nb.clone().sub(pa)); const pb2 = B.getWorldPosition(new THREE.Vector3()), pc2 = C.getWorldPosition(new THREE.Vector3()); rotW(B, pc2.sub(pb2), nc.sub(pb2));
  }
  /** put the palm on a ball. side of ball is given by dir (from ball centre to palm) */
  handTo(S, ball, dir, radius, w, elbowOut = .5) {
    if (w <= .001) return; const h = this.h, H = h.b['hand' + S], yaw = h.root.rotation.y, out = S === 'L' ? 1 : -1, reach = h.handLen;
    const fd = _c.copy(h.b['fore' + S].getWorldPosition(_a)).sub(ball).negate(); fd.addScaledVector(dir, -fd.dot(dir)); if (fd.lengthSq() < 1e-5) fd.set(Math.sin(yaw), 0, Math.cos(yaw)); fd.normalize(); // fingers point away from the elbow, tangent to the ball
    const wrist = new THREE.Vector3().copy(ball).addScaledVector(dir, radius + .022).addScaledVector(fd, -reach * .85).addScaledVector(dir, .012), pole = new THREE.Vector3(Math.cos(yaw) * out * elbowOut - Math.sin(yaw) * .6, -.75, -Math.sin(yaw) * out * elbowOut - Math.cos(yaw) * .6).normalize();
    this.limb('arm' + S, 'fore' + S, 'hand' + S, wrist, pole, w);
    const m = basis(h.fingerDir[S], h.palm[S], new THREE.Matrix4()), t = basis(fd, _v3.copy(dir).negate(), new THREE.Matrix4()), q = new THREE.Quaternion().setFromRotationMatrix(t.multiply(m.invert())); setWorldQ(H, H.getWorldQuaternion(new THREE.Quaternion()).slerp(q, w)); this.twist(S);
  }
  twist(S) { const H = this.h.b['hand' + S], ax = _v.fromArray(H.position.toArray()).normalize(), q = H.quaternion, d = q.x * ax.x + q.y * ax.y + q.z * ax.z; const T = _q.set(ax.x * d, ax.y * d, ax.z * d, q.w).normalize(); this.h.b['tw' + S].quaternion.identity().slerp(T, .55); }
  lookAt(target, w, dt) { this.lookW += (w - this.lookW) * Math.min(1, dt * 7); if (this.lookW < .01 || !target) return; const N = this.h.b.neck, H = this.h.b.head, p = H.getWorldPosition(_a), q = H.getWorldQuaternion(new THREE.Quaternion()), f = _b.set(0, 0, 1).applyQuaternion(q), d = _c.copy(target).sub(p).normalize(); const cf = new THREE.Vector3(0, 0, 1).applyQuaternion(this.h.b.chest.getWorldQuaternion(new THREE.Quaternion())); if (d.dot(cf) < .25) d.addScaledVector(cf, .25 - d.dot(cf) + .1).normalize(); const D = (this._look ||= d.clone()).lerp(d, Math.min(1, dt * 9)).normalize(); _q.setFromUnitVectors(f, D); const r = new THREE.Quaternion().slerp(_q, this.lookW * .45); setWorldQ(N, r.clone().multiply(N.getWorldQuaternion(new THREE.Quaternion()))); const q3 = H.getWorldQuaternion(new THREE.Quaternion()); f.set(0, 0, 1).applyQuaternion(q3); _q.setFromUnitVectors(f, D); setWorldQ(H, new THREE.Quaternion().slerp(_q, this.lookW * .8).multiply(q3)); }
  _cloth(dt) { for (const S of ['L', 'R']) { const T = this.h.b['thigh' + S], kn = this.h.b['shin' + S].getWorldPosition(_a), hp = T.getWorldPosition(_b), d = kn.sub(hp).normalize(), c = this.shorts[S], v = this.shorts[S + 'v'], k = Math.min(dt, .033); d.y -= .16; d.normalize(); v.addScaledVector(_c.copy(d).sub(c), 420 * k).multiplyScalar(Math.exp(-22 * k)); c.addScaledVector(v, k).normalize(); if (c.dot(d) < .965) c.lerp(d, .5).normalize(); const B = this.h.b['short' + S], pd = _v.set(...this.h.J[this.h.id['shin' + S]]).sub(_v2.set(...this.h.J[this.h.id['thigh' + S]])).normalize(), tq = T.getWorldQuaternion(new THREE.Quaternion()), cur = _v3.copy(pd).applyQuaternion(tq); _q.setFromUnitVectors(cur, c); setWorldQ(B, _q.clone().multiply(tq)); } for (const S of ['L', 'R']) this.twist(S); }
}
function log(q, v) { const w = q.w < 0 ? -1 : 1, x = q.x * w, y = q.y * w, z = q.z * w, l = Math.hypot(x, y, z), a = l < 1e-6 ? 2 : 2 * Math.atan2(l, q.w * w) / l; return v.set(x * a, y * a, z * a); }
function exp(v, q) { const a = v.length(); if (a < 1e-6) return q.set(v.x / 2, v.y / 2, v.z / 2, 1).normalize(); const s = Math.sin(a / 2) / a; return q.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2)); }
function setWorldQ(b, q) { const p = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); b.quaternion.copy(p.multiply(q)); b.updateMatrixWorld(true); }
function rotW(b, from, to) { const r = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()); setWorldQ(b, r.multiply(b.getWorldQuaternion(new THREE.Quaternion()))); }
function basis(x, y, m) { const X = x.clone().normalize(), Y = y.clone().addScaledVector(X, -y.dot(X)).normalize(), Z = new THREE.Vector3().crossVectors(X, Y); return m.makeBasis(X, Y, Z); }
export { setWorldQ };
