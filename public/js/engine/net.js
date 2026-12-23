// Online 1v1. The site only looks up the room code; after that the two browsers talk directly (WebRTC) and the host runs the game.
import { Room } from './room.js';

const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }], MAX_MSG = 48 * 1024;
const NO_LINK = 'Could not connect to your friend. Some school, work and phone networks block this, so try another network.';
const wait = ms => new Promise(r => setTimeout(r, ms));
const keyOf = { get(c) { try { return sessionStorage.getItem('bl_room_' + c); } catch { return this[c]; } }, set(c, k) { this[c] = k; try { sessionStorage.setItem('bl_room_' + c, k); } catch { /* storage unavailable */ } }, drop(c) { delete this[c]; try { sessionStorage.removeItem('bl_room_' + c); } catch { /* storage unavailable */ } } };

async function api(path, opt = {}) {
  let r; try { r = await fetch('/api/rooms' + path, { ...opt, body: opt.body && JSON.stringify(opt.body), headers: { 'content-type': 'application/json', ...opt.headers } }); } catch { throw new Error('Could not reach the server. Check your connection.'); }
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw Object.assign(new Error(d?.error || (r.status === 404 || r.status === 405 ? 'Online play is not set up on this site yet.' : 'Something went wrong. Try again.')), { status: r.status });
  return d;
}

export async function createRoom() { const { code, key } = await api('', { method: 'POST' }); keyOf.set(code, key); return code; }

/** resolves once all of our addresses are in the description, so one message each way is enough */
async function describe(pc, d) {
  await pc.setLocalDescription(d);
  if (pc.iceGatheringState !== 'complete') await Promise.race([wait(2500), new Promise(r => pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r()))]);
  return pc.localDescription.sdp;
}
/** calls `gone` once when a peer closes, fails, or stays silent for a few seconds */
function watch(pc, dc, gone) {
  let t = 0, done = false; const end = () => { if (done) return; done = true; clearTimeout(t); pc.close(); gone(); };
  dc.addEventListener('close', end);
  pc.addEventListener('connectionstatechange', () => { clearTimeout(t); if (pc.connectionState === 'failed') end(); else if (pc.connectionState === 'disconnected') t = setTimeout(end, 6000); });
}

export class Net {
  constructor() { this.handlers = {}; this.id = null; this.code = null; this.closed = false; this.peers = new Map(); this.bye = () => this.close(true); }
  on(t, fn) { this.handlers[t] = fn; return this; }
  emit(t, m) { this.handlers[t]?.(m); }

  async connect(code, hello) {
    this.code = code.toUpperCase(); const key = keyOf.get(this.code);
    addEventListener('pagehide', this.bye);
    try { if (key) { try { await this.hostRoom(key, hello); return; } catch (e) { keyOf.drop(this.code); if (e.status !== 404) throw e; } } await this.joinRoom(hello); } catch (e) { this.close(); throw e; }
  }

  // ---- host
  async hostRoom(key, hello) {
    this.key = key; await this.answer(); // also proves the room still exists after a reload
    this.id = 'host'; this.room = new Room(this.code, (id, m) => { const s = JSON.stringify(m); if (id === 'host') setTimeout(() => { if (!this.closed) this.emit(m.t, JSON.parse(s)); }); else this.peers.get(id)?.(s); });
    this.room.message('host', { t: 'hello', ...hello }); this.poll();
  }
  async poll() {
    const born = Date.now(); let bad = 0;
    while (!this.closed) {
      await wait(Date.now() - born > 180000 ? 4000 : 1800); if (this.closed || !this.room.open) continue;
      try { await this.answer(); bad = 0; } catch (e) { if (this.closed) return; if (e.status === 404 || ++bad > 8) { if (this.room.players.size > 1) continue; this.close(); this.emit('disconnect', {}); return; } }
    }
  }
  async answer() {
    const { joins } = await api(`/${this.code}/joins`, { headers: { 'x-room-key': this.key } });
    for (const j of joins) this.accept(j).catch(e => console.warn('join failed', e.message));
  }
  async accept({ id, offer }) {
    if (this.peers.has(id) || this.closed) return; this.peers.set(id, () => {});
    const pc = new RTCPeerConnection({ iceServers: ICE }), giveUp = setTimeout(() => { if (pc.connectionState !== 'connected') { pc.close(); this.peers.delete(id); } }, 30000);
    pc.ondatachannel = ({ channel: dc }) => {
      this.peers.set(id, s => { if (dc.readyState === 'open') dc.send(s); });
      dc.onmessage = e => { if (typeof e.data !== 'string' || e.data.length > MAX_MSG) return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m?.t === 'ping') this.peers.get(id)?.(JSON.stringify({ t: 'pong', at: m.at })); else if (m?.t === 'pong') this.emit('pong', m); else this.room.message(id, m); };
      watch(pc, dc, () => { clearTimeout(giveUp); this.peers.delete(id); this.room.leave(id); });
    };
    (this.pcs ??= new Set()).add(pc);
    try { await pc.setRemoteDescription({ type: 'offer', sdp: offer }); const answer = await describe(pc, await pc.createAnswer()); await api(`/${this.code}/answer`, { method: 'POST', headers: { 'x-room-key': this.key }, body: { id, answer } }); } catch (e) { clearTimeout(giveUp); pc.close(); this.peers.delete(id); throw e; }
  }

  // ---- guest
  async joinRoom(hello) {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser does not support online play.');
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE }), dc = this.dc = pc.createDataChannel('game');
    const offer = await describe(pc, await pc.createOffer()), { id } = await api(`/${this.code}/join`, { method: 'POST', body: { offer } });
    let answer = null; for (const end = Date.now() + 25000; !answer; ) { if (this.closed) throw new Error('Cancelled.'); if (Date.now() > end) throw new Error('The host did not answer. Ask them to keep the room open.'); await wait(700); answer = (await api(`/${this.code}/join/${id}`)).answer; }
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(NO_LINK)), 15000); let live = false;
      dc.onopen = () => this.send({ t: 'hello', ...hello });
      dc.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'ping') return this.send({ t: 'pong', at: m.at });
        if (m.t === 'welcome') { this.id = m.id; live = true; clearTimeout(t); resolve(); } else if (m.t === 'error' && !live) { clearTimeout(t); reject(new Error(m.msg)); } else this.emit(m.t, m);
      };
      watch(pc, dc, () => { clearTimeout(t); if (!live) reject(new Error(NO_LINK)); else if (!this.closed) this.emit('hostLeft', {}); });
      pc.setRemoteDescription({ type: 'answer', sdp: answer }).catch(reject);
    });
  }

  send(m) {
    if (this.closed) return;
    if (!this.room) { if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(m)); }
    else if (m.t === 'ping') { const s = JSON.stringify(m); for (const f of this.peers.values()) f(s); } else this.room.message('host', m);
  }
  close(unload = false) {
    if (this.closed) return; this.closed = true; removeEventListener('pagehide', this.bye);
    if (this.room && !unload) { keyOf.drop(this.code); api(`/${this.code}`, { method: 'DELETE', keepalive: true, headers: { 'x-room-key': this.key } }).catch(() => {}); }
    this.pc?.close(); for (const pc of this.pcs || []) pc.close(); this.peers.clear();
  }
}
