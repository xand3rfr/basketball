// Draws a Sim: motion-matched players, ball handling, camera, lights and post effects.
import * as THREE from 'three';
import { EffectComposer } from '../../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from '../../vendor/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from '../../vendor/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from '../../vendor/jsm/postprocessing/ShaderPass.js';
import { Human, loadHumans } from './human.js';
import { Animator, loadMotion, rootDelta, clipInfo } from './motion.js';
import { Arena } from './arena.js';
import { BALL_R, RIM_Y, MOVES, wrapA } from './sim.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;
export const preload = () => Promise.all([loadHumans(), loadMotion(), document.fonts?.load('italic 900 40px "Barlow Condensed"').catch(() => {}), document.fonts?.load('900 40px "Barlow Condensed"').catch(() => {})]);
// piecewise time warp so the captured release lines up with the game's release
const warp = pts => t => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0] || 1); } return pts.at(-1)[1]; };

function ballMesh() {
  const s = 1024, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = b.width = s; c.height = b.height = s / 2; const g = c.getContext('2d'), h = b.getContext('2d'); g.fillStyle = '#b8561f'; g.fillRect(0, 0, s, s / 2); h.fillStyle = '#777'; h.fillRect(0, 0, s, s / 2); let r = 5; const R = () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 26000; i++) { const x = R() * s, y = R() * s / 2; h.fillStyle = R() < .5 ? '#a5a5a5' : '#5c5c5c'; h.beginPath(); h.arc(x, y, 1.7, 0, 7); h.fill(); if (i % 3 === 0) { g.fillStyle = `rgba(${R() < .5 ? '60,20,5' : '235,140,80'},.10)`; g.fillRect(x, y, 3, 3); } }
  for (const [q, col] of [[g, '#17110e'], [h, '#0a0a0a']]) { q.strokeStyle = col; q.lineWidth = 9; q.beginPath(); q.moveTo(0, s / 4); q.lineTo(s, s / 4); for (const x of [0, .5, 1]) { q.moveTo(x * s, 0); q.lineTo(x * s, s / 2); } for (const x of [.25, .75]) { for (const e of [-1, 1]) { q.moveTo((x + e * .02) * s, 0); q.bezierCurveTo((x + e * .17) * s, s * .14, (x + e * .17) * s, s * .36, (x + e * .02) * s, s / 2); } } q.stroke(); }
  g.fillStyle = '#17110e'; g.font = 'italic 900 40px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('LEGENDS', s * .25, s * .215); g.fillText('LEGENDS', s * .75, s * .215); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28), new THREE.MeshStandardMaterial({ map: t, bumpMap: new THREE.CanvasTexture(b), bumpScale: 1.4, roughness: .62 })); m.castShadow = true; m.receiveShadow = true; m.layers.enable(1); return m;
}
const GRADE = { uniforms: { tDiffuse: { value: null }, uV: { value: .34 }, uT: { value: 0 }, uF: { value: 0 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: `uniform sampler2D tDiffuse; uniform float uV, uT, uF; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(.3,.59,.11)); c.rgb = mix(vec3(l), c.rgb, 1.12); c.rgb = mix(c.rgb, c.rgb * c.rgb * (3. - 2. * c.rgb), .28); c.rgb += vec3(.010,.004,-.006) * (l - .3); float d = distance(vUv, vec2(.5)); c.rgb *= 1. - uV * smoothstep(.35, .86, d); c.rgb += (fract(sin(dot(vUv + uT, vec2(12.9898,78.233))) * 43758.5453) - .5) * .014; c.rgb = mix(c.rgb, vec3(1.), uF); gl_FragColor = c; }` };

export class GameView {
  constructor(box, sim, { quality = 'medium', kits, me = 0, cam = '2k', home } = {}) {
    this.box = box; this.q = quality; this.me = me; this.camMode = cam; const low = quality === 'low', hi = quality === 'high';
    const R = this.r = new THREE.WebGLRenderer({ antialias: low, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.__keep }); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.10; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; this.basePR = Math.min(window.devicePixelRatio || 1, low ? 1 : hi ? 2 : 1.5); this.scale = 1; box.append(R.domElement);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(33, 1, .1, 120); this.arena = new Arena(this.scene, R, { quality, home }); this.ball = ballMesh(); this.scene.add(this.ball); this.bp = V(0, 1, 5); this.bv = V(); this.time = 0; this.shakeT = 0; this.camP = V(0, 4.6, 16); this.camL = V(0, 1.4, 4); this.fov = 33; this.focus = 0; this.fx = [];
    this.h = []; if (sim) this.setPlayers(sim, kits, me);
    if (!low) { this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); const C = this.comp = new EffectComposer(R, this.rt); C.addPass(new RenderPass(this.scene, this.cam)); if (hi) { const ao = this.ao = new GTAOPass(this.scene, this.cam, 4, 4); ao.updateGtaoMaterial({ radius: .35, distanceExponent: 1.4, thickness: 1, scale: 1.1, samples: 8 }); C.addPass(ao); } C.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .22, .5, 1.0)); C.addPass(new OutputPass()); C.addPass(this.grade = new ShaderPass(GRADE)); }
    this._ring(me); this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(box); this.resize(); this.avg = 16;
  }
  _ring(me) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128); g.strokeStyle = '#ff2b42'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 98, 0, 7); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 108, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-13, 112); g.lineTo(13, 112); g.lineTo(0, 127); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, opacity: .9 })); m.position.y = .012; this.scene.add(m); void me; }
  setPlayers(sim, kits, me = 0) {
    for (const h of this.h) { this.scene.remove(h.root); h.dispose(); } this.sim = sim; this.me = me; this.posed = false;
    this.h = sim.p.map((p, i) => { const h = new Human(p.build, kits[i], { quality: this.q }); h.root.traverse(o => { if (o.isMesh && this.q !== 'low') o.layers.enable(1); }); this.scene.add(h.root); return h; }); this.a = this.h.map(h => new Animator(h)); this.vs = sim.p.map(() => ({ st: '', t: 0, ph: 0, side: -1, w: { L: 0, R: 0 }, yawOff: 0, lean: V(), bend: V(), ball: V(0, 1, 0), roll: 0 }));
    this.reset();
  }
  /** jump straight to the current simulation state (new game, replay start or end) */
  reset(sim = this.sim) { this.sim = sim; this.snap = true; this.fly = 0; for (const v of this.vs) { v.x = v.z = v.yaw = undefined; v.st = ''; v.t = 0; v.w.L = v.w.R = 0; v.gather = null; v.airO = 0; } for (const a of this.a) a.stop?.(); const b = sim.ball, o = sim.off; if (b.st === 'shot' || b.st === 'loose') this.bp.set(b.x, b.y, b.z); else this.bp.set(o.x, 1, o.z); }
  resize() { const w = this.box.clientWidth || 2, h = this.box.clientHeight || 2, pr = this.basePR * this.scale; this.r.setPixelRatio(pr); this.r.setSize(w, h); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.comp?.setPixelRatio(pr); this.comp?.setSize(w, h); }
  shake(k) { this.shakeT = Math.max(this.shakeT, k); }

  // ------------------------------------------------------------- players
  begin(p, v, a) { // a new simulation state started
    const s = p.shot, mir = p.hand === 'L'; v.act = p.st;
    if (p.st === 'shot') { const w = warp([[0, 70], [s.rel - .22, 90], [s.rel, 103], [s.rel + .30, 116], [p.dur, 134]]); a.play({ clip: '124_05', from: 0, to: 1, dur: p.dur, map: u => w(u * p.dur) }); v.side = mir ? 1 : -1; if (s.held) v.gather = V().copy(this.bp); }
    else if (p.st === 'finish') { const w = warp([[0, s.run > .15 ? 66 : 80], [s.run, 86], [s.run + s.T, 101], [p.dur, 124]]); v.fin = s.side < 0 ? 'L' : 'R'; a.play({ clip: '124_06', from: 0, to: 1, dur: p.dur, map: u => w(u * p.dur), mirror: v.fin === 'L' }); }
    else if (p.st === 'jump') { a.play({ clip: '124_05', from: 0, to: 1, dur: 1.1, map: u => warp([[0, 84], [.1, 92], [.42, 105], [.75, 116], [1.1, 130]])(u * 1.1), mirror: p.i === 1 }); }
    else if (p.st === 'fall') { const w = warp([[0, 17], [.42, 38], [1.0, 44], [1.75, 13]]); a.play({ clip: '90_18', from: 0, to: 1, dur: p.dur, map: u => w(u * 1.75) }); }
    else if (p.st === 'stumble') a.play({ clip: '127_17', from: 4, to: 24, dur: p.dur, mirror: p.sdir > 0 });
    else if (p.st === 'dmove' && p.move === 'spin') { const m = p.dir < 0; v.spin = rootDelta('102_11', 5, 33, m)[2]; a.play({ clip: '102_11', from: 5, to: 33, dur: p.dur, mirror: m }); v.spinM = m; }
    else if (['shot', 'finish', 'jump', 'fall', 'stumble', 'spin'].includes(v.prevAct)) a.stop();
    v.prevAct = p.st === 'dmove' && p.move === 'spin' ? 'spin' : p.st;
  }
  player(i, dt) {
    const { sim } = this, p = sim.p[i], o = sim.p[1 - i], v = this.vs[i], a = this.a[i], h = this.h[i], hold = sim.hasBall(p), key = p.st + (p.move || ''); if (key !== v.st || p.t < v.t - .05) { this.begin(p, v, a); v.st = key; } v.t = p.t;
    if (a.action && ['shot', 'finish', 'fall'].includes(p.st)) a.action.t = Math.max(0, p.t - dt); // stay locked to the simulation clock
    // smooth the root for online guests and body turns
    v.x = v.x === undefined || Math.hypot(p.x - v.x, p.z - v.z) > 1.5 ? p.x : lerp(v.x, p.x, Math.min(1, dt * 30)); v.z = v.z === undefined || Math.hypot(p.x - v.x, p.z - v.z) > 1.5 ? p.z : lerp(v.z, p.z, Math.min(1, dt * 30)); v.yaw = v.yaw === undefined ? p.yaw : v.yaw + wrapA(p.yaw - v.yaw) * Math.min(1, dt * 18);
    const c = Math.cos(-v.yaw), s = Math.sin(-v.yaw), loc = (x, z) => [x * c + z * s, -x * s + z * c], [lx, lz] = loc(p.vx, p.vz), m = Math.min(1, Math.hypot(p.in.mx, p.in.mz)), sp = Math.hypot(p.vx, p.vz), want = m > .1 && p.st === 'move' ? Math.max(sp, 1.6) : 0, [tx, tz] = m > .1 ? loc(p.in.mx / m * want, p.in.mz / m * want) : [0, 0]; const path = []; for (const T of [.267, .533, .867]) { const k = (1 - Math.exp(-6 * T)) / 6; path.push(tx * T + (lx - tx) * k, tz * T + (lz - tz) * k); }
    const da = clamp(wrapA(p.yaw - v.yaw) * 3 + (sp > 2 && m > .1 ? wrapA(Math.atan2(p.in.mx, p.in.mz) - v.yaw) * (p.guard ? 0 : .5) : 0), -1.3, 1.3), face = [.35, .7, 1].flatMap(k => [Math.sin(da * k), Math.cos(da * k)]); const near = Math.hypot(o.x - p.x, o.z - p.z) < 5; const set = hold ? 'ball' : p.guard && near && sim.phase !== 'scored' ? 'def' : 'free'; if (dt > 0) a.update(dt, { vx: lx, vz: lz, path, face }, set);
    // procedural layers: lean into speed changes, dig in on contact
    const ax = (lx - (v.plx ?? lx)) / Math.max(dt, .001), az = (lz - (v.plz ?? lz)) / Math.max(dt, .001); if (dt > 0) { v.plx = lx; v.plz = lz; v.lean.x += (clamp(ax / 60, -.2, .2) - v.lean.x) * Math.min(1, dt * 7); v.lean.z += (clamp(az / 70, -.16, .16) - v.lean.z) * Math.min(1, dt * 7); }
    let yaw = v.yaw; if (p.st === 'dmove' && p.move === 'spin' && a.action) { const u = clamp(a.action.t / a.action.dur), f = 5 + 28 * u, turn = Math.sign(v.spin || 1) * Math.PI * 2; yaw += rootDelta('102_11', 5, f, v.spinM)[2] + (turn - v.spin) * u; }
    const airborne = p.y > .02 || (p.st === 'shot' && p.t > p.shot?.rel - .28 && p.t < p.shot?.rel + .34); let crouch = 0; if (p.guard && p.in.guard) crouch = .09; else if (p.guard) crouch = .04; if (hold && p.st === 'move') crouch = lerp(.10, .02, sm(.5, 4, sp)); v.cr = lerp(v.cr || 0, crouch, Math.min(1, dt * 8)); a.crouch = v.cr;
    a.apply({ x: v.x, z: v.z, yaw }, dt, { air: 0, feetLock: !airborne && !['finish', 'fall', 'jump'].includes(p.st) }); const hips = h.b.hips;
    if (airborne || p.st === 'finish' || p.st === 'jump') { const fy = Math.min(h.b.footL.getWorldPosition(V()).y, h.b.footR.getWorldPosition(V()).y) - a.ankleY, d = p.y - fy; v.airO = lerp(v.airO ?? d, d, Math.min(1, dt * 20)); hips.position.y += v.airO; hips.updateMatrixWorld(true); } else v.airO = 0;
    if (Math.abs(v.lean.x) + Math.abs(v.lean.z) > .004 && p.st !== 'fall') { h.b.spine.rotateX(v.lean.z * .7); h.b.spine.rotateZ(-v.lean.x * .7); h.b.spine.updateMatrixWorld(true); }
    if (p.st === 'bump' || (p.st === 'move' && v.bump > 0)) { v.bump = p.st === 'bump' ? .25 : v.bump - dt; const k = p.st === 'bump' ? Math.sin(Math.PI * clamp(p.t / p.dur)) : 0; h.b.spine.rotateX(-.32 * k); h.b.spine.updateMatrixWorld(true); }
    if (p.st === 'stumble') { const k = Math.sin(Math.PI * clamp(p.t / p.dur)); h.b.spine.rotateZ((p.sdir || 1) * .42 * k); h.b.spine.rotateX(.25 * k); h.b.spine.updateMatrixWorld(true); }
    if (hold) this.handle(i, dt, yaw); else this.freeHands(i, dt, yaw);
    const eye = p.st === 'fall' ? null : this.posed ? this.cam.position : hold ? (p.st === 'shot' || p.st === 'finish' || Math.hypot(p.x, p.z) < 5 ? V(0, RIM_Y, 0) : V(o.x, 1.5, o.z)) : sim.ball.st === 'dribble' ? V(o.x, 1.15, o.z) : V(this.bp.x, this.bp.y, this.bp.z); a.lookAt(eye, eye ? .85 : 0, dt); a.shootLook = 0;
  }
  handle(i, dt, yaw) { // the ball belongs to this player: dribble it, carry it, or raise it to shoot
    const { sim } = this, p = sim.p[i], v = this.vs[i], a = this.a[i], h = this.h[i], fx = Math.sin(yaw), fz = Math.cos(yaw), W = (x, y, z) => V(v.x + fz * x + fx * z, y, v.z - fx * x + fz * z), hip = h.b.hips.getWorldPosition(V()).y, sp = Math.hypot(p.vx, p.vz), H = p.H; const s = p.shot;
    if (p.st === 'shot' || p.st === 'finish') {
      const S = p.st === 'shot' ? (v.side > 0 ? 'L' : 'R') : v.fin, O = S === 'L' ? 'R' : 'L', hand = h.b['hand' + S], q = hand.getWorldQuaternion(new THREE.Quaternion()), n = h.palm[S].clone().applyQuaternion(q), f = h.fingerDir[S].clone().applyQuaternion(q), hp = hand.getWorldPosition(V()); let t = hp.clone().addScaledVector(n, BALL_R + .022).addScaledVector(f, h.handLen * .85), wO = 0, wS = 0;
      if (p.st === 'shot') { const u = p.t / s.rel, chest = W(v.side * .10, hip + H * .20, .30), top = W(v.side * .09, h.b.head.getWorldPosition(V()).y + .20 + .16 * sm(.75, 1, u), .20); const k = sm(.30, .78, u); t = chest.lerp(top, k); wO = 1 - sm(.92, 1.02, u); wS = 1; }
      else if (s.kind === 'dunk') { const g = clamp((p.t - s.run) / s.T), rim = V(p.x * .28, RIM_Y + .20 - .10 * sm(.86, 1, g), p.z * .30), c0 = W(v.fin === 'R' ? -.16 : .16, hip + .30, .32), hi = W(v.fin === 'R' ? -.26 : .26, h.b.head.getWorldPosition(V()).y + .42, .02); t = c0.lerp(hi, sm(.10, .62, g)).lerp(rim, sm(.68, 1, g)); wS = 1; wO = 1 - sm(.30, .55, g); }
      else { const g = clamp((p.t - s.run) / s.T), c0 = W(v.fin === 'R' ? -.18 : .18, hip + .28, .32), hi = W(v.fin === 'R' ? -.16 : .16, h.b.head.getWorldPosition(V()).y + .52, .30); t = c0.lerp(hi, sm(.25, .95, g)); wS = 1; wO = 1 - sm(.35, .7, g); }
      if (s.kind === 'dunk') { const g = sm(.45, .95, (p.t - s.run) / s.T) * (p.t < s.hit + .24 ? 1 : 0); const sh = h.b['arm' + S].getWorldPosition(V()), L = sh.distanceTo(h.b['fore' + S].getWorldPosition(V())) + h.b['fore' + S].getWorldPosition(V()).distanceTo(hp); const want = t.y + .10, dh = Math.hypot(t.x - sh.x, t.z - sh.z), reach = sh.y + Math.sqrt(Math.max(.02, L * L * .97 - dh * dh)); const up = Math.max(0, want - reach) * g; if (up > 0) { h.b.hips.position.y += up; h.b.hips.updateMatrixWorld(true); } }
      const u0 = sm(0, .16, p.t); v.ball.lerpVectors(v.gather || this.bp, t, u0); if (u0 < 1 && !v.gather) v.ball.copy(this.bp).lerp(t, Math.min(1, dt * 18)); if (u0 >= 1) v.ball.copy(t); this.bp.copy(v.ball); const sideDir = W(1, 0, 0).sub(W(0, 0, 0)), fwd = V(fx, 0, fz), sg = S === 'L' ? 1 : -1, lift = p.st === 'finish' ? sm(.3, .9, (p.t - s.run) / s.T) : sm(.35, .8, p.t / s.rel);
      const dS = s.kind === 'dunk' ? fwd.clone().multiplyScalar(-.35).addScaledVector(V(0, 1, 0), .35 + .7 * lift).addScaledVector(sideDir, sg * .25).normalize() : fwd.clone().multiplyScalar(-.75).addScaledVector(V(0, -1, 0), .25 + .55 * lift).addScaledVector(sideDir, sg * (.75 - .55 * lift)).normalize(); const dO = sideDir.clone().multiplyScalar(-sg * .95).addScaledVector(fwd, -.18).addScaledVector(V(0, -1, 0), .12).normalize(); v.w[S] = Math.min(1, v.w[S] + dt * 12); v.w[O] = lerp(v.w[O], wO, Math.min(1, dt * 14)); a.handTo(S, v.ball, dS, BALL_R, v.w[S] * wS, .35); a.handTo(O, v.ball, dO, BALL_R, v.w[O], .5); h.setFingers(S, .42, .10); h.setFingers(O, .36, .12); v.ph = 0; return;
    }
    v.gather = null; v.side = p.hand === 'R' ? -1 : 1; const mv = p.st === 'dmove' ? p.move : null, u = p.st === 'dmove' ? clamp(p.t / p.dur) : 0, stopped = sim.phase === 'check'; let S = p.hand, bx, bz, by, top = lerp(hip * .94, hip * .84, sm(0, 3, sp)), out = .30 + H * .055; // body-local spot
    const rate = mv ? 0 : (1.55 + .22 * Math.min(sp, 6)); const p0 = v.ph; v.ph = (v.ph + dt * rate) % 1;
    const cyc = q => { const d = Math.abs(2 * q - 1); return BALL_R + (top - BALL_R) * (1 - (1 - d) * (1 - d)); }; let up;
    if (mv && MOVES[mv].swap && mv !== 'spin') { const from = p.moveFrom === 'R' ? -1 : 1, k = sm(.10, .80, u), q = clamp((u - .10) / .70), d = Math.abs(2 * q - 1), lowTop = top * .82; bx = lerp(from * out, -from * out, k); const mid = Math.sin(Math.PI * k); bz = mv === 'behind' ? lerp(.18, .16, k) - mid * .46 : .22 + mid * .20; by = BALL_R + (lowTop - BALL_R) * (1 - (1 - d) ** 2); S = u < .45 ? p.moveFrom : (p.moveFrom === 'R' ? 'L' : 'R'); v.ph = 0; up = d > .35; if (mv === 'behind') bx *= 1 + .1 * mid; }
    else if (mv === 'spin') { const sg = p.moveFrom === 'R' ? -1 : 1; bx = sg * (out * .82) * (u < .82 ? 1 : lerp(1, -1, (u - .82) / .18)); bz = .24; by = hip * .78; S = p.moveFrom; v.ph = 0; up = true; if (u > .5) { const q = clamp((u - .5) / .42), d = Math.abs(2 * q - 1); by = BALL_R + (hip * .78 - BALL_R) * (1 - (1 - d) ** 2); S = p.hand; } }
    else if (mv) { v.ph = (p0 + dt * 1.9) % 1; bx = v.side * out; bz = .20; by = cyc(v.ph); up = Math.abs(2 * v.ph - 1) > .3; }
    else { bx = v.side * out; bz = .20 + .085 * Math.min(sp, 6.5); if (stopped) bz = .22; by = cyc(v.ph); up = Math.abs(2 * v.ph - 1) > .3; if ((p0 < .5 && v.ph >= .5)) this.onBounce?.(p.x, p.z, .7 + sp * .06); }
    if (mv && MOVES[mv].swap && u > .42 && !v.bn) { v.bn = 1; this.onBounce?.(p.x, p.z, 1); } if (!mv) v.bn = 0;
    const T = W(bx, by, bz), k = Math.min(1, dt * (v.blend = Math.min(60, (v.blend || 14) + dt * 90))); if (this.bp.distanceTo(T) > 1.6) v.blend = 14; const py = this.bp.y; this.bp.x = lerp(this.bp.x, T.x, k); this.bp.z = lerp(this.bp.z, T.z, k); this.bp.y = v.blend > 40 ? T.y : lerp(this.bp.y, T.y, k); this.ball.rotateOnWorldAxis(V(fz, 0, -fx), (-7 - sp * 1.5) * dt * (this.bp.y < py ? 1 : .6));
    const hover = Math.max(this.bp.y, top - .24), hb = V(this.bp.x, hover, this.bp.z), O = S === 'L' ? 'R' : 'L', sg = S === 'L' ? 1 : -1, side = W(1, 0, 0).sub(W(0, 0, 0)), dir = V(0, 1, 0).addScaledVector(side, sg * .42).addScaledVector(V(fx, 0, fz), -.16); if (mv === 'behind') dir.addScaledVector(V(fx, 0, fz), -.35); dir.normalize(); v.w[S] = Math.min(1, v.w[S] + dt * 10); const rest = p.st === 'move' ? 1 - sm(.8, 2.6, sp) : 0; v.w[O] = lerp(v.w[O], rest, Math.min(1, dt * 7)); a.handTo(S, hb, dir, BALL_R, v.w[S], .55); if (v.w[O] > .02) a.handTo(O, W(-Math.sign(bx) * (.27 + H * .03), hip * .93, .24), side.clone().multiplyScalar(-sg * .55).add(V(0, .55, 0)).addScaledVector(V(fx, 0, fz), .25).normalize(), .05, v.w[O], .5); h.setFingers(S, up ? .34 : .26, .10); h.setFingers(O, .42, 0);
  }
  freeHands(i, dt) {
    const { sim } = this, p = sim.p[i], o = sim.p[1 - i], v = this.vs[i], a = this.a[i], h = this.h[i], b = this.bp, d = Math.hypot(o.x - p.x, o.z - p.z); v.blend = 14; v.gather = null; let wL = 0, wR = 0, t = null; const lead = v.lead = v.lead || 'R';
    if (p.st === 'jump' || (p.guard && o.st === 'shot' && d < 2.4)) { const up = p.st === 'jump' ? 1 : .85; t = V(p.x + Math.sin(p.yaw) * .32, p.reach + p.y - .10, p.z + Math.cos(p.yaw) * .32); if (sim.ball.st !== 'dribble' && b.distanceTo(t) < 1.1) t.lerp(b, .6); if (lead === 'R') wR = up; else wL = up; if (p.st === 'jump' && sim.ball.st !== 'held') { wR = wL = up; } }
    else if (p.st === 'steal') { const k = Math.sin(Math.PI * clamp(p.t / p.dur)); t = b.clone(); wR = k; }
    else if (p.st === 'shot' || p.st === 'finish') { if (p.shot?.kind === 'dunk' && p.t < (p.shot.hit + .26)) { t = V(0, RIM_Y + .02, .20).add(V(p.x * .3, 0, 0)); if (v.fin === 'L') wL = 1; else wR = 1; } }
    for (const [S, w] of [['L', wL], ['R', wR]]) { v.w[S] = lerp(v.w[S], w, Math.min(1, dt * (w > v.w[S] ? 16 : 9))); if (v.w[S] > .02 && t) { (v['tg' + S] ||= t.clone()).copy(t); } if (v.w[S] > .02 && v['tg' + S]) a.handTo(S, v['tg' + S], V(-Math.sin(p.yaw), .1, -Math.cos(p.yaw)).normalize(), .02, v.w[S], .4); h.setFingers(S, p.guard || p.st === 'jump' ? .10 : .42, p.guard ? .09 : 0); }
  }
  // ------------------------------------------------------------- frame
  render(dt, { cut = null } = {}) {
    const { sim } = this, b = sim.ball; this.time += dt; const free = b.st === 'shot' || b.st === 'loose'; for (let i = 0; i < sim.p.length; i++) if (sim.p[i].i !== sim.poss || free) this.player(i, dt); if (!free) this.player(sim.poss, dt);
    if (free) { this.fly = Math.min(1, (this.fly || 0) + dt * 9); const T = V(b.x, b.y, b.z); if (this.bp.distanceTo(T) > 2.5) this.bp.copy(T); else this.bp.lerp(T, lerp(.4, 1, this.fly)); const sp = Math.hypot(b.vx, b.vz); this.ball.rotateOnWorldAxis(V(b.vz, 0, -b.vx).normalize(), (b.st === 'shot' ? -9 : sp * 7) * dt); } else this.fly = 0; this.ball.position.copy(this.bp);
    const me = sim.p[this.me]; if (me) { this.ring.position.x = this.vs[this.me].x; this.ring.position.z = this.vs[this.me].z; this.ring.rotation.y = this.vs[this.me].yaw || 0; } this.ring.visible = !cut && !!me && !this.hideRing;
    this.arena.update(dt, this.bp, sim.clock, sim.p.map(p => p.score)); this.camera(dt, cut); this.draw();
  }
  draw() { this.cam.updateMatrixWorld(); this.arena.reflect(this.cam); if (this.comp) { this.grade.uniforms.uT.value = this.time % 1; this.comp.render(); } else this.r.render(this.scene, this.cam); }
  camera(dt, cut) {
    const { sim } = this, c = this.cam; if (cut) { cut(c, this); c.updateProjectionMatrix(); this.snap = true; return; }
    const o = sim.off, d = sim.p[1 - sim.poss], bx = this.bp.x, bz = this.bp.z, mx = lerp(o.x, d.x, .22), mz = lerp(o.z, d.z, .15); let P, L, f; const far = this.cam.aspect < 1 ? 1.45 : 1;
    if (this.camMode === 'broadcast') { P = V(15.8 * far, 6.6, lerp(6.8, mz, .35)); L = V(mx * .4, 1.25, lerp(4.4, mz, .55)); f = 29; } else if (this.camMode === 'low') { P = V(mx * .72, 2.75, Math.max(mz + 5.4 * far, 8.8)); L = V(mx * .42, 1.75, mz * .30); f = 42; } else { P = V(mx * .62, 3.75, Math.max(mz + 7.3 * far, 10.6)); L = V(mx * .50, 1.15, mz * .50); f = 33; } void bx; void bz;
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 3.4); this.snap = false; this.camP.lerp(P, k); this.camL.lerp(L, k); this.fov = lerp(this.fov, f, k); this.shakeT = Math.max(0, this.shakeT - dt * 2.2); const s = this.shakeT * this.shakeT * .11, t = this.time * 47; c.position.copy(this.camP).add(V(Math.sin(t) * s, Math.sin(t * 1.3 + 1) * s, 0)); c.up.set(0, 1, 0); c.lookAt(this.camL); if (Math.abs(c.fov - this.fov) > .01) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }
  adapt(ms) { this.avg = lerp(this.avg, Math.min(ms, 80), .03); this.ad = (this.ad || 0) + 1; if (this.ad < 90) return; this.ad = 0; const o = this.scale; if (this.avg > 21) this.scale = Math.max(.55, this.scale - .1); else if (this.avg < 14 && this.scale < 1) this.scale = Math.min(1, this.scale + .05); if (o !== this.scale) this.resize(); }
  project(v) { const q = v.clone().project(this.cam); return [(q.x * .5 + .5) * this.box.clientWidth, (-q.y * .5 + .5) * this.box.clientHeight]; }
  headPos(i) { return this.h[i].b.head.getWorldPosition(V()); }
  dispose() { this.ro.disconnect(); this.r.setAnimationLoop(null); this.h.forEach(h => h.dispose()); this.scene.traverse(o => { o.geometry?.dispose?.(); for (const m of [].concat(o.material || [])) { m.map?.dispose?.(); m.dispose?.(); } }); this.arena.rt?.dispose(); this.comp?.dispose(); this.rt?.dispose(); this.r.dispose(); this.r.forceContextLoss?.(); this.r.domElement.remove(); }
}
export { clipInfo };
