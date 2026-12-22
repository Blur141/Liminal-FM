import type { Look } from './world.ts';
import type { Action } from './play.ts';
import type { CarState } from './cars.ts';

export interface PlayerState { id: string; name: string; look: Look; x: number; z: number; r: number; a: number; s: number; v?: boolean }
export interface Note { id: string; s: string; name: string; c: number; m: string; ts: number }
/** id, x, z, facing, action, station index (-1 = static) */
export type Move = [string, number, number, number, number, number];

export type ClientMsg =
  | { t: 'hi'; name: string; look: Look; room: string; x: number; z: number }
  | { t: 'm'; x: number; z: number; r: number; a: number; s: number }
  | { t: 'look'; name: string; look: Look }
  | { t: 'say'; m: string }
  | { t: 'emo'; e: string }
  | { t: 'notes'; s: string }
  | { t: 'note'; s: string; m: string }
  | { t: 'act'; a: Action }
  | { t: 'mic'; on: boolean }          // my microphone is open
  | { t: 'ear'; on: boolean }          // send me other people's voices
  | { t: 'calm'; on: boolean }         // leave me out of the punching
  | { t: 'ping'; c: number };
// Voice travels beside these as binary frames: 324 bytes up; the speaker's id (5 bytes) + 324 down.
export const VOICE_FRAME = 324, VOICE_ID = 5;

export type ServerMsg =
  | { t: 'hi'; id: string; now: number; room: string; players: PlayerState[]; voice: boolean; ball: Extract<Action, { k: 'ball' }> | null; cars: CarState[] }
  | { t: 'full'; room: string }
  | { t: 'in'; p: PlayerState }
  | { t: 'out'; id: string }
  | { t: 's'; p: Move[] }
  | { t: 'look'; id: string; name: string; look: Look }
  | { t: 'say'; id: string; m: string }
  | { t: 'emo'; id: string; e: string }
  | { t: 'notes'; s: string; n: Note[] }
  | { t: 'note'; n: Note }
  | { t: 'act'; id: string; a: Action }
  | { t: 'mic'; id: string; on: boolean }
  | { t: 'pong'; c: number; now: number };

// eslint-disable-next-line no-control-regex
const JUNK = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;
export const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? [...v.replace(JUNK, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '';
export const cleanRoom = (v: unknown) =>
  typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) : '';
export const PUBLIC_ROOM = 'city';
