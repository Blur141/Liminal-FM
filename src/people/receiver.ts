// A Receiver: a small person in a good coat with a radio where the head goes.
// Eyes and dial glow in the colour of whatever station they are standing in.
import * as THREE from 'three';
import { Batch } from '../world/build.ts';
import { Act, COATS, type Look } from '../../shared/world.ts';
import { FLIP_MS, JUMP_MS } from '../../shared/play.ts';

const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** After dark people are lit a little more than the street is, so you never lose anyone. */
export const lift = (night: number) => mat.color.setScalar(1 + night * 1.15);
const DARK = '#23282a', BONE = '#f5ecd9', STEEL = '#c3cac7';
const SHELL = ['#e9dcc3', '#2f3b44', '#a8623c', '#c98f3c', '#d24a3a', '#eceae2', '#6f5a4a', '#b9c0be'];
export const DEFAULT_GLOW = '#fff0c9';

interface HeadParts { shell: Batch; glow: Batch; eyes: [number, number, number, number][]; reels?: [number, number, number, number][]; }

/** Each head sits on y = 0 with its face towards +z. */
function head(h: number): HeadParts {
  const s = new Batch(), g = new Batch(), c = SHELL[h];
  const grille = (x: number, y: number, z: number, w: number, hh: number, step = 0.09) => { for (let a = -w / 2 + 0.03; a <= w / 2; a += step) for (let b = -hh / 2 + 0.03; b <= hh / 2; b += step) s.box(DARK, x + a, y + b - 0.02, z, 0.042, 0.042, 0.02, { ao: 0 }); };
  switch (h) {
    case 0: // Pocket transistor
      s.round(c, 0, 0, 0, 0.98, 1.06, 0.5, 0.13).box('#d24a3a', 0, 0.92, 0.02, 0.84, 0.05, 0.5); grille(0, 0.26, 0.255, 0.74, 0.34);
      s.round(DARK, 0, 0.47, 0.215, 0.8, 0.4, 0.08, 0.035); s.tube(STEEL, 0.36, 1.05, -0.12, 0.018, 0.85, 1, 6, { rz: -0.32 }).ball('#d24a3a', 0.625, 1.86, -0.12, 0.05); s.tube(STEEL, 0.5, 0.65, 0, 0.11, 0.07, 1, 14, { rz: Math.PI / 2 });
      return { shell: s, glow: g, eyes: [[-0.2, 0.67, 0.27, 0.1], [0.2, 0.67, 0.27, 0.1]] };
    case 1: // Cassette
      s.round(c, 0, 0, 0, 1.36, 0.9, 0.34, 0.08).box('#f2b134', 0, 0.34, 0.165, 1.16, 0.42, 0.03).box(BONE, 0, 0.62, 0.17, 1.16, 0.17, 0.03).box('#e8553a', 0, 0.36, 0.172, 1.16, 0.07, 0.03).round(DARK, 0, 0.36, 0.16, 0.86, 0.3, 0.06, 0.02);
      s.box('#3c4a54', 0, 0.02, 0.16, 0.86, 0.22, 0.05); for (const x of [-0.58, 0.58]) for (const y of [0.09, 0.8]) s.tube(STEEL, x, y, 0.165, 0.03, 0.02, 1, 8, { rx: Math.PI / 2 });
      for (const x of [-0.25, 0, 0.25]) s.box(DARK, x, 0.08, 0.186, 0.07, 0.07, 0.01);
      return { shell: s, glow: g, eyes: [[-0.25, 0.51, 0.21, 0.105], [0.25, 0.51, 0.21, 0.105]], reels: [[-0.25, 0.51, 0.2, 0.15], [0.25, 0.51, 0.2, 0.15]] };
    case 2: // Telly
      s.round(c, 0, 0.08, 0, 1.18, 0.98, 0.72, 0.12).round('#d8c9a8', -0.12, 0.2, 0.33, 0.84, 0.74, 0.1, 0.06).round('#22312f', -0.12, 0.26, 0.36, 0.72, 0.62, 0.08, 0.06);
      for (const y of [0.78, 0.58]) s.tube(BONE, 0.45, y, 0.38, 0.065, 0.06, 1, 12, { rx: Math.PI / 2 }); for (let i = 0; i < 4; i++) s.box(DARK, 0.45, 0.24 + i * 0.06, 0.365, 0.16, 0.025, 0.02);
      s.ball(DARK, 0, 1.06, -0.05, 0.11, 0.07).tube(STEEL, -0.21, 1.02, -0.05, 0.016, 0.62, 1, 5, { rz: 0.6 }).tube(STEEL, 0.21, 1.02, -0.05, 0.016, 0.62, 1, 5, { rz: -0.6 }); for (const e of [-0.3, 0.3]) s.box('#6b452f', e, 0, 0, 0.12, 0.1, 0.5);
      return { shell: s, glow: g, eyes: [[-0.27, 0.6, 0.41, 0.085], [0.04, 0.6, 0.41, 0.085]] };
    case 3: { // Gramophone horn
      s.round('#7a4a30', 0, 0, 0, 0.92, 0.42, 0.74, 0.07).box('#5c3623', 0, 0.02, 0.03, 0.98, 0.06, 0.78).tube(DARK, 0, 0.42, 0, 0.34, 0.04, 1, 24).tube('#d24a3a', 0, 0.46, 0, 0.12, 0.012, 1, 16).tube(STEEL, 0.52, 0.2, 0, 0.03, 0.2, 1, 6, { rz: Math.PI / 2 }).ball(DARK, 0.64, 0.16, 0, 0.055);
      s.tube(c, 0, 0.44, -0.26, 0.06, 0.44, 1, 8).tube(c, 0, 0.82, -0.12, 0.06, 0.34, 1.6, 10, { rx: 1.05 });
      const pts = [[0.09, 0], [0.13, 0.16], [0.2, 0.32], [0.33, 0.47], [0.55, 0.58], [0.6, 0.585]].map(([x, y]) => new THREE.Vector2(x, y));
      const bell = new THREE.LatheGeometry(pts, 12).toNonIndexed(); bell.deleteAttribute('uv'); s.add(bell, c, 0, 0.88, 0, 1, 1, 1, { rx: 1.12, ao: 0.4 }); const inner = new THREE.LatheGeometry(pts.slice().reverse(), 12).toNonIndexed(); inner.deleteAttribute('uv'); s.add(inner, '#e6b765', 0, 0.885, 0, 0.98, 1, 0.98, { rx: 1.12, ao: 0.6 });
      return { shell: s, glow: g, eyes: [[-0.2, 0.22, 0.39, 0.085], [0.2, 0.22, 0.39, 0.085]] }; }
    case 4: // Boombox
      s.round(c, 0, 0, 0, 1.62, 0.82, 0.46, 0.09).box(DARK, 0, 0.6, 0.22, 1.36, 0.13, 0.04).round(BONE, 0, 0.12, 0.2, 0.44, 0.38, 0.08, 0.03).box(DARK, 0, 0.2, 0.245, 0.32, 0.2, 0.01);
      for (const x of [-0.48, 0.48]) s.tube(STEEL, x, 0.24, 0.235, 0.27, 0.05, 1, 24, { rx: Math.PI / 2, ao: 0 }).tube(DARK, x, 0.25, 0.25, 0.23, 0.05, 1, 24, { rx: Math.PI / 2, ao: 0 });
      for (const x of [-0.62, 0.62]) s.box(STEEL, x, 0.78, 0, 0.07, 0.3, 0.1); s.box(STEEL, 0, 1.05, 0, 1.31, 0.07, 0.1); for (let i = 0; i < 5; i++) s.box(BONE, -0.24 + i * 0.12, 0.81, 0.08, 0.09, 0.04, 0.12); s.tube(STEEL, 0.68, 0.8, -0.14, 0.016, 0.75, 1, 5, { rz: -0.4 });
      g.box('#ffffff', -0.28, 0.645, 0.245, 0.6, 0.04, 0.01);
      return { shell: s, glow: g, eyes: [[-0.48, 0.265, 0.29, 0.12], [0.48, 0.265, 0.29, 0.12]] };
    case 5: { // Dish
      const bowl = new THREE.SphereGeometry(0.86, 24, 8, 0, Math.PI * 2, 0, 0.92).toNonIndexed(); bowl.deleteAttribute('uv');
      const out = bowl.clone(), a = out.getAttribute('position'); for (let i = 0; i < a.count; i += 3) { const v = [a.getX(i), a.getY(i), a.getZ(i)]; a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)); a.setXYZ(i + 1, v[0], v[1], v[2]); } const nm = out.getAttribute('normal'); for (let i = 0; i < nm.count; i++) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
      s.add(bowl, '#c3c6be', 0, 0.62, 0.52, 1, 1, 1, { rx: -Math.PI / 2, ao: 0 }).add(out, c, 0, 0.62, 0.545, 1, 1, 1, { rx: -Math.PI / 2, ao: 0.12 });
      s.tube(DARK, 0, 0, -0.1, 0.12, 0.35, 0.8, 10).round('#d24a3a', 0, 0.42, -0.5, 0.42, 0.42, 0.34, 0.06);
      s.ball('#d24a3a', 0, 0.62, 0.52, 0.1);
      return { shell: s, glow: g, eyes: [[-0.24, 0.72, 0.0, 0.1], [0.24, 0.72, 0.0, 0.1]] }; }
    case 6: // Valve
      s.tube(DARK, 0, 0, 0, 0.36, 0.2, 1, 20).tube('#c98f3c', 0, 0.2, 0, 0.4, 0.09, 1, 20); g.box('#ffb45e', 0, 0.42, 0, 0.03, 0.5, 0.03).box('#ffb45e', -0.11, 0.42, 0, 0.02, 0.44, 0.02).box('#ffb45e', 0.11, 0.42, 0, 0.02, 0.44, 0.02).tube('#ffcf8a', 0, 0.9, 0, 0.13, 0.03, 1, 12);
      s.box(STEEL, 0, 0.36, -0.12, 0.42, 0.56, 0.02).tube(STEEL, 0, 1.24, 0, 0.09, 0.12, 0.5, 10);
      return { shell: s, glow: g, eyes: [[-0.17, 0.66, 0.4, 0.085], [0.17, 0.66, 0.4, 0.085]] };
    default: // Mic
      s.round(c, 0, 0.12, 0, 0.8, 1.08, 0.58, 0.24).box(DARK, 0, 0.6, 0.02, 0.84, 0.2, 0.6).tube(DARK, 0, 0, 0, 0.2, 0.16, 1, 12); for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) { s.box('#7d8784', x, 0.86, 0.26, 0.045, 0.24, 0.08).box('#7d8784', x, 0.24, 0.26, 0.045, 0.3, 0.08); } s.box('#d24a3a', 0, 0.8, 0.02, 0.83, 0.035, 0.6);
      return { shell: s, glow: g, eyes: [[-0.2, 0.7, 0.33, 0.085], [0.2, 0.7, 0.33, 0.085]] };
  }
}

const box = new THREE.SphereGeometry(1, 14, 10), shadowDisc = new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#0d1f22', transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
const glassMat = new THREE.MeshLambertMaterial({ color: '#fff1d6', transparent: true, opacity: 0.26, depthWrite: false });
const geo = new Map<string, THREE.BufferGeometry>();
const part = (key: string, make: () => Batch) => { let g = geo.get(key); if (!g) geo.set(key, g = make().geometry()); return g; };
const mesh = (g: THREE.BufferGeometry, m: THREE.Material = mat) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return o; };

/** Three little stars that go round whoever has just been flattened. */
export function dizzyStars() {
  const g = new THREE.Group(), s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.075 : 0.18; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
  const geo = part('star', () => new Batch().add(new THREE.ShapeGeometry(s).toNonIndexed().deleteAttribute('uv'), '#ffd84a', 0, 0, 0, 1, 1, 1, { ao: 0 }));
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(geo, starMat), a = (i / 4) * Math.PI * 2; m.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62); m.rotation.y = -a; g.add(m); } g.visible = false; return g;
}
const starMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

export class Receiver {
  group = new THREE.Group();
  /** Height above the ground right now, for labels. */ air = 0;
  /** 0..1, how loudly this one is talking. */ voice = 0;
  /** Set each frame by the world: how high the trampoline is throwing them. */ bounce = 0;
  private hop = new THREE.Group(); private stars = dizzyStars(); private gloves: THREE.Object3D[] = [];
  private jumpT = -1; private jumpN = 1; private fist = 0; private punchT = 0; private kickT = 0; private hurtT = 0; private clapT = 0; private floor = 0; private land = 0;
  act: Act = Act.Idle;
  look: Look = { h: -1, c: -1 };
  private body = new THREE.Group(); private neck = new THREE.Group();
  private arms: THREE.Object3D[] = []; private legs: THREE.Object3D[] = [];
  private eyes: THREE.Mesh[] = []; private reels: THREE.Object3D[] = [];
  private glow = new THREE.MeshBasicMaterial({ color: DEFAULT_GLOW }); private glowV = new THREE.MeshBasicMaterial({ vertexColors: true });
  private want = new THREE.Color(DEFAULT_GLOW); private now = new THREE.Color(DEFAULT_GLOW);
  private phase = Math.random() * 6; private blink = 2 + Math.random() * 3; private waving = 0; private sitting = 0;

  constructor(look: Look) {
    const blob = new THREE.Mesh(shadowDisc, shadowMat); blob.position.y = 0.03; blob.renderOrder = 1; this.hop.add(this.body); this.stars.position.set(0, 0.75, -1.9); this.group.add(blob, this.hop, this.stars);
    this.setLook(look);
  }
  setLook(l: Look) {
    if (l.h === this.look.h && l.c === this.look.c) return;
    this.look = { ...l }; this.body.clear(); this.arms = []; this.legs = []; this.gloves = []; this.eyes = []; this.reels = [];
    const c = COATS[l.c], light = l.c === 6, trim = light ? '#d24a3a' : BONE;
    const torso = mesh(part(`b${l.c}`, () => new Batch().tube(c, 0, 0.42, 0, 0.46, 0.82, 0.62, 18, { ao: 0.25 }).ball(c, 0, 1.22, 0, 0.29, 0.13).box(trim, 0, 0.5, 0.36, 0.05, 0.66, 0.05, { rx: -0.2 }).ball(DARK, 0.09, 0.72, 0.4, 0.035).ball(DARK, 0.09, 0.93, 0.355, 0.035).ring(trim, 0, 1.24, 0, 0.23, 0.085, { rx: Math.PI / 2 }).box(trim, 0.17, 0.92, 0.3, 0.13, 0.36, 0.07, { rx: -0.2, rz: 0.1 })));
    this.body.add(torso);
    for (const e of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(e * 0.34, 1.1, 0); arm.add(mesh(part(`a${l.c}`, () => new Batch().tube(c, 0, -0.52, 0, 0.13, 0.54, 0.8, 10).ball(c, 0, 0.0, 0, 0.12).ball(trim, 0, -0.55, 0, 0.115)))); this.arms.push(arm); this.body.add(arm);
      const glove = mesh(part('glove', () => new Batch().ball('#e23b2e', 0, -0.16, 0.02, 0.25, 0.27, 0.24).ball('#e23b2e', 0.17, -0.08, 0.1, 0.1, 0.14, 0.1).tube('#f5ecd9', 0, 0.02, 0, 0.17, 0.13, 1, 14).ring('#c3cac7', 0, 0.2, 0, 0.09, 0.025, { rx: Math.PI / 2 }).ring('#c3cac7', 0, 0.3, 0, 0.09, 0.025, { rx: Math.PI / 2 }))); glove.position.y = -0.8; glove.visible = false; arm.add(glove); this.gloves.push(glove);
      const leg = new THREE.Group(); leg.position.set(e * 0.17, 0.5, 0); leg.add(mesh(part('leg', () => new Batch().tube(DARK, 0, -0.44, 0, 0.1, 0.46, 1.05, 10).round('#6b4030', 0, -0.5, 0.06, 0.2, 0.15, 0.34, 0.06)))); this.legs.push(leg); this.body.add(leg);
    }
    this.neck = new THREE.Group(); this.neck.position.y = 1.3; this.body.add(this.neck);
    const key = `h${l.h}`; let info = heads.get(l.h);
    if (!info) { const p = head(l.h); info = { eyes: p.eyes, reels: p.reels }; geo.set(key, p.shell.geometry()); if (!p.glow.empty) geo.set(key + 'g', p.glow.geometry()); heads.set(l.h, info); }
    this.neck.add(mesh(geo.get(key)!)); const gg = geo.get(key + 'g'); if (gg) this.neck.add(new THREE.Mesh(gg, this.glowV));
    for (const [x, y, z, r] of info.reels ?? []) { const o = new THREE.Mesh(part('reel', () => { const b = new Batch().tube(BONE, 0, -0.01, 0, 1, 0.02, 1, 20, { rx: Math.PI / 2, ao: 0 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; b.box(DARK, Math.cos(a) * 0.84, Math.sin(a) * 0.84 - 0.09, 0.012, 0.18, 0.18, 0.02, { ao: 0 }); } return b; }), mat); o.position.set(x, y, z); o.scale.set(r, r, 1); this.reels.push(o); this.neck.add(o); }
    for (const [x, y, z, r] of info.eyes) { const o = new THREE.Mesh(box, this.glow); o.position.set(x, y, z); o.scale.set(r, r * 1.25, r * 0.5); o.userData.r = r; this.eyes.push(o); this.neck.add(o); }
    if (l.h === 6) { const b = new THREE.Mesh(box, glassMat); b.position.y = 0.72; b.scale.set(0.43, 0.55, 0.43); this.neck.add(b); }
    const k = l.h === 4 || l.h === 1 ? 0.88 : 0.94; this.neck.scale.setScalar(k);
  }
  tune(color: string | null) { this.want.set(color ?? DEFAULT_GLOW); }
  wave() { this.waving = 1.7; }
  jump(n: 1 | 2) { this.jumpT = 0; this.jumpN = n; }
  punch() { this.punchT = 0.34; this.fist ^= 1; }
  kick() { this.kickT = 0.36; }
  hurt() { this.hurtT = 0.38; }
  five() { this.clapT = 0.75; }
  get airborne() { return this.jumpT >= 0; }

  /** `beat` is 0..1 from whatever is playing where this one stands. */
  update(dt: number, speed: number, beat: number) {
    const { body, neck, arms, legs, act } = this, moving = act === Act.Walk || act === Act.Run, run = act === Act.Run, down = act === Act.Down;
    this.phase += dt * (moving ? Math.max(5, speed * 1.62) : act >= Act.Dance1 && act <= Act.Dance3 ? 5.5 : 1.7); const p = this.phase, ease = Math.min(1, dt * 12);
    const to = (o: THREE.Object3D, x: number, z = 0, y = 0) => { o.rotation.x += (x - o.rotation.x) * ease; o.rotation.z += (z - o.rotation.z) * ease; o.rotation.y += (y - o.rotation.y) * ease; };
    let by = 0, lean = 0, tw = 0, hx = 0, hz = 0, al = 0, ar = 0, az = 0.12, az2 = 0.12, ll = 0, lr = 0, side = 0;
    this.sitting += ((act === Act.Sit || act >= Act.Drive ? 1 : 0) - this.sitting) * Math.min(1, dt * 9);
    if (moving) { const s = Math.sin(p), k = run ? 0.95 : 0.65; ll = s * k; lr = -s * k; al = -s * k * 0.9; ar = s * k * 0.9; by = Math.abs(Math.cos(p)) * (run ? 0.13 : 0.07); lean = run ? 0.2 : 0.07; hz = Math.sin(p) * 0.045; }
    else if (act === Act.Drive) { ll = lr = -1.5; al = ar = -1.2; az = az2 = -0.12; hz = Math.sin(p * 0.6) * 0.05; hx = beat * 0.1; }
    else if (act === Act.Sit || act === Act.Ride) { ll = lr = -1.5; al = ar = -0.45; hz = Math.sin(p * 0.5) * 0.06; hx = Math.sin(p) * 0.03; }
    else if (act === Act.Dance1) { const s = Math.sin(p); by = Math.abs(s) * 0.16; al = -1.6 + s * 0.6; ar = -1.6 - s * 0.6; az = az2 = 0.5; ll = Math.max(0, s) * -0.5; lr = Math.max(0, -s) * -0.5; tw = s * 0.25; hz = s * 0.16; }
    else if (act === Act.Dance2) { const s = Math.sin(p * 0.9); side = s * 0.22; az = s > 0 ? 2.5 : 0.5; az2 = s > 0 ? 0.5 : 2.5; hz = -s * 0.2; tw = s * 0.5; by = Math.abs(Math.cos(p * 0.9)) * 0.08; ll = s * 0.25; lr = -s * 0.25; }
    else if (act === Act.Dance3) { const s = Math.sin(p * 1.1); tw = p * 0.55; by = Math.abs(s) * 0.22; az = az2 = 1.5 + s * 0.4; hx = s * 0.12; ll = s * 0.5; lr = -s * 0.5; }
    else if (down) { al = -2.6; ar = -2.4; az = 0.7; az2 = 0.8; ll = Math.sin(p * 2) * 0.12 - 0.15; lr = 0.1; hz = Math.sin(p * 1.4) * 0.25; }
    else { by = Math.sin(p) * 0.012; hz = Math.sin(p * 0.37) * 0.07; al = Math.sin(p) * 0.05; ar = -al; hx = beat * 0.09; by -= beat * 0.02; }
    if (this.waving > 0) { this.waving -= dt; az2 = 2.75 + Math.sin(this.waving * 15) * 0.32; ar = 0; hz = 0.12; }
    // Off the ground
    let up = this.bounce, flip = 0; if (this.jumpT >= 0) { this.jumpT += dt; const T = (this.jumpN === 2 ? FLIP_MS : JUMP_MS) / 1000, u = this.jumpT / T; if (u >= 1) { this.jumpT = -1; this.land = 0.16; } else { up = Math.max(up, 4 * u * (1 - u) * (this.jumpN === 2 ? 2.6 : 1.55)); if (this.jumpN === 2) flip = Math.PI * 2 * (u * u * (3 - 2 * u)); al = ar = -0.5; az = az2 = 1.35 - u * 0.5; ll = -0.75; lr = 0.35; } }
    if (this.bounce > 0.25 && !down) { az = az2 = 1.7; ll = 0.25; lr = -0.25; }
    this.floor += ((down ? 1 : 0) - this.floor) * Math.min(1, dt * (down ? 9 : 5)); const fl = this.floor;
    this.land = Math.max(0, this.land - dt); const sq = 1 - this.land * 1.5; this.hop.scale.set(1 + this.land * 0.7, sq, 1 + this.land * 0.7);
    this.air = up; this.hop.position.y = up + fl * 0.42 + (down ? Math.max(0, Math.sin(Math.min(1, fl) * Math.PI)) * 0.5 : 0); this.hop.rotation.x = flip - fl * Math.PI / 2; if (flip) this.hop.position.y += (1 - Math.cos(flip)) * 0.55;
    this.stars.visible = down && fl > 0.7; if (this.stars.visible) this.stars.rotation.y += dt * 4.5;
    if (act !== Act.Dance3 && Math.abs(body.rotation.y) > 1) body.rotation.y %= Math.PI * 2;
    body.position.y += (by - this.sitting * 0.04 - body.position.y) * Math.min(1, dt * 22); body.position.x += (side - body.position.x) * ease;
    body.rotation.x += (lean - body.rotation.x) * ease; body.rotation.y = act === Act.Dance3 ? tw : body.rotation.y + (tw - body.rotation.y) * ease;
    to(neck, hx, hz); to(arms[0], al, -az); to(arms[1], ar, az2); to(legs[0], ll); to(legs[1], lr);
    // Quick things snap straight to where they should be
    const f = this.fist, arm = arms[f]; for (const g of this.gloves) g.visible = false;
    if (this.punchT > 0) { this.punchT -= dt; const u = 1 - this.punchT / 0.34, out = u < 0.22 ? u / 0.22 : Math.max(0, 1 - (u - 0.22) / 0.78); arm.rotation.set(-1.62, 0, f ? -0.12 : 0.12); this.gloves[f].visible = true; this.gloves[f].position.y = -0.62 - out * 0.95; this.gloves[f].scale.setScalar(0.8 + out * 0.5); body.rotation.y = (f ? 1 : -1) * out * 0.5; body.rotation.x = out * 0.22; }
    if (this.kickT > 0) { this.kickT -= dt; const u = 1 - this.kickT / 0.36; legs[1].rotation.x = 0.7 - Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.72) * 2.5; body.rotation.x = -0.2; }
    if (this.hurtT > 0) { this.hurtT -= dt; const u = this.hurtT / 0.38; body.rotation.x = -0.5 * u; neck.rotation.z = Math.sin(this.hurtT * 60) * 0.35 * u; }
    if (this.clapT > 0) { this.clapT -= dt; const u = this.clapT / 0.75; arms[1].rotation.set(-2.5 - Math.sin(u * Math.PI) * 0.4, 0, 0.1); }
    if (this.voice > 0.02) { neck.position.y = 1.3 + this.voice * 0.07; neck.rotation.x += Math.sin(p * 9) * 0.05 * this.voice; } else neck.position.y = 1.3;
    for (const r of this.reels) r.rotation.z -= dt * (moving ? 5 : 1 + beat * 5);
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.8 + Math.random() * 4; const wince = down || this.hurtT > 0, open = wince ? 0.22 : this.blink < 0 ? 0.1 : 1;
    this.eyes.forEach((e, i) => { e.scale.y = e.userData.r * 1.25 * open * (1 + beat * 0.18 + this.voice * 0.7); e.rotation.z = wince ? (i ? 0.6 : -0.6) : 0; });
    this.now.lerp(this.want, Math.min(1, dt * 4)); this.glow.color.copy(this.now); this.glowV.color.copy(this.now);
  }
  dispose() { this.glow.dispose(); this.glowV.dispose(); this.group.removeFromParent(); }
}
const heads = new Map<number, { eyes: HeadParts['eyes']; reels?: HeadParts['reels'] }>();
