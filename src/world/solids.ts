// What you can bump into, and how to walk around it.
import { WORLD } from '../../shared/world.ts';

interface Rect { x0: number; x1: number; z0: number; z1: number }
interface Round { x: number; z: number; r: number }
const BODY = 0.42;                       // radius of a Receiver
const CELL = 0.75;
const W = Math.ceil((WORLD.x * 2) / CELL), H = Math.ceil((WORLD.z * 2) / CELL);

export class Solids {
  rects: Rect[] = []; rounds: Round[] = [];
  private grid: Uint8Array | null = null;

  rect(x: number, z: number, w: number, d: number) { this.rects.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }); }
  round(x: number, z: number, r: number) { this.rounds.push({ x, z, r }); }

  /** Push a point out of whatever it is inside; sliding along walls falls out of this. */
  resolve(p: { x: number; z: number }, body = BODY) {
    for (let pass = 0; pass < 2; pass++) {
      for (const b of this.rects) {
        const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1));
        const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
        if (d2 >= body * body) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = nx + (dx / d) * body; p.z = nz + (dz / d) * body; }
        else {
          const l = p.x - b.x0, r = b.x1 - p.x, t = p.z - b.z0, u = b.z1 - p.z, m = Math.min(l, r, t, u);
          if (m === l) p.x = b.x0 - body; else if (m === r) p.x = b.x1 + body; else if (m === t) p.z = b.z0 - body; else p.z = b.z1 + body;
        }
      }
      for (const c of this.rounds) {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = c.r + body;
        if (d < R) { const k = d > 1e-4 ? R / d : 0; p.x = c.x + (k ? dx * k : R); p.z = c.z + dz * k; }
      }
    }
    p.x = Math.max(-WORLD.x + body + 0.28, Math.min(WORLD.x - body - 0.28, p.x));
    p.z = Math.max(-WORLD.z + body + 0.28, Math.min(WORLD.z - body - 0.28, p.z));
  }
  blocked(x: number, z: number, pad = BODY): boolean {
    if (Math.abs(x) > WORLD.x - 0.7 || Math.abs(z) > WORLD.z - 0.7) return true;
    for (const b of this.rects) if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return true;
    for (const c of this.rounds) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true;
    return false;
  }
  private clear(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.35);
    for (let i = 1; i <= n; i++) if (this.blocked(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, BODY + 0.04)) return false;
    return true;
  }
  /** A* over a coarse grid, then pulled tight. Empty when there is no way through. */
  path(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] {
    if (!this.grid) {
      this.grid = new Uint8Array(W * H);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++)
        if (this.blocked((i + 0.5) * CELL - WORLD.x, (j + 0.5) * CELL - WORLD.z, BODY + 0.1)) this.grid[j * W + i] = 1;
    }
    const grid = this.grid;
    const cell = (p: { x: number; z: number }) => {
      const ci = Math.max(0, Math.min(W - 1, Math.floor((p.x + WORLD.x) / CELL))), cj = Math.max(0, Math.min(H - 1, Math.floor((p.z + WORLD.z) / CELL)));
      for (let r = 0; r < 14; r++) {
        let best = -1, bd = Infinity;
        for (let j = Math.max(0, cj - r); j <= Math.min(H - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(W - 1, ci + r); i++) {
          if (grid[j * W + i]) continue;
          const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd) { bd = d; best = j * W + i; }
        }
        if (best >= 0) return best;
      }
      return -1;
    };
    const start = cell(from), goal = cell(to);
    if (start < 0 || goal < 0) return [];
    const gx = goal % W, gz = (goal / W) | 0;
    const cost = new Float32Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1);
    const heap: [number, number][] = [];
    const push = (f: number, n: number) => {
      let i = heap.push([f, n]) - 1;
      while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; }
      heap[i] = [f, n];
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1; if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top[1];
    };
    const guess = (n: number) => { const dx = Math.abs((n % W) - gx), dz = Math.abs(((n / W) | 0) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    cost[start] = 0; push(guess(start), start);
    while (heap.length) {
      const n = pop(); if (n === goal) break;
      const i = n % W, j = (n / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const m = b * W + a;
        if (grid[m] || (di && dj && (grid[j * W + a] || grid[b * W + i]))) continue;
        const c = cost[n] + (di && dj ? 1.414 : 1);
        if (c < cost[m]) { cost[m] = c; prev[m] = n; push(c + guess(m), m); }
      }
    }
    if (goal !== start && prev[goal] < 0) return [];
    const raw: { x: number; z: number }[] = [];
    for (let n = goal; n >= 0; n = prev[n]) raw.push({ x: ((n % W) + 0.5) * CELL - WORLD.x, z: (((n / W) | 0) + 0.5) * CELL - WORLD.z });
    raw.reverse();
    if (!this.blocked(to.x, to.z)) raw.push({ x: to.x, z: to.z });
    const out: { x: number; z: number }[] = [];
    let at = from, i = 0;
    while (i < raw.length) {
      let far = i;
      for (let k = Math.min(raw.length - 1, i + 60); k > i; k--) if (this.clear(at.x, at.z, raw[k].x, raw[k].z)) { far = k; break; }
      out.push(raw[far]); at = raw[far]; i = far + 1;
    }
    return out;
  }
}
