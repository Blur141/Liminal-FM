// Static the cat and Woofer the dog. Each walks a round of the island worked out
// from the clock, so everyone meets the same animal, until somebody pets it or
// boots it. Pet one and it tags along. Kick one and it comes back for you.
import * as THREE from 'three';
import { Batch } from './build.ts';
import { groundY, type City } from './city.ts';
import { dizzyStars } from '../people/receiver.ts';
import type { Animal } from '../../shared/play.ts';

type P = { x: number; z: number };
type Mode = 'round' | 'happy' | 'follow' | 'air' | 'dazed' | 'chase' | 'home';
interface Spec { rest: number; speed: number; chase: number; tag: number; stops: [number, number][] }
const SPEC: Record<Animal, Spec> = {
  cat: { rest: 16, speed: 2.1, chase: 9.2, tag: 12, stops: [[3.5, 4.5], [-10, 13.5], [-36, 13], [-34, 6.4], [-33.6, -15], [-34, -21.6], [-20, -15.5], [-10, -27.5], [12, -26], [22.5, -18], [40, -22.5], [30, -16], [30.5, -1.5], [40.2, 6], [28.6, 12.5], [35, 28], [22.6, 33], [16, 28], [15.4, 19.6], [6, 13]] },
  dog: { rest: 11, speed: 3, chase: 9.6, tag: 30, stops: [[-4, 6.5], [6, 9.5], [20, 13], [30, 6], [37, 4], [40, 13.5], [35.5, 26.5], [24, 40], [15.5, 42.5], [-16, 30], [-24, 24], [-38, 27], [-44, 31.5], [-37, 14], [-32, -1], [-23, -16], [-31.5, -24], [-13, -22.5], [0, -28], [15, -16], [31, -21], [23, -4], [11, 6]] },
};

const petMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Like people, animals are lit a little more than the street after dark. */
export const liftPets = (night: number) => petMat.color.setScalar(1 + night * 1.3);

export class Pet {
  group = new THREE.Group(); x = 0; z = 0; r = 0; y = 0; mode: Mode = 'round'; who: string | null = null;
  private legs: THREE.Object3D[] = []; private tail!: THREE.Object3D; private head = new THREE.Group(); private stars = dizzyStars(); private body = new THREE.Group();
  private t = 0; private from = { x: 0, z: 0 }; private to = { x: 0, z: 0 }; private trail: P[] = []; private gait = 0; private lines: { pts: P[]; time: number }[] = []; private total = 0; private moving = false;
  /** Who is where, by id. Null once they have left. */
  where: (id: string) => (P & { air: number; down: boolean }) | null = () => null;
  /** The animal has caught whoever kicked it. */
  onCaught = (_id: string) => {};

  constructor(public kind: Animal, private city: City) {
    this.group.add(this.body, this.stars); this.stars.scale.setScalar(0.65); this.stars.position.y = 0.95; this.body.add(this.head); kind === 'cat' ? this.cat() : this.dog();
    city.live(this.group);
    const { stops, speed, rest } = SPEC[kind];
    stops.forEach((a, i) => { const s = { x: a[0], z: a[1] }, n = stops[(i + 1) % stops.length], pts = [s, ...city.solids.path(s, { x: n[0], z: n[1] })]; const last = pts.at(-1)!; if (Math.hypot(last.x - n[0], last.z - n[1]) > 0.3) pts.push({ x: n[0], z: n[1] }); let d = 0; for (let k = 1; k < pts.length; k++) d += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z); this.lines.push({ pts, time: d / speed }); this.total += d / speed + rest; });
  }
  get near() { return this.mode !== 'air' && this.mode !== 'dazed' && this.mode !== 'chase'; }
  get still() { return !this.moving; }

  private legSet(c: string, sock: string, w: number, l: number, h: number, r: number) {
    for (const [x, z] of [[-w, l], [w, l], [-w, -l], [w, -l]]) { const m = new Batch().tube(c, 0, -h, 0, r, h, 1, 7).ball(sock, 0, -h + 0.03, 0.03, r * 1.15, r * 0.8, r * 1.5).mesh(petMat, true); m.position.set(x, h, z); this.body.add(m); this.legs.push(m); }
  }
  private cat() {
    const fur = '#26282b', { neonMat } = this.city;
    this.body.add(new Batch().ball(fur, 0, 0.36, 0, 0.2, 0.19, 0.38).ring('#ff5b3a', 0, 0.46, 0.27, 0.13, 0.03, { rx: 0.5 }).mesh(petMat, true));
    this.head.position.set(0, 0.54, 0.4); this.head.add(new Batch().ball(fur, 0, 0, 0, 0.2, 0.18, 0.18).tube(fur, -0.11, 0.1, 0, 0.075, 0.17, 0.05, 4).tube(fur, 0.11, 0.1, 0, 0.075, 0.17, 0.05, 4).ball('#f7f1e4', 0, -0.06, 0.15, 0.075, 0.06, 0.05).ball('#ff9bb0', 0, -0.03, 0.2, 0.022).mesh(petMat, true), new Batch().ball('#d9ff8a', -0.08, 0.03, 0.16, 0.037).ball('#d9ff8a', 0.08, 0.03, 0.16, 0.037).mesh(neonMat));
    this.tail = new Batch().tube(fur, 0, 0, 0, 0.05, 0.6, 0.7, 6).mesh(petMat, true); this.tail.position.set(0, 0.42, -0.34); this.body.add(this.tail); this.legSet(fur, '#f7f1e4', 0.1, 0.22, 0.28, 0.05);
  }
  private dog() {
    const fur = '#d98b45', pale = '#f7ead2', dark = '#33261d', { neonMat } = this.city;
    this.body.add(new Batch().ball(fur, 0, 0.5, 0, 0.29, 0.27, 0.52).ball(pale, 0, 0.42, 0.12, 0.23, 0.22, 0.42).ring('#2f7fa8', 0, 0.68, 0.4, 0.2, 0.045, { rx: 0.7 }).tube('#23282a', 0, 0.44, 0.56, 0.09, 0.05, 1, 16, { rx: Math.PI / 2 - 0.2 }).mesh(petMat, true));
    this.head.position.set(0, 0.88, 0.5); this.head.add(new Batch().ball(fur, 0, 0, 0, 0.27, 0.25, 0.25).ball(pale, 0, -0.08, 0.2, 0.14, 0.11, 0.17).ball(dark, 0, -0.02, 0.36, 0.055, 0.045, 0.04).ball(pale, -0.11, 0.11, 0.19, 0.05, 0.03, 0.04).ball(pale, 0.11, 0.11, 0.19, 0.05, 0.03, 0.04).ball(dark, -0.11, 0.04, 0.225, 0.042, 0.055, 0.03).ball(dark, 0.11, 0.04, 0.225, 0.042, 0.055, 0.03).ball('#ff7d8d', 0.03, -0.19, 0.27, 0.05, 0.075, 0.03).ball('#b56c30', -0.25, 0.06, -0.02, 0.07, 0.2, 0.12, { rz: -0.35 }).ball('#b56c30', 0.25, 0.06, -0.02, 0.07, 0.2, 0.12, { rz: 0.35 }).mesh(petMat, true), new Batch().ball('#ffffff', -0.1, 0.06, 0.25, 0.014).ball('#ffffff', 0.12, 0.06, 0.25, 0.014).mesh(neonMat));
    this.tail = new Batch().ball(fur, 0, 0.14, 0, 0.08, 0.17, 0.08).ball(pale, 0, 0.32, 0.07, 0.07, 0.1, 0.07).mesh(petMat, true); this.tail.position.set(0, 0.64, -0.46); this.body.add(this.tail); this.legSet(fur, pale, 0.16, 0.3, 0.34, 0.08);
  }

  private round(now: number): P & { r: number; moving: boolean } {
    const { rest, speed } = SPEC[this.kind]; let t = (now / 1000) % this.total, k = 0; while (k < this.lines.length - 1 && t > this.lines[k].time + rest) { t -= this.lines[k].time + rest; k++; }
    const { pts } = this.lines[k]; if (t <= rest) return { ...pts[0], r: Math.PI / 4, moving: false };
    let d = (t - rest) * speed; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z); if (d <= l) return { x: a.x + ((b.x - a.x) * d) / (l || 1), z: a.z + ((b.z - a.z) * d) / (l || 1), r: Math.atan2(b.x - a.x, b.z - a.z), moving: true }; d -= l; }
    return { ...pts.at(-1)!, r: this.r, moving: false };
  }
  pet(by: string, x: number, z: number) { if (!this.near) return; Object.assign(this, { x, z, who: by, mode: 'happy', t: 0 }); this.trail = []; }
  /** dx, dz: how far it flies, already cut short if there was a wall. */
  kick(by: string, x: number, z: number, dx: number, dz: number) { if (this.mode === 'air' || this.mode === 'dazed') return; Object.assign(this, { x, z, who: by, mode: 'air', t: 0 }); this.from = { x, z }; this.to = { x: x + dx, z: z + dz }; this.trail = []; }
  /** Kicker's side: a flight of up to `far` units that stops at the first wall. */
  flight(nx: number, nz: number, far = 5.8) { let d = 0; while (d < far && !this.city.solids.blocked(this.x + nx * (d + 0.4), this.z + nz * (d + 0.4))) d += 0.25; return { dx: nx * d, dz: nz * d }; }

  private go(p: P, speed: number, dt: number, solid = true) { const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz); if (d < 0.05) return d; const s = Math.min(d, speed * dt); this.x += (dx / d) * s; this.z += (dz / d) * s; if (solid) this.city.solids.resolve(this); this.r = turn(this.r, Math.atan2(dx, dz), Math.min(1, dt * 12)); this.moving = true; return d; }
  private leave() { this.mode = 'home'; this.t = 0; this.trail = []; }
  update(now: number, dt: number) {
    this.t += dt; this.moving = false; this.y = 0; let spin = 0; const spec = SPEC[this.kind], who = this.who ? this.where(this.who) : null;
    switch (this.mode) {
      case 'round': { const p = this.round(now); this.x = p.x; this.z = p.z; this.r = turn(this.r, p.r, Math.min(1, dt * 7)); this.moving = p.moving; break; }
      case 'happy': if (who) this.r = turn(this.r, Math.atan2(who.x - this.x, who.z - this.z), Math.min(1, dt * 7)); if (this.t > 2) { this.mode = 'follow'; this.t = 0; } break;
      case 'follow': {
        if (!who || this.t > spec.tag) { this.leave(); break; } const last = this.trail.at(-1); if (!last || Math.hypot(last.x - who.x, last.z - who.z) > 0.7) this.trail.push({ x: who.x, z: who.z });
        const d = Math.hypot(who.x - this.x, who.z - this.z); if (d > 1.9 && this.trail.length) { while (this.trail.length > 1 && Math.hypot(this.trail[0].x - this.x, this.trail[0].z - this.z) < 0.6) this.trail.shift(); this.go(this.trail[0], Math.min(12, 2.5 + d * 1.9), dt); } else { this.r = turn(this.r, Math.atan2(who.x - this.x, who.z - this.z), Math.min(1, dt * 5)); if (d < 1.9) this.trail = []; } break; }
      case 'air': { const u = Math.min(1, this.t / 0.95); this.x = this.from.x + (this.to.x - this.from.x) * u; this.z = this.from.z + (this.to.z - this.from.z) * u; this.y = 4 * u * (1 - u) * 2.9; spin = u * Math.PI * 4; if (u >= 1) { this.mode = 'dazed'; this.t = 0; } break; }
      case 'dazed': if (this.t > 1.3) { this.mode = 'chase'; this.t = 0; } break;
      case 'chase': {
        if (!who || who.down || this.t > 6) { this.leave(); break; } const d = this.go(who, spec.chase * Math.min(1, 0.4 + this.t), dt);
        if (d < 1.15) { if (who.air < 0.6) this.onCaught(this.who!); this.leave(); } break; }          // jump and it goes straight under you
      case 'home': {
        const p = this.round(now); if (!this.trail.length) this.trail = this.t < 0.9 ? [] : this.city.solids.path(this, p); if (this.t < 0.9) { this.r = turn(this.r, Math.atan2(p.x - this.x, p.z - this.z), Math.min(1, dt * 4)); break; }
        if (!this.trail.length || Math.hypot(p.x - this.x, p.z - this.z) < 1.2) { if (this.go(p, 7, dt, false) < 0.25) { this.mode = 'round'; this.who = null; } } else if (this.go(this.trail[0], 5.2, dt, false) < 0.35) this.trail.shift(); break; }
    }
    // ── Pose
    const cat = this.kind === 'cat', sit = !this.moving && this.mode !== 'air' && this.mode !== 'dazed' && (cat || this.mode !== 'follow'), happy = this.mode === 'happy', cross = this.mode === 'chase'; const fast = this.mode === 'chase' || this.mode === 'follow'; this.gait += dt * (fast ? 19 : 11);
    this.group.position.set(this.x, groundY(this.x, this.z) + this.y, this.z); this.group.rotation.y = this.r; this.body.rotation.x = this.mode === 'dazed' ? 0 : spin || (sit ? -0.32 : 0); this.body.rotation.z += ((this.mode === 'dazed' ? 1.45 : 0) - this.body.rotation.z) * Math.min(1, dt * 14); this.body.position.y = (spin ? 0.3 : 0) + (happy ? Math.abs(Math.sin(this.t * 9)) * 0.1 : this.moving ? Math.abs(Math.sin(this.gait)) * 0.05 : sit ? -0.06 : 0) + (this.mode === 'dazed' ? 0.2 : 0);
    this.legs.forEach((l, i) => { const front = i < 2; l.rotation.x = this.mode === 'air' ? (front ? -1.2 : 1.2) + Math.sin(this.t * 30 + i) * 0.4 : this.moving ? Math.sin(this.gait + (i % 3 ? Math.PI : 0)) * 0.65 : sit ? (front ? 0.32 : -1.05) : 0; });
    const wag = Math.sin(now * (cat ? 0.0016 : happy || this.mode === 'follow' ? 0.028 : 0.011)); this.tail.rotation.set(cat ? (cross ? -0.1 : this.moving ? -0.5 : -1.2) : -0.25, 0, wag * (cat ? 0.45 : 0.6)); this.head.rotation.set(happy ? -0.3 : cross ? 0.15 : 0, 0, happy ? Math.sin(this.t * 7) * 0.2 : 0);
    this.stars.visible = this.mode === 'dazed'; this.stars.rotation.y += dt * 5;
  }
}
const turn = (a: number, b: number, k: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
