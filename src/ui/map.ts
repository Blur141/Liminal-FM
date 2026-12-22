// The paper map, turned to match the way you see the city: up on the map is up on screen.
import { BLOCKS, PIER, ROADS } from '../world/city.ts';
import { STATIONS } from '../../shared/stations.ts';
import { COATS, WORLD, onAir } from '../../shared/world.ts';
import type { Game } from '../game.ts';

const C = Math.SQRT1_2, FLAT = 0.66;
export function drawMap(cv: HTMLCanvasElement, g: Game, heard: Set<string>) {
  const dpr = Math.min(devicePixelRatio, 2), w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d')!, k = Math.min(w / 156, h / 106); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const P = (x: number, z: number): [number, number] => [w / 2 + (x - z) * C * k, h / 2 + (x + z) * C * FLAT * k];
  const quad = (x0: number, x1: number, z0: number, z1: number, col: string) => { c.beginPath(); for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) c.lineTo(...P(x, z)); c.closePath(); c.fillStyle = col; c.fill(); };
  c.fillStyle = '#2f7a86'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffffff17'; c.lineWidth = 1.5;
  for (let y = 12; y < h; y += 22) { c.beginPath(); for (let x = 0; x <= w; x += 14) c.lineTo(x, y + Math.sin(x * 0.045 + y) * 3); c.stroke(); }
  c.save(); c.translate(0, 9); quad(-WORLD.x, WORLD.x, -WORLD.z, 31, '#1d4a52'); quad(-46, WORLD.x, 30, WORLD.z, '#1d4a52'); c.restore();
  for (const r of ROADS) quad(...r, '#4b5557'); quad(-60, -46, 31, 45, '#2f7a86'); for (const [x0, x1, z0, z1, , m] of BLOCKS) quad(x0 + 0.4, x1 - 0.4, z0 + 0.4, z1 - 0.4, m); quad(...PIER, '#a17c58');
  quad(-49, -35.5, -36, -27, '#94593c'); quad(-18, 18, -38, -30.6, '#c5d2cd'); quad(35.5, 51, -37.5, -26.5, '#33253f'); quad(-50, -36.5, -5, 4.5, '#e8efe2'); quad(-13, 13, 23, 40, '#8fd3cb'); quad(37, 49, 20.7, 24.5, '#59506a');
  c.lineWidth = 3; c.strokeStyle = '#d8452e'; const [mx, my] = P(0, -2); c.beginPath(); c.moveTo(mx - 6, my); c.lineTo(mx, my - 26); c.lineTo(mx + 6, my); c.stroke();
  for (const s of STATIONS) {
    if (s.hidden && !heard.has(s.id)) continue; const [x, cy] = P(s.x, s.z), live = onAir(s, g.hour); c.globalAlpha = live ? 1 : 0.55; c.beginPath(); c.ellipse(x, cy, s.radius * k * 0.98, s.radius * FLAT * k * 0.98, 0, 0, 7); c.fillStyle = s.color + '2e'; c.fill(); c.setLineDash([5, 5]); c.lineWidth = 2; c.strokeStyle = s.color; c.stroke(); c.setLineDash([]);
    const y = cy - s.radius * FLAT * k * 0.62; const t1 = s.freq.toFixed(1), small = w < 560; c.textAlign = 'center'; c.font = `400 ${small ? 12 : 15}px Michroma, sans-serif`; const n = live ? s.name : `${s.name}, from 22:00`; const ww = (() => { c.font = `600 ${small ? 12 : 14}px "Instrument Sans Variable", sans-serif`; return c.measureText(small ? s.name.replace(/^The /, '') : n).width; })() + 18, hh = small ? 34 : 42;
    c.beginPath(); c.roundRect(x - ww / 2, y - hh / 2 - 4, ww, hh, 9); c.fillStyle = '#0d1a18eb'; c.fill(); c.fillStyle = '#e8f4ec'; c.fillText(small ? s.name.replace(/^The /, '') : n, x, y + (small ? 8 : 11)); c.font = `400 ${small ? 10 : 12}px Michroma, sans-serif`; c.fillStyle = s.color; c.fillText(t1, x, y - (small ? 7 : 8)); c.globalAlpha = 1;
  }
  for (const v of g.cars) { const [a, b] = P(v.x, v.z); c.beginPath(); c.roundRect(a - 7, b - 4.5, 14, 9, 3); c.fillStyle = v.color; c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#0d1a18'; c.stroke(); }
  const dot = (x: number, z: number, col: string, r: number, name?: string) => { const [a, b] = P(x, z); c.beginPath(); c.arc(a, b, r, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fbf6e9'; c.stroke(); if (name) { c.font = '700 13px "Instrument Sans Variable", sans-serif'; c.lineWidth = 4; c.strokeStyle = '#0d1a18'; c.strokeText(name, a, b - r - 6); c.fillStyle = '#fff'; c.fillText(name, a, b - r - 6); } };
  for (const o of g.others.values()) dot(o.x, o.z, COATS[o.body.look.c], 6, o.name); dot(g.me.x, g.me.z, '#ff5b3a', 8, 'You');
}
export function mapToWorld(cv: HTMLCanvasElement, cx: number, cy: number) { const r = cv.getBoundingClientRect(), k = Math.min(r.width / 156, r.height / 106), u = (cx - r.left - r.width / 2) / (C * k), v = (cy - r.top - r.height / 2) / (C * FLAT * k); return { x: (u + v) / 2, z: (v - u) / 2 }; }
