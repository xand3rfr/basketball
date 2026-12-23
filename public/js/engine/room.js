// Lobby and message relay for one online room. Runs in the host's browser; `send(id, msg)` delivers to a player.
const MAX_BUILD = 12 * 1024, TARGETS = [7, 11, 21];
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 20) || 'Player';
const okBuild = b => !!b && typeof b === 'object' && JSON.stringify(b).length <= MAX_BUILD;

export class Room {
  constructor(code, send) { Object.assign(this, { code, send, host: null, phase: 'lobby', settings: { target: 11, makeTake: false }, players: new Map(), order: 0 }); }
  get open() { return this.phase === 'lobby' && this.players.size < 2; }
  cast(m, except) { for (const id of this.players.keys()) if (id !== except) this.send(id, m); }
  lobby() { this.cast({ t: 'lobby', code: this.code, host: this.host, phase: this.phase, settings: this.settings, players: [...this.players.values()].sort((a, b) => a.order - b.order) }); }

  message(id, m) {
    if (!m || typeof m !== 'object') return;
    const me = this.players.get(id), isHost = id === this.host, no = msg => this.send(id, { t: 'error', msg });
    if (m.t === 'hello') {
      if (me) return;
      if (this.phase !== 'lobby') return no('That game already started.');
      if (this.players.size >= 2) return no('Room is full.');
      if (!okBuild(m.build)) return no('Invalid player build.');
      const taken = [...this.players.values()].map(p => p.team);
      this.players.set(id, { id, name: cleanName(m.name), build: m.build, team: taken.includes(0) ? 1 : 0, ready: false, order: this.order++ });
      this.host ??= id; this.send(id, { t: 'welcome', id, code: this.code }); return this.lobby();
    }
    if (!me) return;
    const inLobby = this.phase === 'lobby';
    if (m.t === 'in') { if (!inLobby && !isHost) this.send(this.host, { t: 'in', from: id, i: m.i }); return; }
    if (m.t === 'st') { if (!inLobby && isHost) this.cast({ t: 'st', s: m.s }, id); return; }
    if (m.t === 'ready') me.ready = !!m.v;
    else if (m.t === 'build') { if (!inLobby || !okBuild(m.build)) return; me.build = m.build; me.name = cleanName(m.name); me.ready = false; }
    else if (m.t === 'settings') {
      if (!isHost || !inLobby) return; const s = m.settings || {};
      this.settings = { target: TARGETS.includes(s.target) ? s.target : this.settings.target, makeTake: typeof s.makeTake === 'boolean' ? s.makeTake : this.settings.makeTake };
      for (const p of this.players.values()) if (p.id !== id) p.ready = false;
    } else if (m.t === 'start') {
      if (!isHost || !inLobby || !m.cfg || typeof m.cfg !== 'object') return;
      if (this.players.size < 2) return no('Waiting for an opponent to join.');
      this.phase = 'game'; this.cast({ t: 'start', cfg: m.cfg });
    } else if (m.t === 'lobby') { if (!isHost) return; this.phase = 'lobby'; for (const p of this.players.values()) p.ready = false; this.cast({ t: 'toLobby' }); }
    else return;
    this.lobby();
  }
  leave(id) { if (!this.players.delete(id) || id === this.host) return; if (this.phase === 'game') this.send(this.host, { t: 'left', id }); this.lobby(); }
}
