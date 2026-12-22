// The plaza football. A kick is one message (where, how hard); from there every
// browser works out the same bounces off the same walls.
import * as THREE from 'three';
import { Batch } from './build.ts';
import { groundY, type City } from './city.ts';
import { BALL_START, type Action } from '../../shared/play.ts';

const R = 0.36, STEP = 1 / 120;
export class Ball {
  mesh: THREE.Mesh; x = BALL_START.x; z = BALL_START.z; y = 0; vx = 0; vz = 0; private vy = 0; private spare = 0; private axis = new THREE.Vector3();
  constructor(private city: City) {
    const b = new Batch().ball('#f7f1e4', 0, 0, 0, R), ico = new THREE.IcosahedronGeometry(1, 0).getAttribute('position'), seen = new Set<string>(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < ico.count; i++) { v.fromBufferAttribute(ico, i).normalize(); const k = v.toArray().map((n) => n.toFixed(2)).join(); if (seen.has(k)) continue; seen.add(k); e.setFromQuaternion(q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v)); b.tube(seen.size % 3 ? '#23282a' : '#ff5b3a', v.x * R * 0.93, v.y * R * 0.93 - 0.02, v.z * R * 0.93, 0.13, 0.04, 0.8, 5, { rx: e.x, ry: e.y, rz: e.z, ao: 0 }); }
    this.mesh = b.mesh(city.solidMat, true); city.live(this.mesh);
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  kick(a: Extract<Action, { k: 'ball' }>, skip = 0) { this.x = a.x; this.z = a.z; this.vx = a.vx; this.vz = a.vz; this.vy = a.up; this.y = Math.min(this.y, 0.4); this.spare = 0; if (skip) this.run(skip); }
  private run(dt: number) {
    this.spare += dt; while (this.spare >= STEP) {
      this.spare -= STEP; if (!this.vx && !this.vz && !this.vy && this.y <= 0) continue;
      this.x += this.vx * STEP; this.z += this.vz * STEP; this.vy -= 22 * STEP; this.y += this.vy * STEP;
      if (this.y <= 0) { this.y = 0; this.vy = this.vy < -1.6 ? -this.vy * 0.58 : 0; } const drag = this.y > 0.02 ? 0.9985 : 0.9895; this.vx *= drag; this.vz *= drag;
      const ox = this.x, oz = this.z; this.city.solids.resolve(this); const nx = this.x - ox, nz = this.z - oz, l = Math.sqrt(nx * nx + nz * nz);
      if (l > 1e-6) { const d = (this.vx * nx + this.vz * nz) / l; if (d < 0) { this.vx -= (1.68 * d * nx) / l; this.vz -= (1.68 * d * nz) / l; } }
      if (this.y <= 0 && !this.vy && this.vx * this.vx + this.vz * this.vz < 0.02) this.vx = this.vz = 0;
    }
  }
  update(dt: number) { this.run(dt); const s = this.speed; if (s > 0.05) { this.axis.set(this.vz / s, 0, -this.vx / s); this.mesh.rotateOnWorldAxis(this.axis, (s * dt) / R); } this.mesh.position.set(this.x, groundY(this.x, this.z) + this.y + R, this.z); }
}
