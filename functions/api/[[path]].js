// Room lookup for online 1v1. It only introduces two browsers to each other; the game itself runs directly between them.
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const STALE = 90_000, JOIN_TTL = 120_000, MAX_ROOMS = 2000, MAX_PENDING = 6, MAX_SDP = 16 * 1024;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (error, status) => json({ error }, status);
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => CHARS[b % CHARS.length]).join('');
const sdp = s => typeof s === 'string' && s.startsWith('v=0') && s.length <= MAX_SDP;

async function body(req) {
  const text = await req.text();
  if (text.length > MAX_SDP * 2) return {};
  try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}

export async function onRequest({ request: req, env }) {
  const p = new URL(req.url).pathname.split('/').filter(Boolean).slice(1), now = Date.now(), db = env.DB, M = req.method;
  if (!db) return fail('Online play is not set up on this site yet.', 503);
  if (p[0] !== 'rooms') return fail('Not found', 404);

  if (p.length === 1 && M === 'POST') { // open a room
    await db.batch([db.prepare('DELETE FROM rooms WHERE seen < ?').bind(now - STALE), db.prepare('DELETE FROM joins WHERE created < ?').bind(now - JOIN_TTL)]);
    if ((await db.prepare('SELECT COUNT(*) AS n FROM rooms').first()).n >= MAX_ROOMS) return fail('Too many rooms are open right now. Try again soon.', 503);
    const key = crypto.randomUUID();
    for (let i = 0; i < 6; i++) {
      const code = genCode(), r = await db.prepare('INSERT OR IGNORE INTO rooms (code, secret, seen) VALUES (?, ?, ?)').bind(code, key, now).run();
      if (r.meta.changes) return json({ code, key });
    }
    return fail('Could not create a room. Try again.', 503);
  }

  const code = p[1];
  if (!/^[A-Z0-9]{4}$/.test(code || '')) return fail('Not found', 404);

  if (p[2] === 'join' && p.length === 3 && M === 'POST') { // a friend asks to connect
    const { offer } = await body(req);
    if (!sdp(offer)) return fail('Bad request', 400);
    const room = await db.prepare('SELECT seen FROM rooms WHERE code = ?').bind(code).first();
    if (!room || room.seen < now - STALE) return fail('Room not found, or that game already started.', 404);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM joins WHERE code = ? AND created > ?').bind(code, now - JOIN_TTL).first();
    if (n.n >= MAX_PENDING) return fail('That room is busy. Try again in a minute.', 429);
    const id = crypto.randomUUID();
    await db.prepare('INSERT INTO joins (id, code, offer, created) VALUES (?, ?, ?, ?)').bind(id, code, offer, now).run();
    return json({ id });
  }
  if (p[2] === 'join' && p.length === 4 && M === 'GET') { // ...and waits for the host's answer
    const j = await db.prepare('SELECT answer FROM joins WHERE id = ? AND code = ?').bind(p[3], code).first();
    if (!j) return fail('Not found', 404);
    if (j.answer) await db.prepare('DELETE FROM joins WHERE id = ?').bind(p[3]).run();
    return json({ answer: j.answer || null });
  }

  // everything below is for the host only
  const room = await db.prepare('SELECT secret, seen FROM rooms WHERE code = ?').bind(code).first();
  if (!room || room.secret !== req.headers.get('x-room-key')) return fail('Room not found.', 404);
  if (p[2] === 'joins' && M === 'GET') {
    if (room.seen < now - 20_000) await db.prepare('UPDATE rooms SET seen = ? WHERE code = ?').bind(now, code).run();
    const r = await db.prepare('SELECT id, offer FROM joins WHERE code = ? AND answer IS NULL AND created > ? ORDER BY created LIMIT 4').bind(code, now - JOIN_TTL).all();
    return json({ joins: r.results });
  }
  if (p[2] === 'answer' && M === 'POST') {
    const { id, answer } = await body(req);
    if (typeof id !== 'string' || !sdp(answer)) return fail('Bad request', 400);
    await db.prepare('UPDATE joins SET answer = ?, offer = ? WHERE id = ? AND code = ?').bind(answer, '', id, code).run();
    return json({ ok: true });
  }
  if (p.length === 2 && M === 'DELETE') {
    await db.batch([db.prepare('DELETE FROM joins WHERE code = ?').bind(code), db.prepare('DELETE FROM rooms WHERE code = ?').bind(code)]);
    return json({ ok: true });
  }
  return fail('Not found', 404);
}
