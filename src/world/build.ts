// A tiny modelling kit. Everything static in the city is boxes, tubes and balls
// with vertex colours, merged so the whole island costs a handful of draw calls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type C = string | number;
const tmp = new THREE.Color();
const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); cache.set(key, g); }
  return g;
};

export interface Put { ry?: number; rx?: number; rz?: number; ao?: number }

export class Batch {
  private parts: THREE.BufferGeometry[] = [];
  private frame = new THREE.Matrix4();
  bounds = new THREE.Box3();

  /** Following shapes are placed relative to this spot. */
  at(x = 0, y = 0, z = 0, ry = 0) {
    this.frame.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    return this;
  }
  add(src: THREE.BufferGeometry, color: C, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, o: Put = {}) {
    const g = src.clone();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)),
      new THREE.Vector3(sx, sy, sz),
    );
    // Darken towards the foot of each shape: cheap contact shading that never flickers.
    const pos = g.getAttribute('position'), n = pos.count, col = new Float32Array(n * 3);
    g.computeBoundingBox();
    const lo = g.boundingBox!.min.y, h = Math.max(1e-4, g.boundingBox!.max.y - lo), ao = o.ao ?? 0.18;
    tmp.set(color);
    for (let i = 0; i < n; i++) {
      const k = 1 - ao * (1 - (pos.getY(i) - lo) / h);
      col[i * 3] = tmp.r * k; col[i * 3 + 1] = tmp.g * k; col[i * 3 + 2] = tmp.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.applyMatrix4(m).applyMatrix4(this.frame);
    g.computeBoundingBox(); this.bounds.union(g.boundingBox!);
    this.parts.push(g);
    return this;
  }
  /** Box standing on y. */
  box(c: C, x: number, y: number, z: number, w: number, h: number, d: number, o?: Put) {
    return this.add(cached('box', () => new THREE.BoxGeometry(1, 1, 1)), c, x, y + h / 2, z, w, h, d, o);
  }
  round(c: C, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.1, o?: Put) {
    return this.add(cached(`r${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)), c, x, y + h / 2, z, 1, 1, 1, o);
  }
  /** Tube standing on y; `top` narrows it. */
  tube(c: C, x: number, y: number, z: number, r: number, h: number, top = 1, seg = 16, o?: Put) {
    return this.add(cached(`t${top},${seg}`, () => new THREE.CylinderGeometry(top, 1, 1, seg)), c, x, y + h / 2, z, r, h, r, o);
  }
  ball(c: C, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, o?: Put) {
    return this.add(cached('ball', () => new THREE.SphereGeometry(1, 18, 12)), c, x, y, z, rx, ry, rz, o);
  }
  /** Faceted lump, for trees and rocks. */
  lump(c: C, x: number, y: number, z: number, r: number, sy = 1, ry = 0) {
    return this.add(cached('lump', () => new THREE.IcosahedronGeometry(1, 1)), c, x, y, z, r, r * sy, r, { ry, ao: 0.35 });
  }
  ring(c: C, x: number, y: number, z: number, r: number, t: number, o?: Put) {
    const k = Math.round((t / r) * 1000) / 1000;
    return this.add(cached(`o${k}`, () => new THREE.TorusGeometry(1, k, 8, 36)), c, x, y, z, r, r, r, o);
  }
  /** Flat rectangle just above the ground. */
  flat(c: C, x: number, y: number, z: number, w: number, d: number, ry = 0) {
    return this.add(cached('flat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), c, x, y, z, w, 1, d, { ry, ao: 0 });
  }
  disc(c: C, x: number, y: number, z: number, r: number, inner = 0) {
    const g = inner ? cached(`d${inner / r}`, () => new THREE.RingGeometry(inner / r, 1, 48).rotateX(-Math.PI / 2))
      : cached('disc', () => new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));
    return this.add(g, c, x, y, z, r, 1, r, { ao: 0 });
  }
  /** Pane facing south (default) or east. Used for windows and signs. */
  pane(c: C, x: number, y: number, z: number, w: number, h: number, face: 's' | 'e' = 's') {
    return this.add(cached('pane', () => new THREE.PlaneGeometry(1, 1)), c, x, y, z, w, h, 1, { ry: face === 'e' ? Math.PI / 2 : 0, ao: 0 });
  }
  get empty() { return !this.parts.length; }
  geometry() {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose()); this.parts = [];
    return g;
  }
  mesh(mat: THREE.Material, cast = false, receive = false) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }
}

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft round glow, for lamp light and halos. */
export function glowTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!, r = size / 2, grad = g.createRadialGradient(r, r, 0, r, r, r);
  for (const [at, a] of [[0, 1], [0.12, 0.72], [0.3, 0.36], [0.55, 0.12], [0.8, 0.025], [1, 0]]) grad.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** Lettering for a sign: drawn once, lit by its own colour. */
export function signTexture(text: string, font: string, color: string, stroke = false) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  g.font = font; const w = Math.ceil(g.measureText(text).width) + 48;
  c.width = w; c.height = 128;
  g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.shadowColor = color; g.shadowBlur = 16;
  if (stroke) { g.strokeStyle = color; g.lineWidth = 5; g.lineJoin = 'round'; g.strokeText(text, w / 2, 68); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.shadowBlur = 0; g.strokeText(text, w / 2, 68); }
  else { g.fillStyle = color; g.fillText(text, w / 2, 68); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { tex: t, ratio: w / 128 };
}
