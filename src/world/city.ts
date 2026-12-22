// The island: nine blocks, eight stations. The camera always looks from
// the south-east, so every room keeps its north and west walls and drops the others.
import * as THREE from 'three';
import { Batch, glowTexture, rng, signTexture } from './build.ts';
import { Solids } from './solids.ts';
import { STATIONS } from '../../shared/stations.ts';
import { WORLD } from '../../shared/world.ts';
import { TRAMPOLINE } from '../../shared/play.ts';

export interface Seat { x: number; z: number; y: number; r: number }
export interface Board { station: string; x: number; z: number }
export interface Mood { night: number; hour: number; midnight: boolean; wet: number; t: number; now: number; dt: number; beat: number }

/** Block rectangles, also used by the paper map. x0, x1, z0, z1, colour, map colour. */
export const BLOCKS: [number, number, number, number, string, string][] = [
  [-60, -27, -45, -19, '#b98f6b', '#c79a70'], [-21, 21, -45, -19, '#7f9a94', '#86a9a6'], [27, 60, -45, -19, '#5b4a66', '#7d5f8d'],
  [-60, -27, -13, 11, '#7fa77f', '#8dbb83'], [-21, 21, -13, 11, '#c9b9a2', '#d8c6a8'], [27, 60, -13, 11, '#dcb479', '#e6bd79'],
  [-46, -27, 17, 45, '#84807a', '#8f8a83'], [-60, -46, 17, 31, '#84807a', '#8f8a83'],
  [-21, 21, 17, 45, '#e0a9a4', '#e9b0aa'], [27, 60, 17, 45, '#6d7388', '#7f86a3'],
];
export const ROADS: [number, number, number, number][] = [[-60, 60, -19, -13], [-60, 60, 11, 17], [-27, -21, -45, 45], [21, 27, -45, 45]];
export const PIER: [number, number, number, number] = [-56, -46, 33.4, 36.6];

export function groundY(x: number, z: number) {
  for (const [x0, x1, z0, z1] of ROADS) if (x > x0 && x < x1 && z > z0 && z < z1) return -0.12;
  return 0;
}

export class City {
  root = new THREE.Group();
  solids = new Solids();
  seats: Seat[] = [];
  boards: Board[] = [];
  private tall: { mesh: THREE.Group; box: THREE.Box3; mats: THREE.Material[]; o: number }[] = [];
  solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private windowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  neonMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private moonMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private s = new Batch(); private g = new Batch(); private win = new Batch(); private neon = new Batch(); private moon = new Batch();
  private signs: { mat: THREE.MeshBasicMaterial; night: boolean; seed: number }[] = [];
  private pools: { x: number; z: number; y: number; r: number; c: string; k: 'lamp' | 'room' | 'moon'; up?: boolean }[] = [];
  private poolMats = {} as Record<'lamp' | 'room' | 'moon', THREE.MeshBasicMaterial>;
  private rings: { mat: THREE.ShaderMaterial; id: string }[] = [];
  private water!: THREE.ShaderMaterial;
  private spin: ((m: Mood) => void)[] = [];
  private rand = rng(88);
  levels: Record<string, number> = {};

  constructor(private view: THREE.Quaternion) {
    this.ground();
    this.plaza(); this.cafe(); this.rain(); this.arcade(); this.laundry();
    this.desert(); this.docks(); this.mall(); this.theatre();
    this.streets(); this.skyline();
    this.root.add(
      this.g.mesh(this.groundMat, false, true), this.s.mesh(this.solidMat, true, true),
      this.win.mesh(this.windowMat), this.neon.mesh(this.neonMat), this.moon.mesh(this.moonMat),
    );
    this.lights(); this.signal(); this.sea(); this.makeTrain();
    this.root.traverse((o) => { o.matrixAutoUpdate = o.userData.live === true; o.updateMatrix(); });
  }

  // ── Kit ─────────────────────────────────────────────────────────────────
  live<T extends THREE.Object3D>(o: T): T { o.traverse((c) => { c.userData.live = true; }); this.root.add(o); return o; }
  private sit(x: number, z: number, r: number, y = 0.5) { this.seats.push({ x, z, r, y }); }

  private sign(text: string, x: number, y: number, z: number, h: number, color: string, o: { face?: 's' | 'e'; stroke?: boolean; font?: string; night?: boolean } = {}) {
    const { tex, ratio } = signTexture(text, o.font ?? '64px Michroma, sans-serif', color, o.stroke);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * ratio, h), mat);
    m.position.set(x, y, z); if (o.face === 'e') m.rotation.y = Math.PI / 2;
    this.root.add(m); this.signs.push({ mat, night: !!o.night, seed: this.rand() * 99 });
  }
  private board(station: string, x: number, z: number) {
    const s = this.s, c = STATIONS.find((v) => v.id === station)!.color;
    s.at(x, 0, z, Math.PI / 4);
    s.box('#3a3f3c', -0.62, 0, 0, 0.09, 1.7, 0.09).box('#3a3f3c', 0.62, 0, 0, 0.09, 1.7, 0.09);
    s.box('#a77c52', 0, 0.75, 0, 1.3, 0.95, 0.1).box(c, 0, 1.7, 0, 1.45, 0.09, 0.22);
    const r = this.rand;
    for (let i = 0; i < 7; i++) s.box(['#fff6e0', '#ffe9a8', '#cfe8ff', '#ffd3d3'][i % 4], -0.45 + (i % 4) * 0.3, 0.85 + ((i / 4) | 0) * 0.38 + r() * 0.06, 0.06, 0.22, 0.27, 0.02, { rz: (r() - 0.5) * 0.3 });
    s.at(); this.solids.round(x, z, 0.5); this.boards.push({ station, x, z });
  }
  private lamp(x: number, z: number, c = '#ffd9a0', h = 4.2) {
    this.s.at(x, groundY(x, z), z).tube('#2f3937', 0, 0, 0, 0.17, 0.3, 0.7, 8).tube('#2f3937', 0, 0, 0, 0.07, h, 0.8, 8).tube('#2f3937', 0, h + 0.36, 0, 0.36, 0.14, 0.3, 10).at();
    this.win.tube(c, x, h - 0.02, z, 0.17, 0.42, 1.35, 10, { ao: 0 });
    this.solids.round(x, z, 0.16);
    this.pools.push({ x, z, y: 0.05, r: 5.2, c, k: 'lamp' }, { x, z, y: h + 0.2, r: 1.5, c, k: 'lamp', up: true });
  }
  private tree(x: number, z: number, c: string[], k = 1) {
    const r = this.rand, h = (1.5 + r() * 0.7) * k;
    this.s.at(x, 0, z, r() * 6).tube('#6b4a35', 0, 0, 0, 0.2 * k, h + 0.6, 0.6, 7);
    this.s.lump(c[0], 0, h + 0.9 * k, 0, 1.25 * k, 0.9, r() * 3).lump(c[1 % c.length], 0.7 * k, h + 0.5 * k, 0.35 * k, 0.8 * k, 0.9, r() * 3)
      .lump(c[2 % c.length], -0.6 * k, h + 1.3 * k, -0.3 * k, 0.85 * k, 0.9, r() * 3).lump(c[0], -0.45 * k, h + 0.45 * k, 0.6 * k, 0.7 * k, 0.8, r() * 3).at();
    this.solids.round(x, z, 0.3);
  }
  private palm(x: number, z: number, k = 1) {
    const s = this.s, r0 = this.rand() * 6;
    s.at(x, 0, z, r0); let px = 0, y = 0;
    for (let i = 0; i < 7; i++) { s.tube(i % 2 ? '#a07a55' : '#8b6847', px, y, 0, 0.17 * k, 0.55 * k, 1.15, 8, { rz: -0.05 }); y += 0.52 * k; px += 0.035 * i * k; }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, L = 1.0 * k;
      for (let j = 0; j < 3; j++) s.ball(j % 2 ? '#4f9d74' : '#3d8763', px + Math.cos(a) * L * (0.45 + j * 0.62), y + (0.16 - j * j * 0.2) * k, Math.sin(a) * L * (0.45 + j * 0.62), 0.5 * k, 0.07, 0.17 * k, { ry: -a, ao: 0 });
    }
    s.at(); this.solids.round(x, z, 0.25);
  }
  private bench(x: number, z: number, r: number, c = '#b07a4b') {
    const s = this.s.at(x, 0, z, r);
    s.box('#39433f', -0.8, 0, 0, 0.1, 0.45, 0.5).box('#39433f', 0.8, 0, 0, 0.1, 0.45, 0.5);
    for (let i = 0; i < 3; i++) s.box(c, 0, 0.45, -0.2 + i * 0.2, 2.1, 0.07, 0.16);
    s.box(c, 0, 0.68, -0.31, 2.1, 0.14, 0.06).box(c, 0, 0.9, -0.33, 2.1, 0.14, 0.06).at();
    const cx = Math.cos(r), sx = Math.sin(r);
    for (const d of [-0.52, 0.52]) this.sit(x + d * cx, z - d * sx, r, 0.5);
    this.solids.round(x - 0.55 * cx, z + 0.55 * sx, 0.36); this.solids.round(x + 0.55 * cx, z - 0.55 * sx, 0.36);
  }
  private stool(x: number, z: number, r: number, c = '#c4553d', y = 0.5) {
    this.s.tube('#39433f', x, 0, z, 0.05, y - 0.08, 1, 6).tube(c, x, y - 0.1, z, 0.27, 0.12, 1, 14).tube('#39433f', x, 0, z, 0.2, 0.05, 0.6, 10);
    this.sit(x, z, r, y);
  }
  private car(x: number, z: number, r: number, c: string) {
    const y = groundY(x, z), s = this.s.at(x, y, z, r);
    s.round(c, 0, 0.28, 0, 1.7, 0.62, 3.7, 0.2).round(c, 0, 0.8, -0.15, 1.45, 0.62, 1.9, 0.22).box('#23302f', 0, 0.93, -0.15, 1.49, 0.34, 1.5).box('#23302f', 0, 0.93, -0.15, 1.2, 0.34, 1.96);
    for (const a of [-1, 1]) for (const b of [-1.15, 1.15]) s.tube('#1d2221', a * 0.74, 0.3, b, 0.33, 0.24, 1, 14, { rz: Math.PI / 2 });
    s.box('#c9cfca', 0, 0.36, 1.84, 1.2, 0.12, 0.06).at();
    this.win.at(x, y, z, r).box('#fff1c4', -0.55, 0.56, 1.8, 0.26, 0.14, 0.1).box('#fff1c4', 0.55, 0.56, 1.8, 0.26, 0.14, 0.1).box('#ff4a3a', -0.6, 0.58, -1.82, 0.26, 0.12, 0.06).box('#ff4a3a', 0.6, 0.58, -1.82, 0.26, 0.12, 0.06).at();
    const side = Math.abs(Math.sin(r)) > 0.5; this.solids.rect(x, z, side ? 3.7 : 1.7, side ? 1.7 : 3.7);
  }

  /** A block of flats. Its own mesh, so it can step aside when you walk behind it. */
  private flats(x: number, z: number, w: number, d: number, h: number, c: string, o: { trim?: string; lit?: number; tank?: boolean; shop?: string } = {}) {
    const b = new Batch(), lit = new Batch(), r = this.rand, trim = o.trim ?? '#e9dfcf';
    b.box(c, x, 0, z, w, h, d, { ao: 0.3 });
    b.box(trim, x, h, z, w + 0.3, 0.28, d + 0.3).box('#5d6460', x, h + 0.02, z, w - 0.3, 0.3, d - 0.3);
    b.box(trim, x, 2.9, z, w + 0.16, 0.16, d + 0.16);
    const floors = Math.max(1, Math.floor((h - 3.4) / 2.1));
    const face = (n: number, put: (i: number, y: number, on: boolean, col: string) => void) => {
      for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) put(i, 3.7 + f * 2.1, r() < (o.lit ?? 0.42), ['#ffd48a', '#ffbf6e', '#ffe7b8', '#a9e4dd', '#ff9f7a'][(r() * 5) | 0]);
    };
    const nx = Math.max(1, Math.floor(w / 1.9)), nz = Math.max(1, Math.floor(d / 1.9));
    face(nx, (i, y, on, col) => {
      const px = x - w / 2 + (w * (i + 0.5)) / nx, pz = z + d / 2;
      b.box(trim, px, y - 0.1, pz + 0.04, 1.16, 0.1, 0.16); (on ? lit : b).pane(on ? col : '#43565a', px, y + 0.6, pz + 0.02, 0.96, 1.2);
      if (r() < 0.16) b.box('#cfd4cf', px, y - 0.5, pz + 0.22, 0.7, 0.42, 0.4);
    });
    face(nz, (i, y, on, col) => {
      const pz = z - d / 2 + (d * (i + 0.5)) / nz, px = x + w / 2;
      b.box(trim, px + 0.04, y - 0.1, pz, 0.16, 0.1, 1.16); (on ? lit : b).pane(on ? col : '#3a4c50', px + 0.02, y + 0.6, pz, 0.96, 1.2, 'e');
    });
    // Street level: shutters, a door, an awning.
    for (let i = 0; i < Math.floor(w / 3.2); i++) {
      const px = x - w / 2 + 1.7 + i * 3.2, pz = z + d / 2;
      if (i % 2) { b.box('#8d9893', px, 0, pz, 2.3, 2.3, 0.1); for (let k = 1; k < 7; k++) b.box('#737e79', px, k * 0.33, pz + 0.05, 2.3, 0.04, 0.04); }
      else { b.box('#38423f', px, 0, pz, 1.1, 2.2, 0.12); lit.pane('#ffd48a', px, 1.65, pz + 0.07, 0.7, 0.7); b.box(o.shop ?? '#c4553d', px, 2.35, pz + 0.5, 2.4, 0.1, 1.1, { rx: 0.25 }); }
    }
    if (o.tank !== false) {
      const tx = x + w * 0.2, tz = z - d * 0.15;
      b.tube('#7d5c45', tx, h + 0.9, tz, 0.85, 1.5, 1, 14).tube('#4d3a2e', tx, h + 2.4, tz, 0.95, 0.6, 0.05, 14);
      for (const [a, e] of [[-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5]]) b.box('#3a3f3c', tx + a, h + 0.2, tz + e, 0.09, 0.8, 0.09);
    }
    b.tube('#3a3f3c', x - w * 0.3, h + 0.2, z + d * 0.2, 0.03, 2.4, 1, 5).box('#3a3f3c', x - w * 0.3, h + 2.0, z + d * 0.2, 0.9, 0.04, 0.04).box('#3a3f3c', x - w * 0.3, h + 2.3, z + d * 0.2, 0.6, 0.04, 0.04);
    const bm = this.solidMat.clone(), lm = this.windowMat.clone(), group = new THREE.Group(), box = b.bounds.clone();
    group.add(b.mesh(bm, true, true)); if (!lit.empty) group.add(lit.mesh(lm));
    this.root.add(group); this.tall.push({ mesh: group, box, mats: [bm, lm], o: 1 });
    this.solids.rect(x, z, w, d);
  }
  /** North and west walls of an open room, with a coping line. */
  private room(x0: number, x1: number, z0: number, z1: number, h: number, c: string, trim: string) {
    const s = this.s, w = x1 - x0, d = z1 - z0, t = 0.3;
    s.box(c, x0 + w / 2, 0, z0 - t / 2, w + t * 2, h, t, { ao: 0.28 }).box(c, x0 - t / 2, 0, z0 + d / 2, t, h, d, { ao: 0.28 });
    s.box(trim, x0 + w / 2, h, z0 - t / 2, w + t * 2 + 0.1, 0.14, t + 0.12).box(trim, x0 - t / 2, h, z0 + d / 2, t + 0.12, 0.14, d + 0.1);
    this.solids.rect(x0 + w / 2, z0 - t / 2, w + t * 2, t); this.solids.rect(x0 - t / 2, z0 + d / 2, t, d);
  }
  private tiles(x0: number, x1: number, z0: number, z1: number, step: number, cols: string[], y = 0.02, gap = 0.05) {
    let j = 0;
    for (let z = z0; z < z1 - 0.01; z += step, j++) { let i = 0; for (let x = x0; x < x1 - 0.01; x += step, i++) this.g.flat(cols[(i + j) % cols.length], x + step / 2, y, z + step / 2, step - gap, step - gap); }
  }

  // ── Ground ──────────────────────────────────────────────────────────────
  private ground() {
    const g = this.g, r = this.rand;
    for (const [x0, x1, z0, z1, c] of BLOCKS) {
      g.box('#b7b2a6', (x0 + x1) / 2, -1.6, (z0 + z1) / 2, x1 - x0, 1.6, z1 - z0, { ao: 0.45 });
      g.flat(c, (x0 + x1) / 2, 0.01, (z0 + z1) / 2, x1 - x0 - 0.7, z1 - z0 - 0.7);
    }
    g.flat('#84807a', -46, 0.012, 24, 1.2, 13.4);
    const road = '#4b5557', line = '#d9d3bd';
    for (const [x0, x1, z0, z1] of ROADS) g.box(road, (x0 + x1) / 2, -1.6, (z0 + z1) / 2, x1 - x0, 1.48, z1 - z0, { ao: 0 });
    for (const z of [-16, 14]) for (let x = -58; x < 60; x += 4) if (Math.abs(Math.abs(x) - 24) > 6) g.flat(line, x, -0.105, z, 1.8, 0.14);
    for (const x of [-24, 24]) for (let z = -43; z < 45; z += 4) if (Math.abs(z + 16) > 6 && Math.abs(z - 14) > 6) g.flat(line, x, -0.105, z, 0.14, 1.8);
    for (const x of [-24, 24]) for (const z of [-16, 14]) for (let i = -4; i <= 4; i++) {
      const o = i * 0.62;
      for (const k of [-1, 1]) { g.flat('#e8e2cf', x + k * 4.3, -0.1, z + o, 1.7, 0.34); g.flat('#e8e2cf', x + o, -0.1, z + k * 4.3, 0.34, 1.7); }
    }
    for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * 118, z = r() < 0.5 ? -16 : 14; g.flat('#424b4d', x, -0.108, z + (r() - 0.5) * 4, 1 + r() * 2.4, 0.7 + r(), r()); }
    for (const [x, z] of [[-14, -16], [35, 14], [-24, -2], [24, 30], [8, 14]]) g.disc('#39423f', x, -0.1, z, 0.45);
  }

  // ── Plaza ───────────────────────────────────────────────────────────────
  private plaza() {
    const { s, g } = this, cx = 0, cz = -2;
    ['#b6a48b', '#d4c4aa', '#c0ae94', '#dccdb4', '#b6a48b'].forEach((c, i) => g.disc(c, cx, 0.02 + i * 0.006, cz, 11 - i * 2));
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; g.flat('#a8967d', cx + Math.cos(a) * 7, 0.055, cz + Math.sin(a) * 7, 8, 0.07, -a); }
    // The mast: everything on the island is measured from here.
    s.tube('#8e8a80', cx, 0, cz, 2.5, 0.35, 0.96, 8).tube('#a5a196', cx, 0.35, cz, 1.9, 0.35, 0.94, 8);
    const H = 21, seg = 14;
    for (let i = 0; i < seg; i++) {
      const y0 = 0.7 + (i / seg) * H, h = H / seg, k0 = 1.05 * (1 - i / seg) + 0.12, k1 = 1.05 * (1 - (i + 1) / seg) + 0.12, c = i % 2 ? '#f1e9da' : '#d8452e', km = (k0 + k1) / 2, lean = Math.atan((k0 - k1) / h);
      for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) s.box(c, cx + a * km, y0, cz + b * km, 0.11, h, 0.11, { rz: a * lean, rx: -b * lean, ao: 0 });
      for (const v of [-1, 1]) {
        const an = Math.atan2(h, km * 2), L = Math.hypot(h, km * 2);
        s.box(c, cx, y0 + h / 2 - 0.03, cz + v * km, L, 0.05, 0.05, { rz: v * an, ao: 0 }).box(c, cx + v * km, y0 + h / 2 - 0.03, cz, 0.05, 0.05, L, { rx: v * an, ao: 0 });
      }
    }
    s.tube('#d8452e', cx, 0.7 + H, cz, 0.06, 3, 0.5, 6);
    for (const y of [11, 15.5]) for (const a of [0.5, 2.2]) s.tube('#e9e4d8', cx + Math.sin(a) * 0.8, y, cz + Math.cos(a) * 0.8, 0.55, 0.25, 0.75, 14, { rx: Math.PI / 2, ry: a, ao: 0 });
    this.solids.round(cx, cz, 2.45);
    const beacon = this.live(new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff3b25' })));
    beacon.position.set(cx, 24.9, cz);
    const halo = this.live(new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff3b25', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    halo.position.copy(beacon.position); halo.quaternion.copy(this.view);
    this.spin.push((m) => { const on = Math.max(0, Math.sin(m.t * 1.7)) ** 3; (halo.material as THREE.MeshBasicMaterial).opacity = on * (0.25 + 0.7 * m.night); (beacon.material as THREE.MeshBasicMaterial).color.set('#ff3b25').multiplyScalar(0.45 + on); });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; this.bench(cx + Math.sin(a) * 6.2, cz + Math.cos(a) * 6.2, a + Math.PI); }
    for (const [x, z] of [[-9, -10], [9, -10], [-9.5, 7], [9.5, 7]]) this.lamp(x, z);
    const green = ['#6f9f63', '#86b270', '#5c8d5b'];
    for (const [x, z] of [[-17, -9], [-13.5, -10.8], [17, -9], [13.6, -10.6], [-18, 7.6], [18, 7.8], [-18, -1], [18, -1]]) {
      s.box('#9b8d77', x, 0, z, 2, 0.4, 2).box('#5a4a3c', x, 0.4, z, 1.7, 0.03, 1.7); this.solids.rect(x, z, 2, 2); this.tree(x, z, green, 0.95);
    }
    // Something to bounce on.
    const T = TRAMPOLINE; s.at(T.x, 0, T.z); s.ring('#2f7fa8', 0, 0.3, 0, T.r, 0.13, { rx: Math.PI / 2 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; s.tube('#39433f', Math.cos(a) * T.r, 0, Math.sin(a) * T.r, 0.05, 0.3, 1, 6); } s.at();
    g.disc('#23282a', T.x, 0.27, T.z, T.r - 0.1); g.disc('#f2b134', T.x, 0.28, T.z, 0.62, 0.42);
    // A kiosk selling batteries.
    s.at(-13, 0, 3.2, Math.PI / 4).round('#2e7f78', 0, 0, 0, 2.4, 2.3, 2.0, 0.12).box('#f1e9da', 0, 2.3, 0, 2.9, 0.16, 2.5).box('#d8452e', 0, 2.44, 0, 2.5, 0.28, 2.1).box('#1c4a47', 0, 1.0, 0.98, 1.9, 1.0, 0.1).box('#f1e9da', 0, 0.9, 1.15, 2.1, 0.09, 0.4).at();
    this.win.at(-13, 0, 3.2, Math.PI / 4).pane('#ffe2a6', 0, 1.5, 1.05, 1.75, 0.85).at(); this.solids.round(-13, 3.2, 1.45);
    for (let i = 0; i < 5; i++) s.at(-13, 0, 3.2, Math.PI / 4).box(['#d8452e', '#f2b134', '#3f8f6b'][i % 3], -0.7 + i * 0.34, 1.0, 1.1, 0.2, 0.26, 0.12).at();
    this.pools.push({ x: -12, z: 4.2, y: 0.06, r: 3.4, c: '#ffcf87', k: 'lamp' });
  }

  // ── 93.2 Jazz Café ──────────────────────────────────────────────────────
  private cafe() {
    const { s, g, win } = this, x0 = -49, x1 = -35.5, z0 = -36, z1 = -27;
    this.tiles(-60, -28, -45, -19.6, 1.6, ['#c49b76', '#b98d68', '#bd936e'], 0.02, 0.1);
    g.box('#7b4a33', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0);
    for (let x = x0 + 0.25; x < x1; x += 0.5) g.flat((((x * 2) | 0) % 3) ? '#94593c' : '#a36444', x, 0.075, (z0 + z1) / 2, 0.45, z1 - z0 - 0.1);
    this.room(x0, x1, z0, z1, 3.5, '#2f5d55', '#e0b464');
    s.box('#24463f', (x0 + x1) / 2, 0, z0 + 0.04, x1 - x0, 1.1, 0.08).box('#24463f', x0 + 0.04, 0, (z0 + z1) / 2, 0.08, 1.1, z1 - z0);
    // Bar
    s.round('#8c4f35', -41, 0.06, z0 + 1.9, 7, 1.05, 0.8, 0.08).box('#e9dcc3', -41, 1.11, z0 + 1.9, 7.3, 0.09, 1.0); this.solids.rect(-41, z0 + 1.9, 7.3, 1);
    s.round('#c9cfca', -43.4, 1.2, z0 + 1.9, 1.1, 0.62, 0.6, 0.08).box('#d8452e', -43.4, 1.82, z0 + 1.9, 1.0, 0.07, 0.5); for (let i = 0; i < 4; i++) s.tube('#f7f1e4', -42.3 + i * 0.32, 1.2, z0 + 2.05, 0.1, 0.13, 1.2, 10);
    s.box('#6d3d29', -41, 1.85, z0 + 0.2, 6.6, 0.08, 0.36).box('#6d3d29', -41, 2.6, z0 + 0.2, 6.6, 0.08, 0.36);
    for (let i = 0; i < 17; i++) for (const y of [1.93, 2.68]) if (this.rand() < 0.86) s.tube(['#d9a441', '#6f9f63', '#b5452f', '#e9dcc3', '#4a7f93'][(this.rand() * 5) | 0], -44 + i * 0.37, y, z0 + 0.2, 0.09, 0.3 + this.rand() * 0.2, 0.55, 8);
    for (let i = 0; i < 4; i++) this.stool(-43.5 + i * 1.7, z0 + 3.05, Math.PI, '#d9a441', 0.72);
    // Piano
    s.box('#221d1c', x0 + 0.65, 0.06, -31, 0.75, 1.3, 2.4).box('#221d1c', x0 + 1.15, 0.72, -31, 0.45, 0.12, 2.4).box('#f7f1e4', x0 + 1.18, 0.84, -31, 0.32, 0.03, 2.2); this.solids.rect(x0 + 0.8, -31, 1.2, 2.4);
    for (let i = 0; i < 10; i++) s.box('#221d1c', x0 + 1.12, 0.86, -32 + i * 0.22, 0.2, 0.03, 0.08);
    this.stool(x0 + 1.95, -31, -Math.PI / 2, '#221d1c');
    // Tables, inside and out
    for (const [x, z] of [[-45.4, -30.2], [-40.4, -30.6], [-37.4, -28.8], [-43.4, -24], [-38.4, -23.6], [-33, -26]] as const) {
      s.tube('#39433f', x, 0, z, 0.06, 0.72, 1, 6).tube('#39433f', x, 0, z, 0.32, 0.06, 0.6, 12).tube('#f1e6d0', x, 0.72, z, 0.62, 0.07, 1, 20).tube('#ffffff', x + 0.2, 0.79, z - 0.1, 0.1, 0.1, 1.2, 10); this.solids.round(x, z, 0.55);
      for (const a of [0.6, 2.7, 4.8]) this.stool(x + Math.sin(a) * 1.08, z + Math.cos(a) * 1.08, a + Math.PI, '#c4553d');
      win.tube('#ffcf7a', x - 0.18, 0.79, z + 0.12, 0.06, 0.14, 1, 8); this.pools.push({ x, z, y: 0.82, r: 0.9, c: '#ffb454', k: 'room' });
    }
    for (const x of [-44.5, -41, -37.5]) { s.tube('#24312e', x, 2.95, -30.5, 0.36, 0.26, 0.35, 14); win.ball('#ffe0a0', x, 2.93, -30.5, 0.15); s.tube('#24312e', x, 3.2, -30.5, 0.015, 3, 1, 4); }
    // Festoon over the terrace
    const posts = [[-49, -21], [-41, -20.6], [-33, -21]];
    for (const [x, z] of posts) { s.tube('#39433f', x, 0, z, 0.07, 3.6, 1, 6); this.solids.round(x, z, 0.12); }
    const string = (ax: number, az: number, bx: number, bz: number) => { for (let i = 1; i < 12; i++) { const t = i / 12, y = 3.5 - Math.sin(t * Math.PI) * 0.75; win.ball(['#ffd27a', '#ffb65c', '#ffe7ae'][i % 3], ax + (bx - ax) * t, y, az + (bz - az) * t, 0.1); } };
    string(-49, -21, -41, -20.6); string(-41, -20.6, -33, -21); string(-49, z1, -41, -20.6); string(-35.5, -30, -33, -21);
    this.sign('café', -38, 4.35, z0 + 0.05, 1.7, '#ffc46b', { stroke: true, font: 'italic 600 92px Georgia, serif' });
    this.pools.push({ x: -42, z: -31, y: 0.09, r: 10.5, c: '#ffab4d', k: 'room' }, { x: -41, z: -23.5, y: 0.05, r: 9, c: '#ff9a3d', k: 'room' });
    const fall = ['#d9793a', '#e39b45', '#c25a34'];
    for (const [x, z] of [[-57, -24], [-55.5, -30], [-29.6, -31], [-30, -40]]) this.tree(x, z, fall, 1.1);
    for (let i = 0; i < 60; i++) g.flat(fall[i % 3], -58 + this.rand() * 30, 0.03 + this.rand() * 0.01, -43 + this.rand() * 23, 0.2, 0.13, this.rand() * 3);
    this.board('cafe', -34.2, -22.6);
    this.flats(-55, -41.5, 9, 6, 11.5, '#b5674a', { shop: '#2f5d55' }); this.flats(-44.5, -41.8, 11, 5.6, 8, '#d9a066', { shop: '#b5452f' }); this.flats(-34.5, -42, 8, 5.2, 13.5, '#8f5a4e', { shop: '#d9a441' });
  }

  // ── 90.6 Rain Station ───────────────────────────────────────────────────
  private rain() {
    const { s, g, win } = this;
    g.flat('#5f6a68', 0, 0.02, -41, 41.4, 7);
    for (let x = -60; x < 60; x += 0.9) if (Math.abs(x) < 20.6) g.box('#6a5442', x, 0, -41, 0.4, 0.07, 2.9);
    for (const z of [-42, -40]) s.box('#9aa6a5', 0, 0.07, z, 41.6, 0.12, 0.12);
    this.solids.rect(0, -41.2, 42, 6.2);
    // Platform
    g.box('#a7b4b0', 0, 0, -34.2, 36, 0.05, 7.4); this.tiles(-18, 18, -37.9, -30.6, 1.2, ['#a9b8b4', '#9caeaa', '#b1bfba', '#a3b3af'], 0.06, 0.04);
    g.flat('#f2c53d', 0, 0.07, -37.3, 36, 0.4);
    for (let x = -17.6; x < 18; x += 0.6) g.flat('#d9a82a', x, 0.075, -37.3, 0.12, 0.3);
    // Glass canopy: low enough to feel like shelter, clear enough to see through
    const glass = new THREE.MeshLambertMaterial({ color: '#bfe6ee', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    for (const x of [-9, 0, 9]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.08, 4), glass); roof.position.set(x, 3.7, -34.3); this.root.add(roof);
      s.box('#2c5560', x, 3.62, -32.3, 8.6, 0.14, 0.14).box('#2c5560', x, 3.62, -36.3, 8.6, 0.14, 0.14);
      for (const e of [-3.6, 3.6]) { s.box('#2c5560', x + e, 0, -36.2, 0.16, 3.7, 0.16).box('#2c5560', x + e, 3.62, -34.3, 0.12, 0.12, 4); this.solids.round(x + e, -36.2, 0.15); }
      win.box('#d8f6ff', x, 3.5, -35.2, 5, 0.06, 0.16); this.pools.push({ x, z: -34.4, y: 0.09, r: 6.4, c: '#8fdcf5', k: 'room' });
    }
    for (const x of [-9, 0, 9]) this.bench(x, -35.5, 0, '#3f7f8c');
    // Clock, departures, vending
    s.tube('#2c5560', -4.5, 0, -32, 0.09, 3.3, 1, 8); s.tube('#2c5560', -4.5, 3.2, -31.85, 0.62, 0.22, 1, 24, { rx: Math.PI / 2, ao: 0 }); this.solids.round(-4.5, -32, 0.15);
    const face = this.live(new THREE.Group()); face.position.set(-4.5, 3.31, -31.7);
    face.add(new THREE.Mesh(new THREE.CircleGeometry(0.52, 28), new THREE.MeshBasicMaterial({ color: '#f5f3e4' })));
    const hand = (l: number, w: number, z: number) => { const h = new THREE.Mesh(new THREE.PlaneGeometry(w, l).translate(0, l / 2 - 0.05, 0), new THREE.MeshBasicMaterial({ color: '#17302f' })); h.position.z = z; face.add(h); h.userData.live = true; return h; };
    const hh = hand(0.32, 0.07, 0.02), mh = hand(0.46, 0.045, 0.03);
    this.spin.push((m) => { hh.rotation.z = -(m.hour / 12) * Math.PI * 2; mh.rotation.z = -(m.hour % 1) * Math.PI * 2; });
    s.box('#18302f', 5, 2.4, -32.4, 3.4, 1.0, 0.16).box('#2c5560', 5, 0, -32.45, 0.12, 2.4, 0.12); this.solids.round(5, -32.4, 0.15);
    this.sign('NOWHERE  03:14', 5, 3.12, -32.28, 0.42, '#ffbe4a'); this.sign('ELSEWHERE  LATE', 5, 2.7, -32.28, 0.42, '#ffbe4a');
    for (const [x, c, l] of [[14.2, '#d24a3a', '#ffd9cf'], [15.7, '#2f7fa8', '#d6f2ff']] as const) { s.round(c, x, 0, -36.2, 1.3, 2.3, 0.9, 0.08); win.pane(l, x - 0.12, 1.4, -35.73, 0.85, 1.35); for (let i = 0; i < 9; i++) s.tube(['#f2b134', '#3f8f6b', '#e88fae'][i % 3], x - 0.4 + (i % 3) * 0.28, 0.85 + ((i / 3) | 0) * 0.42, -35.72, 0.07, 0.24, 1, 8); this.solids.rect(x, -36.2, 1.3, 0.9); }
    this.pools.push({ x: 15, z: -34.6, y: 0.09, r: 3.4, c: '#bfeaff', k: 'room' });
    // Forecourt: puddles, reeds, umbrellas left behind
    for (let i = 0; i < 15; i++) { const x = -18 + this.rand() * 36, z = -29.4 + this.rand() * 8.6, r = 0.6 + this.rand() * 1.3; g.disc('#6f949b', x, 0.025, z, r); g.disc('#94bcc4', x - r * 0.15, 0.03, z - r * 0.12, r * 0.6); }
    ([['#e8553a', -7.6, -30.2, 0.4], ['#f2b134', 10.8, -28, 2], ['#7a5aa6', 2.4, -25, 4]] as const).forEach(([c, x, z, a]) => { s.at(x, 0.42, z, a).tube(c, 0, 0, 0, 0.75, 0.42, 0.05, 8, { rx: 1.9 }).box('#39433f', 0, -0.05, 0.5, 0.04, 0.04, 1.1, { rx: 0.35 }).at(); });
    for (const x of [-16, 16]) this.lamp(x, -27, '#bfeaff');
    for (const [x, z] of [[-18.5, -22], [-13, -21.5], [13, -21.6], [18.4, -22.4]]) this.tree(x, z, ['#5f8f86', '#4b7b75', '#74a398'], 1.05);
    this.bench(-6.5, -23, 0, '#3f7f8c'); this.bench(6.5, -23, 0, '#3f7f8c');
    this.board('rain', 9.8, -29.6);
    this.sign('RAIN STATION', 0, 4.35, -36.2, 0.95, '#9fe4ff');
  }

  // ── 98.5 Neon Arcade ────────────────────────────────────────────────────
  private arcade() {
    const { s, g, neon } = this, x0 = 35.5, x1 = 51, z0 = -37.5, z1 = -26.5;
    this.tiles(27.4, 59.6, -45, -19.6, 2.4, ['#54445f', '#5d4c69', '#4f4059'], 0.02, 0.08);
    g.box('#2b2036', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0);
    this.tiles(x0, x1, z0, z1, 0.5, ['#33253f', '#3c2c4b', '#2f2239'], 0.07, 0.02);
    for (let i = 0; i < 70; i++) g.flat(['#ff6fb8', '#6fe3cf', '#f6d35b'][i % 3], x0 + 0.4 + this.rand() * 14.6, 0.08, z0 + 0.4 + this.rand() * 10.2, 0.32, 0.07, this.rand() * 3);
    this.room(x0, x1, z0, z1, 3.8, '#3b2a4a', '#ff6fb8');
    for (const [y, c] of [[3.3, '#ff6fb8'], [3.0, '#6fe3cf']] as const) { neon.box(c, (x0 + x1) / 2, y, z0 + 0.05, x1 - x0, 0.07, 0.07); neon.box(c, x0 + 0.05, y, (z0 + z1) / 2, 0.07, 0.07, z1 - z0); }
    const cab = (x: number, z: number, r: number, c: string, scr: string) => {
      s.at(x, 0.06, z, r).box(c, 0, 0, -0.1, 0.95, 1.0, 0.8).box(c, 0, 1.0, -0.3, 0.95, 0.95, 0.42).box('#1a1420', 0, 1.0, 0.12, 0.95, 0.1, 0.5, { rx: 0.2 }).box(c, 0, 1.95, -0.2, 0.95, 0.26, 0.62).box('#ff5a4d', -0.2, 1.1, 0.14, 0.07, 0.15, 0.07).at();
      neon.at(x, 0.06, z, r).pane(scr, 0, 1.46, -0.08, 0.72, 0.62).pane('#fff3c4', 0, 2.08, 0.12, 0.8, 0.16).box('#ffffff', -0.1, 1.5, -0.075, 0.1, 0.1, 0.01).box('#1a1420', 0.18, 1.3, -0.075, 0.24, 0.05, 0.01).at();
      this.solids.round(x, z, 0.55);
    };
    const cols = ['#e8553a', '#2f7fa8', '#f2b134', '#7a5aa6', '#3f8f6b'], scr = ['#59e0ff', '#ff7ac2', '#a6ff8a', '#ffe06b', '#b79bff'];
    for (let i = 0; i < 9; i++) if (i !== 4) cab(x0 + 1.4 + i * 1.6, z0 + 0.75, 0, cols[i % 5], scr[(i * 2) % 5]);
    for (let i = 0; i < 5; i++) cab(x0 + 0.75, z0 + 2.9 + i * 1.6, Math.PI / 2, cols[(i + 2) % 5], scr[(i + 1) % 5]);
    // Claw machine
    s.round('#ff6fb8', 49.6, 0.06, -31.5, 1.7, 0.95, 1.7, 0.1).box('#ff6fb8', 49.6, 2.4, -31.5, 1.7, 0.35, 1.7); for (const [a, b] of [[-0.78, -0.78], [0.78, -0.78], [-0.78, 0.78], [0.78, 0.78]]) s.box('#f7f1e4', 49.6 + a, 1, -31.5 + b, 0.08, 1.4, 0.08);
    for (let i = 0; i < 14; i++) s.lump(['#f2b134', '#6fe3cf', '#e8553a', '#f7f1e4'][i % 4], 49 + this.rand() * 1.2, 1.15 + this.rand() * 0.2, -32.1 + this.rand() * 1.2, 0.2, 1, i);
    s.tube('#c9cfca', 49.6, 1.8, -31.5, 0.03, 0.6, 1, 5).tube('#c9cfca', 49.6, 1.65, -31.5, 0.2, 0.18, 0.3, 6); this.solids.rect(49.6, -31.5, 1.8, 1.8); this.pools.push({ x: 49.6, z: -31.5, y: 1.1, r: 1.6, c: '#ffd0ea', k: 'room' });
    // Dance floor
    const N = 6, sz = 0.95, f = new THREE.InstancedMesh(new THREE.BoxGeometry(sz - 0.06, 0.08, sz - 0.06), new THREE.MeshBasicMaterial(), N * N), m4 = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < N * N; i++) { f.setMatrixAt(i, m4.setPosition(43.4 + ((i % N) - 2.5) * sz, 0.1, -30.6 + (((i / N) | 0) - 2.5) * sz)); f.setColorAt(i, col.set('#333')); }
    this.root.add(f);
    const pal = ['#ff6fb8', '#6fe3cf', '#f6d35b', '#8f7bff'].map((c) => new THREE.Color(c));
    let step = -1;
    this.spin.push((m) => {
      const k = Math.floor(m.t * 1.75); if (k !== step) step = k;
      for (let i = 0; i < N * N; i++) { const v = (Math.sin(i * 12.9 + k * 4.1) * 43758.5) % 1, on = 0.28 + 0.75 * Math.max(0, Math.abs(v)) * (0.6 + 0.8 * m.beat); f.setColorAt(i, col.copy(pal[(((i % N) + ((i / N) | 0) + k) % 4 + 4) % 4]).multiplyScalar(on)); }
      f.instanceColor!.needsUpdate = true;
    });
    this.pools.push({ x: 43.4, z: -30.6, y: 0.16, r: 8.4, c: '#ff5fae', k: 'room' }, { x: 38, z: -34, y: 0.1, r: 5, c: '#59e0ff', k: 'room' }, { x: 44, z: -24, y: 0.05, r: 7, c: '#c05cff', k: 'room' });
    this.sign('ARCADE', 43.3, 5.1, z0 + 0.1, 2.0, '#ff7cc0', { stroke: true, font: '700 84px Michroma, sans-serif' });
    this.bench(39.5, -24.2, 0, '#6fe3cf'); this.bench(47.5, -24.2, 0, '#6fe3cf');
    for (const [x, z] of [[31.5, -23], [55, -23]]) this.lamp(x, z, '#ff9fd0');
    this.board('neon', 52.6, -26);
    this.flats(32, -41.6, 7, 5.8, 12, '#5a4b78', { trim: '#cbb9dd', lit: 0.6, shop: '#ff6fb8' }); this.flats(43.4, -42, 13, 5, 7.5, '#7a4d7e', { trim: '#e7c6dd', lit: 0.6, shop: '#6fe3cf' }); this.flats(55.2, -41.4, 8.4, 6, 15, '#46507f', { trim: '#c0c9e6', lit: 0.65, shop: '#f6d35b' });
    s.round('#1a1420', 56, 0, -29, 1.5, 0.5, 2.6, 0.1).tube('#ff6fb8', 56, 0.5, -29, 0.4, 0.5, 0.8, 12); this.solids.rect(56, -29, 1.5, 2.6);
  }

  // ── 95.8 Lo-Fi Laundry ──────────────────────────────────────────────────
  private laundry() {
    const { s, g, win } = this, x0 = -50, x1 = -36.5, z0 = -5, z1 = 4.5;
    g.box('#d7e5d8', (x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0); this.tiles(x0, x1, z0, z1, 0.75, ['#e8efe2', '#9ccbb6'], 0.07, 0.03);
    this.room(x0, x1, z0, z1, 3.3, '#e8dfc6', '#5fa07d');
    s.box('#5fa07d', (x0 + x1) / 2, 0, z0 + 0.03, x1 - x0, 1.2, 0.06).box('#5fa07d', x0 + 0.03, 0, (z0 + z1) / 2, 0.06, 1.2, z1 - z0);
    const drums: THREE.Object3D[] = [];
    const drum = (x: number, y: number, z: number, r: number, seed: number) => {
      const o = this.live(new THREE.Group()); o.position.set(x, y, z); o.rotation.y = r;
      const b = new Batch(); ['#e8553a', '#f2b134', '#2f7fa8', '#f7f1e4', '#e88fae'].forEach((c, i) => b.ball(c, Math.cos(i * 1.26 + seed) * 0.15, Math.sin(i * 1.26 + seed) * 0.15, 0.01, 0.11, 0.09, 0.05));
      const cl = b.mesh(this.solidMat); cl.userData.live = true; o.add(cl); drums.push(cl);
    };
    for (let i = 0; i < 7; i++) {
      const x = x0 + 1.5 + i * 1.45, z = z0 + 0.65;
      s.round('#f4f1e8', x, 0.06, z, 1.3, 1.35, 1.1, 0.07).box('#cfd6cf', x, 1.12, z + 0.53, 1.2, 0.2, 0.06).tube('#e8553a', x + 0.4, 1.22, z + 0.58, 0.05, 0.05, 1, 10, { rx: Math.PI / 2 });
      s.ring('#aab4ad', x, 0.66, z + 0.57, 0.38, 0.06).tube('#2b4a52', x, 0.66, z + 0.53, 0.36, 0.05, 1, 24, { rx: Math.PI / 2, ao: 0 });
      if (i !== 3) { drum(x, 0.66, z + 0.6, 0, i); win.box('#8dffb0', x - 0.4, 1.19, z + 0.565, 0.16, 0.06, 0.02); }
    }
    this.solids.rect(x0 + 5.85, z0 + 0.65, 10.4, 1.1);
    for (let i = 0; i < 4; i++) for (const y of [0.06, 1.4]) { const z = z0 + 2.6 + i * 1.45, x = x0 + 0.6; s.round('#dfe6dc', x, y, z, 1.0, 1.3, 1.3, 0.07); s.ring('#8f9a93', x + 0.51, y + 0.62, z, 0.42, 0.06, { ry: Math.PI / 2 }).tube('#33474a', x + 0.48, y + 0.62, z, 0.4, 0.05, 1, 24, { rz: Math.PI / 2, ao: 0 }); }
    this.solids.rect(x0 + 0.6, z0 + 4.8, 1.05, 5.8);
    s.box('#f4f1e8', -41, 0.8, 0.8, 3.6, 0.1, 1.2).box('#7e8a83', -42.6, 0.06, 0.8, 0.1, 0.75, 1.0).box('#7e8a83', -39.4, 0.06, 0.8, 0.1, 0.75, 1.0); this.solids.rect(-41, 0.8, 3.6, 1.2);
    for (let i = 0; i < 5; i++) s.round(['#e8553a', '#f2b134', '#2f7fa8', '#e88fae', '#3f8f6b'][i], -42.1 + (i % 3) * 0.75, 0.9 + ((i / 3) | 0) * 0.13, 0.8, 0.6, 0.12, 0.5, 0.05);
    for (const z of [-1.7, 3.2]) { for (let i = 0; i < 4; i++) { const x = -44 + i * 0.95; s.round('#f2b134', x, 0.4, z, 0.7, 0.12, 0.66, 0.05).round('#f2b134', x, 0.5, z - 0.3, 0.7, 0.55, 0.1, 0.05); this.sit(x, z + 0.02, 0, 0.5); } s.box('#7e8a83', -42.6, 0.3, z, 3.7, 0.08, 0.1).box('#7e8a83', -44.2, 0.06, z, 0.08, 0.3, 0.4).box('#7e8a83', -41, 0.06, z, 0.08, 0.3, 0.4); this.solids.rect(-42.6, z - 0.2, 3.7, 0.3); }
    s.round('#4f8fbf', -38, 0.06, 2.6, 0.9, 0.5, 0.65, 0.08).lump('#f7f1e4', -38, 0.62, 2.6, 0.34, 0.6).lump('#e88fae', -37.8, 0.68, 2.7, 0.24, 0.6); this.solids.round(-38, 2.6, 0.45);
    for (const x of [-46.5, -40.5]) win.box('#f3fff0', x, 3.05, z0 + 1.6, 4, 0.08, 0.16);
    this.sign('LAUNDRY', -43, 4.15, z0 + 0.05, 1.3, '#a9f08c', { stroke: true }); this.sign('24h', x0 + 0.05, 2.75, 1.6, 0.9, '#ff8fb5', { face: 'e', stroke: true });
    this.pools.push({ x: -43, z: 0, y: 0.09, r: 10, c: '#c9ffc0', k: 'room' });
    this.spin.push((m) => { const v = (this.levels.lofi ?? 0) * m.beat; drums.forEach((d, i) => { d.rotation.z -= m.dt * (1.6 + (i % 3) * 0.7 + v * 5); }); });
    // Courtyard
    for (const z of [6.4, 8.2]) { for (const x of [-54, -44]) { s.tube('#6e776f', x, 0, z, 0.06, 2.5, 1, 6); this.solids.round(x, z, 0.1); } for (let i = 0; i < 8; i++) s.box(['#f7f1e4', '#e8553a', '#2f7fa8', '#f2b134', '#e88fae', '#9ccbb6'][(i + (z | 0)) % 6], -53 + i * 1.14, 1.4 + (i % 2) * 0.1, z, 0.75, 0.95 - (i % 2) * 0.1, 0.05); s.box('#dfe6dc', -49, 2.38, z, 10, 0.02, 0.02); }
    for (let i = 0; i < 70; i++) { const x = -59 + this.rand() * 31, z = -12.4 + this.rand() * 23; if (x > x0 - 0.6 && x < x1 + 0.3 && z > z0 - 0.6 && z < z1 + 0.3) continue; s.box('#6c9a62', x, 0, z, 0.06, 0.26, 0.06, { rz: 0.3 }).box('#7fae6c', x + 0.09, 0, z, 0.06, 0.2, 0.06, { rz: -0.3 }); if (i % 6 === 0) s.ball('#ffe9a8', x + 0.02, 0.3, z, 0.07); }
    for (let i = 0; i < 7; i++) g.flat('#d9d3bd', -35.4 + i * 1.25, 0.03, 6.5 + Math.sin(i) * 0.3, 0.95, 0.8, i);
    for (const [x, z] of [[-30, -10], [-31, 1], [-58, 8.4], [-37.5, 8.8]]) this.tree(x, z, ['#7fae5c', '#94c06a', '#699a52'], 1.1);
    this.lamp(-33, 5); this.bench(-33.4, -4, Math.PI / 2, '#5fa07d'); this.bench(-41, 7.8, 0, '#5fa07d');
    this.board('lofi', -35, 1.8);
    this.flats(-55.6, -8.6, 8, 6.6, 14, '#c98f5e', { shop: '#5fa07d' }); this.flats(-44, -9.6, 13, 5, 9.6, '#a86b55', { shop: '#f2b134' }); this.flats(-56.4, 0.6, 6, 9, 7.2, '#d8b98a', { tank: false });
  }

  // ── 101.4 Desert Radio ──────────────────────────────────────────────────
  private desert() {
    const { s, g, win } = this;
    for (let i = 0; i < 16; i++) s.ball(i % 2 ? '#e2bb80' : '#d3a86c', 29 + this.rand() * 30, -0.25, -12 + this.rand() * 22, 2.2 + this.rand() * 2.6, 0.45, 1.5 + this.rand() * 1.6, { ry: this.rand() * 3, ao: 0 });
    for (let i = 0; i < 34; i++) g.flat('#caa066', 28 + this.rand() * 31, 0.022, -12 + this.rand() * 22, 1.6 + this.rand() * 2, 0.08, 0.3 + this.rand() * 0.2);
    // The dish
    const dx = 47.5, dz = -6.8;
    s.tube('#b9b2a4', dx, 0, dz, 2.1, 0.5, 0.92, 10).tube('#e9e4d8', dx, 0.5, dz, 1.1, 2.4, 0.7, 12); this.solids.round(dx, dz, 2.05);
    const head = this.live(new THREE.Group()); head.position.set(dx, 3.1, dz);
    const d = new Batch(), bowl = new THREE.SphereGeometry(4.6, 32, 10, 0, Math.PI * 2, 0, 0.82).toNonIndexed(); bowl.deleteAttribute('uv');
    d.box('#8f8a7e', 0, -0.3, 0, 2.6, 0.7, 0.7).box('#8f8a7e', -1.1, 0, 0, 0.25, 1.7, 0.5).box('#8f8a7e', 1.1, 0, 0, 0.25, 1.7, 0.5); head.add(d.mesh(this.solidMat, true, true));
    const tilt = new THREE.Group(); tilt.position.y = 1.4; const t = new Batch();
    t.add(bowl, '#f3eee2', 0, 0, 0, 1, 1, 1, { rx: Math.PI, ao: 0.1 }); t.tube('#d8452e', 0, -4.72, 0, 0.7, 0.5, 1, 12);
    const bowlMat = this.solidMat.clone(); bowlMat.side = THREE.DoubleSide; const dish = t.mesh(bowlMat, true, true); dish.position.y = 4.9;
    const strut = new Batch(); for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.283; strut.tube('#8f8a7e', Math.cos(a) * 1.15, 1.1, Math.sin(a) * 1.15, 0.05, 3.3, 1, 5, { rz: Math.cos(a) * 0.72, rx: -Math.sin(a) * 0.72, ao: 0 }); } strut.ball('#d8452e', 0, 3.8, 0, 0.32);
    tilt.add(dish, strut.mesh(this.solidMat, true)); tilt.rotation.x = 0.75; head.add(tilt); head.traverse((o) => { o.userData.live = true; });
    this.spin.push((m) => { head.rotation.y = 0.55 + Math.sin(m.now / 90_000) * 0.7; });
    // Caravan
    s.at(35, 0, -6.6, 0).round('#d6dcd8', 0, 0.45, 0, 5.4, 2.1, 2.4, 0.7).box('#e8553a', 0, 1.0, 1.19, 4.9, 0.22, 0.06).box('#6f7b77', 1.3, 0.55, 1.2, 0.85, 1.65, 0.05).box('#39433f', 0, 0.35, 0, 4.4, 0.15, 1.8); for (const x of [-1.2, -0.3]) s.tube('#1d2221', x, 0.36, 1.05, 0.36, 0.2, 1, 14, { rx: Math.PI / 2 }); s.at();
    win.pane('#ffd48a', 33.9, 1.85, -5.36, 1.2, 0.6).pane('#ffd48a', 36.3, 1.95, -5.36, 0.5, 0.5); this.solids.rect(35, -6.6, 5.4, 2.5);
    s.box('#f6d35b', 34, 2.35, -4.5, 3.2, 0.05, 1.8, { rx: 0.12 }); for (const x of [32.5, 35.5]) { s.tube('#39433f', x, 0, -3.65, 0.04, 2.25, 1, 5); }
    s.box('#c4553d', 33.6, 0, -4, 0.7, 0.5, 0.7); this.sit(33.6, -4, 0, 0.5);
    // Fire
    const fx = 42, fz = 2.6; for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; s.lump(i % 2 ? '#8f8578' : '#a39787', fx + Math.cos(a) * 0.85, 0.1, fz + Math.sin(a) * 0.85, 0.24, 0.8, i); } s.tube('#5a3d2b', fx, 0.05, fz, 0.1, 1.1, 1, 6, { rz: 1.3 }).tube('#5a3d2b', fx, 0.05, fz, 0.1, 1.1, 1, 6, { rx: 1.3 }); this.solids.round(fx, fz, 0.8);
    const flames = ['#ff8a2a', '#ffc23d', '#fff0b0'].map((c, i) => { const m = this.live(new THREE.Mesh(new THREE.ConeGeometry(0.42 - i * 0.12, 1.15 - i * 0.28, 7), new THREE.MeshBasicMaterial({ color: c }))); m.position.set(fx, 0.55 - i * 0.08, fz); return m; });
    const fireLight = this.live(new THREE.PointLight('#ff9340', 0, 13, 1.6)); fireLight.position.set(fx, 1.3, fz);
    this.spin.push((m) => { const f = 0.85 + 0.15 * Math.sin(m.t * 13) + 0.12 * Math.sin(m.t * 21.3); flames.forEach((o, i) => { o.scale.set(f, 0.8 + 0.3 * Math.sin(m.t * (9 + i * 3) + i), f); o.rotation.y = m.t * (2 + i); }); fireLight.intensity = m.night * 42 * f; });
    for (let i = 0; i < 5; i++) { const a = 0.35 + (i / 5) * 6.283, x = fx + Math.sin(a) * 2.7, z = fz + Math.cos(a) * 2.7; s.at(x, 0, z, a).tube('#8a6244', 0, -0.05, 0, 0.27, 1.6, 1, 9, { rz: Math.PI / 2, ao: 0.1 }).at(); this.solids.round(x, z, 0.35); this.sit(x, z, a + Math.PI, 0.5); }
    this.pools.push({ x: fx, z: fz, y: 0.05, r: 7.5, c: '#ff8a3a', k: 'lamp' }, { x: 34.5, z: -4, y: 0.05, r: 4.5, c: '#ffcf87', k: 'lamp' });
    // Old pumps and cacti
    for (const [x, c] of [[53.4, '#d8452e'], [55, '#2e7f78']] as const) { s.round(c, x, 0.15, 5.4, 0.8, 1.7, 0.6, 0.12).box('#e9e4d8', x, 1.25, 5.72, 0.55, 0.4, 0.03).tube('#e9e4d8', x, 1.85, 5.55, 0.32, 0.18, 1, 18, { rx: Math.PI / 2 }); this.solids.rect(x, 5.4, 0.8, 0.6); } s.box('#b9b2a4', 54.2, 0, 5.4, 3.4, 0.15, 1.5);
    this.sign('GAS?', 54.2, 3.1, 5.4, 0.9, '#ffde7a', { stroke: true }); s.tube('#39433f', 52.7, 0, 5.2, 0.05, 3.5, 1, 5).tube('#39433f', 55.8, 0, 5.2, 0.05, 3.5, 1, 5);
    const cactus = (x: number, z: number, k: number) => { s.at(x, 0, z, this.rand() * 3).tube('#4f8a5b', 0, 0, 0, 0.3 * k, 2.2 * k, 0.9, 10).ball('#4f8a5b', 0, 2.2 * k, 0, 0.27 * k); for (const [e, y] of [[-1, 0.8], [1, 1.15]]) s.tube('#5b9a66', e * 0.42 * k, y * k, 0, 0.17 * k, 0.5 * k, 1, 8, { rz: Math.PI / 2 }).tube('#5b9a66', e * 0.66 * k, (y + 0.2) * k, 0, 0.17 * k, 0.75 * k, 1, 8).ball('#5b9a66', e * 0.66 * k, (y + 0.95) * k, 0, 0.17 * k); s.ball('#ff8fb5', 0.1, 2.45 * k, 0.05, 0.12).at(); this.solids.round(x, z, 0.35 * k); };
    for (const [x, z, k] of [[30, 1.5, 1.1], [31.5, 8, 0.8], [57.5, -2, 1.3], [50.5, 8.6, 0.9], [38.5, -10.8, 1], [57, -10.5, 0.9], [29.6, -10.6, 0.7]]) cactus(x, z, k);
    for (const [x, z, r] of [[52.5, 0.5, 0.9], [54, 1.4, 0.5], [36.5, 8.6, 0.8], [41.5, -9, 0.7], [59, 8.4, 1.1]]) { s.lump('#b98a5f', x, r * 0.4, z, r, 0.75, x); this.solids.round(x, z, r * 0.85); }
    this.board('desert', 37.4, 1.4);
  }

  // ── 88.3 the docks ──────────────────────────────────────────────────────
  private docks() {
    const { s, g, neon, win } = this;
    const box = (x: number, z: number, w: number, d: number, c: string, y = 0) => { s.box(c, x, y, z, w, 2.4, d); const long = w > d, n = Math.floor((long ? w : d) / 0.4); for (let i = 1; i < n; i++) long ? s.box(c, x - w / 2 + i * 0.4, y + 0.1, z + d / 2, 0.12, 2.2, 0.1, { ao: 0.4 }) : s.box(c, x + w / 2, y + 0.1, z - d / 2 + i * 0.4, 0.1, 2.2, 0.12, { ao: 0.4 }); if (!y) this.solids.rect(x, z, w, d); };
    box(-55, 21, 7, 2.6, '#b5452f'); box(-54, 21, 7, 2.6, '#2e7f78', 2.4); box(-46.5, 20.4, 6, 2.6, '#3f6f9a'); box(-57.6, 26.4, 2.6, 6.4, '#d59a35'); box(-31.5, 21, 6.4, 2.6, '#6f7b77'); box(-30.6, 21, 6.4, 2.6, '#b5452f', 2.4); box(-29.6, 33, 2.6, 7, '#2e7f78');
    for (const [x, z] of [[-40, 21], [-39, 22.2], [-36.5, 38], [-35.4, 38.8], [-43.6, 42], [-34, 29]]) { s.box('#a5784d', x, 0, z, 1.05, 1.0, 1.05, { ry: x }).box('#7e5a39', x, 0.42, z, 1.1, 0.14, 1.1, { ry: x }); this.solids.round(x, z, 0.65); }
    for (const [x, z, c] of [[-41.5, 30, '#d8452e'], [-40.7, 30.7, '#3f6f9a'], [-33, 42, '#d59a35'], [-32.2, 41.2, '#6f7b77']] as const) { s.tube(c, x, 0, z, 0.4, 1.15, 1, 16).ring('#39433f', x, 0.4, z, 0.4, 0.03, { rx: Math.PI / 2 }).ring('#39433f', x, 0.8, z, 0.4, 0.03, { rx: Math.PI / 2 }); this.solids.round(x, z, 0.42); }
    for (let i = 0; i < 40; i++) { const x = -45 + this.rand() * 17, z = 18 + this.rand() * 26; g.flat(i % 3 ? '#7a766f' : '#908c84', x, 0.02, z, 1 + this.rand() * 2, 0.8 + this.rand(), this.rand() * 3); }
    // Pier
    const [px0, px1, pz0, pz1] = PIER;
    for (let x = px0 + 0.25; x < px1 + 0.2; x += 0.5) s.box((((x * 2) | 0) % 2) ? '#94714f' : '#a17c58', x, -0.12, (pz0 + pz1) / 2, 0.44, 0.13, pz1 - pz0);
    for (let x = px0 + 0.4; x < px1; x += 3) for (const z of [pz0 + 0.1, pz1 - 0.1]) s.tube('#6b4f38', x, -2, z, 0.16, 2.75, 1, 8);
    this.solids.rect((-60 + px1) / 2 , (31 + pz0) / 2 - 0.2, px1 + 60, pz0 - 31); this.solids.rect((-60 + px1) / 2, (pz1 + 45) / 2 + 0.2, px1 + 60, 45 - pz1); this.solids.rect(-58.2, 35, 3.4, 5);
    // The boat, and the reason you came
    const boat = this.live(new THREE.Group()); boat.position.set(-52, -0.55, 40); const b = new Batch(), lit = new Batch();
    b.round('#2b3f4c', 0, -0.6, 0, 7.2, 1.7, 2.8, 0.55).round('#d8452e', 0, 0.75, 0, 7.5, 0.3, 3.0, 0.14).box('#a5784d', 0, 1.0, 0, 6.8, 0.08, 2.5).round('#e9e4d8', -1.2, 1.05, -0.1, 2.6, 1.9, 1.9, 0.14).box('#d8452e', -1.2, 2.95, -0.1, 2.9, 0.14, 2.2);
    b.tube('#c9cfca', 1.4, 1.0, 0, 0.07, 6.6, 0.6, 7); for (let i = 0; i < 5; i++) b.box('#c9cfca', 1.4, 3.6 + i * 0.75, 0, 1.6 - i * 0.24, 0.05, 0.05); b.box('#17191c', 2.05, 5.9, 0, 1.2, 0.78, 0.03).box('#f7f1e4', 2.05, 6.18, 0.03, 0.36, 0.3, 0.02).box('#17191c', 1.97, 6.3, 0.045, 0.08, 0.08, 0.02).box('#17191c', 2.13, 6.3, 0.045, 0.08, 0.08, 0.02).box('#f7f1e4', 2.05, 6.02, 0.03, 0.62, 0.06, 0.02, { rz: 0.5 }).box('#f7f1e4', 2.05, 6.02, 0.03, 0.62, 0.06, 0.02, { rz: -0.5 });
    b.round('#39433f', 2.9, 1.05, 0.2, 0.9, 0.8, 0.7, 0.08).tube('#1d2221', 2.9, 1.45, 0.56, 0.24, 0.05, 1, 16, { rx: Math.PI / 2 }); for (const z of [-1.2, 1.2]) b.ring('#f7f1e4', -3.2, 1.2, z, 0.35, 0.1);
    lit.pane('#ff8a6a', -1.2, 2.2, 0.87, 1.7, 0.7).pane('#ff8a6a', 0.13, 2.2, -0.1, 1.1, 0.7, 'e').box('#ff3b25', 1.4, 7.6, 0, 0.16, 0.16, 0.16); boat.add(b.mesh(this.solidMat, true, true), lit.mesh(this.neonMat)); boat.traverse((o) => { o.userData.live = true; });
    this.spin.push((m) => { boat.position.y = -0.55 + Math.sin(m.t * 0.9) * 0.09; boat.rotation.z = Math.sin(m.t * 0.7) * 0.022; boat.rotation.x = Math.sin(m.t * 0.55 + 1) * 0.03; });
    this.pools.push({ x: -52, z: 37, y: 0.05, r: 5.5, c: '#ff5a3a', k: 'room' });
    neon.box('#ff5a4d', px1 - 0.2, 0.75, pz0 + 0.15, 0.22, 0.22, 0.22);
    s.round('#39433f', -49.2, 0.02, 34, 1.0, 0.55, 0.7, 0.08).round('#b07a4b', -54.6, 0.02, 34.1, 0.8, 0.48, 0.8, 0.08); this.sit(-49.2, 34.05, 0, 0.55); this.sit(-54.6, 34.1, 0, 0.5);
    this.lamp(-44.8, 32.4, '#ffb199', 3.6); this.lamp(-37, 27); this.board('pirate', -47.2, 34);
    win.box('#ffd48a', -31, 2.2, 22.4, 0.5, 0.18, 0.1); this.car(-36, 33.5, 0.0, '#6f7b77');
  }

  // ── 104.2 Vaporwave Mall ────────────────────────────────────────────────
  private mall() {
    const { s, g, win, neon } = this, x0 = -13, x1 = 13, z0 = 23, z1 = 40;
    this.tiles(-20.6, 20.6, 17.4, 44.6, 1.7, ['#e3b0aa', '#dba39f', '#e8bab3'], 0.02, 0.06);
    g.box('#c9e6de', 0, 0, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0); this.tiles(x0, x1, z0, z1, 1.3, ['#f8e9ea', '#8fd3cb', '#f8e9ea', '#f3a9c4'], 0.07, 0.03);
    // Shopfronts, forever closed
    this.room(x0, x1, z0, z1, 4.4, '#f0c3cf', '#7fd1c6');
    for (let i = 0; i < 4; i++) { const x = x0 + 9.8 + i * 4.2; if (x > x1 - 1) break; s.box('#c3b3bd', x, 0.06, z0 + 0.08, 3.4, 2.7, 0.14); for (let k = 0; k < 10; k++) s.box('#a99aa6', x, 0.2 + k * 0.26, z0 + 0.17, 3.4, 0.04, 0.05); s.box('#7fd1c6', x, 2.8, z0 + 0.12, 3.7, 0.16, 0.3); }
    (['PLAZA 2', 'SHOE', 'TAN'] as const).forEach((t, i) => this.sign(t, x0 + 9.8 + i * 4.2, 3.5, z0 + 0.12, 0.72, ['#ff7ab8', '#fff0a8', '#7be8ff'][i], { stroke: true }));
    // Escalator to nowhere
    s.at(x0 + 1.7, 0.06, z0 + 3.9).box('#b9c5c9', 0, 0, -3.0, 2.6, 3.1, 1.4); for (let i = 0; i < 13; i++) s.box(i % 2 ? '#5b676b' : '#6b787c', 0, 0, 3.0 - i * 0.42, 1.5, 0.24 * (i + 1), 0.42); for (const e of [-0.95, 0.95]) { s.box('#d5dde0', e, 1.35, 0.35, 0.22, 0.75, 6.4, { rx: 0.52 }).box('#22292b', e, 2.05, 0.35, 0.26, 0.1, 6.5, { rx: 0.52 }); } s.at(); this.solids.rect(x0 + 1.7, z0 + 3.4, 2.6, 7.4);
    neon.box('#7be8ff', x0 + 1.7, 3.2, z0 + 1.55, 2.4, 0.06, 0.06);
    // Fountain
    const fx = 1.5, fz = 32; s.tube('#f7e3e6', fx, 0.06, fz, 3.1, 0.55, 0.98, 32).tube('#7fd1c6', fx, 0.6, fz, 3.2, 0.12, 1, 32).tube('#f7e3e6', fx, 0.5, fz, 0.5, 1.4, 0.7, 14).tube('#f7e3e6', fx, 1.8, fz, 0.5, 0.35, 2.6, 24); g.disc('#63c7cf', fx, 0.735, fz, 2.75); this.solids.round(fx, fz, 3.1);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283 + 0.3; this.sit(fx + Math.sin(a) * 3.0, fz + Math.cos(a) * 3.0, a, 0.72); }
    const N = 90, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 5, 4), new THREE.MeshBasicMaterial({ color: '#d7fbff', transparent: true, opacity: 0.85 }), N), m4 = new THREE.Matrix4(); drops.frustumCulled = false; this.root.add(drops);
    this.spin.push((m) => { const k = 0.8 + 0.5 * (this.levels.mall ?? 0) * m.beat; for (let i = 0; i < N; i++) { const u = (m.t * 0.75 + i / N * 7.3) % 1, a = i * 2.399, r = u * (0.9 + (i % 3) * 0.55); m4.makeScale(1, 1.6, 1).setPosition(fx + Math.cos(a) * r, 2.15 + (3.2 * u - 4.65 * u * u) * k, fz + Math.sin(a) * r); drops.setMatrixAt(i, m4); } drops.instanceMatrix.needsUpdate = true; });
    // Columns, palms, a grid that hums
    for (const [x, z] of [[-6.5, 38.6], [12, 38.6], [12, 27.5]]) { s.box('#f7e3e6', x, 0.06, z, 1.1, 0.3, 1.1).tube('#fbeef0', x, 0.36, z, 0.38, 3.7, 0.86, 16).box('#f7e3e6', x, 4.05, z, 1.0, 0.25, 1.0); this.solids.round(x, z, 0.52); }
    for (const [x, z] of [[-6.6, 28.4], [8.8, 37.2], [8.5, 26.4], [-10.5, 37.5]]) { s.tube('#7fd1c6', x, 0.06, z, 0.75, 0.6, 1.2, 14).tube('#5a4a3c', x, 0.6, z, 0.8, 0.07, 1, 14); this.palm(x, z, 1.05); this.solids.round(x, z, 0.85); }
    for (const [x, z, r] of [[-5, 35.6, Math.PI / 2], [6.6, 40.9, Math.PI], [-3.5, 41, Math.PI]] as const) this.bench(x, z, r, '#f3a9c4');
    this.sign('MALL', 0, 5.75, z0, 2.5, '#ff86c0', { stroke: true, font: '700 88px Michroma, sans-serif' });
    this.pools.push({ x: fx, z: fz, y: 0.09, r: 12, c: '#6ff0e0', k: 'room' }, { x: -7, z: 27, y: 0.09, r: 8, c: '#ff7ab8', k: 'room' }, { x: 9, z: 26, y: 0.09, r: 6, c: '#ff9fd0', k: 'room' });
    for (const [x, z] of [[-17, 21], [17, 21], [-17, 42], [17.5, 42]]) this.lamp(x, z, '#ffc0dc');
    for (const [x, z] of [[-18, 33], [18, 32]]) this.palm(x, z, 1.35);
    // A trolley nobody returned
    s.at(-10.6, 0.06, 33.8, 0.7).box('#aeb9bd', 0, 0.45, 0, 0.75, 0.05, 1.2).box('#aeb9bd', -0.37, 0.5, 0, 0.03, 0.45, 1.2).box('#aeb9bd', 0.37, 0.5, 0, 0.03, 0.45, 1.2).box('#aeb9bd', 0, 0.5, 0.6, 0.75, 0.45, 0.03).box('#d8452e', 0, 1.02, -0.72, 0.8, 0.07, 0.07); for (const [a, b] of [[-0.3, -0.5], [0.3, -0.5], [-0.3, 0.5], [0.3, 0.5]]) s.tube('#39433f', a, 0, b, 0.09, 0.1, 1, 8); s.at(); this.solids.round(-10.6, 33.8, 0.6);
    this.board('mall', 14.6, 36.6); win.box('#ffd9ec', 5, 4.15, z0 + 0.3, 12, 0.06, 0.1);
  }

  // ── 107.1 The Midnight Hour ─────────────────────────────────────────────
  private theatre() {
    const { s, g, moon } = this, cx = 43, cz = 30;
    for (let i = 0; i < 60; i++) { const x = 28 + this.rand() * 31, z = 18 + this.rand() * 26; g.flat(i % 3 ? '#646a7e' : '#7a8096', x, 0.02, z, 0.8 + this.rand() * 1.6, 0.6 + this.rand() * 1.2, this.rand() * 3); }
    for (let i = 0; i < 6; i++) g.disc(i % 2 ? '#7c8298' : '#6f758a', cx, 0.03 + i * 0.004, cz, 11 - i * 1.6);
    // Stage and proscenium
    s.box('#59506a', cx, 0, 22.6, 12, 0.65, 3.8).box('#7d5c45', cx, 0.65, 22.6, 11.8, 0.06, 3.7); this.solids.rect(cx, 22.6, 12, 3.8);
    for (const e of [-6.4, 6.4]) { s.box('#8b8fa3', cx + e, 0, 21, 1.3, 5.4 + e * 0.06, 1.3).box('#a3a7ba', cx + e, 5.4 + e * 0.06, 21, 1.6, 0.35, 1.6); this.solids.rect(cx + e, 21, 1.3, 1.3); }
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.06 + (i / 9) * 0.68); s.box(i % 2 ? '#9a9eb2' : '#8b8fa3', cx - Math.cos(a) * 6.2, 5.2 + Math.sin(a) * 3.2, 21, 1.15, 1.05, 1.1, { rz: Math.PI / 2 - a, ao: 0 }); }
    for (const e of [-1, 1]) for (let i = 0; i < 6; i++) s.box(i % 2 ? '#7a2f3f' : '#8f3a4a', cx + e * (5.5 - i * 0.28), 0.7, 21.2, 0.3, 4.2 - i * 0.32, 0.3);
    // Band gear asleep on stage
    s.round('#33303f', cx - 3.2, 0.7, 22.4, 1.9, 1.0, 0.9, 0.08).box('#f7f1e4', cx - 3.2, 1.55, 22.95, 1.7, 0.05, 0.28).tube('#b5452f', cx + 1.0, 0.7, 22.0, 0.55, 0.8, 1, 18, { rx: Math.PI / 2 }).tube('#d9a441', cx + 1.9, 0.7, 22.4, 0.03, 1.3, 1, 5).tube('#d9a441', cx + 1.9, 2.0, 22.4, 0.5, 0.03, 1, 18).ball('#8c4f35', cx + 3.8, 1.4, 22.4, 0.42, 0.62, 0.22).box('#5a3d2b', cx + 3.8, 1.8, 22.4, 0.1, 1.5, 0.08).tube('#39433f', cx - 0.7, 0.7, 23.7, 0.03, 1.5, 1, 5).ball('#c9cfca', cx - 0.7, 2.25, 23.7, 0.11, 0.15, 0.11);
    // Broken colonnade
    const cols = [[-9.5, 24, 4.4], [-11, 28.5, 2.1], [-10.6, 33.5, 3.6], [-8, 38, 1.2], [9.8, 25, 1.7]]; for (const [e, z, h] of cols) { s.box('#8b8fa3', cx + e, 0, z, 1.5, 0.3, 1.5).tube('#a3a7ba', cx + e, 0.3, z, 0.52, h, 0.9, 12).tube('#8b8fa3', cx + e, 0.3 + h, z, 0.47, 0.18, 0.6, 7); this.solids.round(cx + e, z, 0.65); }
    s.tube('#a3a7ba', cx + 10.5, 0.45, 35, 0.5, 3.4, 0.92, 12, { rz: Math.PI / 2 - 0.04, ry: 0.5 }); this.solids.round(cx + 9.4, 35.4, 0.7); this.solids.round(cx + 11.6, 34.4, 0.7);
    // Seats
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6 + row; i++) { if ((row * 7 + i * 5) % 9 === 4) continue; const a = (i - (5 + row) / 2) * (0.21 - row * 0.02), R = 7.2 + row * 1.9, x = cx + Math.sin(a) * R, z = 22.4 + Math.cos(a) * R; s.at(x, 0, z, a + Math.PI).round('#8f3a4a', 0, 0.34, 0, 0.8, 0.18, 0.72, 0.06).round('#8f3a4a', 0, 0.45, -0.34, 0.8, 0.8, 0.14, 0.06).box('#33303f', 0, 0, 0, 0.5, 0.34, 0.4).at(); this.sit(x, z, a + Math.PI, 0.52); }
    // What the dark brings
    moon.disc('#fdf3d0', cx, 0, 0, 0.001);
    const m = this.live(new THREE.Mesh(new THREE.CircleGeometry(1.9, 40), new THREE.MeshBasicMaterial({ color: '#fdf1c8', transparent: true }))); m.position.set(cx, 4.1, 21.1);
    for (let i = 0; i < 12; i++) moon.box('#ffe6ab', cx - 5.5 + i, 0.55, 24.52, 0.24, 0.12, 0.1);
    const L = 30, lanterns = this.live(new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }), L)), glow = this.live(new THREE.InstancedMesh(new THREE.PlaneGeometry(2.3, 2.3), new THREE.MeshBasicMaterial({ map: glowTexture(64), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), L));
    lanterns.frustumCulled = glow.frustumCulled = false; const M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), id = new THREE.Quaternion(), c = new THREE.Color(); for (let i = 0; i < L; i++) { c.set(['#c4b6ff', '#ffe0a0', '#9fd0ff'][i % 3]); lanterns.setColorAt(i, c); glow.setColorAt(i, c); }
    let open = 0;
    this.spin.push((v) => {
      open += ((v.midnight ? 1 : 0) - open) * Math.min(1, v.dt * 0.6); const on = open > 0.01; lanterns.visible = glow.visible = m.visible = on; if (!on) return;
      (lanterns.material as THREE.MeshBasicMaterial).opacity = open; (glow.material as THREE.MeshBasicMaterial).opacity = open * (0.35 + 0.2 * v.beat); (m.material as THREE.MeshBasicMaterial).opacity = open;
      for (let i = 0; i < L; i++) { const a = i * 2.4, r = 3 + (i % 7) * 1.35; p.set(cx + Math.cos(a) * r, 0.6 + open * (2.4 + (i % 5) * 0.6) + Math.sin(v.t * 0.6 + i) * 0.3, cz + Math.sin(a) * r * 0.9); lanterns.setMatrixAt(i, M.compose(p, id, one)); glow.setMatrixAt(i, M.compose(p, this.view, one)); }
      lanterns.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
    });
    this.pools.push({ x: cx, z: 27, y: 0.08, r: 12, c: '#8f7bff', k: 'moon' }, { x: cx, z: 23.5, y: 0.75, r: 5.5, c: '#ffd98a', k: 'moon' });
    for (const [x, z] of [[30, 20], [56.5, 22], [30, 42.5], [57.5, 41]]) this.tree(x, z, ['#5d6f86', '#6d8197', '#4e5f77'], 1.15);
    for (let i = 0; i < 9; i++) s.lump('#8b8fa3', 30 + this.rand() * 27, 0.12, 38 + this.rand() * 5.5, 0.2 + this.rand() * 0.35, 0.7, i);
    this.board('midnight', 51.6, 27.6);
  }

  // ── Streets ─────────────────────────────────────────────────────────────
  private streets() {
    for (const [x, z] of [[-52, -20], [-36, -12], [-18, -20], [2, -12.2], [36, -12], [52, -12.2], [-52, 10.2], [-30, 10], [31, 18], [52, 18.4], [-20.2, 24], [20.3, 36], [-28, -32], [28, -33]]) this.lamp(x, z);
    this.car(-10, -18, Math.PI / 2, '#d59a35'); this.car(12, 12.2, -Math.PI / 2, '#3f8f8a'); this.car(-26, 26, 0, '#b5452f'); this.car(26, -26, Math.PI, '#e9e4d8'); this.car(38, -14.1, Math.PI / 2, '#5a6f9a');
    const s = this.s;
    for (const [x, z] of [[-20, -11.6], [28.4, 9.6], [-28.4, 18.6]]) { s.tube('#d8452e', x, 0, z, 0.2, 0.7, 0.9, 10).ball('#d8452e', x, 0.72, z, 0.2, 0.17).tube('#d8452e', x, 0.4, z, 0.1, 0.55, 1, 8, { rz: Math.PI / 2 }); this.solids.round(x, z, 0.25); }
  }
  private skyline() {
    // Other islands, other stations: silhouettes the fog never quite lets you reach.
    const b = new Batch(), r = rng(7);
    for (let i = 0; i < 46; i++) { const n = i < 26, x = n ? -110 + r() * 200 : -92 - r() * 26, z = n ? -72 - r() * 26 : -55 + r() * 100; const w = 3 + r() * 7; b.box(['#6f8a90', '#7d8f8c', '#8a8790'][i % 3], x, -1.6, z, w, 3 + r() * 13, 3 + r() * 6, { ao: 0.5 }); if (i % 6 === 0) b.tube('#8a5a55', x, 6, z, 0.18, 12, 0.3, 5); }
    this.root.add(b.mesh(this.solidMat));
  }

  // ── Light, signal, sea ──────────────────────────────────────────────────
  private lights() {
    const tex = glowTexture(256), flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), up = new THREE.PlaneGeometry(2, 2);
    for (const k of ['lamp', 'room', 'moon'] as const) {
      const mat = this.poolMats[k] = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
      for (const stand of [false, true]) {
        const list = this.pools.filter((p) => p.k === k && !!p.up === stand); if (!list.length) continue;
        const m = new THREE.InstancedMesh(stand ? up : flat, mat, list.length), M = new THREE.Matrix4(), q = stand ? this.view : new THREE.Quaternion(), c = new THREE.Color();
        list.forEach((p, i) => { m.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.r, p.r, p.r))); m.setColorAt(i, c.set(p.c)); });
        m.frustumCulled = false; m.renderOrder = 2; this.root.add(m);
      }
    }
  }
  private signal() {
    for (const s of STATIONS) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        uniforms: { c: { value: new THREE.Color(s.color) }, t: { value: 0 }, k: { value: 0.3 }, beat: { value: 0 }, R: { value: s.radius } },
        vertexShader: 'varying vec2 p; uniform float R; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec2 p; uniform vec3 c; uniform float t,k,beat,R;
          void main(){ float d=length(p)/R; if(d>1.) discard;
            float w=fract(d*4.-t*.32); float ring=smoothstep(.0,.05,w)*(1.-smoothstep(.05,.16+beat*.12,w));
            float edge=smoothstep(.985,.995,d)*.5*(.5+.5*step(.5,fract(atan(p.y,p.x)*9.549)));
            float a=(ring*(1.-d)*smoothstep(.12,.4,d)*(.6+beat)+edge)*k;
            gl_FragColor=vec4(c,a);
            #include <colorspace_fragment>
          }`,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.radius * 2, s.radius * 2).rotateX(-Math.PI / 2), mat); m.position.set(s.x, 0.1, s.z); m.renderOrder = 1;
      this.root.add(m); this.rings.push({ mat, id: s.id });
    }
  }
  private sea() {
    this.water = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, deep: { value: new THREE.Color() }, glint: { value: new THREE.Color() }, fogC: { value: new THREE.Color() }, near: { value: 0 }, far: { value: 1 } },
      vertexShader: 'varying vec3 w; varying float f; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; vec4 v=viewMatrix*p; f=-v.z; gl_Position=projectionMatrix*v; }',
      fragmentShader: `varying vec3 w; varying float f; uniform float t,near,far; uniform vec3 deep,glint,fogC;
        float n(vec2 p){ return sin(p.x*1.1+sin(p.y*.9+t*.7)*1.4)*sin(p.y*1.7-t*.5+sin(p.x*.6)*1.2); }
        void main(){ float a=n(w.xz*vec2(.8,1.9)+t*.15), b=n(w.zx*vec2(2.1,.7)-t*.1); float g=smoothstep(.66,.74,a*.6+b*.5);
          vec2 q=abs(w.xz)-vec2(60.,45.); float shore=max(q.x,q.y); float foam=smoothstep(1.1,.2,shore+sin(w.x*1.3+w.z*1.1+t)*.25)*step(0.,shore);
          vec3 c=mix(deep,glint,g*.55+foam*.6); gl_FragColor=vec4(mix(c,fogC,smoothstep(near,far,f)),1.);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), this.water); m.position.y = -1.15; this.root.add(m);
  }

  // ── The train ───────────────────────────────────────────────────────────
  private makeTrain() {
    const g = this.live(new THREE.Group()), b = new Batch(), lit = new Batch();
    for (let i = 0; i < 3; i++) { const x = i * 10.4 - 10.4; b.round('#e6ddc8', x, 0.55, 0, 10, 2.7, 2.7, 0.32).box('#2f7fa8', x, 1.0, 1.36, 9.6, 0.5, 0.03).box('#6b7674', x, 3.2, 0, 8.6, 0.25, 1.8).box('#2b3331', x, 0.25, 0, 9, 0.35, 2.1); for (let k = 0; k < 5; k++) lit.pane('#ffe9b8', x - 3.8 + k * 1.9, 2.15, 1.37, 1.35, 0.85); }
    lit.pane('#ffe9b8', 15.42, 2.2, 0, 1.9, 0.9, 'e'); g.add(b.mesh(this.solidMat, true, true), lit.mesh(this.neonMat)); g.position.z = -41; g.traverse((o) => { o.userData.live = true; });
    const PERIOD = 100; // in from the west, a long pause, out to the east
    this.spin.push((m) => { const t = (m.now / 1000) % PERIOD; let x = 0; if (t < 9) x = -150 * (1 - t / 9) ** 2; else if (t > 27 && t < 37) x = 150 * ((t - 27) / 10) ** 2; g.visible = t < 37; g.position.x = x; g.position.y = t < 9 || t > 27 ? Math.sin(m.t * 22) * 0.012 : 0; this.trainNoise = t < 9 ? 1 - (t / 9) * 0.6 : t > 27 && t < 37 ? 0.4 + (t - 27) / 14 : 0; });
  }
  trainNoise = 0;

  // ── Every frame ─────────────────────────────────────────────────────────
  update(m: Mood, sky: { fog: THREE.Color; deep: THREE.Color; glint: THREE.Color; near: number; far: number }, eye: THREE.Vector3, target: THREE.Vector3) {
    for (const f of this.spin) f(m);
    this.windowMat.color.setScalar(0.42 + 0.62 * m.night); this.neonMat.color.setScalar(0.8 + 0.3 * m.night); this.moonMat.color.setScalar(m.midnight ? 1 : 0.18);
    this.poolMats.lamp.opacity = m.night * 0.5; this.poolMats.room.opacity = 0.05 + m.night * (0.36 + 0.1 * m.beat); this.poolMats.moon.opacity = m.midnight ? 0.55 : 0;
    for (const s of this.signs) { const fl = Math.sin(m.t * 31 + s.seed) > 0.985 ? 0.4 : 1; s.mat.opacity = (0.62 + 0.38 * m.night) * fl; }
    for (const r of this.rings) { r.mat.uniforms.t.value = m.t; const lv = this.levels[r.id] ?? 0; r.mat.uniforms.k.value += ((r.id === 'midnight' && !m.midnight ? 0 : r.id === 'pirate' ? lv * 0.9 : 0.38 + lv * 0.5) - r.mat.uniforms.k.value) * Math.min(1, m.dt * 3); r.mat.uniforms.beat.value = lv > 0.05 ? m.beat : 0; }
    this.groundMat.color.setScalar(1 - 0.3 * m.wet);
    const w = this.water.uniforms; w.t.value = m.t; w.deep.value.copy(sky.deep); w.glint.value.copy(sky.glint); w.fogC.value.copy(sky.fog); w.near.value = sky.near; w.far.value = sky.far;
    // Buildings between you and the camera step aside.
    const ray = new THREE.Ray(target, eye.clone().sub(target).normalize()), hit = new THREE.Vector3();
    for (const b of this.tall) {
      const to = ray.intersectBox(b.box, hit) ? 0.16 : 1;
      if (Math.abs(to - b.o) < 0.004) { if (b.o === to) { (b.mats[1] as THREE.MeshBasicMaterial).color.copy(this.windowMat.color); continue; } b.o = to; } else b.o += (to - b.o) * Math.min(1, m.dt * 7);
      for (const mat of b.mats) { mat.transparent = b.o < 1; mat.opacity = b.o; mat.depthWrite = b.o > 0.6; } (b.mats[1] as THREE.MeshBasicMaterial).color.copy(this.windowMat.color);
    }
  }
  seatNear(x: number, z: number, reach = 1.7) { let best: Seat | null = null, d = reach; for (const s of this.seats) { const v = Math.hypot(s.x - x, s.z - z); if (v < d) { d = v; best = s; } } return best; }
  boardNear(x: number, z: number, reach = 2.3) { return this.boards.find((b) => Math.hypot(b.x - x, b.z - z) < reach) ?? null; }
}
export const inWorld = (x: number, z: number) => Math.abs(x) <= WORLD.x && Math.abs(z) <= WORLD.z;
