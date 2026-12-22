// The rules of horseplay, shared by the server and the browser: who can reach whom,
// how many punches put someone on the floor, and how far a voice carries.
import type { CarDo, CarState } from './cars.ts';

export const REACH = 2.4;            // arm's length, with a little kindness
export const DOWN_MS = 2600;         // time spent on the floor
export const JUMP_MS = 620, FLIP_MS = 860;
const KO_HITS = 3, KO_WINDOW = 4000, GUARD_MS = 1600, SWING_MS = 340;
export const VOICE_NEAR = 2.5, VOICE_FAR = 13;
export const TRAMPOLINE = { x: 14.4, z: 3.2, r: 1.75 };
export const BALL_START = { x: 4.2, z: 8 };

export type Animal = 'cat' | 'dog';
export type Action =
  | { k: 'jump'; n: 1 | 2 }
  | { k: 'punch'; to: string | null; ko?: boolean; dx: number; dz: number; calm?: boolean }
  | { k: 'five'; to: string }
  | { k: 'animal'; who: Animal; how: 'pet' | 'kick'; x: number; z: number; dx: number; dz: number }
  | { k: 'car'; do: CarDo; i: number }                              // asking for a seat, or out of one
  | { k: 'cars'; list: CarState[] }                                 // the answer
  | { k: 'honk' }
  | { k: 'bump'; to: string; dx: number; dz: number }               // somebody was in the road
  | { k: 'ball'; x: number; z: number; vx: number; vz: number; up: number };

/** 1 beside you, 0 at the edge of earshot. */
export const loudness = (d: number) => Math.max(0, Math.min(1, 1 - (d - VOICE_NEAR) / (VOICE_FAR - VOICE_NEAR))) ** 1.6;

interface Bout { hits: number[]; down: number; guard: number; swing: number; air: number }
export class Referee {
  private all = new Map<string, Bout>();
  private of(id: string) { let b = this.all.get(id); if (!b) this.all.set(id, b = { hits: [], down: 0, guard: 0, swing: 0, air: 0 }); return b; }
  forget(id: string) { this.all.delete(id); }
  jump(id: string, n: 1 | 2, now: number) { const b = this.of(id); if (now < b.down || (n === 1 && now < b.air - 90)) return false; b.air = now + (n === 2 ? FLIP_MS : JUMP_MS); return true; }
  /** May this one swing at all right now? */
  swing(id: string, now: number) { const b = this.of(id); if (now < b.down || now - b.swing < SWING_MS) return false; b.swing = now; return true; }
  /** Under a car: straight down, unless they jumped it or only just got up. */
  flatten(to: string, now: number) { const b = this.of(to); if (now < b.down || now < b.guard || now < b.air) return false; b.hits = []; b.down = now + DOWN_MS; b.guard = b.down + GUARD_MS; return true; }
  /** Jumping dodges. So does having just got up. The third punch in four seconds is a knockdown. */
  land(to: string, now: number): 'miss' | 'hit' | 'ko' {
    const b = this.of(to); if (now < b.down || now < b.guard || now < b.air) return 'miss';
    b.hits = b.hits.filter((t) => now - t < KO_WINDOW); b.hits.push(now);
    if (b.hits.length < KO_HITS) return 'hit';
    b.hits = []; b.down = now + DOWN_MS; b.guard = b.down + GUARD_MS; return 'ko';
  }
}
