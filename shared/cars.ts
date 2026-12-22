// The cars: where they are parked, who is in them, and what each seat may do.
// The server runs one Garage per room; offline and in the preview the browser runs its own.
export const CAR_TOP = 18;           // flat out, units a second
export const SEATS = 4;              // the driver and three friends
export const CAR_REACH = 3;          // how close you must be to climb in
const HOME_AFTER = 150_000;          // an abandoned car finds its own way back

export interface CarState { i: number; x: number; z: number; r: number; /** driver */ by: string | null; /** passengers, in seat order */ with: string[] }
export type CarDo = 'drive' | 'ride' | 'out';

export const CARS: { x: number; z: number; r: number; c: string }[] = [
  { x: 11, z: 12.3, r: -Math.PI / 2, c: '#3f8f8a' }, { x: -10, z: -17.8, r: Math.PI / 2, c: '#d59a35' },
  { x: -25.8, z: 26, r: 0, c: '#d24a3a' }, { x: 25.8, z: -25, r: Math.PI, c: '#e9e4d8' },
  { x: 38, z: -14.3, r: Math.PI / 2, c: '#5a6f9a' }, { x: -36, z: 34, r: 0, c: '#e88fae' },
  { x: -9, z: 15.7, r: Math.PI / 2, c: '#7a5aa6' },
];

export class Garage {
  cars: CarState[] = CARS.map((c, i) => ({ i, x: c.x, z: c.z, r: c.r, by: null, with: [] }));
  private left: number[] = CARS.map(() => 0);
  /** Which car is this person in? */
  of(id: string) { return this.cars.find((c) => c.by === id || c.with.includes(id)) ?? null; }
  drives(id: string) { return this.cars.find((c) => c.by === id) ?? null; }
  /** Returns the car if anything changed. */
  ask(id: string, what: CarDo, i: number, x: number, z: number, now: number): CarState | null {
    const at = this.of(id);
    if (what === 'out') { if (!at) return null; this.free(at, id, now); return at; }
    const c = this.cars[i]; if (!c || (at && at !== c)) return null;
    if (!at && Math.hypot(c.x - x, c.z - z) > CAR_REACH + 2.5) return null;
    if (what === 'drive') { if (c.by) return null; c.with = c.with.filter((p) => p !== id); c.by = id; return c; }
    if (at || !c.by && !c.with.length || c.with.length >= SEATS - 1) return null;
    c.with.push(id); return c;
  }
  private free(c: CarState, id: string, now: number) { if (c.by === id) c.by = null; c.with = c.with.filter((p) => p !== id); if (!c.by && !c.with.length) this.left[c.i] = now; }
  leave(id: string, now: number) { const c = this.of(id); if (c) this.free(c, id, now); return c; }
  move(id: string, x: number, z: number, r: number) { const c = this.drives(id); if (c) { c.x = x; c.z = z; c.r = r; } return c; }
  /** Send home whatever has stood empty for a while with nobody near it. */
  tidy(now: number, crowded: (x: number, z: number) => boolean): CarState[] {
    return this.cars.filter((c) => { const h = CARS[c.i]; if (c.by || c.with.length || now - this.left[c.i] < HOME_AFTER || Math.hypot(c.x - h.x, c.z - h.z) < 1 || crowded(c.x, c.z) || crowded(h.x, h.z)) return false; c.x = h.x; c.z = h.z; c.r = h.r; return true; });
  }
}
/** Seat positions inside a car, driver first: x to its left, z forward. */
export const SEAT_AT: [number, number][] = [[0.5, 0.12], [-0.5, 0.12], [0.5, -0.98], [-0.5, -0.98]];
