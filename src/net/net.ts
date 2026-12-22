// Three ways to be connected, one interface: our own server, a Claude artifact
// room (for the hosted preview), or nobody at all.
import { clean, VOICE_ID, type ClientMsg, type Move, type Note, type PlayerState, type ServerMsg } from '../../shared/protocol.ts';
import { COATS, EMOTES, HEADS, WORLD, type Look } from '../../shared/world.ts';
import { STATIONS } from '../../shared/stations.ts';
import { Garage } from '../../shared/cars.ts';
import { REACH, Referee, type Action } from '../../shared/play.ts';

export type Status = 'connecting' | 'online' | 'offline' | 'full' | 'solo';
export interface NetEvents {
  status(s: Status, room: string): void;
  roster(people: PlayerState[]): void;            // replaces everyone
  join(p: PlayerState): void;
  leave(id: string): void;
  moves(m: Move[]): void;
  look(id: string, name: string, look: Look): void;
  say(id: string, text: string): void;
  emote(id: string, e: string): void;
  notes(station: string, list: Note[]): void;
  note(n: Note): void;
  act(id: string, a: Action): void;
  mic(id: string, on: boolean): void;
  voice(id: string, frame: Uint8Array): void;
  voiceOffered(yes: boolean): void;
}
export interface Me { name: string; look: Look; x: number; z: number; r: number; a: number; s: number }
export interface Net {
  id: string;
  kind: 'server' | 'room' | 'solo';
  move(me: Me): void; look(me: Me): void; say(text: string): void; emote(e: string): void;
  askNotes(station: string): void; postNote(station: string, text: string): Promise<string | null>;
  /** Jumps, punches, high fives, animals, the ball. Only the server's word makes a punch land. */
  act(a: Action): void;
  mic(on: boolean): void; speak(frame: Uint8Array<ArrayBuffer>): void; prefs(p: { ear: boolean; calm: boolean }): void;
}

/** Server time minus ours, so the city clock agrees even when a laptop's doesn't. */
export const clock = { offset: 0, now: () => Date.now() + clock.offset };

export class ServerNet implements Net {
  id = ''; kind = 'server' as const;
  private ws: WebSocket | null = null; private tries = 0; private lastSent = 0; private last = '';
  private shut = false; private micOn = false; private wants = { ear: true, calm: false };
  constructor(private me: Me, private room: string, private on: NetEvents) {
    this.open();
    setInterval(() => this.send({ t: 'ping', c: Date.now() }), 25_000);
    addEventListener('online', () => { if (this.ws?.readyState !== WebSocket.OPEN) { this.tries = 0; this.open(); } });
  }
  private open() {
    if (this.shut || this.ws?.readyState === WebSocket.CONNECTING) return;
    this.on.status('connecting', this.room);
    const url = new URL('/ws', location.href); url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = this.ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.tries = 0; const { name, look, x, z } = this.me; this.send({ t: 'hi', name, look, room: this.room, x, z }); this.send({ t: 'ping', c: Date.now() }); };
    ws.onmessage = (e) => { if (e.data instanceof ArrayBuffer) { const b = new Uint8Array(e.data); if (b.length > VOICE_ID) this.on.voice([...b.subarray(0, VOICE_ID)].map((v) => v.toString(16).padStart(2, '0')).join(''), b.subarray(VOICE_ID)); return; } try { this.hear(JSON.parse(e.data)); } catch { /* skip */ } };
    ws.onclose = () => {
      if (this.ws !== ws || this.shut) return;
      this.id = ''; this.on.roster([]); this.on.status('offline', this.room);
      setTimeout(() => this.open(), Math.min(15_000, 700 * 1.7 ** this.tries++) * (0.8 + Math.random() * 0.4));
    };
  }
  private send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private hear(m: ServerMsg) {
    const { on } = this;
    switch (m.t) {
      case 'hi': this.id = m.id; this.last = ''; on.roster(m.players); on.status('online', m.room); on.voiceOffered(m.voice); if (m.ball) on.act('', m.ball); if (m.cars) on.act('', { k: 'cars', list: m.cars }); this.prefs(this.wants); if (this.micOn) this.send({ t: 'mic', on: true }); break;
      case 'full': this.shut = true; on.status('full', this.room); break;
      case 'pong': { const rtt = Date.now() - m.c; if (rtt < 2000) clock.offset = Math.round(m.now + rtt / 2 - Date.now()); break; }
      case 'in': on.join(m.p); break;
      case 'out': on.leave(m.id); break;
      case 's': on.moves(m.p.filter((p) => p[0] !== this.id)); break;
      case 'look': if (m.id !== this.id) on.look(m.id, m.name, m.look); break;
      case 'say': on.say(m.id, m.m); break;
      case 'emo': on.emote(m.id, m.e); break;
      case 'notes': on.notes(m.s, m.n); break;
      case 'act': on.act(m.id, m.a); break;
      case 'mic': on.mic(m.id, m.on); break;
      case 'note': on.note(m.n);
    }
  }
  move(me: Me) {
    this.me = me; const now = performance.now(); if (!this.id || now - this.lastSent < 75) return;
    const m: ClientMsg = { t: 'm', x: +me.x.toFixed(2), z: +me.z.toFixed(2), r: +me.r.toFixed(2), a: me.a, s: me.s }, raw = JSON.stringify(m);
    if (raw === this.last) return; this.last = raw; this.lastSent = now; this.send(m);
  }
  look(me: Me) { this.me = me; this.send({ t: 'look', name: me.name, look: me.look }); }
  say(m: string) { this.send({ t: 'say', m }); }
  emote(e: string) { this.send({ t: 'emo', e }); }
  askNotes(s: string) { this.send({ t: 'notes', s }); }
  act(a: Action) { this.send({ t: 'act', a }); }
  mic(on: boolean) { this.micOn = on; this.send({ t: 'mic', on }); }
  speak(f: Uint8Array<ArrayBuffer>) { const { ws } = this; if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 8000) ws.send(f); }
  prefs(p: { ear: boolean; calm: boolean }) { this.wants = p; this.send({ t: 'ear', on: p.ear }); this.send({ t: 'calm', on: p.calm }); }
  async postNote(s: string, m: string) { if (this.ws?.readyState !== WebSocket.OPEN) return 'You are offline. Try again in a moment.'; this.send({ t: 'note', s, m }); return null; }
}

export class SoloNet implements Net {
  id = 'me'; kind = 'solo' as const; private notes: Note[] = [];
  constructor(private me: Me, private on: NetEvents) { queueMicrotask(() => on.status('solo', '')); }
  private garage = new Garage();
  move(me: Me) { this.me = me; this.garage.move('me', me.x, me.z, me.r); } look(me: Me) { this.me = me; }
  say(m: string) { this.on.say('me', m); } emote() {}
  act(a: Action) { if (a.k === 'animal') this.on.act('me', a); else if (a.k === 'car') { const c = this.garage.ask('me', a.do, a.i, this.me.x, this.me.z, Date.now()); if (c) this.on.act('me', { k: 'cars', list: [c] }); } } mic() {} speak() {} prefs() {}
  askNotes(s: string) { this.on.notes(s, this.notes.filter((n) => n.s === s)); }
  async postNote(s: string, m: string) { const n = { id: String(Math.random()), s, m, name: this.me.name, c: this.me.look.c, ts: Date.now() }; this.notes.unshift(n); this.on.note(n); return null; }
}

// ── Artifact room ───────────────────────────────────────────────────────────
/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
function read(peer: any): PlayerState | null {
  const p = peer.presence; if (!p || typeof p.x !== 'number') return null;
  return { id: String(peer.peer), name: clean(p.n, 18) || 'Listener', look: { h: Math.floor(n(p.h, 0, HEADS.length - 1)), c: Math.floor(n(p.c, 0, COATS.length - 1)) }, x: n(p.x, -WORLD.x, WORLD.x), z: n(p.z, -WORLD.z, WORLD.z), r: n(p.r, -7, 7), a: Math.floor(n(p.a, 0, 9)), s: Math.floor(n(p.s, -1, STATIONS.length - 1, -1)) };
}
export class RoomNet implements Net {
  id = 'me'; kind = 'room' as const; private lastSent = 0; private last = ''; private said = 0; private heard = new Map<string, [number, number]>(); private known = new Map<string, PlayerState>();
  constructor(private room: any, private db: any, private me: Me, private on: NetEvents) {
    this.pushAll(); on.status('connecting', '');
    room.onConnection((ok: boolean) => on.status(ok ? 'online' : 'offline', ''), () => on.status('solo', ''));
    room.onPeers((ch: any) => {
      for (const p of ch.left) if (this.known.delete(p.peer)) { const c = this.garage.leave(p.peer, Date.now()); on.leave(p.peer); if (c) on.act('', { k: 'cars', list: [c] }); }
      for (const p of [...ch.joined, ...ch.updated]) {
        if (p.sameTab) { this.id = String(p.peer); continue; } const s = read(p); if (!s) continue; const old = this.known.get(s.id); this.hearActs(s.id, p.presence.v, !old); this.known.set(s.id, s);
        const say = p.presence.y, emo = p.presence.e, sk = n(say?.k, 0, 1e15), ek = n(emo?.k, 0, 1e15), h = this.heard.get(s.id);
        if (!old) { on.join(s); this.heard.set(s.id, [sk, ek]); continue; }
        if (old.name !== s.name || old.look.h !== s.look.h || old.look.c !== s.look.c) on.look(s.id, s.name, s.look);
        this.garage.move(s.id, s.x, s.z, s.r); on.moves([[s.id, s.x, s.z, s.r, s.a, s.s]]);
        if (h && sk > h[0]) { const t = clean(say.m, 160); if (t) on.say(s.id, t); } if (h && ek > h[1] && (EMOTES as readonly string[]).includes(emo.e)) on.emote(s.id, emo.e);
        this.heard.set(s.id, [sk, ek]);
      }
    });
  }
  // No server in here to ask, so the one who swings decides, by the same rules.
  private ref = new Referee(); private acts: { k: number; a: Action }[] = []; private seen = new Map<string, number>(); private actN = 0; private garage = new Garage();
  act(a: Action) {
    if (a.k === 'car') { const c = this.garage.ask(this.id, a.do, a.i, this.me.x, this.me.z, Date.now()); if (!c) return; a = { k: 'cars', list: [{ ...c, with: [...c.with] }] }; }
    if (a.k === 'bump' && !this.ref.flatten(a.to, Date.now())) return;
    if (a.k === 'jump' && !this.ref.jump(this.id, a.n, Date.now())) return;
    if (a.k === 'punch') { if (!this.ref.swing(this.id, Date.now())) return; const q = a.to ? this.known.get(a.to) : null; const r = q && Math.hypot(q.x - this.me.x, q.z - this.me.z) < REACH + 1.3 ? this.ref.land(q.id, Date.now()) : 'miss'; a = { ...a, to: r === 'miss' ? null : a.to, ko: r === 'ko' }; }
    this.actN = Math.max(this.actN + 1, Date.now()); this.acts = [...this.acts, { k: this.actN, a }].slice(-5); this.set({ v: this.acts }); if (a.k === 'animal' || a.k === 'five' || a.k === 'cars' || a.k === 'bump' || (a.k === 'punch' && a.to)) this.on.act(this.id, a);
  }
  private hearActs(id: string, list: unknown, quiet: boolean) {
    if (!Array.isArray(list)) return; const last = this.seen.get(id) ?? 0; let top = last;
    for (const e of list.slice(-5)) { const k = n(e?.k, 0, 1e15), a = e?.a; if (k <= last) continue; top = Math.max(top, k); if (quiet || !a) continue; const f = (v: unknown, m: number) => n(v, -m, m);
      if (a.k === 'jump') { this.ref.jump(id, a.n === 2 ? 2 : 1, Date.now()); this.on.act(id, { k: 'jump', n: a.n === 2 ? 2 : 1 }); } else if (a.k === 'punch') this.on.act(id, { k: 'punch', to: typeof a.to === 'string' ? a.to : null, ko: !!a.ko, dx: f(a.dx, 1), dz: f(a.dz, 1) }); else if (a.k === 'five') this.on.act(id, { k: 'five', to: String(a.to) }); else if (a.k === 'honk') this.on.act(id, { k: 'honk' }); else if (a.k === 'bump') this.on.act(id, { k: 'bump', to: String(a.to), dx: f(a.dx, 1), dz: f(a.dz, 1) });
      else if (a.k === 'cars' && Array.isArray(a.list)) { const list = []; for (const c of a.list.slice(0, 9)) { const mine = this.garage.cars[c?.i]; if (!mine) continue; Object.assign(mine, { x: f(c.x, 60), z: f(c.z, 45), r: f(c.r, 7), by: typeof c.by === 'string' ? c.by : null, with: Array.isArray(c.with) ? c.with.slice(0, 3).map(String) : [] }); list.push(mine); } this.on.act(id, { k: 'cars', list }); }
      else if (a.k === 'animal' && (a.who === 'cat' || a.who === 'dog')) this.on.act(id, { k: 'animal', who: a.who, how: a.how === 'kick' ? 'kick' : 'pet', x: f(a.x, 60), z: f(a.z, 45), dx: f(a.dx, 8), dz: f(a.dz, 8) }); else if (a.k === 'ball') this.on.act(id, { k: 'ball', x: f(a.x, 60), z: f(a.z, 45), vx: f(a.vx, 22), vz: f(a.vz, 22), up: n(a.up, 0, 9) }); }
    this.seen.set(id, top);
  }
  mic() {} speak() {} prefs() {}
  private set(p: Record<string, unknown>) { this.room.presence(p).catch(() => {}); }
  private pushAll() { const { name, look, x, z, r, a, s } = this.me; this.set({ n: name, h: look.h, c: look.c, x, z, r, a, s }); }
  move(me: Me) { this.me = me; this.garage.move(this.id, me.x, me.z, me.r); const now = performance.now(); if (now - this.lastSent < 75) return; const m = { x: +me.x.toFixed(2), z: +me.z.toFixed(2), r: +me.r.toFixed(2), a: me.a, s: me.s }, raw = JSON.stringify(m); if (raw === this.last) return; this.last = raw; this.lastSent = now; this.set(m); }
  look(me: Me) { this.me = me; this.pushAll(); }
  say(m: string) { this.said = Math.max(this.said + 1, Date.now()); this.set({ y: { k: this.said, m } }); this.on.say(this.id, m); }
  emote(e: string) { this.set({ e: { k: Date.now(), e } }); }
  async askNotes(s: string) {
    if (!this.db) return this.on.notes(s, []);
    try { const snap = await this.db.collection('notes').where('s', '==', s).limit(40).get(); const list = snap.docs.map((d: any) => { const v = d.data(); return { id: String(d.id), s, name: clean(v.name, 18) || 'Listener', c: Math.floor(n(v.c, 0, COATS.length - 1)), m: clean(v.m, 140), ts: n(v.ts, 0, 1e15) }; }); this.on.notes(s, list.sort((a: Note, b: Note) => b.ts - a.ts)); } catch { this.on.notes(s, []); }
  }
  async postNote(s: string, m: string) {
    const id = Math.random().toString(36).slice(2, 12), note: Note = { id, s, m: clean(m, 140), name: this.me.name, c: this.me.look.c, ts: Date.now() };
    try { await this.db.doc(`notes/${id}`).set({ s, m: note.m, name: note.name, c: note.c, ts: note.ts }); this.on.note(note); return null; } catch { return 'Only people invited as Contributors can pin notes here.'; }
  }
}
