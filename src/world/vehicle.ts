// Convertibles, because everyone here has a very large head. One arcade model:
// the front wheels steer, the back ones slide a little, walls push back.
import * as THREE from 'three';
import { Batch, glowTexture } from './build.ts';
import { groundY, type City } from './city.ts';
import { CARS, CAR_TOP, SEAT_AT, type CarState } from '../../shared/cars.ts';
import { TRAMPOLINE } from '../../shared/play.ts';

const NOSE = 1.25, GIRTH = 1.02;      // a car is two circles, front and back
const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
const glass = new THREE.MeshLambertMaterial({ color: '#bfe6ee', transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
const beam = new THREE.MeshBasicMaterial({ color: '#ffe9b0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
/** Headlights matter after dark. */
export const lightCars = (night: number) => { beam.opacity = night; paint.color.setScalar(1 + night * 1.1); };

export class Vehicle {
  group = new THREE.Group(); x: number; z: number; r: number; y = 0; vx = 0; vz = 0; steer = 0; speed = 0; slide = 0;
  /** Seconds spent pressed against something. */ stuck = 0;
  color: string; private wheels: THREE.Object3D[] = []; private helm: THREE.Object3D; private chassis = new THREE.Group(); private beam: THREE.Mesh; private hopT = -1; private lean = 0; private dip = 0; private seen = false;

  constructor(public s: CarState, private city: City) {
    const c = this.color = CARS[s.i].c, b = new Batch(), lit = new Batch(), dark = '#23282a', chrome = '#c9cfca', cream = '#f5ecd9'; this.x = s.x; this.z = s.z; this.r = s.r;
    b.round(c, 0, 0.34, 1.62, 2.1, 0.62, 1.42, 0.2).round(c, 0, 0.34, -1.95, 2.1, 0.64, 0.95, 0.2).box(c, 0, 0.34, -0.3, 1.96, 0.22, 2.7);
    for (const e of [-1, 1]) b.round(c, e * 0.98, 0.34, -0.32, 0.18, 0.7, 2.75, 0.07).box(cream, e * 1.075, 0.62, -0.1, 0.03, 0.09, 4.0).box(chrome, e * 1.09, 0.84, 0.05, 0.03, 0.05, 0.3).round(chrome, e * 1.18, 1.02, 0.92, 0.24, 0.17, 0.08, 0.03);
    for (const [x, z] of SEAT_AT) b.round(cream, x, 0.5, z, 0.8, 0.16, 0.72, 0.06).round(cream, x, 0.56, z - 0.36, 0.8, 0.62, 0.16, 0.06);
    b.box(dark, 0, 0.72, 0.9, 1.86, 0.28, 0.2).box(chrome, 0, 0.36, 2.36, 1.9, 0.14, 0.1).box(chrome, 0, 0.36, -2.44, 1.9, 0.14, 0.1).round(dark, 0, 0.5, 2.3, 0.9, 0.22, 0.08, 0.03); for (let i = 0; i < 5; i++) b.box(chrome, -0.32 + i * 0.16, 0.52, 2.35, 0.04, 0.18, 0.03);
    for (const e of [-1, 1]) { b.tube(chrome, e * 0.72, 0.52, 2.31, 0.23, 0.08, 1, 20, { rx: Math.PI / 2, ao: 0 }); lit.tube('#fff3c9', e * 0.72, 0.53, 2.35, 0.18, 0.07, 1, 20, { rx: Math.PI / 2, ao: 0 }).round('#ff4a3a', e * 0.76, 0.58, -2.42, 0.34, 0.16, 0.05, 0.02); }
    b.box(chrome, 0, 1.0, 1.0, 1.9, 0.06, 0.06).box(chrome, 0, 1.52, 0.78, 1.8, 0.05, 0.05); for (const e of [-1, 1]) b.box(chrome, e * 0.91, 0.99, 0.89, 0.05, 0.58, 0.05, { rx: -0.37 });
    b.tube(chrome, 0.86, 0.98, -1.75, 0.018, 1.5, 1, 5).ball('#ff5b3a', 0.86, 2.5, -1.75, 0.07); b.tube(dark, 0, 0.92, -1.98, 0.36, 0.2, 1, 20).tube(chrome, 0, 1.0, -1.98, 0.18, 0.14, 1, 14);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.52), glass); pane.position.set(0, 1.27, 0.89); pane.rotation.x = -0.37;
    this.helm = new Batch().ring(dark, 0, 0, 0, 0.2, 0.035).box(dark, 0, -0.02, 0, 0.36, 0.04, 0.03).mesh(paint); this.helm.position.set(0.5, 1.02, 0.66); this.helm.rotation.x = -0.5;
    this.chassis.add(b.mesh(paint, true, true), lit.mesh(city.neonMat), pane, this.helm);
    for (const [x, z] of [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.5], [0.95, -1.5]]) { const w = new THREE.Group(), spin = new Batch().tube(dark, 0, -0.14, 0, 0.4, 0.28, 1, 18, { ao: 0 }).tube(cream, 0, -0.15, 0, 0.27, 0.3, 1, 18, { ao: 0 }).tube(chrome, 0, -0.16, 0, 0.17, 0.32, 1, 12, { ao: 0 }).box(dark, 0.21, -0.165, 0, 0.05, 0.33, 0.05); const m = spin.mesh(paint, true); m.rotation.z = Math.PI / 2; const hub = new THREE.Group(); hub.add(m); w.add(hub); w.position.set(x, 0.4, z); this.wheels.push(w); this.group.add(w); }
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 12).rotateX(-Math.PI / 2), beam); beam.map ??= glowTexture(128); this.beam.position.set(0, 0.14, 5.6); this.beam.renderOrder = 2; this.beam.visible = false;
    this.group.add(this.chassis, this.beam); city.live(this.group);
  }
  get full() { return !!this.s.by || this.s.with.length > 0; }
  hop() { if (this.hopT < 0) this.hopT = 0; }
  /** Distance from a point to the body of the car. */
  gap(x: number, z: number) { const dx = x - this.x, dz = z - this.z, f = Math.max(-NOSE, Math.min(NOSE, dx * Math.sin(this.r) + dz * Math.cos(this.r))); return Math.hypot(dx - Math.sin(this.r) * f, dz - Math.cos(this.r) * f) - GIRTH; }
  /** Keep someone on foot from standing inside it. */
  shoo(p: { x: number; z: number }, body = 0.42) {
    const s = Math.sin(this.r), c = Math.cos(this.r), dx = p.x - this.x, dz = p.z - this.z, f = Math.max(-NOSE, Math.min(NOSE, dx * s + dz * c)), nx = dx - s * f, nz = dz - c * f, d = Math.hypot(nx, nz), R = GIRTH + body; if (d >= R) return;
    if (d < 1e-3) { p.x += c * R; p.z -= s * R; return; } p.x += (nx / d) * (R - d) - (nz / d) * 0.03; p.z += (nz / d) * (R - d) + (nx / d) * 0.03;
  }
  /** The driver's own car. throttle and steer run -1..1; left is positive. Returns how hard it hit something. */
  drive(dt: number, throttle: number, steer: number, others: Vehicle[]): number {
    let crash = 0; this.steer += (steer - this.steer) * Math.min(1, dt * 9);
    for (let n = 0, h = dt / 2; n < 2; n++) {
      const s = Math.sin(this.r), c = Math.cos(this.r); let f = this.vx * s + this.vz * c, l = this.vx * c - this.vz * s; const braking = throttle * f < -0.2;
      f += throttle * (braking ? 34 : throttle < 0 ? 11 : 19) * h; f *= Math.exp(-h * (throttle ? (f < 0 ? 1.55 : 19 / CAR_TOP) : 1.7)); l *= Math.exp(-h * (Math.abs(f) > 9 ? 3.6 : 8)); if (!throttle && Math.abs(f) < 0.15) f = 0;
      this.r += this.steer * h * Math.sign(f) * Math.min(1, Math.abs(f) / 4.5) * (2.75 - Math.abs(f) * 0.055); this.vx = s * f + c * l; this.vz = c * f - s * l; this.speed = f; this.slide = Math.abs(l);
      this.x += this.vx * h; this.z += this.vz * h;
      for (const o of [NOSE, -NOSE]) {
        const s2 = Math.sin(this.r), c2 = Math.cos(this.r), p = { x: this.x + s2 * o, z: this.z + c2 * o }, ox = p.x, oz = p.z; this.city.solids.resolve(p, GIRTH); for (const v of others) if (v !== this) v.shoo(p, GIRTH);
        const dx = p.x - ox, dz = p.z - oz, d = Math.hypot(dx, dz); if (d < 1e-4) continue; this.x += dx; this.z += dz; this.r += ((dx * c2 - dz * s2) / o) * 0.55;
        const into = (this.vx * dx + this.vz * dz) / d; if (into < 0) { crash = Math.max(crash, -into); this.vx -= (1.28 * into * dx) / d; this.vz -= (1.28 * into * dz) / d; this.vx *= 0.94; this.vz *= 0.94; }
      }
    }
    if (this.r > Math.PI) this.r -= Math.PI * 2; if (this.r < -Math.PI) this.r += Math.PI * 2;
    this.stuck = Math.abs(throttle) > 0.3 && Math.hypot(this.vx, this.vz) < 1.4 ? this.stuck + dt : Math.max(0, this.stuck - dt * 3); return crash;
  }
  /** Everybody else's car: told where it is, works out the rest from how it moved. */
  pose(x: number, z: number, r: number, dt: number) {
    if (dt <= 0) return; const far = !this.seen || Math.hypot(x - this.x, z - this.z) > 9; this.seen = true; const vx = far ? 0 : (x - this.x) / dt, vz = far ? 0 : (z - this.z) / dt, k = Math.min(1, dt * 9); this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; const dr = wrap(r - this.r);
    this.x = x; this.z = z; this.r = r; this.speed = this.vx * Math.sin(r) + this.vz * Math.cos(r); const st = Math.abs(this.speed) > 1 && !far ? Math.max(-1, Math.min(1, (dr / dt / 2.2) * Math.sign(this.speed))) : 0; this.steer += (st - this.steer) * Math.min(1, dt * 6); this.slide = 0;
  }
  /** With nobody at the wheel it settles where the server says it is. */
  rest(dt: number) { const k = Math.min(1, dt * 7), { s } = this; if (Math.hypot(s.x - this.x, s.z - this.z) > 9) { this.x = s.x; this.z = s.z; this.r = s.r; } this.pose(this.x + (s.x - this.x) * k, this.z + (s.z - this.z) * k, this.r + wrap(s.r - this.r) * k, dt); }

  update(dt: number, t: number) {
    let up = 0; if (this.hopT >= 0) { this.hopT += dt; const u = this.hopT / 0.55; if (u >= 1) this.hopT = -1; else up = 4 * u * (1 - u) * 0.95; }
    if (Math.hypot(this.x - TRAMPOLINE.x, this.z - TRAMPOLINE.z) < TRAMPOLINE.r) up = Math.max(up, 0.3 + Math.abs(Math.sin(t * 3.3)) * 1.9);
    const gy = groundY(this.x, this.z); this.y += (gy - this.y) * Math.min(1, dt * 10); this.group.position.set(this.x, this.y + up, this.z); this.group.rotation.y = this.r; this.lift = this.y + up;
    const v = this.speed; this.lean += (this.steer * v * 0.0085 - this.lean) * Math.min(1, dt * 7); this.dip += ((this.hopT >= 0 ? -0.14 + this.hopT * 0.45 : 0) - this.dip) * Math.min(1, dt * 12); this.chassis.rotation.set(this.dip, 0, this.lean); this.chassis.position.y = this.full ? Math.sin(t * 34) * 0.008 : 0;
    this.wheels.forEach((w, i) => { if (i < 2) w.rotation.y = this.steer * 0.55; w.children[0].rotation.x += (v * dt) / 0.4; }); this.helm.rotation.z = this.steer * 1.4; this.beam.visible = this.full && beam.opacity > 0.03; this.beam.position.y = 0.14 - up;
  }
  lift = 0;
  /** Where somebody sits, in the world. */
  seat(n: number) { const [a, b] = SEAT_AT[n] ?? SEAT_AT[3], s = Math.sin(this.r), c = Math.cos(this.r); return { x: this.x + a * c + b * s, y: this.lift + 0.36, z: this.z - a * s + b * c }; }
}
const wrap = (d: number) => { d %= Math.PI * 2; return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
