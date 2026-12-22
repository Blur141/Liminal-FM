// Liminal FM – one process: serves the built client, runs the rooms over
// WebSocket, and asks SomaFM once in a while what each station is playing.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { writeFile, rename } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { STATIONS } from '../shared/stations.ts';
import { COATS, EMOTES, HEADS, RUN_SPEED, SPAWN, WORLD, type Look } from '../shared/world.ts';
import { CAR_TOP, Garage } from '../shared/cars.ts';
import { REACH, Referee, VOICE_FAR, type Action } from '../shared/play.ts';
import { clean, cleanRoom, PUBLIC_ROOM, VOICE_FRAME, VOICE_ID, type ClientMsg, type Move, type Note, type PlayerState, type ServerMsg } from '../shared/protocol.ts';

const PORT = Number(process.env.PORT ?? 3001);
const HERE = fileURLToPath(new URL('.', import.meta.url));
const CLIENT = resolve(HERE, 'client');
const DATA = process.env.DATA_DIR ?? resolve(HERE, '../data');
const ROOM_CAP = Number(process.env.ROOM_CAP ?? 40);
const MAX_ROOMS = 500;
const VOICE = !/^(off|false|0|no)$/i.test(process.env.VOICE ?? 'on');   // VOICE=off removes voice chat entirely
const NOTES_PER_STATION = 40;

// ── Notes: kept in memory, written to disk when there is one ────────────────
const NOTES_FILE = join(DATA, 'notes.json');
let notes: Record<string, Note[]> = {};
try { notes = JSON.parse(readFileSync(NOTES_FILE, 'utf8')); } catch { /* first run */ }
let saveTimer: NodeJS.Timeout | undefined;
function saveNotes() {
  saveTimer ??= setTimeout(async () => {
    saveTimer = undefined;
    try {
      mkdirSync(DATA, { recursive: true });
      await writeFile(NOTES_FILE + '.tmp', JSON.stringify(notes));
      await rename(NOTES_FILE + '.tmp', NOTES_FILE);
    } catch (e) { console.warn('notes not saved:', (e as Error).message); }
  }, 1500);
}

// ── Now playing ─────────────────────────────────────────────────────────────
let nowPlaying: Record<string, string> = {};
let nowAt = 0, nowBusy: Promise<void> | null = null;
function refreshNow(): Promise<void> {
  return nowBusy ??= (async () => {
    nowAt = Date.now();
    try {
      const res = await fetch('https://api.somafm.com/channels.json', {
        signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'LiminalFM/2.0 (listener app)' },
      });
      const { channels } = await res.json() as { channels: { id: string; lastPlaying?: string }[] };
      const next: Record<string, string> = {};
      for (const s of STATIONS) {
        const t = channels.find((c) => c.id === s.channel)?.lastPlaying;
        if (t) next[s.id] = clean(t, 140);
      }
      nowPlaying = next;
    } catch { /* keep the last answer; the dial simply shows the show's name */ }
    nowBusy = null;
  })();
}

// ── HTTP ────────────────────────────────────────────────────────────────────
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2',
};
const http = createServer(async (req, res) => {
  let path: string;
  try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  const json = (body: unknown) => {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (path === '/healthz') return json({ ok: true, players: [...rooms.values()].reduce((n, r) => n + r.people.size, 0), rooms: rooms.size });
  if (path === '/api/now') {
    if (Date.now() - nowAt > 30_000) await refreshNow();
    return json(nowPlaying);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let file = normalize(join(CLIENT, path));
  if (!file.startsWith(CLIENT)) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    if (extname(path)) { res.writeHead(404).end('Not found'); return; }
    file = join(CLIENT, 'index.html');                      // /r/<room> is the same page
    if (!existsSync(file)) { res.writeHead(503).end('Run "npm run build" first.'); return; }
  }
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  });
  if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
});

// ── Rooms ───────────────────────────────────────────────────────────────────
class Person implements PlayerState {
  id = randomBytes(5).toString('hex');
  name = 'Listener'; look: Look = { h: 0, c: 0 };
  x = SPAWN.x; z = SPAWN.z; r = 0; a = 0; s = -1;
  v = false; ear = true; calm = false; tag = Buffer.alloc(0); lastAct = 0; honked = 0; voiced = { n: 0, at: 0 };
  room: Room | null = null; moved = false; alive = true;
  lastMove = Date.now(); tokens = 8; refill = Date.now();
  constructor(public ws: WebSocket) { this.tag = Buffer.from(this.id, 'hex'); }
  send(m: ServerMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  /** Chat, emotes and notes share one bucket: a burst of 8, then about one a second. */
  spend(): boolean {
    const now = Date.now();
    this.tokens = Math.min(8, this.tokens + (now - this.refill) / 900); this.refill = now;
    if (this.tokens < 1) return false;
    this.tokens--; return true;
  }
  state(): PlayerState {
    const { id, name, look, x, z, r, a, s, v } = this;
    return { id, name, look, x, z, r, a, s, v };
  }
}
class Room {
  people = new Set<Person>(); ref = new Referee(); garage = new Garage(); ball: Extract<Action, { k: 'ball' }> | null = null; animalAt: Record<string, number> = {};
  constructor(public name: string) {}
  all(m: ServerMsg, except?: Person) {
    const raw = JSON.stringify(m);
    for (const p of this.people) if (p !== except && p.ws.readyState === WebSocket.OPEN) p.ws.send(raw);
  }
}
const rooms = new Map<string, Room>();

/** The public city overflows into "city-2", "city-3"…; private rooms are simply full. */
function findRoom(asked: string): Room | null {
  for (let i = 1; i < 50; i++) {
    const name = i === 1 ? asked : `${asked}-${i}`;
    const room = rooms.get(name);
    if (room && room.people.size < ROOM_CAP) return room;
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return null;
      const fresh = new Room(name); rooms.set(name, fresh); return fresh;
    }
    if (asked !== PUBLIC_ROOM) return null;
  }
  return null;
}
function leave(p: Person) {
  const { room } = p; if (!room) return;
  const car = room.garage.leave(p.id, Date.now()); p.room = null; room.people.delete(p); room.ref.forget(p.id); room.all({ t: 'out', id: p.id }); if (car) room.all({ t: 'act', id: '', a: { k: 'cars', list: [car] } });
  if (!room.people.size) rooms.delete(room.name);
}
const num = (v: unknown, lo: number, hi: number, dflt = 0) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
const round = (v: number) => Math.round(v * 100) / 100;
const cleanLook = (l: unknown): Look => {
  const o = (l ?? {}) as Partial<Look>;
  return { h: Math.floor(num(o.h, 0, HEADS.length - 1)), c: Math.floor(num(o.c, 0, COATS.length - 1)) };
};
// Private rooms keep their own notes; the public city (and its overflow) shares one wall.
const wall = (room: Room, station: string) =>
  `${new RegExp(`^${PUBLIC_ROOM}(-\\d+)?$`).test(room.name) ? PUBLIC_ROOM : room.name}/${station}`;

/** Everything physical goes through here, so nobody can punch from across town. */
function act(p: Person, room: Room, a: Action) {
  const now = Date.now(), near = (x: number, z: number, d: number) => Math.hypot(x - p.x, z - p.z) <= d;
  const find = (id: unknown) => [...room.people].find((q) => q.id === id && q !== p);
  switch (a?.k) {
    case 'car': {
      if (a.do !== 'drive' && a.do !== 'ride' && a.do !== 'out') return;
      const c = room.garage.ask(p.id, a.do, Math.floor(num(a.i, 0, 99)), p.x, p.z, now); if (c) room.all({ t: 'act', id: p.id, a: { k: 'cars', list: [c] } }); return;
    }
    case 'honk': if (room.garage.of(p.id) && now - p.honked > 350) { p.honked = now; room.all({ t: 'act', id: p.id, a: { k: 'honk' } }, p); } return;
    case 'bump': {
      const q = find(a.to); if (!q || q.calm || p.calm || !room.garage.drives(p.id) || room.garage.of(q.id) || !near(q.x, q.z, 6) || !room.ref.flatten(q.id, now)) return;
      return room.all({ t: 'act', id: p.id, a: { k: 'bump', to: q.id, dx: num(a.dx, -1, 1), dz: num(a.dz, -1, 1) } });
    }
    case 'jump': { const n = a.n === 2 ? 2 : 1; if (room.ref.jump(p.id, n, now)) room.all({ t: 'act', id: p.id, a: { k: 'jump', n } }, p); return; }
    case 'punch': {
      if (!room.ref.swing(p.id, now)) return;
      let dx = num(a.dx, -1, 1), dz = num(a.dz, -1, 1); if (room.garage.of(p.id)) return; const t = find(a.to), q = p.calm || !t || room.garage.of(t.id) ? undefined : t;
      if (!q || !near(q.x, q.z, REACH + 1.3)) return room.all({ t: 'act', id: p.id, a: { k: 'punch', to: null, dx, dz } }, p);
      if (q.calm) { p.send({ t: 'act', id: p.id, a: { k: 'punch', to: q.id, dx, dz, calm: true } }); return room.all({ t: 'act', id: p.id, a: { k: 'punch', to: null, dx, dz } }, p); }
      const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 0.1) { dx = round((q.x - p.x) / d); dz = round((q.z - p.z) / d); }
      const r = room.ref.land(q.id, now); return r === 'miss' ? room.all({ t: 'act', id: p.id, a: { k: 'punch', to: null, dx, dz } }, p) : room.all({ t: 'act', id: p.id, a: { k: 'punch', to: q.id, ko: r === 'ko', dx, dz } });
    }
    case 'five': { const q = find(a.to); if (q && near(q.x, q.z, 4) && p.spend()) room.all({ t: 'act', id: p.id, a: { k: 'five', to: q.id } }); return; }
    case 'animal': {
      const x = num(a.x, -WORLD.x, WORLD.x), z = num(a.z, -WORLD.z, WORLD.z);
      if ((a.who !== 'cat' && a.who !== 'dog') || (a.how !== 'pet' && a.how !== 'kick') || !near(x, z, 5) || now < (room.animalAt[a.who] ?? 0)) return;
      room.animalAt[a.who] = now + (a.how === 'kick' ? 3000 : 900);
      return room.all({ t: 'act', id: p.id, a: { k: 'animal', who: a.who, how: a.how, x: round(x), z: round(z), dx: num(a.dx, -8, 8), dz: num(a.dz, -8, 8) } });
    }
    case 'ball': {
      const b = { k: 'ball' as const, x: num(a.x, -WORLD.x, WORLD.x), z: num(a.z, -WORLD.z, WORLD.z), vx: num(a.vx, -22, 22), vz: num(a.vz, -22, 22), up: num(a.up, 0, 9) };
      if (now - p.lastAct < 110 || !near(b.x, b.z, 5)) return; p.lastAct = now; room.ball = b; return room.all({ t: 'act', id: p.id, a: b }, p);
    }
  }
}
/** A voice reaches the people standing near it and goes no further. Nothing is stored. */
function speak(p: Person, frame: Buffer) {
  const { room } = p; if (!VOICE || !room || !p.v || frame.length !== VOICE_FRAME) return;
  const now = Date.now(); if (now - p.voiced.at > 1000) p.voiced = { n: 0, at: now }; if (++p.voiced.n > 32) return;   // speech is 25 frames a second
  let out: Buffer | null = null;
  for (const q of room.people) {
    if (q === p || !q.ear || Math.hypot(q.x - p.x, q.z - p.z) > VOICE_FAR + 1 || q.ws.readyState !== WebSocket.OPEN || q.ws.bufferedAmount > 40_000) continue;
    q.ws.send(out ??= Buffer.concat([p.tag, frame], VOICE_ID + VOICE_FRAME), { binary: true });
  }
}

function handle(p: Person, m: ClientMsg) {
  if (m.t === 'ping') return p.send({ t: 'pong', c: num(m.c, 0, Number.MAX_SAFE_INTEGER), now: Date.now() });
  if (m.t === 'hi') {
    if (p.room) return;
    p.name = clean(m.name, 18) || 'Listener'; p.look = cleanLook(m.look);
    p.x = num(m.x, -WORLD.x, WORLD.x, SPAWN.x); p.z = num(m.z, -WORLD.z, WORLD.z, SPAWN.z);
    const room = findRoom(cleanRoom(m.room) || PUBLIC_ROOM);
    if (!room) return p.send({ t: 'full', room: String(m.room) });
    p.room = room;
    p.send({ t: 'hi', id: p.id, now: Date.now(), room: room.name, players: [...room.people].map((q) => q.state()), voice: VOICE, ball: room.ball, cars: room.garage.cars });
    room.people.add(p); room.all({ t: 'in', p: p.state() }, p);
    return;
  }
  const room = p.room; if (!room) return;
  switch (m.t) {
    case 'act': return act(p, room, m.a);
    case 'mic': if (VOICE && p.v !== !!m.on) { p.v = !!m.on; room.all({ t: 'mic', id: p.id, on: p.v }, p); } return;
    case 'ear': p.ear = !!m.on; return;
    case 'calm': p.calm = !!m.on; return;
    case 'm': {
      const now = Date.now(), dt = Math.min(8, (now - p.lastMove) / 1000);
      const x = num(m.x, -WORLD.x, WORLD.x, p.x), z = num(m.z, -WORLD.z, WORLD.z, p.z);
      // Generous for lag, too short for teleporting across town.
      const car = room.garage.of(p.id), drives = car?.by === p.id; p.s = Math.floor(num(m.s, -1, STATIONS.length - 1, -1)); p.a = Math.floor(num(m.a, 0, 9)); p.moved = true;
      if (car && !drives) { p.r = car.r; p.lastMove = now; return; }                       // passengers go where the car goes
      if (Math.hypot(x - p.x, z - p.z) > (drives ? CAR_TOP : RUN_SPEED) * 1.4 * dt + 5) return;
      p.x = round(x); p.z = round(z); p.r = round(num(m.r, -7, 7));
      if (drives) { room.garage.move(p.id, p.x, p.z, p.r); for (const q of room.people) if (car!.with.includes(q.id)) { q.x = p.x; q.z = p.z; } }
      p.lastMove = now;
      return;
    }
    case 'look':
      if (!p.spend()) return;
      p.name = clean(m.name, 18) || p.name; p.look = cleanLook(m.look);
      return room.all({ t: 'look', id: p.id, name: p.name, look: p.look });
    case 'say': {
      const text = clean(m.m, 160);
      if (text && p.spend()) room.all({ t: 'say', id: p.id, m: text });
      return;
    }
    case 'emo':
      if ((EMOTES as readonly string[]).includes(m.e) && p.spend()) room.all({ t: 'emo', id: p.id, e: m.e }, p);
      return;
    case 'notes':
      if (STATIONS.some((s) => s.id === m.s)) p.send({ t: 'notes', s: m.s, n: notes[wall(room, m.s)] ?? [] });
      return;
    case 'note': {
      const text = clean(m.m, 140);
      if (!text || !STATIONS.some((s) => s.id === m.s) || !p.spend()) return;
      const note: Note = { id: randomBytes(4).toString('hex'), s: m.s, name: p.name, c: p.look.c, m: text, ts: Date.now() };
      const list = notes[wall(room, m.s)] ??= [];
      list.unshift(note); list.length = Math.min(list.length, NOTES_PER_STATION);
      saveNotes(); room.all({ t: 'note', n: note });
    }
  }
}

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 2048 });
const everyone = new Set<Person>();
wss.on('connection', (ws) => {
  const p = new Person(ws); everyone.add(p);
  let burst = 0, since = Date.now();
  ws.on('message', (raw, binary) => {
    if (binary) { if (Buffer.isBuffer(raw)) speak(p, raw); return; }
    if (Date.now() - since > 1000) { since = Date.now(); burst = 0; }
    if (++burst > 60) return;
    try { handle(p, JSON.parse(String(raw)) as ClientMsg); } catch { /* not ours */ }
  });
  ws.on('pong', () => { p.alive = true; });
  ws.on('close', () => { leave(p); everyone.delete(p); });
  ws.on('error', () => ws.terminate());
});

// One snapshot per room, 12 times a second, holding only the people who moved.
setInterval(() => {
  for (const room of rooms.values()) {
    const moved: Move[] = [];
    for (const p of room.people) if (p.moved) { p.moved = false; moved.push([p.id, p.x, p.z, p.r, p.a, p.s]); }
    if (moved.length) room.all({ t: 's', p: moved });
  }
}, 1000 / 12);
setInterval(() => {
  for (const room of rooms.values()) { const list = room.garage.tidy(Date.now(), (x, z) => [...room.people].some((p) => Math.hypot(p.x - x, p.z - z) < 16)); if (list.length) room.all({ t: 'act', id: '', a: { k: 'cars', list } }); }
  for (const p of everyone) {
    if (!p.alive) { p.ws.terminate(); continue; }
    p.alive = false; p.ws.ping();
  }
}, 20_000);

http.listen(PORT, () => console.log(`Liminal FM on http://localhost:${PORT}`));
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, async () => {
  if (saveTimer) try { mkdirSync(DATA, { recursive: true }); await writeFile(NOTES_FILE, JSON.stringify(notes)); } catch { /* read-only disk */ }
  process.exit(0);
});
