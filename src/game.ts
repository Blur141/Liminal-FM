// The world in motion: camera, you, everybody else.
import * as THREE from 'three';
import { City, groundY, type Board, type Mood } from './world/city.ts';
import { Sky } from './world/sky.ts';
import { lift, Receiver } from './people/receiver.ts';
import { STATIONS } from '../shared/stations.ts';
import { Act, COATS, RUN_SPEED, SPAWN, WALK_SPEED, cityHour, isMidnightOpen, weatherAt, type Emote, type Look, type Weather } from '../shared/world.ts';
import type { Move, PlayerState } from '../shared/protocol.ts';
import type { Radio } from './audio/radio.ts';
import { liftPets, Pet } from './world/pets.ts';
import { Ball } from './world/ball.ts';
import { lightCars, Vehicle } from './world/vehicle.ts';
import { CAR_TOP, Garage, type CarDo, type CarState } from '../shared/cars.ts';
import { DOWN_MS, REACH, TRAMPOLINE, VOICE_FAR, type Action, type Animal } from '../shared/play.ts';
import { clock, type Me } from './net/net.ts';

export interface Other { id: string; name: string; body: Receiver; s: number; x: number; z: number; r: number; a: number; mic: boolean; trail: { t: number; x: number; z: number; r: number; a: number }[]; muted: boolean; leaving: number; tag: Tag }
export interface Tag { el: HTMLElement; bubble: HTMLElement; emote: HTMLElement; until: number; emoUntil: number }
export type Kick = { kind: 'kick'; who: Animal } | { kind: 'punch'; id: string; name: string } | { kind: 'ball' } | { kind: 'wheel' } | null;
export type Prompt = { kind: 'car'; i: number; do: CarDo; name: string } | { kind: 'out' } | { kind: 'pet'; who: Animal } | { kind: 'five'; id: string; name: string } | { kind: 'board'; board: Board } | { kind: 'sit' } | { kind: 'stand' } | null;
const YAW = Math.PI / 4, PITCH = 0.62, FOV = 24, LAG = 170;

export class Game {
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(FOV, 1, 12, 330); renderer: THREE.WebGLRenderer;
  city: City; sky: Sky; you: Receiver; me: Me; yourTag!: Tag;
  others = new Map<string, Other>();
  playing = false; zoom = 1; prompt: Prompt = null; hour = 12; weather: Weather = 'clear'; busy = false; // busy: typing, or a panel is open
  mood: Mood = { night: 0, hour: 12, midnight: false, wet: 0, t: 0, now: 0, dt: 0, beat: 0 };
  pets!: Record<Animal, Pet>; ball!: Ball; prompt2: Kick = null; micOn = false;
  /** Something physical we did, on its way to everyone else. */ onAct = (_: Action) => {};
  /** How loud someone's voice is where we stand, 0..1. */ hearVoice = (_o: Other, _dist: number, _right: number) => 0;
  cars: Vehicle[] = []; /** The car we are sitting in. */ car: Vehicle | null = null; onCar = (_: 'drive' | 'ride' | 'out') => {};
  private aimAt: { x: number; z: number } | null = null; private backOff = 0; private carZoom = 0; private struck = new Map<string, number>(); private crashAt = 0;
  private downUntil = 0; private shove = { x: 0, z: 0 }; private shake = 0; private nextSwing = 0; private jumps = 0; private ballAt = 0; private wasUp = false; private pops: { el: HTMLElement; p: THREE.Vector3; t: number }[] = []; private earshot!: THREE.Mesh;
  onStep = () => {}; onArrive = () => {}; pixel = false; timeShift = 0;
  private keys = new Set<string>(); private stick = { x: 0, y: 0, on: false }; private route: { x: number; z: number }[] = []; private routeRun = false;
  private eye = new THREE.Vector3(); private look = new THREE.Vector3(SPAWN.x, 1.4, SPAWN.z); private vel = { x: 0, z: 0 }; private step = 0; private zoomNow = 1; private intro = 1;
  private last = performance.now(); private t = 0; private marker: THREE.Mesh; private slow = 0; private ratio: number; private small: boolean; private labels: HTMLElement; private lastRoute = 0; private stuck = 0;

  constructor(private canvas: HTMLCanvasElement, labels: HTMLElement, private radio: Radio, name: string, look: Look) {
    this.labels = labels; this.small = matchMedia('(pointer: coarse)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.ratio = Math.min(devicePixelRatio, this.small ? 1.75 : 2);
    const back = new THREE.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));
    this.eye.copy(back); this.cam.position.copy(back); this.cam.lookAt(0, 0, 0);
    this.city = new City(this.cam.quaternion.clone()); this.sky = new Sky(this.scene, this.small); this.scene.add(this.city.root);
    this.me = { name, look, x: SPAWN.x, z: SPAWN.z, r: YAW, a: Act.Idle, s: -1 };
    this.you = new Receiver(look); this.scene.add(this.you.group); this.yourTag = this.tag('', true);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.44, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff5b3a', transparent: true, depthWrite: false })); this.marker.visible = false; this.marker.renderOrder = 4; this.scene.add(this.marker);
    this.pets = { cat: new Pet('cat', this.city), dog: new Pet('dog', this.city) }; this.ball = new Ball(this.city);
    this.cars = new Garage().cars.map((c) => new Vehicle(c, this.city));
    for (const p of Object.values(this.pets)) { p.where = (id) => { const o = this.others.get(id); return id === this.meId() ? { x: this.me.x, z: this.me.z, air: this.car ? 9 : this.you.air, down: this.down } : o && !o.leaving ? { x: o.x, z: o.z, air: o.a >= Act.Drive ? 9 : o.body.air, down: o.a === Act.Down } : null; }; p.onCaught = (id) => this.caught(p, id); }
    this.earshot = new THREE.Mesh(new THREE.RingGeometry(VOICE_FAR - 0.14, VOICE_FAR, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fbf6e9', transparent: true, opacity: 0.22, depthWrite: false })); this.earshot.visible = false; this.earshot.renderOrder = 4; this.scene.add(this.earshot);
    this.resize(); addEventListener('resize', () => this.resize()); this.input();
  }
  private tag(name: string, you = false): Tag {
    const el = document.createElement('div'); el.className = 'tag' + (you ? ' you' : ''); const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = name;
    const bubble = document.createElement('div'); bubble.className = 'bubble'; const emote = document.createElement('div'); emote.className = 'emo'; el.append(emote, bubble, nm); this.labels.append(el); return { el, bubble, emote, until: 0, emoUntil: 0 };
  }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; this.renderer.setPixelRatio(this.pixel ? 0.3 : this.ratio); this.renderer.setSize(w, h, false); this.canvas.classList.toggle('px', this.pixel);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }

  // ── Input ───────────────────────────────────────────────────────────────
  private input() {
    addEventListener('keydown', (e) => { if (!this.playing || this.busy || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (/^(w|a|s|d|arrow.*|shift)$/.test(k)) { this.keys.add(k); if (k !== 'shift') { this.route = []; if (k.startsWith('arrow')) e.preventDefault(); } } });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { this.keys.clear(); this.stick.on = false; });
    const c = this.canvas, down = new Map<number, { x: number; y: number; x0: number; y0: number; drag: boolean }>(), knob = document.getElementById('stick')!; let pinch = 0;
    c.addEventListener('pointerdown', (e) => { if (!this.playing) return; c.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, drag: false }); if (down.size === 2) { const [a, b] = [...down.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); this.stick.on = false; knob.hidden = true; } (document.activeElement as HTMLElement | null)?.blur?.(); });
    c.addEventListener('pointermove', (e) => {
      const p = down.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY;
      if (down.size === 2) { const [a, b] = [...down.values()], d = Math.hypot(a.x - b.x, a.y - b.y); this.setZoom(this.zoom * (d / pinch)); pinch = d; a.drag = b.drag = true; return; }
      const dx = p.x - p.x0, dy = p.y - p.y0, d = Math.hypot(dx, dy); if (d > 12) p.drag = true;
      if (p.drag && e.pointerType !== 'mouse') { const m = Math.min(1, d / 52); this.stick = { x: (dx / d) * m, y: (dy / d) * m, on: true }; this.route = []; knob.hidden = false; knob.style.transform = `translate(${p.x0}px,${p.y0}px)`; knob.style.setProperty('--dx', `${this.stick.x * 40}px`); knob.style.setProperty('--dy', `${this.stick.y * 40}px`); }
      else if (p.drag) this.walkToPointer(e.clientX, e.clientY, false);
    });
    const up = (e: PointerEvent) => { const p = down.get(e.pointerId); down.delete(e.pointerId); if (!p) return; if (!p.drag && e.type === 'pointerup') this.walkToPointer(e.clientX, e.clientY, true); this.stick = { x: 0, y: 0, on: false }; knob.hidden = true; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (this.playing) this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.0011)); }, { passive: false });
  }
  setZoom(z: number) { this.zoom = Math.max(0.6, Math.min(1.9, z)); }
  private walkToPointer(cx: number, cy: number, show: boolean) {
    const now = performance.now(); if (!show && now - this.lastRoute < 180) return; this.lastRoute = now;
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), ray = new THREE.Raycaster(); ray.setFromCamera(v, this.cam);
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); if (!p) return; if (this.car) { if (this.driving) { this.aimAt = { x: p.x, z: p.z }; this.marker.position.set(p.x, groundY(p.x, p.z) + 0.12, p.z); this.marker.visible = true; this.marker.userData.t = 0; } return; } this.walkTo(p.x, p.z, false, show);
  }
  walkTo(x: number, z: number, run = false, show = true) {
    if (this.car) return false;
    this.route = this.city.solids.path({ x: this.me.x, z: this.me.z }, { x, z }); this.routeRun = run; this.stuck = 0; const end = this.route.at(-1); if (!end) return false;
    if (Math.hypot(end.x - this.me.x, end.z - this.me.z) > 0.5) this.stand(); else this.route = [];
    if (show) { this.marker.position.set(end.x, groundY(end.x, end.z) + 0.12, end.z); this.marker.visible = true; this.marker.userData.t = 0; } return true;
  }
  /** Walk to just beside someone or something rather than on top of it. */
  walkNear(x: number, z: number) { const dx = this.me.x - x, dz = this.me.z - z, d = Math.hypot(dx, dz) || 1; return d < 2.4 || this.walkTo(x + (dx / d) * 1.7, z + (dz / d) * 1.7, true); }

  // ── Cars ────────────────────────────────────────────────────────────────
  get driving() { return !!this.car && this.car.s.by === this.meId(); }
  private carOf(id: string) { return this.cars.find((v) => v.s.by === id || v.s.with.includes(id)) ?? null; }
  private setCars(list: CarState[]) {
    const id = this.meId(); for (const c of list) { const v = this.cars[c.i]; if (v) v.s = { ...c, with: [...c.with] }; }
    const v = this.carOf(id), was = this.car, wasDriving = this.me.a === Act.Drive; if (v) {
      this.car = v; const drives = v.s.by === id; if (!was || drives !== wasDriving) { if (this.me.a === Act.Sit) this.me.a = Act.Idle; this.me.a = drives ? Act.Drive : Act.Ride; this.route = []; this.aimAt = null; this.marker.visible = false; this.vel.x = this.vel.z = 0; v.vx = v.vz = 0; this.radio.bang('door'); this.onCar(drives ? 'drive' : 'ride'); }
    } else if (was) {
      this.car = null; this.me.a = Act.Idle; this.vel.x = this.vel.z = 0; this.aimAt = null; this.radio.bang('door'); const s = Math.sin(was.r), c = Math.cos(was.r);
      for (const [a, b] of [[1.75, 0], [-1.75, 0], [0, -3], [0, 3], [1.75, -2], [-1.75, -2]]) { const p = { x: was.x + a * c + b * s, z: was.z - a * s + b * c }; if (!this.city.solids.blocked(p.x, p.z) && this.cars.every((o) => o.gap(p.x, p.z) > 0.4)) { this.me.x = p.x; this.me.z = p.z; break; } } this.onCar('out');
    }
  }
  /** Hands on the wheel: keys steer the car, a thumb or the mouse points where to go. */
  private ride(dt: number) {
    const v = this.car!, { me } = this; if (!this.driving) { me.x = v.x; me.z = v.z; me.r = v.r; me.a = Act.Ride; this.vel.x = v.vx; this.vel.z = v.vz; return Math.abs(v.speed); }
    let gas = 0, steer = 0; const k = (a: string, b: string) => (!this.busy && (this.keys.has(a) || this.keys.has(b)) ? 1 : 0); gas = k('w', 'arrowup') - k('s', 'arrowdown'); steer = k('a', 'arrowleft') - k('d', 'arrowright'); if (gas || steer) this.aimAt = null;
    let wx = 0, wz = 0, push = 0; if (this.stick.on) { const { x, y } = this.stick; wx = x * Math.cos(YAW) + y * Math.sin(YAW); wz = -x * Math.sin(YAW) + y * Math.cos(YAW); push = Math.min(1, Math.hypot(wx, wz) * 1.1); this.aimAt = null; }
    else if (this.aimAt) { wx = this.aimAt.x - v.x; wz = this.aimAt.z - v.z; const d = Math.hypot(wx, wz); push = Math.min(1, 0.3 + d / 14); if (d < 2.6) { this.aimAt = null; push = 0; } }
    if (push) { const off = turn(0, Math.atan2(wx, wz) - v.r, 1); if (v.stuck > 0.4) this.backOff = 0.75; if (this.backOff > 0) { this.backOff -= dt; gas = -0.9; steer = -Math.sign(off || 1); v.stuck = 0; } else { gas = Math.abs(off) > 0.9 ? push * 0.5 : push; steer = Math.max(-1, Math.min(1, off * 2.3)); } }
    if (!push && !gas && Math.abs(v.speed) > 0.3 && !this.keys.size) gas = -Math.sign(v.speed) * 0.12;
    const hit = v.drive(dt, gas, steer, this.cars), now = performance.now(); if (hit > 6.5 && now > this.crashAt) { this.crashAt = now + 500; this.shake = Math.min(0.4, hit * 0.025); this.radio.bang('crash'); this.pop(hit > 12 ? 'CRUNCH' : 'BUMP', v.x + Math.sin(v.r) * 1.8, 1.9, v.z + Math.cos(v.r) * 1.8); }
    me.x = v.x; me.z = v.z; me.r = v.r; me.a = Act.Drive; this.vel.x = v.vx; this.vel.z = v.vz; const sp = Math.hypot(v.vx, v.vz), nx = sp ? v.vx / sp : 0, nz = sp ? v.vz / sp : 0, once = (id: string, ms: number) => { if (now < (this.struck.get(id) ?? 0)) return false; this.struck.set(id, now + ms); return true; };
    if (sp > 6) { for (const [id, o] of this.others) if (!o.leaving && o.a < Act.Down && v.gap(o.x, o.z) < 0.5 && once(id, 900)) this.onAct({ k: 'bump', to: id, dx: nx, dz: nz }); for (const p of Object.values(this.pets)) if (p.near && v.gap(p.x, p.z) < 0.45 && once(p.kind, 1500)) this.onAct({ k: 'animal', who: p.kind, how: 'kick', x: p.x, z: p.z, ...p.flight(nx, nz, 6.5) }); }
    const b = this.ball; if (sp > 1 && b.y < 1.4 && now > this.ballAt && v.gap(b.x, b.z) < 0.42) { const dx = b.x - v.x, dz = b.z - v.z, d = Math.hypot(dx, dz) || 1, q = Math.min(21, sp * 1.3 + 2); this.boot((nx * 0.75 + (dx / d) * 0.4) * q, (nz * 0.75 + (dz / d) * 0.4) * q, Math.min(7, 1 + sp * 0.35)); }
    return sp;
  }
  /** After everyone has moved: put the cars under their drivers, and the riders in their seats. */
  private park(dt: number) {
    const id = this.meId(); let loud = 0, pitch = 0, skid = 0;
    for (const v of this.cars) {
      const by = v.s.by, o = by ? this.others.get(by) : null; if (by && by !== id && o && o.a === Act.Drive) { v.pose(o.x, o.z, o.r, dt); v.s.x = o.x; v.s.z = o.z; v.s.r = o.r; } else if (by !== id) v.rest(dt); else { v.s.x = v.x; v.s.z = v.z; v.s.r = v.r; }
      v.update(dt, this.t); [by, ...v.s.with].forEach((p, n) => { const b = p && this.body(p); if (!b) return; const at = v.seat(n), g = b.group; g.position.set(at.x, at.y, at.z); g.rotation.y = v.r; });
      if (by) { const near = Math.max(0, 1 - this.far(v.x, v.z) / 30) ** 2 * (v === this.car ? 1 : 0.8); if (near > loud) { loud = near; pitch = Math.min(1, Math.hypot(v.vx, v.vz) / CAR_TOP); skid = v === this.car && v.slide > 2.6 ? Math.min(1, v.slide / 7) : 0; } }
    }
    this.radio.motor(pitch, loud, skid); const seat = (b: Receiver, inside: boolean) => { const k = b.group.scale.x + ((inside ? 0.66 : 1) - b.group.scale.x) * Math.min(1, dt * 12); b.group.scale.setScalar(k); b.group.children[0].visible = !inside; }; seat(this.you, !!this.car); for (const o of this.others.values()) if (!o.leaving) seat(o.body, !!this.carOf(o.id));
  }
  honk() { this.radio.bang('honk'); this.onAct({ k: 'honk' }); }
  private carNear(): Prompt { let best: Vehicle | null = null, d = 1.1; for (const v of this.cars) { const g = v.gap(this.me.x, this.me.z); if (g < d && v.s.with.length < 3 + (v.s.by ? 0 : 1)) { d = g; best = v; } } if (!best) return null; const by = best.s.by; return { kind: 'car', i: best.s.i, do: by ? 'ride' : 'drive', name: by ? this.others.get(by)?.name ?? '' : '' }; }

  // ── Horseplay ───────────────────────────────────────────────────────────
  meId = () => 'me';
  get down() { return performance.now() < this.downUntil; }
  private far(x: number, z: number) { return Math.hypot(x - this.me.x, z - this.me.z); }
  private body(id: string) { return id === this.meId() ? this.you : this.others.get(id)?.body; }
  /** A comic-book word that jumps out of the scene and is gone. */
  pop(text: string, x: number, y: number, z: number, cls = '') { const el = document.createElement('div'); el.className = 'pow ' + cls; el.append(Object.assign(document.createElement('b'), { textContent: text })); el.style.setProperty('--tilt', `${(Math.random() * 26 - 13).toFixed(0)}deg`); this.labels.append(el); this.pops.push({ el, p: new THREE.Vector3(x, y, z), t: 0 }); }
  jump() {
    if (this.down) return; if (this.car) { if (this.driving) { this.car.hop(); this.radio.bang('jump'); this.onAct({ k: 'jump', n: 1 }); } return; } if (this.me.a === Act.Sit) { this.stand(); return; } const mid = this.you.airborne; if (mid && this.jumps !== 1) return; const n = mid ? 2 : 1; this.jumps = n; this.you.jump(n); this.radio.bang(n === 2 ? 'flip' : 'jump'); this.onAct({ k: 'jump', n });
  }
  private knock(dx: number, dz: number, power: number, ko: boolean) { this.shove.x = dx * power; this.shove.z = dz * power; this.shake = ko ? 0.5 : 0.22; if (this.me.a === Act.Sit) this.stand(); if (ko) { this.downUntil = performance.now() + DOWN_MS; this.route = []; this.me.a = Act.Down; if (Math.hypot(dx, dz) > 0.1) this.me.r = Math.atan2(-dx, -dz); setTimeout(() => this.radio.bang('floor'), 210); } }
  private aim(): { id: string; o: Other } | null { let best: { id: string; o: Other } | null = null, bd = REACH; for (const [id, o] of this.others) { if (o.leaving || o.a >= Act.Down) continue; const d = this.far(o.x, o.z), face = d < 1 ? 1 : (Math.sin(this.me.r) * (o.x - this.me.x) + Math.cos(this.me.r) * (o.z - this.me.z)) / d; if (d - face * 0.5 < bd && face > -0.35) { bd = d - face * 0.5; best = { id, o }; } } return best; }
  private kickable(): Pet | null { for (const p of Object.values(this.pets)) if (p.near && this.far(p.x, p.z) < 2) return p; return null; }
  private nearBall() { return this.ball.y < 1.3 && this.far(this.ball.x, this.ball.z) < 1.75; }
  /** One button: boot the animal, else hit the person, else kick the ball, else swing at nothing. */
  swing() {
    const now = performance.now(), { me } = this; if (this.down || now < this.nextSwing) return; if (this.car) { this.nextSwing = now + 400; if (!this.car.s.by) this.onAct({ k: 'car', do: 'drive', i: this.car.s.i }); else this.honk(); return; } if (me.a === Act.Sit) this.stand(); this.nextSwing = now + 360; const face = (x: number, z: number) => { me.r = Math.atan2(x - me.x, z - me.z); return { nx: Math.sin(me.r), nz: Math.cos(me.r) }; };
    const pet = this.kickable(); if (pet) { const { nx, nz } = face(pet.x, pet.z); this.you.kick(); this.onAct({ k: 'animal', who: pet.kind, how: 'kick', x: pet.x, z: pet.z, ...pet.flight(nx, nz) }); return; }
    const at = this.aim(); if (at) { const { nx, nz } = face(at.o.x, at.o.z); this.you.punch(); this.radio.bang('whiff'); this.onAct({ k: 'punch', to: at.id, dx: nx, dz: nz }); return; }
    if (this.nearBall()) { const { nx, nz } = face(this.ball.x, this.ball.z); this.you.kick(); this.boot(nx * 17, nz * 17, 6.2); return; }
    this.you.punch(); this.radio.bang('whiff'); this.onAct({ k: 'punch', to: null, dx: Math.sin(me.r), dz: Math.cos(me.r) });
  }
  private boot(vx: number, vz: number, up: number) { const a = { k: 'ball' as const, x: this.ball.x, z: this.ball.z, vx, vz, up }; this.ball.kick(a); this.radio.bang('boot'); this.ballAt = performance.now() + 260; this.onAct(a); }
  pet(who: Animal) { const p = this.pets[who]; if (p.near) { this.me.r = Math.atan2(p.x - this.me.x, p.z - this.me.z); this.onAct({ k: 'animal', who, how: 'pet', x: p.x, z: p.z, dx: 0, dz: 0 }); } }
  private caught(p: Pet, id: string) { const at = this.body(id), g = at?.group.position; if (!at || !g) return; const cat = p.kind === 'cat'; this.pop(cat ? 'ZAP!' : 'LICK!', g.x, 2.6, g.z, cat ? 'zap' : 'lick'); this.radio.bang(cat ? 'zap' : 'woof', this.far(g.x, g.z)); at.hurt(); if (id === this.meId()) this.knock(Math.sin(p.r), Math.cos(p.r), 6, true); }
  /** Something physical happened, to anyone. */
  happen(id: string, a: Action) {
    const mine = id === this.meId(), who = this.body(id); if (!mine && id && this.others.get(id)?.muted && a.k !== 'ball' && a.k !== 'animal') return; const p = who?.group.position, far = p ? this.far(p.x, p.z) : 0;
    if (a.k === 'cars') return this.setCars(a.list); if (a.k === 'car') return;
    if (a.k === 'honk') { this.radio.bang('honk', far); const v = this.carOf(id); if (v) this.pop('HONK', v.x, 2.7, v.z, 'yes'); }
    else if (a.k === 'bump') { const q = this.body(a.to), g = q?.group.position; if (!q || !g) return; q.hurt(); q.jump(2); this.pop('BONK!', g.x, 3, g.z, 'ko'); this.radio.bang('ko', this.far(g.x, g.z)); if (a.to === this.meId()) this.knock(a.dx, a.dz, 21, true); else if (mine) this.shake = 0.18; }
    else if (a.k === 'jump') { const v = this.carOf(id); if (v) v.hop(); else who?.jump(a.n); this.radio.bang(a.n === 2 ? 'flip' : 'jump', far + 6); }
    else if (a.k === 'ball') this.ball.kick(a, id ? 0 : 12);
    else if (a.k === 'five') { const q = this.body(a.to), g = q?.group.position; if (!who || !q || !p || !g) return; who.five(); q.five(); if (a.to === this.meId()) this.me.r = Math.atan2(p.x - this.me.x, p.z - this.me.z); this.pop('YES!', (p.x + g.x) / 2, 2.9, (p.z + g.z) / 2, 'yes'); this.radio.bang('clap', far); }
    else if (a.k === 'punch') {
      if (!mine) { who?.punch(); if (!a.to) this.radio.bang('whiff', far + 5); } const q = a.to && !a.calm ? this.body(a.to) : null, g = q?.group.position; if (!q || !g) return;
      q.hurt(); this.pop(a.ko ? 'K.O.' : ['POW', 'BONK', 'BOP', 'WHAM', 'BZZT'][(Math.random() * 5) | 0], g.x, 2.5 + q.air, g.z, a.ko ? 'ko' : ''); this.radio.bang(a.ko ? 'ko' : 'punch', this.far(g.x, g.z)); if (a.to === this.meId()) this.knock(a.dx, a.dz, a.ko ? 12 : 6.5, !!a.ko); else if (mine) this.shake = 0.12;
    } else {
      const pet = this.pets[a.who], cat = a.who === 'cat', d = this.far(a.x, a.z); if (!mine && a.how === 'kick') who?.kick();
      if (a.how === 'kick') { pet.kick(id, a.x, a.z, a.dx, a.dz); this.pop(cat ? 'MRROW!' : 'YIPE!', a.x, 1.6, a.z); this.radio.bang('boot', d); this.radio.bang(cat ? 'yowl' : 'yelp', d); }
      else { pet.pet(id, a.x, a.z); this.pop('♥', a.x, 1.5, a.z, 'love'); if (cat) this.radio.blip('purr', d); else this.radio.bang('woof', d); }
    }
  }

  // ── Doing things ────────────────────────────────────────────────────────
  dance() { if (this.down || this.car) return; if (this.me.a === Act.Sit) this.stand(); this.route = []; this.me.a = this.me.a >= Act.Dance1 ? (this.me.a === Act.Dance3 ? Act.Idle : this.me.a + 1) : Act.Dance1; }
  sit() { if (this.down || this.car) return; const s = this.city.seatNear(this.me.x, this.me.z); if (!s) return; for (const o of this.others.values()) if (o.a === Act.Sit && Math.hypot(o.x - s.x, o.z - s.z) < 0.4) return; this.route = []; Object.assign(this.me, { x: s.x, z: s.z, r: s.r, a: Act.Sit }); }
  stand() { if (this.me.a !== Act.Sit) return; this.me.a = Act.Idle; this.me.x += Math.sin(this.me.r) * 0.75; this.me.z += Math.cos(this.me.r) * 0.75; this.city.solids.resolve(this.me); }
  private seatY(x: number, z: number) { const s = this.city.seatNear(x, z, 0.35); return s ? s.y - 0.42 : 0; }
  say(id: string | null, text: string) { const g = id === null ? this.yourTag : this.others.get(id)?.tag; if (!g) return; g.bubble.textContent = text; g.bubble.classList.add('on'); g.until = performance.now() + 3200 + text.length * 70; }
  emote(id: string | null, e: Emote, icon: string) {
    const o = id === null ? null : this.others.get(id); if (o?.muted) return; const g = o ? o.tag : id === null ? this.yourTag : null; if (!g) return; const b = o ? o.body : this.you; if (e === 'wave') b.wave();
    g.emote.innerHTML = icon; g.emote.classList.remove('on'); void g.emote.offsetWidth; g.emote.classList.add('on'); g.emoUntil = performance.now() + 2600;
  }
  setLook(l: Look) { this.me.look = l; this.you.setLook(l); }

  // ── Everybody else ──────────────────────────────────────────────────────
  add(p: PlayerState) {
    this.drop(p.id, true); const body = new Receiver(p.look); this.scene.add(body.group); const tag = this.tag(p.name); tag.el.style.setProperty('--c', COATS[p.look.c]);
    this.others.set(p.id, { id: p.id, name: p.name, body, s: p.s, x: p.x, z: p.z, r: p.r, a: p.a, trail: [{ t: performance.now(), x: p.x, z: p.z, r: p.r, a: p.a }], mic: !!p.v, muted: false, leaving: 0, tag });
    body.group.position.set(p.x, groundY(p.x, p.z), p.z);
  }
  drop(id: string, now = false) { const o = this.others.get(id); if (!o) return; if (!now) { o.leaving = 0.001; return; } o.body.dispose(); o.tag.el.remove(); this.others.delete(id); }
  clear() { for (const id of [...this.others.keys()]) this.drop(id, true); }
  relook(id: string, name: string, l: Look) { const o = this.others.get(id); if (!o) return; o.name = name; o.body.setLook(l); o.tag.el.querySelector('.nm')!.textContent = name; o.tag.el.style.setProperty('--c', COATS[l.c]); }
  moves(list: Move[]) { const t = performance.now(); for (const [id, x, z, r, a, s] of list) { const o = this.others.get(id); if (!o || o.leaving) continue; const p = o.trail.at(-1)!; if (t - p.t > 260) o.trail.push({ ...p, t: t - 90 }); o.trail.push({ t, x, z, r, a }); if (o.trail.length > 24) o.trail.shift(); o.s = s; } }
  private follow(o: Other, dt: number, beat: number) {
    if (o.leaving) { o.leaving += dt; o.body.group.scale.setScalar(Math.max(0.001, 1 - o.leaving * 1.6)); if (o.leaving > 0.62) this.drop(o.id, true); return; }
    const t = performance.now() - LAG, tr = o.trail; while (tr.length > 2 && tr[1].t < t) tr.shift(); const a = tr[0], b = tr[1] ?? a, k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
    const x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k, sp = dt ? Math.hypot(x - o.x, z - o.z) / dt : 0; o.x = x; o.z = z; o.r = turn(o.r, b.r, Math.min(1, dt * 14)); o.a = k >= 1 ? b.a : a.a;
    this.toss(o.body, x, z, o.a, false); o.body.voice = this.hearVoice(o, this.far(x, z), ((x - this.me.x) - (z - this.me.z)) * Math.SQRT1_2); o.tag.el.classList.toggle('talk', o.body.voice > 0.03); o.tag.el.classList.toggle('mic', o.mic);
    o.body.act = o.a; const y = o.a === Act.Sit ? this.seatY(x, z) : groundY(x, z), g = o.body.group; g.position.set(x, g.position.y + (y - g.position.y) * Math.min(1, dt * 12), z); g.rotation.y = o.r;
    o.body.tune(o.s >= 0 ? STATIONS[o.s].color : null); o.body.update(dt, sp || WALK_SPEED, o.s >= 0 ? (o.s === this.me.s ? beat : 0.5 + 0.5 * Math.sin(this.t * 8 + o.s)) : 0);
  }

  // ── Frame ───────────────────────────────────────────────────────────────
  private walk(dt: number) {
    if (this.car) return this.ride(dt);
    const { me } = this; const floored = this.down; if (!floored && me.a === Act.Down) me.a = Act.Idle; const slip = Math.exp(-dt * 5); this.shove.x *= slip; this.shove.z *= slip; let mx = 0, my = 0, run = this.keys.has('shift');
    if (!this.busy && !floored) { const k = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0); mx = k('d', 'arrowright') - k('a', 'arrowleft'); my = k('s', 'arrowdown') - k('w', 'arrowup'); }
    if (this.stick.on && !floored) { mx = this.stick.x; my = this.stick.y; run ||= Math.hypot(mx, my) > 0.97; }
    let wx = mx * Math.cos(YAW) + my * Math.sin(YAW), wz = -mx * Math.sin(YAW) + my * Math.cos(YAW); const m = Math.hypot(wx, wz); let amount = Math.min(1, m); if (m) { wx /= m; wz /= m; }
    if (!m && this.route.length) { const p = this.route[0], dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz); if (d < 0.28) { this.route.shift(); if (!this.route.length) this.onArrive(); } else { wx = dx / d; wz = dz / d; amount = this.route.length === 1 ? Math.min(1, 0.45 + d * 0.6) : 1; run ||= this.routeRun; } }
    if (amount && me.a === Act.Sit) this.stand();
    const v = amount * (run ? RUN_SPEED : WALK_SPEED), k = Math.min(1, dt * 13); this.vel.x += (wx * v - this.vel.x) * k; this.vel.z += (wz * v - this.vel.z) * k; const sp = Math.hypot(this.vel.x, this.vel.z);
    if (me.a === Act.Sit) { this.vel.x = this.vel.z = 0; return 0; }
    const ox = me.x, oz = me.z; me.x += (this.vel.x + this.shove.x) * dt; me.z += (this.vel.z + this.shove.z) * dt; this.city.solids.resolve(me); for (const v of this.cars) v.shoo(me); const real = dt ? Math.hypot(me.x - ox, me.z - oz) / dt : 0;
    if (amount) { me.r = turn(me.r, Math.atan2(wx, wz), Math.min(1, dt * 13)); me.a = run && amount > 0.9 ? Act.Run : Act.Walk; if (this.route.length && real < 0.6 && (this.stuck += dt) > 0.7) { this.route = []; } } else if (me.a === Act.Walk || me.a === Act.Run) { if (sp < 1.2) me.a = Act.Idle; }
    if (this.ball.y < 1.2 && performance.now() > this.ballAt && !floored) { const dx = this.ball.x - me.x, dz = this.ball.z - me.z, d = Math.hypot(dx, dz); if (d < 0.82) { const v = Math.max(3, sp * 1.35), k = d || 1; this.boot((dx / k) * v * 0.55 + this.vel.x * 0.7, (dz / k) * v * 0.55 + this.vel.z * 0.7, sp > 8 ? 2.4 : 0.6); } }
    if (sp > 1 && !this.you.airborne && (this.step += dt * sp) > 2) { this.step = 0; this.onStep(); } return sp;
  }
  frame = () => {
    const n = performance.now(), raw = (n - this.last) / 1000, dt = Math.min(0.05, raw); this.last = n; this.tick(dt, raw);
  };
  tick(dt: number, raw = dt) {
    this.t += dt; const now = clock.now() + this.timeShift, { me, mood, city, sky, radio } = this; this.hour = cityHour(now); this.weather = weatherAt(now);
    const sp = this.playing ? this.walk(dt) : 0;
    radio.update(me.x, me.z, this.hour, dt, Math.max(sky.rainNow, Math.abs(me.x) < 24 && me.z < -17 ? 0.8 : 0), city.trainNoise * Math.max(0, 1 - Math.hypot(me.x * 0.4, me.z + 40) / 42), !!this.car);
    me.s = radio.station && radio.level > 0.08 ? STATIONS.indexOf(radio.station) : -1; const beat = radio.beat * Math.min(1, radio.level * 1.4);
    for (const s of STATIONS) city.levels[s.id] = 0; for (const o of this.others.values()) if (o.s >= 0) city.levels[STATIONS[o.s].id] = 0.35; if (radio.station) city.levels[radio.station.id] = Math.max(radio.level, city.levels[radio.station.id]);
    const g = this.you.group, y = me.a === Act.Sit ? this.seatY(me.x, me.z) : groundY(me.x, me.z); g.position.set(me.x, g.position.y + (y - g.position.y) * Math.min(1, dt * 12), me.z); g.rotation.y = me.r; this.you.act = me.a; this.toss(this.you, me.x, me.z, me.a, true); this.you.tune(me.s >= 0 ? STATIONS[me.s].color : null); this.you.update(dt, sp, beat);
    for (const o of this.others.values()) this.follow(o, dt, beat); this.park(dt);
    this.carZoom += ((this.car ? 0.1 + Math.min(1, sp / CAR_TOP) * 0.32 : 0) - this.carZoom) * Math.min(1, dt * 1.6);
    // Camera: close and off to one side on the title screen, then up and away.
    this.intro += ((this.playing ? 0 : 1) - this.intro) * Math.min(1, dt * (this.playing ? 2.1 : 6)); const i = this.intro * this.intro * (3 - 2 * this.intro), tall = this.cam.aspect < 0.85; this.zoomNow += (this.zoom - this.zoomNow) * Math.min(1, dt * 8);
    const dist = THREE.MathUtils.lerp(((tall ? 64 : 52) / this.zoomNow) * (1 + this.carZoom), tall ? 23 : 19, i), pitch = THREE.MathUtils.lerp(PITCH, 0.2, i), ahead = 1.0 * (1 - i), kf = 1 - Math.exp(-dt * 6);
    this.look.x += (me.x + this.vel.x * (this.car ? 0.42 : 0.18) * ahead - this.look.x) * kf; this.look.z += (me.z + this.vel.z * (this.car ? 0.42 : 0.18) * ahead - this.look.z) * kf; this.look.y = THREE.MathUtils.lerp(1.1, tall ? 0.75 : 1.75, i);
    const side = tall ? 0 : i * 2.55, yaw = YAW, tx = this.look.x - Math.cos(yaw) * side, tz = this.look.z + Math.sin(yaw) * side, down = tall ? i * 1.5 : 0; const target = new THREE.Vector3(tx, this.look.y - down, tz);
    this.eye.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target); if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); const s = this.shake * 1.5; this.eye.x += Math.sin(this.t * 71) * s; this.eye.y += Math.sin(this.t * 83) * s; } this.cam.position.copy(this.eye); this.cam.near = Math.max(2, dist - 45); this.cam.lookAt(target); this.cam.updateProjectionMatrix();
    sky.update(this.hour, this.weather, this.t, raw > 2 || this.t < 0.2 ? 2 : dt, this.look, dist);
    lift(sky.night); liftPets(sky.night); lightCars(sky.night); Object.assign(mood, { night: sky.night, hour: this.hour, midnight: isMidnightOpen(this.hour), wet: sky.wet, t: this.t, now, dt, beat });
    city.update(mood, { fog: sky.fog.color, deep: sky.deep, glint: sky.glint, near: sky.fog.near, far: sky.fog.far }, this.eye, new THREE.Vector3(me.x, 1.2, me.z));
    this.pets.cat.update(now, dt); this.pets.dog.update(now, dt); this.ball.update(dt); this.earshot.visible = this.micOn && this.playing; this.earshot.position.set(me.x, 0.13, me.z);
    if (this.marker.visible) { const u = (this.marker.userData.t += dt); this.marker.scale.setScalar(1 + Math.sin(u * 7) * 0.12); (this.marker.material as THREE.MeshBasicMaterial).opacity = this.route.length || this.aimAt ? 0.9 : Math.max(0, 0.6 - u); if (!this.route.length && !this.aimAt && u > 0.6) this.marker.visible = false; }
    this.prompt = !this.playing || this.busy ? null : this.down ? null : this.car ? { kind: 'out' } : me.a === Act.Sit ? { kind: 'stand' } : sp > 1.5 ? this.prompt?.kind === 'board' && city.boardNear(me.x, me.z) ? this.prompt : null : this.near();
    this.prompt2 = !this.playing || this.busy || this.down ? null : this.car ? (this.car.s.by ? null : { kind: 'wheel' }) : sp > 4 ? null : this.near2(); this.place(dt); this.renderer.render(this.scene, this.cam);
    if (raw > 0.027 && raw < 0.5) { this.slow += raw; if (this.slow > 4) { this.slow = -3; this.lighten(); } } else this.slow = Math.max(this.slow > 0 ? 0 : this.slow, this.slow - raw * 0.3);
  }
  private near(): Prompt { const { x, z } = this.me; const pet = this.kickable(); if (pet) return { kind: 'pet', who: pet.kind }; const car = this.carNear(); if (car) return car; const b = this.city.boardNear(x, z); if (b) return { kind: 'board', board: b }; if (this.city.seatNear(x, z)) return { kind: 'sit' }; const f = this.aim(); return f && this.far(f.o.x, f.o.z) < 2.2 && f.o.a !== Act.Sit ? { kind: 'five', id: f.id, name: f.o.name } : null; }
  private near2(): Kick { const p = this.kickable(); if (p) return { kind: 'kick', who: p.kind }; const f = this.aim(); if (f) return { kind: 'punch', id: f.id, name: f.o.name }; return this.nearBall() ? { kind: 'ball' } : null; }
  /** The trampoline works for anyone standing on it, with nothing to send. */
  private toss(b: Receiver, x: number, z: number, a: number, mine: boolean) { const on = Math.hypot(x - TRAMPOLINE.x, z - TRAMPOLINE.z) < TRAMPOLINE.r && a !== Act.Down && a !== Act.Sit && a < Act.Drive, s = Math.sin(this.t * 3.3), h = on ? 0.3 + Math.abs(s) * 3.1 : 0; b.bounce = on ? h : Math.max(0, b.bounce - 0.16); if (mine) { if (on && this.wasUp !== s > 0) this.radio.bang('boing'); this.wasUp = s > 0; } }
  /** Falling behind? Give up sharpness first, then shadows. */
  private lighten() { if (this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.5); this.resize(); } else if (this.renderer.shadowMap.enabled) { this.renderer.shadowMap.enabled = false; this.sky.sun.castShadow = false; } }

  private v = new THREE.Vector3();
  private place(dt: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, now = performance.now();
    const put = (g: Tag, b: Receiver, hide: boolean) => {
      this.v.copy(b.group.position); this.v.y += 2.75 * b.group.scale.y + (b.air || 0) - (b.act === Act.Down ? 1.4 : 0); this.v.project(this.cam); const x = (this.v.x * 0.5 + 0.5) * w, y = (0.5 - this.v.y * 0.5) * h, off = hide || x < -80 || x > w + 80 || y < -60 || y > h + 60; g.el.style.display = off ? 'none' : ''; if (!off) g.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (g.until && now > g.until) { g.until = 0; g.bubble.classList.remove('on'); } if (g.emoUntil && now > g.emoUntil) { g.emoUntil = 0; g.emote.classList.remove('on'); }
    };
    for (const q of this.pops) { q.t += dt; this.v.copy(q.p); this.v.y += q.t * 0.7; this.v.project(this.cam); q.el.style.transform = `translate(${((this.v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((0.5 - this.v.y * 0.5) * h).toFixed(1)}px)`; if (q.t > 0.95) q.el.remove(); } this.pops = this.pops.filter((q) => q.t <= 0.95);
    put(this.yourTag, this.you, !this.playing); for (const o of this.others.values()) put(o.tag, o.body, o.leaving > 0 || !this.playing);
  }
  /** Head-and-shoulders pictures for the character picker, drawn by the same models. */
  portraits(looks: Look[], size = 132): string[] {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(size, size, false); const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(20, 1, 0.1, 40); s.add(new THREE.HemisphereLight('#f4fbfa', '#8d8676', 2.2)); const l = new THREE.DirectionalLight('#fff3dd', 2.4); l.position.set(3, 5, 6); s.add(l); c.position.set(1.7, 2.5, 5.8); c.lookAt(0, 1.86, 0);
    const out = looks.map((k) => { const b = new Receiver(k); b.group.children[0].visible = false; s.add(b.group); r.render(s, c); const u = r.domElement.toDataURL('image/png'); b.dispose(); return u; }); r.dispose(); r.forceContextLoss(); return out;
  }
}
function turn(a: number, b: number, k: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; }
