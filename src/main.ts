import { Game, type Prompt } from './game.ts';
import { Radio } from './audio/radio.ts';
import { clock, RoomNet, ServerNet, SoloNet, type Net, type NetEvents, type Status } from './net/net.ts';
import { drawMap, mapToWorld } from './ui/map.ts';
import { CARD_ART, EMOTE_ART, ICON } from './ui/art.ts';
import { STATIONS, stationById, type Station } from '../shared/stations.ts';
import { Act, COATS, EMOTES, HEADS, HEAD_NAMES, onAir, type Emote } from '../shared/world.ts';
import { Voice } from './audio/voice.ts';
import { clean, cleanRoom, PUBLIC_ROOM, type Note } from '../shared/protocol.ts';

type El = HTMLElement;
const $ = <T extends El = El>(id: string) => document.getElementById(id) as T;
/** Small element maker. Text always goes in as text, never as markup. */
function h(tag: string, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): El {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'svg') e.innerHTML = v as string; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') e.setAttribute('style', v as string); else if (k in e && k !== 'ariaPressed') (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), String(v));
  }
  e.append(...kids); return e;
}
const store = {
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem('lfm.' + k) ?? 'null') ?? d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('lfm.' + k, JSON.stringify(v)); } catch { /* private window */ } },
};
const touch = matchMedia('(pointer: coarse)').matches;
const claude = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
const hosted = !!import.meta.env.VITE_PREVIEW || !!claude?.use;                                   // running as a Claude artifact
const wanted = hosted ? '' : cleanRoom(location.pathname.match(/^\/r\/([^/]+)/)?.[1] ?? '');

// ── You ─────────────────────────────────────────────────────────────────────
const saved = store.get('me', { name: '', h: Math.floor(Math.random() * HEADS.length), c: Math.floor(Math.random() * 6) });
const look = { h: saved.h % HEADS.length || 0, c: saved.c % COATS.length || 0 };
const radio = new Radio(clock.now, !hosted);
radio.volume = store.get('vol', 0.8); radio.hiss = store.get('hiss', true);
// The signs are painted with this face, so wait for it, but not for long.
await Promise.race([document.fonts.load('64px Michroma'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
function makeGame() {
  try { return new Game($<HTMLCanvasElement>('world'), $('labels'), radio, saved.name || 'Listener', { ...look }); }
  catch (e) { $('enter').hidden = true; $('room-note').hidden = false; $('room-note').textContent = 'This browser can’t draw 3D. Turn on hardware acceleration in its settings, or try another browser or device.'; throw e; }
}
const game = makeGame();
game.pixel = store.get('pixel', false); if (game.pixel) game.resize();
const heard = new Set<string>(store.get<string[]>('heard', []));
const voice = new Voice(radio, (f) => net?.speak(f)); voice.volume = store.get('vvol', 1); voice.hearing = store.get('ear', true);
let voiceOK = false, calm = store.get('calm', false);
let net: Net | null = null, room = '', status: Status = 'connecting';
const nameField = $<HTMLInputElement>('name'); nameField.value = saved.name;

let faces: string[] = [];
const face = (l: { h: number; c: number }) => faceCache.get(`${l.h}.${l.c}`) ?? (() => { const u = game.portraits([l], 96)[0]; faceCache.set(`${l.h}.${l.c}`, u); return u; })();
const faceCache = new Map<string, string>();
function pickers(heads: El, coats: El, change: () => void) {
  heads.replaceChildren(...HEADS.map((_, i) => h('button', { type: 'button', className: 'hd', title: HEAD_NAMES[i], 'aria-label': HEAD_NAMES[i], 'aria-pressed': i === look.h, onclick: () => { look.h = i; mark(); change(); } }, faces[i] ? h('img', { src: faces[i], alt: '' }) : '')));
  coats.replaceChildren(...COATS.map((c, i) => h('button', { type: 'button', className: 'ct', style: `--c:${c}`, 'aria-label': `Coat ${i + 1}`, 'aria-pressed': i === look.c, onclick: () => { look.c = i; mark(); change(); } })));
  const mark = () => { [...heads.children].forEach((e, i) => e.setAttribute('aria-pressed', String(i === look.h))); [...coats.children].forEach((e, i) => e.setAttribute('aria-pressed', String(i === look.c))); game.setLook({ ...look }); radio.blip('ui'); };
}
const saveMe = () => store.set('me', { name: game.me.name === 'Listener' ? '' : game.me.name, ...look });

// ── Title screen ────────────────────────────────────────────────────────────
pickers($('heads'), $('coats'), () => {});
requestAnimationFrame(() => setTimeout(() => { faces = game.portraits(HEADS.map((_, i) => ({ h: i, c: 6 }))); pickers($('heads'), $('coats'), () => {}); }, 30));
if (wanted) { $('room-note').textContent = `You've been invited to the private room “${wanted}”.`; $('room-note').hidden = false; }
if (!hosted) fetch('/healthz').then((r) => r.json()).then((d: { players: number }) => { if (d.players > 0) $('here').textContent = d.players === 1 ? '1 person is out walking right now' : `${d.players} people are out walking right now`; }).catch(() => {});
$('enter').addEventListener('submit', (e) => { e.preventDefault(); enter(); });

function enter() {
  if (game.playing) return;
  game.me.name = clean(nameField.value, 18) || 'Listener'; saveMe(); nameField.blur(); radio.start(); game.playing = true; document.body.classList.remove('title'); $('start').hidden = true; $('hud').hidden = false; tunerSize(); radio.blip('pop');
  hint(touch ? 'Drag to walk, or tap where you want to go. Follow the rings to find a station.' : 'W A S D to walk, Space to jump, Q to punch or kick. Follow the rings to find a station.');
  void connect();
}
async function connect() {
  if (hosted) {
    const wait = <T,>(p: Promise<T>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 9000))]);
    const [r, d] = await Promise.all([wait(claude?.use('room') ?? Promise.resolve(null)), wait(claude?.use('db') ?? Promise.resolve(null))]).catch(() => [null, null]);
    net = r ? new RoomNet(r, d, game.me, events) : new SoloNet(game.me, events);
  } else net = new ServerNet(game.me, wanted || PUBLIC_ROOM, events);
  net.prefs({ ear: voice.hearing, calm });
}
game.meId = () => net?.id || 'me';
game.onAct = (a) => net?.act(calm && a.k === 'punch' ? { ...a, to: null } : a);
game.hearVoice = (o, dist, right) => voice.place(o.id, dist, right, o.muted);

// ── Things that arrive ──────────────────────────────────────────────────────
const events: NetEvents = {
  status(s, r) {
    const was = status; status = s; if (r) room = r; const b = $('banner');
    b.hidden = !(s === 'offline' || s === 'full'); b.textContent = s === 'full' ? 'This room is full. Ask for another link, or come in through the public city.' : 'Lost the signal. Reconnecting…';
    if (s === 'online' && was === 'offline') system('Back on the air.'); people();
  },
  act(id, a) {
    if (a.k === 'punch' && a.calm) { if (id === game.meId()) system(`${game.others.get(a.to ?? '')?.name ?? 'They'} would rather not fight.`); return; }
    game.happen(id, a);
  },
  mic(id, on) { const o = game.others.get(id); if (o) { o.mic = on; if (open === 'people') people(); } },
  voice(id, f) { const o = game.others.get(id); if (o && !o.muted) voice.hear(id, f); },
  voiceOffered(yes) { voiceOK = yes; act('voice')!.hidden = !yes; if (!yes && voice.on) void talkOut(false); },
  roster(list) { voice.clear(); game.clear(); list.forEach((p) => game.add(p)); people(); },
  join(p) { game.add(p); system(`${p.name} is here`); radio.blip('pop'); people(); },
  leave(id) { const o = game.others.get(id); if (o) system(`${o.name} left`); voice.drop(id); game.drop(id); people(); },
  moves(m) { game.moves(m); }, look(id, name, l) { game.relook(id, name, l); people(); },
  say(id, text) {
    const o = game.others.get(id), mine = id === net?.id; if (!mine && (!o || o.muted)) return;
    game.say(mine ? null : id, text); line(mine ? game.me.name : o!.name, COATS[mine ? look.c : o!.body.look.c], text); if (!mine) radio.blip('ui');
  },
  emote(id, e) { game.emote(id, e as Emote, EMOTE_ART[e] ?? ''); },
  notes(s, list) { if (board?.id === s) { notes = list; showNotes(); } },
  note(n) { if (board?.id === n.s && !notes.some((v) => v.id === n.id)) { notes.unshift(n); showNotes(); } },
};

// ── Chat ────────────────────────────────────────────────────────────────────
const readable: Record<string, string> = { '#3b4148': '#aab6c0', '#7a5aa6': '#b79be0', '#2f7fa8': '#79c3e8', '#3f8f6b': '#7fd0a9' };
function put(li: El) { const log = $('log'); log.append(li); while (log.children.length > 60) log.firstChild!.remove(); log.scrollTop = 1e6; setTimeout(() => li.classList.add('old'), 14_000); }
function line(name: string, color: string, text: string) { put(h('li', {}, h('b', { style: `--c:${readable[color] ?? color}` }, name), text)); }
function system(text: string) { put(h('li', { className: 'sys' }, text)); }
function talk(on: boolean) { $('say').hidden = !on; document.body.classList.toggle('talking', on); $('talk').classList.toggle('on', on); act('chat')?.setAttribute('aria-pressed', String(on)); if (on) { $('log').scrollTop = 1e6; $('line').focus(); } else $('line').blur(); busy(); }
$('say').addEventListener('submit', (e) => { e.preventDefault(); const f = $<HTMLInputElement>('line'), m = clean(f.value, 160); f.value = ''; if (m) { if (status === 'offline') { system('Not sent: you are offline.'); f.value = m; return; } net?.say(m); } if (!touch || !m) talk(false); });

// ── Navigation and panels ───────────────────────────────────────────────────
type Panel = 'people' | 'invite' | 'cards' | 'settings' | 'notes' | 'look';
let open: Panel | null = null, board: Station | null = null, notes: Note[] = [];
const NAV: [Panel | 'map', string, string, string][] = [['people', ICON.people, '', 'People here'], ['invite', ICON.invite, 'Invite', 'Invite friends'], ['map', ICON.map, 'Map', 'Map'], ['cards', ICON.cards, 'Cards', 'Your postcards'], ['settings', ICON.gear, '', 'Settings']];
for (const [id, svg, label, title] of NAV) $('nav').append(h('button', { type: 'button', id: 'nav-' + id, title, 'aria-label': title, 'aria-expanded': 'false', onclick: () => (id === 'map' ? map() : panel(open === id ? null : id)) }, h('span', { svg }), h('span', { className: id === 'people' ? 'n' : 't' }, id === 'people' ? '1' : label)));
document.querySelectorAll('#nav .t:empty').forEach((e) => e.remove());
const busy = () => { game.busy = !$('say').hidden || !$('map').hidden || (open !== null && ['notes', 'look'].includes(open)); };
function panel(p: Panel | null) {
  open = p; $('panel').hidden = !p; for (const [id] of NAV) if (id !== 'map') $('nav-' + id).setAttribute('aria-expanded', String(id === p)); if (p !== 'notes') board = null; busy(); if (!p) return; $('emotes').hidden = true;
  const body = h('div', { className: 'in' }), title = { people: 'People here', invite: 'Invite friends', cards: 'Your postcards', settings: 'Settings', notes: board ? `Notes at ${board.name}` : '', look: 'Change your look' }[p];
  $('panel').replaceChildren(h('header', {}, h('h2', {}, title), h('button', { className: 'x', type: 'button', 'aria-label': 'Close', svg: ICON.x, onclick: () => panel(null) })), body); RENDER[p](body); radio.blip('ui');
}
const RENDER: Record<Panel, (b: El) => void> = {
  people(b) {
    const row = (name: string, l: { h: number; c: number }, s: number, ...acts: El[]) => h('div', { className: 'row' }, h('img', { className: 'face', src: face(l), alt: '', style: `--c:${COATS[l.c]}` }), h('div', { className: 'g' }, h('strong', {}, name), h('small', {}, s >= 0 && STATIONS[s] ? `Listening at ${STATIONS[s].name}` : 'Somewhere in the static')), ...acts);
    b.append(row(`${game.me.name} (you)`, look, game.me.s, h('button', { className: 'btn', type: 'button', onclick: () => panel('look') }, 'Change')));
    for (const o of game.others.values()) if (!o.leaving) b.append(row(o.name, o.body.look, o.s, h('button', { className: 'btn', type: 'button', onclick: () => { game.walkNear(o.x, o.z); if (innerWidth < 700) panel(null); } }, 'Walk over'), h('button', { className: 'btn', type: 'button', 'aria-pressed': String(o.muted), onclick: (e: Event) => { o.muted = !o.muted; (e.target as El).textContent = o.muted ? 'Unmute' : 'Mute'; } }, o.muted ? 'Unmute' : 'Mute')));
    if (!game.others.size) b.append(h('p', { style: 'margin-top:12px' }, status === 'solo' ? 'You have the city to yourself. The live connection is not available here.' : 'Nobody else yet. Send a friend the link and wait by the mast.'), h('button', { className: 'btn main', type: 'button', onclick: () => panel('invite') }, 'Invite friends'));
  },
  invite(b) {
    if (hosted) return void b.append(h('p', {}, 'This is the preview. Friends you invite from the Share button can walk around in here with you; they need to be signed in to Claude.'), h('div', { style: 'margin:0 0 16px' }, document.createElement('claude-share')), h('p', {}, 'Once the full version is online, this panel gives you a link that works for anyone.'));
    const url = `${location.origin}${room && room !== PUBLIC_ROOM ? `/r/${room}` : '/'}`, f = h('input', { readOnly: true, value: url, 'aria-label': 'Link', onfocus: (e: Event) => (e.target as HTMLInputElement).select() }) as HTMLInputElement;
    const copy = h('button', { className: 'btn main', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; } catch { f.focus(); f.select(); copy.textContent = 'Press copy'; } setTimeout(() => { copy.textContent = 'Copy'; }, 1800); } }, 'Copy');
    b.append(h('p', {}, room && room !== PUBLIC_ROOM ? `Anyone with this link lands in “${room}” with you.` : 'You are in the public city. Anyone with this link can walk in.'), h('div', { className: 'link' }, f, copy));
    if (navigator.share && touch) b.append(h('button', { className: 'btn', type: 'button', style: 'margin:-6px 0 18px', onclick: () => navigator.share({ title: 'Liminal FM', text: 'Come and listen with me', url }).catch(() => {}) }, 'Share'));
    const nm = h('input', { id: 'room-name', maxLength: 24, placeholder: 'name-your-room', 'aria-label': 'Room name', autocomplete: 'off' }) as HTMLInputElement;
    b.append(h('form', { onsubmit: (e: Event) => { e.preventDefault(); const words = ['amber', 'velvet', 'static', 'quiet', 'neon', 'distant'], w2 = ['kiosk', 'signal', 'platform', 'arcade', 'lantern', 'harbour'], pick = (a: string[]) => a[(Math.random() * a.length) | 0]; location.assign('/r/' + (cleanRoom(nm.value.trim().replace(/\s+/g, '-')) || `${pick(words)}-${pick(w2)}-${100 + ((Math.random() * 900) | 0)}`)); } }, h('p', { style: 'margin:0' }, 'Want the city to yourselves? Open a private room, then send that link.'), h('div', { className: 'link', style: 'margin:0' }, nm, h('button', { className: 'btn', type: 'submit' }, 'Open'))));
  },
  cards(b) {
    b.append(h('p', {}, heard.size === STATIONS.length ? 'All eight. You have heard everything this city has to say.' : `Radio stations used to post a card to anyone who wrote in to say they'd heard them. You have ${heard.size} of ${STATIONS.length}.`));
    b.append(h('div', { className: 'qsls' }, ...STATIONS.map((s) => (heard.has(s.id) ? qsl(s) : h('div', { className: 'qsl no' }, h('b', {}, s.hidden ? '??.?' : s.freq.toFixed(1)), h('span', {}, s.hidden ? 'Unlisted. Try the water.' : s.nightOnly ? 'Only after 22:00' : s.name))))));
  },
  settings(b) {
    const sw = (label: string, on: boolean, f: (v: boolean) => void) => h('div', { className: 'set' }, h('span', {}, label), h('button', { className: 'sw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: (e: Event) => { const t = e.currentTarget as El, v = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', String(v)); f(v); } }));
    b.append(h('div', { className: 'set' }, h('span', {}, 'Volume'), h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(radio.volume), 'aria-label': 'Volume', oninput: (e: Event) => volume(+(e.target as HTMLInputElement).value) })), sw('Static between stations', radio.hiss, (v) => { radio.hiss = v; store.set('hiss', v); }), sw('Hear other people’s voices', voice.hearing, (v) => { voice.hearing = v; store.set('ear', v); net?.prefs({ ear: v, calm }); }), h('div', { className: 'set' }, h('span', {}, 'Voice volume'), h('input', { type: 'range', min: '0', max: '1.6', step: '0.01', value: String(voice.volume), 'aria-label': 'Voice volume', oninput: (e: Event) => { voice.volume = +(e.target as HTMLInputElement).value; store.set('vvol', voice.volume); } })), sw('No punching, given or taken', calm, (v) => { calm = v; store.set('calm', v); net?.prefs({ ear: voice.hearing, calm: v }); }), sw('Pixel view', game.pixel, (v) => { game.pixel = v; store.set('pixel', v); game.resize(); }), h('div', { className: 'set' }, h('span', {}, 'Name, head and coat'), h('button', { className: 'btn', type: 'button', onclick: () => panel('look') }, 'Change')));
    if (!touch) b.append(h('div', { className: 'keys' }, ...([['WASD', 'Walk, or click the ground'], ['Shift', 'Run'], ['Space', 'Jump (twice for a flip)'], ['Q', 'Punch, or kick the ball and animals'], ['E', 'Sit, read notes, pet, high five, get in or out of a car'], ['V', 'Mic on or off'], ['F', 'Dance (press again for more)'], ['1–6', 'React'], ['Enter', 'Chat'], ['M', 'Map'], ['Scroll', 'Zoom']] as const).flatMap(([k, t]) => [h('span', {}, h('kbd', {}, k)), h('span', {}, t)])));
    b.append(h('p', { style: 'margin:16px 0 0' }, 'Music is broadcast by ', h('a', { href: 'https://somafm.com/', target: '_blank', rel: 'noopener' }, 'SomaFM'), ', which runs on listener donations. If a station stays with you, ', h('a', { href: 'https://somafm.com/support/', target: '_blank', rel: 'noopener' }, 'support them'), '.'));
  },
  notes(b) {
    const t = h('textarea', { id: 'note-text', maxLength: 140, placeholder: 'Leave something for whoever comes next', 'aria-label': 'Your note' }) as HTMLTextAreaElement, err = h('small', { role: 'alert', style: 'color:var(--lamp)' });
    b.append(h('form', { onsubmit: async (e: Event) => { e.preventDefault(); const m = clean(t.value, 140); if (!m || !board) return; const bad = await net?.postNote(board.id, m); err.textContent = bad ?? ''; if (!bad) { t.value = ''; radio.blip('pop'); } } }, t, err, h('button', { className: 'btn main', type: 'submit' }, 'Pin it up')), h('div', { className: 'notes', id: 'notes' })); showNotes();
  },
  look(b) {
    const n = h('input', { id: 'rename', maxLength: 18, value: game.me.name === 'Listener' ? '' : game.me.name, placeholder: 'Listener', 'aria-label': 'Name', autocomplete: 'off' }) as HTMLInputElement, hs = h('div', { className: 'heads' }), cs = h('div', { className: 'coats', style: 'margin:16px 0' });
    b.append(h('form', { onsubmit: (e: Event) => { e.preventDefault(); game.me.name = clean(n.value, 18) || 'Listener'; saveMe(); net?.look(game.me); panel(null); people(); } }, h('div', { className: 'link', style: 'margin:0 0 8px' }, n), hs, cs, h('button', { className: 'btn main', type: 'submit' }, 'Done'))); pickers(hs, cs, () => {});
  },
};
const PAPER = ['#fff3c9', '#d4ecff', '#ffd9d2', '#dcf3d4'];
function showNotes() { const box = document.getElementById('notes'); if (!box) return; box.replaceChildren(...notes.map((n) => h('div', { className: 'note', style: `--p:${PAPER[n.m.length % 4]}` }, n.m, h('small', {}, `${n.name}, ${ago(n.ts)}`)))); if (!notes.length) box.replaceChildren(h('p', { style: 'grid-column:1/-1;margin:0' }, 'Nothing pinned here yet.')); }
const ago = (t: number) => { const m = Math.max(0, (clock.now() - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m | 0} min ago` : m < 1440 ? `${(m / 60) | 0} h ago` : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
const qsl = (s: Station, extra?: El) => h('div', { className: 'qsl', style: `--c:${s.color}`, title: s.blurb }, h('b', {}, s.freq.toFixed(1)), h('span', {}, s.name), h('i', { svg: CARD_ART[s.id] }), ...(extra ? [extra] : []));
let peopleSoon = 0;
function people() { clearTimeout(peopleSoon); peopleSoon = window.setTimeout(() => { const n = 1 + [...game.others.values()].filter((o) => !o.leaving).length; $('nav-people').querySelector('.n')!.textContent = String(n); $('nav-people').setAttribute('aria-label', `${n} ${n === 1 ? 'person' : 'people'} here`); if (open === 'people') panel('people'); }, 60); }

// ── Map ─────────────────────────────────────────────────────────────────────
const mapc = $<HTMLCanvasElement>('mapc'); $('map').querySelector('.x')!.innerHTML = ICON.x;
function map(on: boolean = !!$('map').hidden) { $('map').hidden = !on; busy(); if (on) { panel(null); drawMap(mapc, game, heard); } }
$('map').addEventListener('click', (e) => { if (e.target !== mapc) return map(false); const p = mapToWorld(mapc, e.clientX, e.clientY); if (game.car) { map(false); hint('Get out of the car first, then I can walk you there.'); } else if (game.walkTo(p.x, p.z, true)) map(false); });

// ── Doing things ────────────────────────────────────────────────────────────
const act = (id: string) => document.getElementById('act-' + id);
async function talkOut(on = !voice.on) {
  if (on) { const bad = await voice.open(); if (bad) { hint(bad); return; } hint('Your mic is on. Anyone inside the white ring can hear you.'); } else voice.close();
  net?.mic(voice.on); game.micOn = voice.on; const b = act('voice')!;
  b.setAttribute('aria-pressed', String(voice.on)); b.setAttribute('aria-label', voice.on ? 'Turn your mic off' : 'Turn your mic on'); b.querySelector('i')!.innerHTML = voice.on ? ICON.mic : ICON.micoff; radio.blip('ui');
}
voice.onLost = () => { void talkOut(false); hint('Your microphone was disconnected.'); };
for (const [id, svg, label, key, f] of [['voice', ICON.micoff, 'Voice', 'V', () => void talkOut()], ['chat', ICON.chat, 'Chat', '', () => talk(!!$('say').hidden)], ['react', ICON.smile, 'React', '', () => { $('emotes').hidden = !$('emotes').hidden; $('hint').hidden = true; }], ['dance', ICON.dance, 'Dance', 'F', () => game.dance()], ['hit', ICON.fist, 'Punch or kick', 'Q', () => game.swing()], ['jump', ICON.jump, 'Jump', 'Space', () => game.jump()]] as const) $('acts').append(h('button', { type: 'button', id: 'act-' + id, 'aria-label': label, title: key ? `${label} (${key})` : label, onclick: (e: Event) => { f(); (e.currentTarget as El).blur(); } }, h('i', { svg }), h('span', {}, label)));
act('voice')!.hidden = true;                                       // until the server says it offers voice
const react = (e: Emote) => { game.emote(null, e, EMOTE_ART[e]); net?.emote(e); radio.blip('pop'); $('emotes').hidden = true; };
$('emotes').append(...EMOTES.map((e, i) => h('button', { type: 'button', 'aria-label': e, title: `${e} (${i + 1})`, svg: EMOTE_ART[e], onclick: () => react(e) })));
function interact(p: Prompt = game.prompt) {
  if (!p) return; if (p.kind === 'sit') game.sit(); else if (p.kind === 'stand') game.stand(); else if (p.kind === 'five') net?.act({ k: 'five', to: p.id });
  else if (p.kind === 'car') net?.act({ k: 'car', do: p.do, i: p.i }); else if (p.kind === 'out') net?.act({ k: 'car', do: 'out', i: 0 });
  else if (p.kind === 'pet') { game.pet(p.who); if (!store.get(p.who, false)) { store.set(p.who, true); system(p.who === 'cat' ? 'The cat is called Static.' : 'The dog is called Woofer.'); } }
  else { board = stationById(p.board.station); notes = []; const b = board; panel('notes'); board = b; if (b) net?.askNotes(b.id); }
}
$('prompt').addEventListener('click', (e) => { interact(); (e.currentTarget as El).blur(); });
$('prompt2').addEventListener('click', (e) => { game.swing(); (e.currentTarget as El).blur(); });
game.onCar = (how) => {
  if (how === 'drive') hint(touch ? 'Drag to steer, or tap where to drive. The fist honks, the arrow hops.' : 'W and S to go and brake, A and D to steer. Q honks, Space hops, E gets you out.');
  else if (how === 'ride') hint(`You're riding along. ${touch ? 'Tap Get out' : 'Press E'} to hop out.`); else $('hint').hidden = true;
};
game.onStep = () => radio.blip('step');
addEventListener('keydown', (e) => {
  if (!game.playing || e.metaKey || e.ctrlKey || e.altKey) return; const typing = /^(INPUT|TEXTAREA)$/.test((e.target as El).tagName) && (e.target as HTMLInputElement).type !== 'range';
  if (e.key === 'Escape') { if (!$('say').hidden) talk(false); else if (!$('map').hidden) map(false); else if (!$('emotes').hidden) $('emotes').hidden = true; else panel(null); return; } if (typing || e.repeat) return;
  const k = e.key.toLowerCase(), onButton = (e.target as El).tagName === 'BUTTON'; if (k === 'enter' && !onButton && $('map').hidden) { e.preventDefault(); talk(true); } else if (k === 'm') map(); else if (game.busy) return; else if (k === ' ') { if (!onButton) { e.preventDefault(); game.jump(); } } else if (k === 'q') game.swing(); else if (k === 'v') { if (voiceOK) void talkOut(); } else if (k === 'e') { e.preventDefault(); interact(); } else if (k === 'f') game.dance(); else if (k >= '1' && k <= '6') react(EMOTES[+k - 1]);
});

// ── Tuner ───────────────────────────────────────────────────────────────────
const LO = 87, HI = 108.6, at = (f: number) => ((f - LO) / (HI - LO)) * 100, band = $('band'), stn = new Map<string, El>();
for (let f = 88; f <= 108; f += 4) band.append(h('span', { className: 'mhz', style: `left:${at(f)}%` }, String(f)));
for (const s of STATIONS) { const b = h('button', { className: 'stn', type: 'button', style: `left:${at(s.freq)}%;--c:${s.color}`, title: `Walk to ${s.name}`, onclick: (e: Event) => { if (game.car) { hint('Get out of the car first, then I can walk you there.'); return; } game.walkTo(s.x + (s.id === 'mall' ? -3 : 0), s.z + 1.5, true); (e.currentTarget as El).blur(); } }, s.name.replace(/^The /, ''), h('sup')); stn.set(s.id, b); band.append(b); }
let needle = 97, wide = true, scaleW = 1, bandW = 1, bandX = 0;
const tunerSize = () => { wide = innerWidth > 900; scaleW = $('scale').clientWidth; bandW = band.offsetWidth; bandX = band.offsetLeft; if (wide) band.style.transform = ''; }; addEventListener('resize', tunerSize);
function volume(v: number) { radio.volume = v; radio.muted = v === 0; store.set('vol', v || 0.5); $<HTMLInputElement>('volume').value = String(v); muteIcon(); }
const muteIcon = () => { $('mute').innerHTML = radio.muted ? ICON.quiet : ICON.loud; $('mute').setAttribute('aria-label', radio.muted ? 'Unmute' : 'Mute'); }; muteIcon();
$('mute').addEventListener('click', () => { radio.muted = !radio.muted; if (!radio.muted && radio.volume === 0) volume(0.6); muteIcon(); }); $<HTMLInputElement>('volume').value = String(radio.volume); $('volume').addEventListener('input', (e) => volume(+(e.target as HTMLInputElement).value));

let playing: Record<string, string> = {};
const askNow = () => { if (!hosted && !document.hidden && game.playing) fetch('/api/now').then((r) => r.json()).then((d) => { playing = d; }).catch(() => {}); }; setInterval(askNow, 30_000);
let hintGone = 0; function hint(t: string) { $('hint').textContent = t; $('hint').hidden = false; clearTimeout(hintGone); hintGone = window.setTimeout(() => { $('hint').hidden = true; }, 12_000); }
const text = (id: string, v: string) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
let slowTick = 0, promptKey = '', tuned: string | null = null;

function hud(dt: number) {
  let loud = 0; for (const o of game.others.values()) loud = Math.max(loud, o.body.voice);
  radio.duck = Math.max(loud, voice.level * 0.8); game.you.voice = voice.on ? voice.level : 0; if (voice.on) act('voice')!.style.setProperty('--lv', voice.level.toFixed(2));
  const { me } = game, s = radio.station, lv = radio.level;
  // The needle sits on a station when you stand in it, and wanders between the nearest ones when you don't.
  let num = 0, den = 0; for (const v of STATIONS) { if (v.hidden && !heard.has(v.id)) continue; const w = 1 / (4 + Math.hypot(me.x - v.x, me.z - v.z)) ** 3; num += v.freq * w; den += w; }
  const drift = num / den + Math.sin(performance.now() / 900) * 0.12 * (1 - lv), k = Math.min(1, lv * 2.2), to = s ? drift + (s.freq - drift) * k : drift; needle += (to - needle) * Math.min(1, dt * 5);
  const px = (at(needle) / 100) * bandW; if (wide) $('needle').style.transform = `translateX(${(bandX + px).toFixed(1)}px)`; else band.style.transform = `translateX(${(scaleW / 2 - px).toFixed(1)}px)`;
  text('freq', needle.toFixed(1)); if ((slowTick += dt) < 0.2) return; slowTick = 0;
  const on = s && lv > 0.12 ? s : null; if (on?.id !== tuned) { tuned = on?.id ?? null; if (on) askNow(); }
  for (const v of STATIONS) { const b = stn.get(v.id)!, n = [...game.others.values()].filter((o) => o.s >= 0 && STATIONS[o.s].id === v.id).length; b.hidden = !!v.hidden && !heard.has(v.id); b.classList.toggle('on', v === on); b.classList.toggle('heard', heard.has(v.id)); b.classList.toggle('shut', !onAir(v, game.hour)); const sup = b.lastElementChild!; const t = n ? String(n) : ''; if (sup.textContent !== t) sup.textContent = t; }
  if (on) { const mode = radio.source(on.id); text('st', on.name); text('trk', mode === 'live' ? (playing[on.id] ? `${playing[on.id]}  ·  SomaFM ${on.show}` : `SomaFM ${on.show}  ·  ${on.genre}`) : mode === 'opening' ? 'Tuning in…' : `The house band  ·  ${on.genre}`); }
  else { const near = STATIONS.filter((v) => !v.hidden && onAir(v, game.hour)).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]; text('st', 'Static'); text('trk', `Nearest signal: ${near.name}`); }
  if (s && lv > 0.55 && !heard.has(s.id)) { heard.add(s.id); store.set('heard', [...heard]); radio.blip('card'); $('hint').hidden = true; $('card').replaceChildren(qsl(s, h('em', {}, s.hidden ? 'You found it' : 'New postcard'))); setTimeout(() => $('card').replaceChildren(), 6600); if (open === 'cards') panel('cards'); }
  const m = Math.floor((game.hour % 1) * 60), w = { clear: game.hour >= 20.5 || game.hour < 5 ? 'clear night' : game.hour < 8 ? 'early light' : game.hour < 17 ? 'fair' : 'evening sun', drizzle: 'drizzle', rain: 'heavy rain', fog: 'fog' }[game.weather]; $('when').replaceChildren(h('b', {}, `${String(Math.floor(game.hour)).padStart(2, '0')}:${String(m).padStart(2, '0')}`), `  ${w}`);
  const p = game.prompt, q = calm && game.prompt2?.kind === 'punch' ? null : game.prompt2, pets = { cat: 'Static', dog: 'Woofer' };
  const ask = !p ? '' : p.kind === 'pet' ? `Pet ${pets[p.who]}` : p.kind === 'five' ? `High five ${p.name}` : p.kind === 'car' ? (p.do === 'drive' ? 'Drive' : `Ride with ${p.name}`) : p.kind === 'out' ? 'Get out' : { board: 'Read the notes', sit: 'Sit down', stand: 'Get up' }[p.kind];
  const ask2 = !q ? '' : q.kind === 'kick' ? `Kick ${pets[q.who]}` : q.kind === 'punch' ? `Punch ${q.name}` : q.kind === 'wheel' ? 'Take the wheel' : 'Kick the ball';
  if (promptKey !== `${ask}|${ask2}`) { promptKey = `${ask}|${ask2}`; for (const [id, k, t] of [['prompt', 'E', ask], ['prompt2', 'Q', ask2]]) { $(id).hidden = !t; $(id).replaceChildren(h('kbd', {}, k), t); } }
  act('dance')?.setAttribute('aria-pressed', String(me.a >= Act.Dance1 && me.a <= Act.Dance3)); act('react')?.setAttribute('aria-expanded', String(!$('emotes').hidden)); if (!$('map').hidden) drawMap(mapc, game, heard);
}
let last = performance.now();
function loop() { requestAnimationFrame(loop); const n = performance.now(), dt = Math.min(0.1, (n - last) / 1000); last = n; game.frame(); if (game.playing) { hud(dt); net?.move(game.me); } }
loop();
if (import.meta.env.DEV) Object.assign(window, { game, radio, net: () => net, enter });
