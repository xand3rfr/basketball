// Realistic players: MakeHuman (CC0) body + morphs, fitted clothes, painted skin, shell hair.
import * as THREE from 'three';
import { SHOE_COLORS, GEAR_COLORS } from '../data.js';
const BASE = new URL('../../assets/char/', import.meta.url).href;
let A = null, loading = null;
const maxAniso = 8;

const img = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + n)); i.src = BASE + n; });
function pixels(i, s) { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, s, s); return g.getImageData(0, 0, s, s).data; }

export function loadHumans() {
  return loading ||= (async () => {
    const [buf, afr, cau, asi, pos, mask, eye, brows, brows2, lashes, short02, short04] = await Promise.all([
      fetch(BASE + 'player.bin').then(r => { if (!r.ok) throw new Error('player.bin'); return r.arrayBuffer(); }),
      ...['skin_african.jpg', 'skin_caucasian.jpg', 'skin_asian.jpg', 'headpos.png', 'headmask.png', 'eye.jpg', 'brows.webp', 'brows2.webp', 'lashes.webp', 'short02.webp', 'short04.webp'].map(img)]);
    const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n;
    const f32 = (p, c) => new Float32Array(buf.slice(o + p, o + p + c * 4)), u16 = (p, c) => new Uint16Array(buf.slice(o + p, o + p + c * 2)), u8 = (p, c) => new Uint8Array(buf.slice(o + p, o + p + c));
    const M = {};
    for (const [k, m] of Object.entries(h.meshes)) M[k] = { nv: m.nv, idx: u16(m.idx, m.nv * 3), w: f32(m.w, m.nv * 3), off: f32(m.off, m.nv * 3), uv: f32(m.uv, m.nv * 2), tri: u16(m.tri, m.nt * 3), bi: u8(m.bi, m.nv * 4), bw: u8(m.bw, m.nv * 4), edge: m.edge !== undefined ? f32(m.edge, m.nv) : null };
    for (const k of ['jersey', 'shorts']) split(M[k]);
    const morphs = {};
    for (const [k, m] of Object.entries(h.morphs)) morphs[k] = { i: u16(m.i, m.n), d: new Int16Array(buf.slice(o + m.d, o + m.d + m.n * 6)), s: m.s / 32767, j: m.j };
    A = { h, M, morphs, src: f32(h.src, h.nsrc * 3), skins: { african: afr, caucasian: cau, asian: asi }, headPos: pixels(pos, 1024), headMask: pixels(mask, 1024), eye, brows, brows2, lashes, short02, short04 };
    A.names = h.bones.map(b => b[0]); A.bi = Object.fromEntries(A.names.map((b, i) => [b, i]));
    return A;
  })();
}

function split(m) {
  const { nv, tri } = m, seen = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a); for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) { const q = key(tri[t + k], tri[t + (k + 1) % 3]); seen.set(q, (seen.get(q) || 0) + 1); }
  const mid = new Map(), list = [], out = []; for (const [q, n] of seen) { const a = Math.floor(q / 65536), b = q % 65536; if (n > 1 && m.edge[a] < .002 && m.edge[b] < .002) { mid.set(q, nv + list.length); list.push([a, b]); } } if (!list.length) return;
  const cut = (a, b, c) => { for (const [x, y, z] of [[a, b, c], [b, c, a], [c, a, b]]) { const v = mid.get(key(x, y)); if (v !== undefined) { cut(x, v, z); cut(v, y, z); return; } } out.push(a, b, c); }; for (let t = 0; t < tri.length; t += 3) cut(tri[t], tri[t + 1], tri[t + 2]);
  const n = nv + list.length, grow = (A_, w) => { const o = new A_.constructor(n * w); o.set(A_); return o; }, uv = grow(m.uv, 2), bi = grow(m.bi, 4), bw = grow(m.bw, 4), edge = grow(m.edge, 1); list.forEach(([a, b], i) => { const v = nv + i; for (let k = 0; k < 2; k++) uv[v * 2 + k] = Math.abs(m.uv[a * 2] - m.uv[b * 2]) > .5 ? m.uv[a * 2 + k] : (m.uv[a * 2 + k] + m.uv[b * 2 + k]) / 2; const W = {}; for (const q of [a, b]) for (let k = 0; k < 4; k++) W[m.bi[q * 4 + k]] = (W[m.bi[q * 4 + k]] || 0) + m.bw[q * 4 + k]; const top = Object.entries(W).sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((x, y) => x + y[1], 0); top.forEach(([j, w], k) => { bi[v * 4 + k] = j; bw[v * 4 + k] = Math.round(w / sum * 255); }); edge[v] = .024; });
  Object.assign(m, { tri: new Uint16Array(out), uv, bi, bw, edge, mid: list });
}

// ---------------------------------------------------------------- helpers
export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const rgb = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lum = c => { const [r, g, b] = rgb(c); return (.3 * r + .59 * g + .11 * b) / 255; };
let _noise; // tileable value noise, 256x256
function noiseTex() {
  if (_noise) return _noise;
  const s = 256, d = new Uint8Array(s * s * 4), r = rng(7), g = Array.from({ length: s * s }, r);
  const at = (x, y) => g[((y + s) % s) * s + ((x + s) % s)];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (y * s + x) * 4; d[i] = at(x, y) * 255; d[i + 1] = (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4 * 255; let f = 0; for (let o = 1, a = .5; o <= 4; o++, a /= 2) { const k = 1 << (6 - o), X = x / k, Y = y / k, x0 = Math.floor(X), y0 = Math.floor(Y), u = X - x0, v = Y - y0, m = s / k, q = (a_, b_) => g[((b_ % m) * 3 + o * 11) % s * s + ((a_ % m) * 5 + o) % s]; f += a * ((q(x0, y0) * (1 - u) + q(x0 + 1, y0) * u) * (1 - v) + (q(x0, y0 + 1) * (1 - u) + q(x0 + 1, y0 + 1) * u) * v); } d[i + 2] = f * 255; d[i + 3] = 255; }
  _noise = new THREE.DataTexture(d, s, s); _noise.wrapS = _noise.wrapT = THREE.RepeatWrapping; _noise.magFilter = THREE.LinearFilter; _noise.minFilter = THREE.LinearMipmapLinearFilter; _noise.generateMipmaps = true; _noise.needsUpdate = true;
  return _noise;
}
const canvasTex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t; };
const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

// ---------------------------------------------------------------- body shape
function shape(build) {
  const { h, morphs, src, bi } = A, b = build.body, key = `${build.identity?.first}${build.identity?.last}`;
  const r = rng(hash(key + (build.look?.skin || ''))), H = b.height * .0254, tone = lum(build.look?.skin || '#8f5b37');
  const w = {}, add = (k, v) => { if (v > 0) w[k] = (w[k] || 0) + v; }, both = (k, v) => v >= 0 ? add(k + '+', v) : add(k + '-', -v);
  const dark = sm(.62, .40, tone); add('african', dark); add('caucasian', (1 - dark)); // both target the neutral mix
  const bmi = b.weight * .4536 / (H * H), t = b.bodyType, heavy = (bmi - 24.2) / 7;
  add('muscle', { Slim: .16, Lean: .32, Athletic: .68, Muscular: .95, Stocky: .6 }[t] ?? .5);
  if (heavy > 0) { add('heavy', clamp(heavy * (t === 'Stocky' ? .6 : .28), 0, .7)); add('muscle', clamp(heavy * .25, 0, .25)); } else add('lean', clamp(-heavy * .5 + (t === 'Slim' ? .15 : 0), 0, .6));
  const fc = build.look?.face || {}, q = fc.p ? rng(hash('face' + fc.p) + 5) : r, g = () => (q() + q() + q() - 1.5) * .95, FW = { noseW: .6, noseLen: .6, nostril: .6, chinW: .7, chinH: .7, jaw: .8, headW: .6, mouthW: .7, eyeSize: .7, cheekbone: .8 };
  for (const k of ['noseW', 'noseLen', 'noseD', 'nostril', 'noseHump', 'chinW', 'chinH', 'chinP', 'jaw', 'headW', 'headD', 'mouthW', 'upperLip', 'lowerLip', 'eyeSize', 'cheekbone']) both(k, clamp(g() * (fc.p ? 1.0 : .62) + (fc[k] || 0) * (FW[k] || 0) + (/Lip$/.test(k) ? (fc.lips || 0) * .75 : 0), -1, 1));
  add('headFat-', .25 + q() * .3); add(['head_square', 'head_oval', 'head_rectangular', 'head_triangular', 'head_round'][Math.floor(q() * 5)], .25 + q() * .35);
  const P = src.slice(), J = h.joints.map(j => j.slice());
  for (const [k, v] of Object.entries(w)) { const m = morphs[k]; if (!m) continue; const s = m.s * v; for (let q = 0; q < m.i.length; q++) { const p = m.i[q] * 3; P[p] += m.d[q * 3] * s; P[p + 1] += m.d[q * 3 + 1] * s; P[p + 2] += m.d[q * 3 + 2] * s; } for (const [i, x, y, z] of m.j) { J[i][0] += x * v; J[i][1] += y * v; J[i][2] += z * v; } }
  // proportions: long limbs for tall players, wingspan sets the arm length
  const s = H / 1.735, tall = s - 1.1, headS = Math.pow(s, .30) * 1.0, legS = s * (1.035 + tall * .12), torS = s * (.965 - tall * .10), girth = Math.pow(s, .75);
  const shoulder = J[bi.armL][0], arm = Math.hypot(...[0, 1, 2].map(i => J[bi.armL][i] - J[bi.foreL][i])) + Math.hypot(...[0, 1, 2].map(i => J[bi.foreL][i] - J[bi.handL][i])), hand = .185;
  const armS = clamp((b.wingspan * .0254 / 2 - shoulder * girth * 1.02 - hand * Math.pow(s, .8)) / arm, .85 * s, 1.32 * s);
  const S = A.names.map(n => { const b_ = n.replace(/[LR]$/, ''); if (b_ === 'head') return [headS, headS]; if (b_ === 'neck') return [torS, (headS + girth) / 2]; if (['arm', 'fore', 'tw'].includes(b_)) return [armS, girth * .98]; if (b_ === 'hand' || /^f\d/.test(b_)) return [Math.pow(s, .8), Math.pow(s, .75)]; if (['thigh', 'shin', 'short'].includes(b_)) return [legS, girth * .98]; if (b_ === 'foot' || b_ === 'toe') return [Math.pow(s, .8), Math.pow(s, .8)]; if (b_ === 'clav') return [girth * 1.02, girth * 1.02]; return [torS, girth]; });
  const kid = { arm: 'fore', fore: 'hand', tw: 'hand', thigh: 'shin', short: 'shin', shin: 'foot' };
  const X = A.names.map((n, i) => { const b_ = n.replace(/[LR]$/, ''), c = kid[b_]; let d = [0, 1, 0]; if (c) { const q = bi[c + n.slice(-1)]; d = [0, 1, 2].map(k => J[q][k] - J[i][k]); const l = Math.hypot(...d); d = d.map(v => v / l); } return d; });
  const scale = (i, x, y, z) => { const [a, l] = S[i], d = X[i], t_ = (x * d[0] + y * d[1] + z * d[2]) * (a - l); return [x * l + d[0] * t_, y * l + d[1] * t_, z * l + d[2] * t_]; };
  const J2 = []; h.bones.forEach(([n, p], i) => { if (p < 0) { J2.push([0, 0, 0]); return; } const o = scale(/^(thigh|short)/.test(n) ? bi.hips : p, J[i][0] - J[p][0], J[i][1] - J[p][1], J[i][2] - J[p][2]); J2.push([J2[p][0] + o[0], J2[p][1] + o[1], J2[p][2] + o[2]]); });
  // ground the figure: ankle height scales with the foot
  const lift = J[bi.footL][1] * S[bi.footL][0] + .012 - J2[bi.footL][1]; for (const j of J2) j[1] += lift;
  const base = Math.abs(J2[bi.hips][0]); void base;
  return { P, J, J2, scale, H, tone };
}
function skinPositions(sh, m) { // reference points -> positions in the new bind pose
  const { P, J, J2, scale } = sh, out = new Float32Array(m.nv * 3);
  for (let v = 0; v < m.nv; v++) {
    let x = m.off[v * 3], y = m.off[v * 3 + 1], z = m.off[v * 3 + 2];
    for (let k = 0; k < 3; k++) { const i = m.idx[v * 3 + k] * 3, w = m.w[v * 3 + k]; x += P[i] * w; y += P[i + 1] * w; z += P[i + 2] * w; }
    for (let k = 0; k < 4; k++) { const w = m.bw[v * 4 + k] / 255; if (!w) continue; const b = m.bi[v * 4 + k], q = scale(b, x - J[b][0], y - J[b][1], z - J[b][2]); out[v * 3] += w * (J2[b][0] + q[0]); out[v * 3 + 1] += w * (J2[b][1] + q[1]); out[v * 3 + 2] += w * (J2[b][2] + q[2]); }
  }
  return out;
}
function weldNormals(p, tri) {
  const n = p.length / 3, id = new Int32Array(n), key = new Map(), acc = [];
  for (let i = 0; i < n; i++) { const k = `${Math.round(p[i * 3] * 2e4)},${Math.round(p[i * 3 + 1] * 2e4)},${Math.round(p[i * 3 + 2] * 2e4)}`; let j = key.get(k); if (j === undefined) { j = acc.length / 3; key.set(k, j); acc.push(0, 0, 0); } id[i] = j; }
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [tri[t], tri[t + 1], tri[t + 2]]) { const j = id[q] * 3; acc[j] += nx; acc[j + 1] += ny; acc[j + 2] += nz; } }
  const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const j = id[i] * 3, l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1; o[i * 3] = acc[j] / l; o[i * 3 + 1] = acc[j + 1] / l; o[i * 3 + 2] = acc[j + 2] / l; } return o;
}
function geometry(sh, m) {
  const g = new THREE.BufferGeometry(); let p = skinPositions(sh, m); if (m.mid) { const e = new Float32Array(p.length + m.mid.length * 3); e.set(p); m.mid.forEach(([a, b], i) => { for (let k = 0; k < 3; k++) e[p.length + i * 3 + k] = (p[a * 3 + k] + p[b * 3 + k]) / 2; }); p = e; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(weldNormals(p, m.tri), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(m.bi, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(m.bw, 4, true));
  g.setIndex(new THREE.BufferAttribute(m.tri, 1)); return g;
}

// ---------------------------------------------------------------- hair layout, in normalized head space
// q = [x 0..1, y 0..1 chin->crown, z 0..1 back->front]
export function scalpAmount(x, y, z) { // >0 inside the hairline
  const s = Math.abs(x - .5) * 2; // 0 centre, 1 ears
  const front = .815 - .035 * s, side = .56, back = .22;
  const line = z > .80 ? front : z > .60 ? side + (front - side) * sm(.60, .80, z) : z > .40 ? side : back + (side - back) * sm(.12, .40, z);
  return y - line;
}
function beardAmount(x, y, z, style) {
  const s = Math.abs(x - .5) * 2, jaw = sm(.42, .32, y + .07 * (1 - sm(.35, .75, s)) - .08 * sm(.5, .8, s)) * sm(.44, .56, z) * sm(.0, .07, y), lip = Math.hypot((x - .5) / .16, (y - .262) / .043), clear = sm(.92, 1.12, lip);
  const mus = sm(.036, .020, Math.abs(y - .333 + s * s * .12)) * sm(.36, .28, s) * sm(.8, .86, z), soul = sm(.09, .05, Math.abs(x - .5)) * sm(.24, .21, y), goat = sm(.40, .30, s) * sm(.36, .30, y) * sm(.7, .76, z), side = sm(.60, .68, s) * sm(.60, .50, y) * sm(.42, .52, z);
  const strap = Math.max(side, jaw * sm(.13, .07, y - .06 * s));
  const v = { None: 0, Stubble: Math.max(jaw, mus) * .5, Mustache: mus, Goatee: Math.max(mus, goat), 'Chin Strap': Math.max(strap, mus * .7), 'Full Beard': Math.max(jaw, mus, side), 'Big Beard': Math.max(jaw, mus, side), 'Short Boxed': Math.max(jaw, mus, side) * .78, 'Soul Patch': Math.max(soul, jaw * .28) }[style] || 0;
  return v * clear;
}
const HAIR = { // length in metres as a function of head position
  'Bald': null, 'Buzz Cut': { len: () => .0035, paint: .8 }, 'Low Fade': { len: (x, y, z) => .003 + .017 * sm(.60, .80, y), paint: .9, fade: 1 }, 'Waves': { len: () => .003, paint: .95, waves: 1 },
  'High Top': { len: (x, y) => .004 + .075 * sm(.74, .92, y), paint: .9, fade: 1, up: 1 }, 'Afro': { len: (x, y) => .035 + .035 * sm(.4, .8, y), paint: 1, curl: .8 },
  'Curly Top': { len: (x, y) => .003 + .042 * sm(.68, .84, y), paint: .9, fade: 1, curl: .55 }, 'Mohawk': { len: (x, y) => .003 + .045 * sm(.24, .14, Math.abs(x - .5)) * sm(.4, .7, y), paint: .8, fade: 1 },
  'Cornrows': { len: x => .002 + .009 * Math.pow(Math.abs(Math.sin(x * Math.PI * 9)), 1.2), paint: .75, rows: 9 }, 'Twists': { len: () => .006, paint: .95, locks: [.055, .008] }, 'Dreads': { len: () => .006, paint: .95, locks: [.15, .009] },
  'Mini Afro': { len: (x, y) => .014 + .016 * sm(.4, .8, y), paint: 1, fade: 1, curl: .8 }, 'Frohawk': { len: (x, y) => .004 + .05 * sm(.30, .20, Math.abs(x - .5)) * sm(.5, .78, y), paint: .85, fade: 1, curl: .8 }, 'Short Twists': { len: () => .005, paint: .95, locks: [.032, .0065] }, 'Long Dreads': { len: () => .006, paint: .95, locks: [.21, .008] },
  'Man Bun': { len: () => .009, paint: .95, bun: 1 }, 'Short Crop': { card: 'short04', paint: .9 }, 'Side Part': { card: 'short02', paint: .9 },
};
function skinTexture(build, size) {
  const L = build.look, tone = lum(L.skin), kind = tone < .5 ? 'african' : tone < .64 ? 'asian' : 'caucasian', im = A.skins[kind], [c, g] = mk(size);
  g.drawImage(im, 0, 0, size, size);
  const d = g.getImageData(0, 0, size, size), p = d.data, ref = { african: [98, 62, 45], caucasian: [225, 168, 137], asian: [202, 157, 130] }[kind], tgt = rgb(L.skin).map((v, i) => v * (1 - Math.max(0, tone - .5) * [.42, .52, .56][i])), k = [1, 1, 1];
  for (let i = 0; i < 3; i++) k[i] = tgt[i] / ref[i];
  const kl = (k[0] * .4 + k[1] * .4 + k[2] * .2); for (let i = 0; i < 3; i++) k[i] = kl * .55 + k[i] * .45;
  const hc = rgb(HEX_HAIR[L.hairColor] || '#141010'), hb = ['Neon', 'Bleached'].includes(L.hairColor) ? [28, 20, 16] : hc, H = HAIR[L.hair], r = rng(5), x0 = Math.floor(size * .63), f = 1024 / size, hair = H?.paint || 0;
  for (let i = 0; i < p.length; i += 4) { p[i] *= k[0]; p[i + 1] *= k[1]; p[i + 2] *= k[2]; }
  for (let y = Math.floor(size * .14); y < size * .87; y++) for (let x = x0; x < size; x++) {
    const m = (Math.floor(y * f) * 1024 + Math.floor(x * f)) * 4; if (A.headMask[m] < 128) continue;
    const X = A.headPos[m] / 255, Y = A.headPos[m + 1] / 255, Z = A.headPos[m + 2] / 255; let a = 0;
    if (hair) { const s = scalpAmount(X, Y, Z) + (r() - .5) * .022; a = sm(-.004, .022, s) * hair; if (H.fade) a *= .22 + .78 * sm(.40, .72, Y + (Z < .4 ? .06 : 0)); if (H.rows) a *= .35 + .65 * Math.pow(Math.abs(Math.sin(X * Math.PI * H.rows)), .7); if (H.waves) a *= .78 + .22 * Math.sin(Math.hypot((X - .5) * 1.1, Y - .93, (Z - .3) * 1.2) * 85); }
    const be = beardAmount(X, Y, Z, L.facialHair); if (be > 0) a = Math.max(a, be * (.50 + .42 * r()));
    if (a > .01) { a *= .80 + .2 * r(); const i = (y * size + x) * 4; for (let q = 0; q < 3; q++) p[i + q] = p[i + q] * (1 - a) + (be > .01 && Y < .5 ? hb : hc)[q] * a; }
  }
  g.putImageData(d, 0, 0); return canvasTex(c);
}
const HEX_HAIR = { Black: '#15100e', 'Dark Brown': '#2a1a12', Brown: '#4e3322', Blonde: '#b8925a', Bleached: '#dccfae', Red: '#7a3219', Gray: '#8a8a8a', Neon: '#39ff14' };

// ---------------------------------------------------------------- kit
export function jerseyCanvas(kit, size = 1024) {
  const [c, g] = mk(size), { main, trim, team = 'LEGENDS', number = '0', name = '' } = kit;
  g.fillStyle = main; g.fillRect(0, 0, size, size);
  for (const x of [0, .5, 1]) { g.fillStyle = trim; g.fillRect(size * (x === .5 ? .25 : .75) - size * .018, size * .42, size * .036, size); } // side panels
  const dark = lum(main) < .45 ? '#ffffff' : '#111318', out = trim;
  const put = (t, x, y, px, arc = 0, ls = 0) => { g.font = `900 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const ws = [...t].map(q => g.measureText(q).width + ls), W = ws.reduce((a, b) => a + b, 0); let u = -W / 2; [...t].forEach((q, i) => { const m = u + ws[i] / 2, dy = arc * (m / (W / 2)) ** 2 * px * .22; g.save(); g.translate(x + m, y + dy); g.rotate(arc * m / (W / 2) * .12); g.strokeStyle = out; g.lineWidth = px * .11; g.strokeText(q, 0, 0); g.fillStyle = dark; g.fillText(q, 0, 0); g.restore(); u += ws[i]; }); };
  // v: 0 hem .. 1 shoulder; canvas y is flipped. front is u=.5, back wraps u=0/1
  put(team, size * .5, size * .40, size * .078, 1, 1); put(number, size * .5, size * .545, size * .20);
  for (const x of [0, size]) { put(name.toUpperCase().slice(0, 12), x, size * .275, size * .078, .6, 2); put(number, x, size * .455, size * .285); }
  return c;
}
function shortsCanvas(kit, size = 512) { const [c, g] = mk(size); g.fillStyle = kit.main; g.fillRect(0, 0, size, size); g.fillStyle = kit.trim; g.fillRect(0, 0, size, size * .075); for (const u of [.25, .75]) { g.beginPath(); g.moveTo(size * (u - .02), 0); g.lineTo(size * (u + .02), 0); g.lineTo(size * (u + .05), size); g.lineTo(size * (u - .05), size); g.fill(); } return c; }
let _wrk; // cloth wrinkles + knit normal map
function clothNormal() {
  if (_wrk) return _wrk; const s = 512, [c, g] = mk(s), h = new Float32Array(s * s), r = rng(11);
  for (let k = 0; k < 46; k++) { const x0 = r() * s, y0 = r() * s, a = Math.PI / 2 + (r() - .5) * 1.1, L = 60 + r() * 150, w = 7 + r() * 13, am = (r() < .5 ? -1 : 1) * (.5 + r()) * 2.6; for (let y = -L; y < L; y += 1) for (let x = -w * 2; x < w * 2; x += 1) { const q = Math.exp(-x * x / (w * w)) * Math.cos(y / L * Math.PI / 2) ** 2 * am, bx = x + Math.sin(y / L * 2 + k) * 14, X = (Math.round(x0 + Math.cos(a) * y - Math.sin(a) * bx) % s + s) % s, Y = (Math.round(y0 + Math.sin(a) * y + Math.cos(a) * bx) % s + s) % s; h[Y * s + X] = h[Y * s + X] * .55 + (h[Y * s + X] + q) * .45; } }
  for (let k = 0; k < 3; k++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = y * s + x; h[i] = (h[i] * 2 + h[y * s + (x + 1) % s] + h[((y + 1) % s) * s + x] + h[y * s + (x + s - 1) % s] + h[((y + s - 1) % s) * s + x]) / 6; }
  const d = g.createImageData(s, s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = y * s + x, nx = (h[y * s + (x + s - 1) % s] - h[y * s + (x + 1) % s]) * 1.6 + ((x % 4 < 2) ? .05 : -.05), ny = (h[((y + s - 1) % s) * s + x] - h[((y + 1) % s) * s + x]) * 1.6 + ((y % 4 < 2) ? .05 : -.05), l = Math.hypot(nx, ny, 1); d.data.set([(nx / l * .5 + .5) * 255, (ny / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i * 4); }
  g.putImageData(d, 0, 0); _wrk = canvasTex(c, false); _wrk.wrapS = _wrk.wrapT = THREE.RepeatWrapping; _wrk.repeat.set(2, 1.4); return _wrk;
}
function shoeCanvas(col, accent, style = 'Classic') { // painted over the MakeHuman shoe UV layout; original design
  const s = 1024, [c, g] = mk(s), P = pts => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * s, y * s)); g.closePath(); g.fill(); };
  const light = lum(col) > .5; g.fillStyle = col; g.fillRect(0, 0, s, s); g.fillStyle = light ? '#dfe2e6' : '#f3f3f3'; g.fillRect(.24 * s, 0, .75 * s, .30 * s); // outsole
  g.strokeStyle = accent; g.lineWidth = 8; for (let i = 0; i < 16; i++) { g.beginPath(); for (let x = 0; x <= 10; x++) g.lineTo((.27 + x * .07) * s, (.03 + i * .017 + (x % 2) * .012) * s); g.stroke(); }
  g.fillStyle = '#f4f4f4'; g.fillRect(.76 * s, .84 * s, .24 * s, .16 * s); // sock
  g.strokeStyle = light ? '#e9ebee' : '#ffffff'; g.lineWidth = .045 * s; g.beginPath(); g.moveTo(.09 * s, .42 * s); g.quadraticCurveTo(.22 * s, .93 * s, .5 * s, .955 * s); g.quadraticCurveTo(.78 * s, .93 * s, .9 * s, .42 * s); g.stroke(); // midsole
  g.fillStyle = g.strokeStyle = accent; const M = pts => { P(pts); P(pts.map(([x, y]) => [1 - x, y])); }, r = rng(9);
  if (style === 'Classic') M([[.12, .50], [.34, .60], [.32, .66], [.17, .62]]); else if (style === 'Bolt') M([[.10, .46], [.25, .52], [.22, .60], [.37, .62], [.20, .80], [.24, .67], [.11, .63]]);
  else if (style === 'Stripes') for (let i = 0; i < 3; i++) M([[.10 + i * .085, .44 + i * .02], [.145 + i * .085, .45 + i * .02], [.21 + i * .07, .80], [.17 + i * .07, .80]]);
  else if (style === 'Wave') { g.lineWidth = 20; for (let k = 0; k < 3; k++) for (const m of [0, 1]) { g.beginPath(); for (let i = 0; i <= 20; i++) { const x = .07 + i * .0145; g.lineTo((m ? 1 - x : x) * s, (.50 + k * .075 + Math.sin(i * .75) * .022) * s); } g.stroke(); } }
  else if (style === 'Fade') { const G = g.createLinearGradient(0, .42 * s, 0, .9 * s); G.addColorStop(0, accent + '00'); G.addColorStop(1, accent); g.fillStyle = G; g.fillRect(0, .42 * s, .76 * s, .5 * s); }
  else for (let i = 0; i < 240; i++) { g.beginPath(); g.arc((.05 + r() * .9) * s, (.36 + r() * .46) * s, 2 + r() ** 4 * 22, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.25)'; P([[.34, .50], [.66, .50], [.60, .78], [.40, .78]]); g.strokeStyle = light ? '#ffffff' : accent; g.lineWidth = 11; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(.37 * s, (.53 + i * .042) * s); g.lineTo(.63 * s, (.545 + i * .042) * s); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < 9; y++) for (let x = 0; x < 12; x++) { g.beginPath(); g.arc((.40 + x * .018) * s, (.80 + y * .015) * s, 3, 0, 7); g.fill(); }
  return canvasTex(c);
}
const _tats = {};
function tattooTex(style = 'Mixed') {
  if (_tats[style]) return _tats[style]; const only = { Script: [4], Tribal: [3, 5], Roses: [0, 1], Geometric: [2, 6] }[style];
  const s = 512, [c, g] = mk(s), r = rng(21); g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); g.strokeStyle = g.fillStyle = '#17181c'; g.lineCap = 'round';
  for (let k = 0; k < 34; k++) { const x = r() * s, y = r() * s, R = 16 + r() * 34, t = only ? only[k % only.length] : k % 5; g.lineWidth = 2 + r() * 3; g.save(); g.translate(x, y); g.rotate(r() * 6.3); if (t === 0) for (let i = 0; i < 7; i++) { g.rotate(Math.PI * 2 / 7); g.beginPath(); g.ellipse(R * .55, 0, R * .45, R * .2, 0, 0, 7); g.stroke(); } else if (t === 1) { g.beginPath(); for (let a = 0; a < 14; a += .3) g.lineTo(Math.cos(a) * a * R / 14, Math.sin(a) * a * R / 14); g.stroke(); } else if (t === 2) { g.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? R * .4 : R; g.lineTo(Math.cos(i * .628) * q, Math.sin(i * .628) * q); } g.closePath(); g.fill(); } else if (t === 3) for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(-R, i * 7 - 20); g.quadraticCurveTo(0, i * 7 - 45, R, i * 7 - 20); g.stroke(); } else if (t === 5) { g.beginPath(); g.moveTo(-R, 0); g.quadraticCurveTo(0, -R * 1.1, R, 0); g.quadraticCurveTo(0, -R * .35, -R, 0); g.fill(); } else if (t === 6) { for (let i = 1; i < 4; i++) { g.beginPath(); for (let a = 0; a < 4; a++) g.lineTo(Math.cos(a * 2.0944) * R * i / 3, Math.sin(a * 2.0944) * R * i / 3); g.stroke(); } } else { g.font = `italic 700 ${R}px Georgia, serif`; g.fillText(['Family', 'Loyalty', 'Blessed', 'Legend'][k % 4], -R, 0); } g.restore(); }
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return (_tats[style] = t);
}

// skin shading: soft warm terminator, fine pores, sweat sheen
function skinMaterial(map, low, tat) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: .56, metalness: 0 });
  m.onBeforeCompile = s => {
    s.uniforms.uN = { value: noiseTex() }; s.uniforms.uInk = { value: tattooTex(tat) }; s.uniforms.uSweat = m.userData.sweat;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ink; varying float vInk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvInk = ink;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uN; uniform sampler2D uInk; uniform float uSweat; varying float vInk;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n if (vInk > .02) { float k = 1. - texture2D(uInk, vMapUv * 5.).r; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .16 + vec3(.004,.006,.012), k * smoothstep(.05, .6, vInk) * .88); }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n float nz = texture2D(uN, vMapUv * 34.).b; float nf = texture2D(uN, vMapUv * 7.).g; roughnessFactor = clamp(roughnessFactor + (nf - .5) * .10 - uSweat * smoothstep(.3, .75, nz) * .16, .3, .9);')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.055, .016, .008) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.) * 2.;');
  };
  m.userData.sweat = { value: low ? .3 : .7 }; return m;
}
function clothMaterial(map, trim, width) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: .78, metalness: 0, side: THREE.DoubleSide, normalMap: clothNormal(), normalScale: new THREE.Vector2(.55, .55) });
  m.onBeforeCompile = s => {
    s.uniforms.uTrim = { value: new THREE.Color(trim) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float edge; varying float vEdge;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge = edge;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEdge; uniform vec3 uTrim;').replace('#include <map_fragment>', `#include <map_fragment>\n { float e = smoothstep(${width}, ${width} - .0015, vEdge); float l = step(${width} * .42, vEdge) * step(vEdge, ${width} * .62); diffuseColor.rgb = mix(diffuseColor.rgb, mix(uTrim, vec3(.92), l), e); if (!gl_FrontFacing) diffuseColor.rgb *= .45; }`);
  }; return m;
}
// ---------------------------------------------------------------- accessories: skinned shells lifted off the body
const bandAt = (x, y, z) => .040 - Math.abs(y - (.60 + .150 * sm(.10, .90, z)));
function gearShell(bodyGeo, amount, lift, color) { // amount(v) > 0 is covered; the edge is cut per pixel so it stays clean
  const m = A.M.body, P = bodyGeo.attributes.position.array, N = bodyGeo.attributes.normal.array, d = new Float32Array(m.nv), tris = []; for (let v = 0; v < m.nv; v++) d[v] = amount(v, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  for (let t = 0; t < m.tri.length; t += 3) { const [a, b, c] = [m.tri[t], m.tri[t + 1], m.tri[t + 2]]; if (Math.min(d[a], d[b], d[c]) > -5 && Math.max(d[a], d[b], d[c]) > 0) tris.push(a, b, c); } if (!tris.length) return null;
  const ids = [...new Set(tris)], re = new Map(ids.map((v, i) => [v, i])), g = new THREE.BufferGeometry(), at = (n, w, f, C = Float32Array) => { const o = new C(ids.length * w); ids.forEach((v, i) => { for (let k = 0; k < w; k++) o[i * w + k] = f(v, k); }); g.setAttribute(n, new THREE.BufferAttribute(o, w, C === Uint8Array && n === 'skinWeight')); };
  at('position', 3, (v, k) => P[v * 3 + k] + N[v * 3 + k] * lift); at('normal', 3, (v, k) => N[v * 3 + k]); at('uv', 2, (v, k) => m.uv[v * 2 + k]); at('gd', 1, v => d[v]); at('skinIndex', 4, (v, k) => m.bi[v * 4 + k], Uint8Array); at('skinWeight', 4, (v, k) => m.bw[v * 4 + k], Uint8Array); g.setIndex(tris.map(v => re.get(v)));
  const mat = new THREE.MeshStandardMaterial({ color, roughness: .8, side: THREE.DoubleSide }); mat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float gd; varying float vGd;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGd = gd;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGd;').replace('#include <map_fragment>', 'if (vGd < 0.) discard; diffuseColor.rgb *= gl_FrontFacing ? mix(.72, 1., smoothstep(0., .02, vGd)) : .4;'); }; return new THREE.SkinnedMesh(g, mat);
}
function limbAt(sh, names, v, x, y, z) { // 0 shoulder/hip .. 1 elbow/knee .. 2 wrist/ankle
  const m = A.M.body; let w = 0; for (let k = 0; k < 4; k++) if (names[3].test(A.names[m.bi[v * 4 + k]])) w += m.bw[v * 4 + k]; if (w < 100) return null; const [a, b, c] = names.slice(0, 3).map(n => sh.J2[A.bi[n]]), pr = (p, q) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; return ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2); }, u1 = pr(b, c), u0 = pr(a, b); return u1 > 0 ? 1 + u1 : Math.min(1, u0);
}
function gearMeshes(sh, bodyGeo, eyeGeo, L) {
  const out = [], color = GEAR_COLORS[L.gearColor] || '#16161a', m = A.M.body, [lo, hi] = A.h.headBox, headB = A.bi.head, put = x => x && out.push(x), nq = v => { const i = m.idx[v * 3] * 3; return [0, 1, 2].map(k => (A.src[i + k] - lo[k]) / (hi[k] - lo[k])); };
  const limb = (side, arm, a, b, lift) => { const s = side === 'Left' ? 'L' : 'R', names = arm ? ['arm' + s, 'fore' + s, 'hand' + s, new RegExp(`^(arm|fore|tw|hand)${s}$`)] : ['thigh' + s, 'shin' + s, 'foot' + s, new RegExp(`^(thigh|short|shin|foot)${s}$`)]; put(gearShell(bodyGeo, (v, x, y, z) => { const u = limbAt(sh, names, v, x, y, z); return u === null ? -9 : Math.min(u - a, b - u); }, lift, color)); };
  for (const g of L.gear || []) { const side = g.split(' ')[0]; if (g === 'Headband') put(gearShell(bodyGeo, v => (m.bi[v * 4] === headB ? bandAt(...nq(v)) : -9), .0045, color)); else if (g.endsWith('Arm Sleeve')) limb(side, 1, .42, 1.93, .0025); else if (g.endsWith('Wristband')) limb(side, 1, 1.70, 1.93, .0055); else if (g.endsWith('Leg Sleeve')) limb(side, 0, .30, 1.72, .0035); else if (g.endsWith('Knee Pad')) limb(side, 0, .74, 1.24, .006); }
  if (L.gear?.includes('Glasses')) {
    const p = eyeGeo.attributes.position, c = { L: new THREE.Vector3(), R: new THREE.Vector3() }, n = { L: 0, R: 0 }; let zm = -9; for (let i = 0; i < p.count; i++) { const s = p.getX(i) > 0 ? 'L' : 'R'; c[s].add(new THREE.Vector3().fromBufferAttribute(p, i)); n[s]++; zm = Math.max(zm, p.getZ(i)); } c.L.divideScalar(n.L); c.R.divideScalar(n.R); const G = [], z = zm + .017, V = (x, y, q) => new THREE.Vector3(x, y, q), tube = (pts, r, closed) => G.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', .3), closed ? 40 : 10, r, 6, closed)), lens = [];
    for (const s of ['L', 'R']) { const e = c[s], q = s === 'L' ? 1 : -1, W = .026, H = .018, pt = (u, v) => V(e.x + q * (.003 + u * W), e.y + v * H, z - Math.max(0, u) * .010); const ring = [[-1, -.5], [-1, .5], [-.7, 1], [.7, 1], [1, .5], [1, -.5], [.6, -1], [-.6, -1]].map(([u, v]) => pt(u, v)); tube(ring, .0021, true); tube([pt(1, .3), V(e.x + q * .043, e.y + .006, z - .040), V(e.x + q * .046, e.y + .004, z - .095)], .0021, false); const l = new THREE.BufferGeometry().setFromPoints(ring.flatMap((a, i) => [V(e.x + q * .003, e.y, z - .003), a, ring[(i + 1) % ring.length]])); l.computeVertexNormals(); lens.push(l); }
    tube([V(c.L.x - .023, c.L.y + .004, z), V(0, c.L.y + .007, z + .003), V(c.R.x + .023, c.R.y + .004, z)], .0021, false); out.goggles = [new THREE.Mesh(merge(G), new THREE.MeshStandardMaterial({ color, roughness: .35 })), ...lens.map(l => new THREE.Mesh(l, new THREE.MeshStandardMaterial({ color: '#cfe6ff', transparent: true, opacity: .16, roughness: .05, side: THREE.DoubleSide, depthWrite: false })))];
  } return out;
}
function hairShell(sh, bodyGeo, build, low) {
  const H = HAIR[build.look.hair], big = build.look.facialHair === 'Big Beard' ? .020 : build.look.facialHair === 'Full Beard' ? .006 : 0; if (!H?.len && !big) return null;
  const m = A.M.body, [lo, hi] = A.h.headBox, headB = A.bi.head, q = new Float32Array(m.nv * 3), use = new Uint8Array(m.nv), len = new Float32Array(m.nv), mask = new Float32Array(m.nv).fill(-.1);
  for (let v = 0; v < m.nv; v++) { if (m.bi[v * 4] !== headB && m.bi[v * 4] !== A.bi.neck) continue; const i = m.idx[v * 3] * 3; const X = (A.src[i] - lo[0]) / (hi[0] - lo[0]), Y = (A.src[i + 1] - lo[1]) / (hi[1] - lo[1]), Z = (A.src[i + 2] - lo[2]) / (hi[2] - lo[2]); if (X < -.02 || X > 1.02 || Y < .02) continue; q.set([X, Y, Z], v * 3); let l = 0; if (H?.len && scalpAmount(X, Y, Z) > -.03) l = H.len(X, Y, Z) * sm(-.03, .03, scalpAmount(X, Y, Z)); const be = big && beardAmount(X, Y, Z, 'Full Beard'); if (be > .15) l = Math.max(l, big * be * (.5 + .5 * sm(.3, .05, Y))); if (build.look.gear?.includes('Headband') && bandAt(X, Y, Z) > -.01) l = Math.min(l, .0015); len[v] = l; use[v] = l > .0005 ? 1 : 0; mask[v] = Math.max(H?.len ? scalpAmount(X, Y, Z) : -1, big ? be * .12 - .03 : -1); }
  const tris = []; for (let t = 0; t < m.tri.length; t += 3) if (use[m.tri[t]] + use[m.tri[t + 1]] + use[m.tri[t + 2]] >= 1) tris.push(m.tri[t], m.tri[t + 1], m.tri[t + 2]);
  if (!tris.length) return null;
  const max = Math.max(...len), N = Math.min(low ? 9 : 20, Math.max(3, Math.ceil(max / .003))), ids = [...new Set(tris)], re = new Map(ids.map((v, i) => [v, i])), n = ids.length, P = bodyGeo.attributes.position.array, Nn = bodyGeo.attributes.normal.array;
  const pos = new Float32Array(n * N * 3), nor = new Float32Array(n * N * 3), hs = new Float32Array(n * N * 4), hm = new Float32Array(n * N), si = new Uint8Array(n * N * 4), sw = new Uint8Array(n * N * 4), idx = [];
  const topY = H?.up ? Math.max(...ids.map(v => P[v * 3 + 1])) + .055 : 0;
  for (let L = 0; L < N; L++) { const h = (L + .6) / N; ids.forEach((v, i) => { const o = L * n + i, y = q[v * 3 + 1], up = H?.up ? sm(.72, .84, y) : 0; let dx = Nn[v * 3] * (1 - up * .8), dy = Nn[v * 3 + 1] * (1 - up) + up, dz = Nn[v * 3 + 2] * (1 - up * .8), l = len[v]; if (up > .5) l = Math.max(.004, topY - P[v * 3 + 1]); pos[o * 3] = P[v * 3] + dx * l * h; pos[o * 3 + 1] = P[v * 3 + 1] + dy * l * h; pos[o * 3 + 2] = P[v * 3 + 2] + dz * l * h; nor.set([Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2]], o * 3); hm[o] = Math.max(-.1, mask[v]); hs.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], h], o * 4); for (let k = 0; k < 4; k++) { si[o * 4 + k] = m.bi[v * 4 + k]; sw[o * 4 + k] = m.bw[v * 4 + k]; } }); for (const t of tris) idx.push(L * n + re.get(t)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('hs', new THREE.BufferAttribute(hs, 4)); g.setAttribute('hm', new THREE.BufferAttribute(hm, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setIndex(idx);
  const col = new THREE.Color(HEX_HAIR[build.look.hairColor] || '#15100e'), mat = new THREE.MeshStandardMaterial({ color: col, roughness: .82, side: THREE.DoubleSide }), cs = H?.curl ? 3.2 : 7;
  mat.onBeforeCompile = s => { s.uniforms.uN = { value: noiseTex() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 hs; attribute float hm; varying float vHm; varying vec4 vHs; varying vec3 vHn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHs = hs; vHm = hm; vHn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHm; varying vec4 vHs; varying vec3 vHn; uniform sampler2D uN;')
      .replace('#include <map_fragment>', `vec3 w = pow(abs(normalize(vHn)), vec3(4.)); w /= w.x + w.y + w.z; vec3 hp = vHs.xyz * ${cs.toFixed(1)}; float n1 = texture2D(uN, hp.zy).g * w.x + texture2D(uN, hp.xz).g * w.y + texture2D(uN, hp.xy).g * w.z; float n2 = texture2D(uN, hp.zy * .21).b * w.x + texture2D(uN, hp.xz * .21).b * w.y + texture2D(uN, hp.xy * .21).b * w.z; if (vHm < (n1 - .5) * .035 + vHs.w * .018) discard; if (n1 * .75 + n2 * .5 < .22 + vHs.w * .52) discard; diffuseColor.rgb *= .32 + .62 * vHs.w + (n1 - .5) * .3;`);
  }; const o = new THREE.SkinnedMesh(g, mat); o.castShadow = true; return o;
}
function hairLocks(bodyGeo, build, [L, R], bun) { // twists, dreads, man bun: rigid on the head bone
  const m = A.M.body, [lo, hi] = A.h.headBox, P = bodyGeo.attributes.position.array, N = bodyGeo.attributes.normal.array, r = rng(hash(build.look.hair)), G = [], pts = [], c = new THREE.Vector3(); let cn = 0;
  const cand = []; for (let v = 0; v < m.nv; v++) { if (m.bi[v * 4] !== A.bi.head) continue; const i = m.idx[v * 3] * 3, X = (A.src[i] - lo[0]) / (hi[0] - lo[0]), Y = (A.src[i + 1] - lo[1]) / (hi[1] - lo[1]), Z = (A.src[i + 2] - lo[2]) / (hi[2] - lo[2]); c.x += P[v * 3]; c.y += P[v * 3 + 1]; c.z += P[v * 3 + 2]; cn++; if (scalpAmount(X, Y, Z) > .02) cand.push([v, X, Y, Z]); } c.divideScalar(cn);
  if (bun) { const g = new THREE.SphereGeometry(.038, 20, 14); const best = cand.reduce((a, b) => (b[2] - b[3] * .9 > a[2] - a[3] * .9 ? b : a)), v = best[0] * 3; g.scale(1, .85, 1); g.translate(P[v], P[v + 1] + .018, P[v + 2] - .022); return g; }
  cand.sort(() => r() - .5); for (const q of cand) { const p = new THREE.Vector3(P[q[0] * 3], P[q[0] * 3 + 1], P[q[0] * 3 + 2]); if (pts.some(o => o.distanceTo(p) < R * 2.05)) continue; pts.push(p); const n = new THREE.Vector3(N[q[0] * 3], N[q[0] * 3 + 1], N[q[0] * 3 + 2]), long = L > .1, l = L * (.75 + r() * .4) * (long && q[3] > .7 ? .55 : 1), cv = []; let d = n.clone(), o = p.clone().addScaledVector(n, -.004); for (let k = 0; k <= 7; k++) { cv.push(o.clone()); d.add(new THREE.Vector3((r() - .5) * .25, long ? (L > .18 ? -1.05 : -.62) : -.10, (long ? -.10 : 0) + (r() - .5) * .25)).normalize(); o.addScaledVector(d, l / 7); const e = o.clone().sub(c); e.y *= .6; const mr = long ? .098 : .085; if (e.length() < mr) o.add(e.setLength(mr - e.length())); } const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cv), 9, R, 6, false), a = t.attributes.position; for (let i = 0; i < a.count; i++) { const ring = Math.floor(i / 7), f = (1 - .45 * (ring / 9) ** 3) * (1 + .16 * Math.sin(ring * 2.4 + i % 7)); const cc = cv.length > 1 ? new THREE.CatmullRomCurve3(cv).getPointAt(Math.min(1, ring / 9)) : cv[0]; a.setXYZ(i, cc.x + (a.getX(i) - cc.x) * f, cc.y + (a.getY(i) - cc.y) * f, cc.z + (a.getZ(i) - cc.z) * f); } t.computeVertexNormals(); G.push(t); if (pts.length > 210) break; }
  return merge(G);
}
export function merge(G) { let nv = 0, ni = 0; for (const g of G) { nv += g.attributes.position.count; ni += g.index.count; } const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3), u = new Float32Array(nv * 2), x = new Uint32Array(ni); let v = 0, i = 0; for (const g of G) { p.set(g.attributes.position.array, v * 3); n.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) u.set(g.attributes.uv.array, v * 2); for (let k = 0; k < g.index.count; k++) x[i + k] = g.index.array[k] + v; v += g.attributes.position.count; i += g.index.count; } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(n, 3)); o.setAttribute('uv', new THREE.BufferAttribute(u, 2)); o.setIndex(new THREE.BufferAttribute(x, 1)); return o; }

// ---------------------------------------------------------------- the player object
const EYE_HEX = { Brown: '#5a3418', 'Dark Brown': '#2f1a0c', Hazel: '#8a6a2e', Green: '#3f7a3a', Blue: '#3a6fb0', Gray: '#7c8a94', Amber: '#b8801d' };
export const SHOE_HEX = { 'Triple Black': '#151517', 'Triple White': '#f2f2f2', Volt: '#c6f01d', 'Bred Red': '#b3001b', 'Royal Blue': '#1d4ed8', 'Gold Rush': '#e3a400' };
function eyeTex(color) { const [c, g] = mk(256); g.drawImage(A.eye, 0, 0, 256, 256); const d = g.getImageData(0, 0, 256, 256), p = d.data, t = rgb(EYE_HEX[color] || EYE_HEX.Brown); for (let i = 0; i < p.length; i += 4) { const sat = p[i] - p[i + 2], l = p[i]; if (sat > 28 && l < 190) { const k = l / 95; for (let q = 0; q < 3; q++) p[i + q] = Math.min(255, t[q] * k * 1.1); } } g.putImageData(d, 0, 0); return canvasTex(c); }

export class Human {
  constructor(build, kit, { quality = 'high' } = {}) {
    const low = quality === 'low', sh = shape(build), L = build.look; this.build = build; this.H = sh.H; this.J = sh.J2; this.names = A.names; this.id = A.bi;
    this.root = new THREE.Group(); this.bones = A.h.bones.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
    A.h.bones.forEach(([, p], i) => { const j = sh.J2[i], o = p < 0 ? [0, 0, 0] : sh.J2[p]; this.bones[i].position.set(j[0] - o[0], j[1] - o[1], j[2] - o[2]); if (p >= 0) this.bones[p].add(this.bones[i]); }); this.root.add(this.bones[0]);
    this.b = Object.fromEntries(A.names.map((n, i) => [n, this.bones[i]])); this.hipY = sh.J2[0][1];
    this.skeleton = new THREE.Skeleton(this.bones, sh.J2.map(j => new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2]))); this.meshes = []; this.disposables = [];
    const add = (geo, mat, shadow = true) => { const m = new THREE.SkinnedMesh(geo, mat); return this._bind(m, shadow); };
    const bodyGeo = geometry(sh, A.M.body); this._ink(bodyGeo, L.tattoos || []);
    this.skin = add(bodyGeo, skinMaterial(skinTexture(build, low ? 1024 : 2048), low, L.tatStyle));
    const g2 = n => { const g = geometry(sh, A.M[n]); g.setAttribute('edge', new THREE.BufferAttribute(A.M[n].edge, 1)); return g; };
    const jt = canvasTex(jerseyCanvas(kit, low ? 512 : 1024)), st = canvasTex(shortsCanvas(kit)); jt.wrapS = st.wrapS = THREE.RepeatWrapping;
    this.jersey = add(g2('jersey'), clothMaterial(jt, kit.trim, '.013')); this.shorts = add(g2('shorts'), clothMaterial(st, kit.trim, '.024'));
    const shoe = SHOE_HEX[L.shoes] || SHOE_COLORS[L.shoes] || '#151517', acc = SHOE_HEX[L.shoeAccent] || SHOE_COLORS[L.shoeAccent]; add(geometry(sh, A.M.shoes), new THREE.MeshStandardMaterial({ map: shoeCanvas(shoe, acc || (L.shoes === 'Triple Black' ? '#2c2c30' : L.shoes === 'Triple White' ? '#d5d8dc' : kit.main), L.shoeStyle), roughness: .5 }));
    const eyeGeo = geometry(sh, A.M.eyes), worn = gearMeshes(sh, bodyGeo, eyeGeo, L); for (const m of worn) this._bind(m, !low); for (const m of worn.goggles || []) { const j = sh.J2[A.bi.head]; m.position.set(-j[0], -j[1], -j[2]); this.b.head.add(m); this.meshes.push(m); }
    add(eyeGeo, new THREE.MeshStandardMaterial({ map: eyeTex(L.eyeColor), roughness: .12 }), false);
    const hc = new THREE.Color(HEX_HAIR[L.hairColor] || '#15100e'), card = (im, n, o = {}) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return add(geometry(sh, A.M[n]), new THREE.MeshStandardMaterial({ map: t, color: hc, roughness: .6, side: THREE.DoubleSide, ...o }), !!o.alphaTest); };
    const bw = hash(L.skin + build.identity?.last) % 2 ? 'brows' : 'brows2'; card(A[bw], bw, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); card(A.lashes, 'lashes', { transparent: true, depthWrite: false, color: '#0c0908' });
    const H = HAIR[L.hair]; if (H?.card) card(A[H.card], H.card, { alphaTest: .35 });
    const shell = hairShell(sh, bodyGeo, build, low); if (shell) this._bind(shell, !low);
    if (H?.locks || H?.bun) { const g = hairLocks(bodyGeo, build, H.locks || [0, 0], H.bun), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: hc, roughness: .85 })), j = sh.J2[A.bi.head]; m.position.set(-j[0], -j[1], -j[2]); m.castShadow = true; this.b.head.add(m); this.meshes.push(m); }
    // finger curl axes and palm normals, in bind space
    this.palm = {}; this.curl = {};
    for (const s of ['L', 'R']) { const j = n => new THREE.Vector3(...sh.J2[A.bi[n + s]]), h = j('hand'), a = j('f2a').sub(h), b = j('f5a').sub(h), n = a.cross(b).normalize().multiplyScalar(s === 'L' ? 1 : -1); this.palm[s] = n; for (let i = 1; i <= 5; i++) { const d = j(`f${i}b`).sub(j(`f${i}a`)).normalize(); this.curl[i + s] = i === 1 ? new THREE.Vector3().crossVectors(d, n.clone().multiplyScalar(.6).add(j('f2a').sub(j('f1a')).normalize())).normalize() : new THREE.Vector3().crossVectors(d, n).normalize(); } this.setFingers(s, .28, 0); }
    this.fingerDir = Object.fromEntries(['L', 'R'].map(s => [s, new THREE.Vector3(...sh.J2[A.bi['f3a' + s]]).sub(new THREE.Vector3(...sh.J2[A.bi['hand' + s]])).normalize()]));
    this.handLen = new THREE.Vector3(...sh.J2[A.bi.f3aL]).distanceTo(new THREE.Vector3(...sh.J2[A.bi.handL]));
  }
  _bind(m, shadow) { m.bind(this.skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; this.root.add(m); this.meshes.push(m); return m; }
  _ink(geo, spots) { const m = A.M.body, a = new Float32Array(m.nv), on = n => spots.includes(n); if (spots.length) for (let v = 0; v < m.nv; v++) { let w = 0; for (let k = 0; k < 4; k++) { const b = A.names[m.bi[v * 4 + k]], q = m.bw[v * 4 + k] / 255, s = b.endsWith('L') ? 'Left' : 'Right'; if (/^arm/.test(b) && on(s + ' Sleeve')) w += q; if (/^(fore|tw)/.test(b) && (on(s + ' Sleeve') || on(s + ' Forearm'))) w += q; if (/^shin/.test(b) && on(s + ' Leg')) w += q; if (b === 'neck' && on('Neck')) w += q * .8; if (b === 'chest' && on('Chest')) w += q; } a[v] = w; } geo.setAttribute('ink', new THREE.BufferAttribute(a, 1)); }
  setFingers(s, curl, spread = 0) { for (let i = 1; i <= 5; i++) { const ax = this.curl[i + s], t = i === 1 ? .55 : 1; this.b[`f${i}a${s}`].quaternion.setFromAxisAngle(ax, curl * .75 * t); this.b[`f${i}b${s}`].quaternion.setFromAxisAngle(ax, curl * 1.15 * t); if (spread && i > 1) this.b[`f${i}a${s}`].quaternion.premultiply(_q.setFromAxisAngle(this.palm[s], (i - 3.2) * spread * (s === 'L' ? 1 : -1))); } }
  dispose() { this.root.removeFromParent(); for (const m of this.meshes) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } this.skeleton.dispose(); }
}
const _q = new THREE.Quaternion();
