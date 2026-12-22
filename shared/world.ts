import { STATIONS, type Station } from './stations.ts';

export const WORLD = { x: 60, z: 45 };               // half-extents of the island
export const SPAWN = { x: 0, z: 5 };
export const WALK_SPEED = 7.2;
export const RUN_SPEED = 11.5;
export const HEADS = ['pocket', 'cassette', 'telly', 'horn', 'boombox', 'dish', 'valve', 'mic'] as const;
export const HEAD_NAMES = ['Pocket', 'Cassette', 'Telly', 'Horn', 'Boombox', 'Dish', 'Valve', 'Mic'];
export const COATS = ['#e8553a', '#f2b134', '#3f8f6b', '#2f7fa8', '#7a5aa6', '#e88fae', '#ece3cf', '#3b4148'];
export const EMOTES = ['wave', 'heart', 'note', 'laugh', 'wow', 'zzz'] as const;
export type Emote = (typeof EMOTES)[number];

/** What a body is doing. Sent as a number over the wire. */
export const enum Act { Idle, Walk, Run, Sit, Dance1, Dance2, Dance3, Down, Drive, Ride }

export interface Look { h: number; c: number }

// ── The city clock ──────────────────────────────────────────────────────────
// A whole city day lasts 40 real minutes, computed from epoch time, so everyone
// everywhere stands in the same evening without the server having to say so.
export const DAY_MS = 40 * 60_000;
const PHASES: [untilMinute: number, hour: number][] = [[0, 5], [4, 8], [14, 17], [21, 20.5], [40, 29]];

export function cityHour(now: number): number {
  const m = ((now % DAY_MS) + DAY_MS) % DAY_MS / 60_000;
  for (let i = 1; i < PHASES.length; i++) {
    const [m0, h0] = PHASES[i - 1], [m1, h1] = PHASES[i];
    if (m <= m1) return (h0 + ((m - m0) / (m1 - m0)) * (h1 - h0)) % 24;
  }
  return 5;
}
export const isMidnightOpen = (hour: number) => hour >= 22 || hour < 5;
export const onAir = (s: Station, hour: number) => !s.nightOnly || isMidnightOpen(hour);

export type Weather = 'clear' | 'drizzle' | 'rain' | 'fog';
export function weatherAt(now: number): Weather {
  const r = hash(Math.floor(now / (6 * 60_000)));
  return r < 0.58 ? 'clear' : r < 0.78 ? 'drizzle' : r < 0.88 ? 'rain' : 'fog';
}
export function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// ── Signal ──────────────────────────────────────────────────────────────────
/** 0 at the edge of a station's reach, 1 in the middle of the room. */
export function signal(s: Station, x: number, z: number): number {
  const d = Math.hypot(x - s.x, z - s.z);
  const v = Math.min(1, Math.max(0, 1 - (d - 5) / (s.radius - 5)));
  return v * v * (3 - 2 * v);
}
export function strongest(x: number, z: number, hour: number): { station: Station | null; level: number } {
  let station: Station | null = null, level = 0;
  for (const s of STATIONS) {
    if (!onAir(s, hour)) continue;
    const v = signal(s, x, z);
    if (v > level) { level = v; station = s; }
  }
  return { station, level };
}
