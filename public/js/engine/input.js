// Keyboard, gamepad (2K-style right stick) and touch, merged into one sim input.
const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight'], shoot: ['KeyE'], guard: ['KeyG'] };
const TAP = { KeyZ: 'cross', KeyX: 'behind', KeyC: 'spin', KeyV: 'stepback', KeyB: 'hesi' };
const EAT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
export class Input {
  constructor(touchRoot) {
    this.keys = new Set(); this.q = { move: null, steal: false, jump: false }; this.t = { x: 0, y: 0, shoot: false, sprint: false, guard: false }; this.on = false; this.last = 'keys'; this.rs = { armed: true, shoot: false, sweep: 0, a: null, t: 0 }; this.prev = [];
    addEventListener('keydown', this._d = e => { if (!this.on) return; if (EAT.has(e.code)) e.preventDefault(); if (e.repeat) return; this.last = 'keys'; this.keys.add(e.code); if (TAP[e.code]) this.q.move = TAP[e.code]; if (e.code === 'KeyF') this.q.steal = true; if (e.code === 'Space') this.q.jump = true; });
    addEventListener('keyup', this._u = e => this.keys.delete(e.code)); addEventListener('blur', this._b = () => this.clear()); if (touchRoot) this.bind(touchRoot);
  }
  clear() { this.keys.clear(); Object.assign(this.t, { x: 0, y: 0, shoot: false, sprint: false, guard: false }); this.q = { move: null, steal: false, jump: false }; }
  bind(root) {
    const st = root.querySelector('[data-stick]'), kn = root.querySelector('[data-knob]'), R = 50; let id = null, cx, cy; const mv = e => { const x = e.clientX - cx, y = e.clientY - cy, d = Math.hypot(x, y), k = d > R ? R / d : 1; this.t.x = x * k / R; this.t.y = y * k / R; this.t.sprint = d > R * 1.25; kn.style.transform = `translate(${x * k}px,${y * k}px)`; kn.classList.toggle('hot', this.t.sprint); };
    st.addEventListener('pointerdown', e => { e.preventDefault(); this.last = 'touch'; id = e.pointerId; st.setPointerCapture(id); const r = st.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; mv(e); }); st.addEventListener('pointermove', e => e.pointerId === id && mv(e)); const end = e => { if (e.pointerId === id) { id = null; this.t.x = this.t.y = 0; this.t.sprint = false; kn.style.transform = ''; kn.classList.remove('hot'); } }; st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    for (const b of root.querySelectorAll('[data-tb]')) { const k = b.dataset.tb; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); if (k in this.t) this.t[k] = true; else if (k === 'steal') this.q.steal = true; else this.q.move = k; }); const up = () => { b.classList.remove('down'); if (k in this.t) this.t[k] = false; }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); }
  }
  pad() { for (const p of navigator.getGamepads?.() || []) if (p?.connected && p.buttons.length > 11) return p; return null; }
  /** buttons pressed since the last call: used by menus and pause */
  taps() { const p = this.pad(), out = []; if (!p) { this.prev = []; return out; } p.buttons.forEach((b, i) => { if (b.pressed && !this.prev[i]) out.push(i); this.prev[i] = b.pressed; }); const y = p.axes[1], x = p.axes[0], d = y < -.6 ? 12 : y > .6 ? 13 : x < -.6 ? 14 : x > .6 ? 15 : 0; if (d && d !== this.pd) out.push(d); this.pd = d; if (out.length) this.last = 'pad'; return out; }
  read(p, hasBall, dt, taps = []) { // p: the controlled player, for left/right hand reads
    const k = n => KEYS[n].some(c => this.keys.has(c)), I = { mx: k('right') - k('left'), mz: k('down') - k('up'), sprint: k('sprint') || this.t.sprint, shoot: k('shoot') || this.t.shoot, guard: k('guard') || this.t.guard, move: this.q.move, dir: 0, steal: this.q.steal, jump: this.q.jump }; if (this.t.x || this.t.y) { I.mx = this.t.x; I.mz = this.t.y; } this.q = { move: null, steal: false, jump: false };
    const g = this.pad(); if (g) {
      const dz = (x, y) => { const m = Math.hypot(x, y); if (m < .18) return [0, 0]; const q = Math.min(1, (m - .18) / .75) / m; return [x * q, y * q]; }, [lx, ly] = dz(g.axes[0], g.axes[1]), [rx, ry] = dz(g.axes[2] || 0, g.axes[3] || 0), B = i => g.buttons[i]?.pressed || g.buttons[i]?.value > .35; if (lx || ly) { I.mx = lx; I.mz = ly; this.last = 'pad'; } if (B(7)) I.sprint = true; if (B(6)) I.guard = true; const rm = Math.hypot(rx, ry), S = this.rs;
      if (hasBall) { if (B(2)) I.shoot = true; if (taps.includes(0)) I.move = 'stepback'; if (taps.includes(1)) I.move = 'spin'; } else { if (taps.includes(2)) I.steal = true; if (taps.includes(3)) I.jump = true; }
      if (rm > .5) { this.last = 'pad'; const a = Math.atan2(ry, rx); if (S.a !== null) { let d = a - S.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; S.sweep += d; } S.a = a; S.t += dt; if (S.shoot || (ry > .72 && Math.abs(rx) < .5 && S.armed && S.t > .05)) { S.shoot = true; S.armed = false; if (hasBall) I.shoot = true; } else if (S.armed && S.t > .045 && rm > .8) { S.armed = false; const toHand = (rx > 0) === (p.hand === 'R'); if (hasBall) I.move = ry < -.8 ? 'behind' : toHand ? 'hesi' : 'cross'; else if (ry < -.6) I.jump = true; } if (Math.abs(S.sweep) > 3.4 && !S.spun && !S.shoot) { S.spun = true; if (hasBall) I.move = 'spin'; } } else { S.shoot = false; if (rm < .25) { S.armed = true; S.sweep = 0; S.a = null; S.t = 0; S.spun = false; } }
    }
    const m = Math.hypot(I.mx, I.mz); if (m > 1) { I.mx /= m; I.mz /= m; } return I;
  }
  rumble(ms, strong = .6, weak = .6) { if (this.last !== 'pad') return; try { this.pad()?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch { /* unsupported pad */ } }
}
