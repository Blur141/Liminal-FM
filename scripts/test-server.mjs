// Starts the built server and checks the rules that keep a public room pleasant.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';

const PORT = 3999, DATA_DIR = mkdtempSync(join(tmpdir(), 'lfm-')), env = { ...process.env, PORT: String(PORT), DATA_DIR, ROOM_CAP: '4' };
const boot = async () => { const p = spawn('node', ['dist/server.mjs'], { env, stdio: 'inherit' }); for (let i = 0; i < 50; i++) { try { await fetch(`http://localhost:${PORT}/healthz`); break; } catch { await wait(100); } } return p; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = await boot();
async function join_(name, room = 'city', extra = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`), got = []; await new Promise((r) => ws.on('open', r)); const heard = []; ws.on('message', (m, bin) => (bin ? heard.push(m) : got.push(JSON.parse(m))));
  const c = { ws, got, heard, send: (m) => ws.send(JSON.stringify(m)), of: (t) => got.filter((m) => m.t === t) };
  c.send({ t: 'hi', name, look: { h: 1, c: 2 }, room, x: 0, z: 5, ...extra }); await wait(80); return c;
}
let n = 0; const ok = (what, v) => { assert.ok(v, what); console.log('  ok', what); n++; };
try {
  const a = await join_('Ada'), b = await join_('Bo');
  ok('newcomer gets the roster', b.of('hi')[0].players.some((p) => p.name === 'Ada')); ok('others hear them arrive', a.of('in')[0].p.name === 'Bo');
  a.send({ t: 'm', x: 1.5, z: 5, r: 0.5, a: 1, s: 4 }); await wait(150); const mv = b.of('s').flatMap((s) => s.p).at(-1); ok('movement is relayed', mv[1] === 1.5 && mv[5] === 4);
  a.send({ t: 'm', x: 55, z: -40, r: 0, a: 1, s: 0 }); a.send({ t: 'm', x: NaN, z: 'x', r: null, a: 99, s: -5 }); await wait(150); ok('teleporting is ignored', !b.of('s').flatMap((s) => s.p).some((p) => p[1] > 20));
  a.send({ t: 'say', m: '  hi\u202E\n there  ' }); await wait(80); ok('chat is cleaned', b.of('say')[0].m === 'hi there'); for (let i = 0; i < 30; i++) a.send({ t: 'say', m: 'spam ' + i }); await wait(150); ok('flooding is cut off', b.of('say').length < 11);
  const priv = await join_('Cy', 'velvet-kiosk'); ok('private rooms are separate', priv.of('hi')[0].players.length === 0);
  await join_('Di'); await join_('Dee'); const e = await join_('Ed'); ok('a full city opens a second one', e.of('hi')[0].room === 'city-2');
  await join_('F', 'velvet-kiosk'); await join_('Fi', 'velvet-kiosk'); await join_('G', 'velvet-kiosk'); const late = await join_('H', 'velvet-kiosk'); ok('a full private room says so', late.of('full').length === 1);
  b.send({ t: 'note', s: 'cafe', m: 'saved my seat' }); b.send({ t: 'note', s: 'nope', m: 'x' }); priv.send({ t: 'notes', s: 'cafe' }); await wait(100); ok('notes reach the room', a.of('note').length === 1); ok('and stay out of private ones', priv.of('notes')[0].n.length === 0);
  // Horseplay, in a room of its own
  const x = await join_('Xan', 'ring', { x: 0, z: 5 }), y = await join_('Yve', 'ring', { x: 1.5, z: 5 }), far = await join_('Zoe', 'ring', { x: 30, z: 5 });
  const xi = x.of('hi')[0].id, yi = y.of('hi')[0].id, zi = far.of('hi')[0].id, act = (c, a) => c.send({ t: 'act', a }), hits = (c) => c.of('act').filter((m) => m.a.k === 'punch' && m.a.to);
  act(x, { k: 'punch', to: zi, dx: 1, dz: 0 }); await wait(400); ok('no punching from across town', hits(far).length === 0);
  for (let i = 0; i < 3; i++) { act(x, { k: 'punch', to: yi, dx: 1, dz: 0 }); await wait(400); } ok('the third punch is a knockdown', hits(y).length === 3 && hits(y)[2].a.ko && !hits(y)[1].a.ko);
  act(x, { k: 'punch', to: yi, dx: 1, dz: 0 }); act(y, { k: 'punch', to: xi, dx: -1, dz: 0 }); await wait(400); ok('nobody is hit, or hits, while down', hits(y).length === 3);
  await wait(4200); act(y, { k: 'jump', n: 1 }); act(x, { k: 'punch', to: yi, dx: 1, dz: 0 }); await wait(400); ok('jumping dodges', hits(y).length === 3 && x.of('act').some((m) => m.a.k === 'jump'));
  y.send({ t: 'calm', on: true }); await wait(400); act(x, { k: 'punch', to: yi, dx: 1, dz: 0 }); await wait(100); ok('people can opt out of fighting', hits(y).length === 3 && x.of('act').some((m) => m.a.calm));
  act(x, { k: 'animal', who: 'dog', how: 'kick', x: 1, z: 5, dx: 3, dz: 0 }); act(y, { k: 'animal', who: 'dog', how: 'kick', x: 1, z: 5, dx: 3, dz: 0 }); act(x, { k: 'animal', who: 'yak', how: 'kick', x: 1, z: 5, dx: 3, dz: 0 }); await wait(100); ok('one kick per dog at a time', far.of('act').filter((m) => m.a.k === 'animal').length === 1);
  act(x, { k: 'ball', x: 1, z: 6, vx: 900, vz: 0, up: 3 }); await wait(100); const nw = await join_('New', 'ring'); ok('the ball is kept for late arrivals', nw.of('hi')[0].ball.vx === 22);
  // Cars. Number 0 is parked by the plaza at 11, 12.3
  const dv = await join_('Dov', 'garage', { x: 11, z: 10.5 }), pa = await join_('Pia', 'garage', { x: 12, z: 10.5 }), wk = await join_('Wes', 'garage', { x: -30, z: 5 });
  const di = dv.of('hi')[0].id, pi = pa.of('hi')[0].id, wi = wk.of('hi')[0].id, last = (c) => c.of('act').filter((m) => m.a.k === 'cars').at(-1)?.a.list[0];
  act(wk, { k: 'car', do: 'drive', i: 0 }); act(pa, { k: 'car', do: 'ride', i: 0 }); await wait(80); ok('no taking a car from far off, or riding with no driver', !last(dv));
  act(dv, { k: 'car', do: 'drive', i: 0 }); await wait(60); act(pa, { k: 'car', do: 'drive', i: 0 }); act(pa, { k: 'car', do: 'ride', i: 0 }); await wait(80); ok('one driver, friends in the other seats', last(wk).by === di && last(wk).with[0] === pi);
  await wait(500); dv.send({ t: 'm', x: 11 - 12, z: 13, r: -1.57, a: 8, s: -1 }); await wait(150); pa.send({ t: 'm', x: 30, z: 30, r: 0, a: 9, s: -1 }); await wait(150); const pm = wk.of('s').flatMap((v) => v.p).filter((v) => v[0] === pi).at(-1); ok('passengers go where the car goes', pm[1] === -1 && pm[2] === 13);
  act(dv, { k: 'bump', to: wi, dx: -1, dz: 0 }); await wait(60); ok('no running people over from afar', !wk.of('act').some((m) => m.a.k === 'bump'));
  const nr = await join_('Nor', 'garage', { x: -3, z: 13 }); act(dv, { k: 'bump', to: nr.of('hi')[0].id, dx: -1, dz: 0 }); await wait(60); ok('but close up they go flying', nr.of('act').some((m) => m.a.k === 'bump')); ok('late arrivals see the cars where they are', nr.of('hi')[0].cars[0].by === di && nr.of('hi')[0].cars[0].x === -1);
  dv.ws.close(); await wait(100); ok('a driver who vanishes leaves the wheel free', last(pa).by === null && last(pa).with[0] === pi); act(pa, { k: 'car', do: 'drive', i: 0 }); await wait(60); ok('and a passenger can take it', last(pa).by === pi); act(pa, { k: 'car', do: 'out', i: 0 }); await wait(60); ok('getting out empties the car', last(pa).by === null && !last(pa).with.length);
  // Voice
  const frame = Buffer.alloc(324, 7); x.ws.send(frame); await wait(60); ok('no voice before the mic is on', y.heard.length === 0);
  x.send({ t: 'mic', on: true }); x.ws.send(frame); x.ws.send(Buffer.alloc(900)); await wait(80); ok('voice reaches people nearby, with the right name on it', y.heard.length === 1 && y.heard[0].length === 329 && y.heard[0].subarray(0, 5).toString('hex') === xi); ok('and nobody further off', far.heard.length === 0);
  y.send({ t: 'ear', on: false }); await wait(40); x.ws.send(frame); await wait(60); ok('people can stop hearing voices', y.heard.length === 1); y.send({ t: 'ear', on: true }); for (let i = 0; i < 200; i++) x.ws.send(frame); await wait(150); ok('a voice flood is cut off', y.heard.length < 40);
  a.ws.send('not json'); a.ws.send('{"t":"m"}'); await wait(60); ok('garbage does no harm', (await (await fetch(`http://localhost:${PORT}/healthz`)).json()).ok);
  b.ws.close(); await wait(100); ok('leaving is announced', a.of('out').length === 1);
  ok('invite links serve the page', (await (await fetch(`http://localhost:${PORT}/r/velvet-kiosk`)).text()).includes('src="/assets/')); ok('no reading outside the site', (await fetch(`http://localhost:${PORT}/..%2f..%2fpackage.json`)).status !== 200);
  await wait(1600); srv.kill(); await wait(300); srv = await boot(); const z = await join_('Zed'); z.send({ t: 'notes', s: 'cafe' }); await wait(100); ok('notes survive a restart', z.of('notes')[0].n[0].m === 'saved my seat');
  srv.kill(); await wait(200); env.VOICE = 'off'; srv = await boot(); const q1 = await join_('Q'), q2 = await join_('R'); q1.send({ t: 'mic', on: true }); q1.ws.send(frame); await wait(80); ok('VOICE=off really is off', q1.of('hi')[0].voice === false && q2.heard.length === 0);
  console.log(`\n${n} checks passed`);
} finally { srv.kill(); }
process.exit(0);
