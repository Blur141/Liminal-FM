// The house band. When a live stream can't be reached, each station plays its own
// music instead: written on the spot, seeded by the bar number, so everyone in the
// room hears the same tune at the same time.
import { hash } from '../../shared/world.ts';

interface Tune { bpm: number; swing?: number; root: number; chords: number[][]; bass: number[]; play: (b: Bar) => void; verb: number }
interface Bar { t: number; beat: number; n: number; chord: number[]; bass: number; r: (k: number) => number; k: Kit; swing: number }
/** Measured, so no station is louder than its neighbours. */
const TRIM: Record<string, number> = { pirate: 0.9, rain: 0.75, cafe: 1.5, lofi: 1.2, neon: 1.1, desert: 1.9, mall: 0.8, midnight: 1.55 };
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

class Kit {
  dry: GainNode; wet: GainNode; private noise: AudioBuffer;
  constructor(public ctx: BaseAudioContext, dest: AudioNode, verb: number, trim: number) {
    const out = ctx.createGain(); out.gain.value = trim; out.connect(dest);
    this.dry = ctx.createGain(); this.dry.connect(out); this.wet = ctx.createGain(); this.wet.gain.value = verb;
    const conv = ctx.createConvolver(), n = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const u = i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.7 - 0.55 * u); d[i] = lp * (1 - u) ** 2.6 * 0.5; } }
    conv.buffer = ir; this.wet.connect(conv).connect(out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  private env(t: number, a: number, peak: number, len: number, hold = 0) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); if (hold) g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + len); g.connect(this.dry); g.connect(this.wet); return g; }
  tone(type: OscillatorType, note: number, t: number, a: number, peak: number, len: number, o: { cut?: number; hold?: number; det?: number; vib?: number; slide?: number } = {}) {
    const end = t + a + (o.hold ?? 0) + len, g = this.env(t, a, peak, len, o.hold); let into: AudioNode = g;
    if (o.cut) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; f.Q.value = 0.8; f.connect(g); into = f; }
    for (const d of o.det ? [-o.det, o.det] : [0]) { const v = this.ctx.createOscillator(); v.type = type; v.detune.value = d; const h = hz(note); if (o.slide) { v.frequency.setValueAtTime(h * 2 ** (o.slide / 12), t); v.frequency.exponentialRampToValueAtTime(h, t + 0.07); } else v.frequency.value = h; if (o.vib) { const l = this.ctx.createOscillator(), lg = this.ctx.createGain(); l.frequency.value = 5.2; lg.gain.value = o.vib; l.connect(lg).connect(v.detune); l.start(t); l.stop(end); } v.connect(into); v.start(t); v.stop(end + 0.02); }
  }
  /** Electric piano: a sine nudged by another sine. */
  keys(note: number, t: number, peak: number, len: number) { const c = this.ctx, h = hz(note), v = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), g = this.env(t, 0.006, peak, len); v.frequency.value = h; m.frequency.value = h; mg.gain.setValueAtTime(h * 1.5, t); mg.gain.exponentialRampToValueAtTime(h * 0.12, t + len * 0.5); m.connect(mg).connect(v.frequency); v.connect(g); v.start(t); m.start(t); v.stop(t + len + 0.05); m.stop(t + len + 0.05); }
  bell(note: number, t: number, peak: number, len: number, ratio = 4) { const c = this.ctx, h = hz(note), v = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), g = this.env(t, 0.003, peak, len); v.frequency.value = h; m.frequency.value = h * ratio; mg.gain.setValueAtTime(h * 0.9, t); mg.gain.exponentialRampToValueAtTime(1, t + len * 0.3); m.connect(mg).connect(v.frequency); v.connect(g); v.start(t); m.start(t); v.stop(t + len + 0.05); m.stop(t + len + 0.05); }
  pad(notes: number[], t: number, len: number, peak: number, cut: number, type: OscillatorType = 'sawtooth') { for (const x of notes) this.tone(type, x, t, len * 0.28, peak, len * 0.42, { cut, hold: len * 0.4, det: 7 }); }
  kick(t: number, peak = 0.7) { const v = this.ctx.createOscillator(), g = this.ctx.createGain(); v.frequency.setValueAtTime(140, t); v.frequency.exponentialRampToValueAtTime(44, t + 0.11); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); v.connect(g).connect(this.dry); v.start(t); v.stop(t + 0.34); }
  hiss(t: number, peak: number, len: number, f: number, type: BiquadFilterType = 'highpass', verb = false) { const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = 0.9; g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(b).connect(g).connect(this.dry); if (verb) g.connect(this.wet); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02); }
  snare(t: number, peak = 0.3, verb = false) { this.hiss(t, peak, 0.17, 1500, 'bandpass', verb); this.tone('triangle', 55, t, 0.002, peak * 0.5, 0.09); }
}
const at = (b: Bar, eighth: number) => b.t + b.beat * (Math.floor(eighth / 2) + (eighth % 2 ? 0.5 + b.swing : 0));

const TUNES: Record<string, Tune> = {
  pirate: { bpm: 122, root: 45, verb: 0.22, bass: [0, 0, 3, -2], chords: [[0, 3, 7, 10], [0, 3, 7, 10], [3, 7, 10, 14], [-2, 2, 5, 9]], play: (b) => {
    for (let i = 0; i < 4; i++) { b.k.kick(b.t + i * b.beat, 0.62); b.k.hiss(b.t + (i + 0.5) * b.beat, 0.1, 0.07, 8000); if (i % 2) b.k.hiss(b.t + i * b.beat, 0.16, 0.13, 1700, 'bandpass', true); }
    for (let i = 0; i < 16; i++) if (b.r(i) < 0.42) b.k.tone('sawtooth', b.bass - 12 + (b.r(i + 40) < 0.25 ? 12 : 0), b.t + (i * b.beat) / 4, 0.004, 0.17, 0.13, { cut: 320 + b.r(i + 9) * 900 });
    for (const e of [1.5, 3]) if (b.n % 4 !== 3) b.chord.forEach((c) => b.k.tone('sawtooth', c + 12, b.t + e * b.beat, 0.008, 0.032, 0.26, { cut: 1500 })); } },
  rain: { bpm: 44, root: 50, verb: 0.9, bass: [0, -4, -7, -5], chords: [[0, 7, 14, 16], [-4, 3, 8, 15], [-7, 0, 5, 12], [-5, 2, 7, 14]], play: (b) => {
    b.k.pad(b.chord, b.t, b.beat * 5, 0.034, 620); b.k.tone('sine', b.bass - 12, b.t, 1.6, 0.17, b.beat * 2, { hold: b.beat * 2 });
    for (let i = 0; i < 4; i++) if (b.r(i) < 0.6) b.k.bell(b.chord[(b.r(i + 7) * 4) | 0] + 24, b.t + (i + b.r(i + 3) * 0.7) * b.beat, 0.045, 3.4, 3.01); } },
  cafe: { bpm: 118, swing: 0.16, root: 53, verb: 0.24, bass: [2, 7, 0, 9], chords: [[2, 5, 9, 12, 16], [5, 9, 11, 16], [4, 7, 11, 14], [1, 4, 7, 10, 14]], play: (b) => {
    const walk = [0, 4, 7, b.r(1) < 0.5 ? 9 : 10]; walk.forEach((w, i) => b.k.tone('triangle', b.bass - 24 + w - (i === 3 && b.r(8) < 0.4 ? 1 : 0) + 12, b.t + i * b.beat, 0.008, 0.34, 0.36, { cut: 700 }));
    for (const e of [0, 2, 3, 4, 6, 7]) b.k.hiss(at(b, e), e % 4 === 2 ? 0.055 : 0.035, 0.16, 6500); b.k.hiss(b.t + b.beat, 0.03, 0.2, 2600, 'bandpass'); b.k.hiss(b.t + 3 * b.beat, 0.03, 0.2, 2600, 'bandpass');
    for (const e of b.r(2) < 0.5 ? [1, 5] : [0, 3]) b.chord.forEach((c) => b.k.keys(c + 0, at(b, e), 0.052, 0.55));
    if (b.n % 8 > 1) for (let e = 0; e < 8; e++) if (b.r(20 + e) < 0.46) b.k.bell(b.chord[(b.r(30 + e) * b.chord.length) | 0] + 12 + (b.r(e + 50) < 0.2 ? 2 : 0), at(b, e), 0.09, 0.8, 4); } },
  lofi: { bpm: 78, swing: 0.1, root: 48, verb: 0.2, bass: [5, 4, 2, 0], chords: [[5, 9, 12, 16], [4, 7, 11, 14], [2, 5, 9, 12, 16], [0, 4, 7, 11, 14]], play: (b) => {
    b.k.kick(b.t, 0.6); b.k.kick(at(b, 5), 0.42); if (b.r(1) < 0.4) b.k.kick(at(b, 3), 0.3); b.k.snare(b.t + b.beat, 0.24); b.k.snare(b.t + 3 * b.beat, 0.24); for (let e = 0; e < 8; e++) b.k.hiss(at(b, e), 0.05 + b.r(e) * 0.03, 0.05, 7000);
    b.chord.forEach((c, i) => { b.k.keys(c + 12, b.t + i * 0.018, 0.085, 1.7); if (b.r(3) < 0.5) b.k.keys(c + 12, at(b, 5) + i * 0.012, 0.05, 0.9); });
    b.k.tone('sine', b.bass - 12, b.t, 0.01, 0.36, 0.8); b.k.tone('sine', b.bass - 12 + (b.r(5) < 0.3 ? 7 : 0), at(b, 5), 0.01, 0.28, 0.5);
    if (b.n % 4 > 1) for (let e = 1; e < 8; e += 1) if (b.r(e + 60) < 0.34) b.k.tone('triangle', b.chord[(b.r(e + 70) * 4) | 0] + 24, at(b, e), 0.01, 0.06, 0.5, { cut: 1900, vib: 9 }); for (let i = 0; i < 6; i++) b.k.hiss(b.t + b.r(i + 90) * 4 * b.beat, 0.022, 0.012, 3500); } },
  neon: { bpm: 104, root: 45, verb: 0.32, bass: [0, -4, 3, -2], chords: [[0, 3, 7, 14], [-4, 0, 3, 7], [3, 7, 10, 14], [-2, 2, 5, 9]], play: (b) => {
    for (const q of [0, 2, 2.75]) b.k.kick(b.t + q * b.beat, 0.6); b.k.snare(b.t + b.beat, 0.26, true); b.k.snare(b.t + 3 * b.beat, 0.26, true); for (let i = 0; i < 8; i++) { b.k.hiss(b.t + (i * b.beat) / 2, 0.045, 0.045, 9000); b.k.tone('sawtooth', b.bass - 12 + (i % 4 === 3 ? 12 : 0), b.t + (i * b.beat) / 2, 0.005, 0.15, 0.2, { cut: 520 }); }
    for (let i = 0; i < 16; i++) if (i % 4 !== 1 || b.r(i) < 0.5) b.k.tone('square', b.chord[(i * 3 + b.n) % 4] + 24 + (i % 8 > 5 ? 12 : 0), b.t + (i * b.beat) / 4, 0.004, 0.032, 0.16, { cut: 1400 + 900 * Math.sin(b.n * 0.8) }); b.k.pad(b.chord.map((c) => c + 12), b.t, b.beat * 4, 0.018, 1100); } },
  desert: { bpm: 96, swing: 0.06, root: 52, verb: 0.42, bass: [0, 0, 5, -5], chords: [[0, 3, 7, 14], [0, 3, 7, 11], [5, 8, 12, 15], [-5, -1, 2, 7]], play: (b) => {
    for (const [e, w] of [[0, 0], [3, 7], [4, 12], [6, 10]]) b.k.tone('triangle', b.bass - 12 + w, at(b, e), 0.006, 0.27, 0.3, { cut: 800 }); for (let e = 0; e < 8; e++) b.k.hiss(at(b, e), e % 2 ? 0.05 : 0.028, 0.06, 5200, 'bandpass'); b.k.kick(b.t, 0.4); b.k.hiss(at(b, 6), 0.07, 0.05, 2300, 'bandpass', true); b.k.hiss(at(b, 2), 0.07, 0.05, 2300, 'bandpass', true);
    b.chord.forEach((c, i) => b.k.keys(c + 12, at(b, 2) + i * 0.02, 0.04, 0.5)); const line = [0, 1, 2, 3, 2, 1]; for (let i = 0; i < 6; i++) if (b.r(i + (b.n % 2) * 20) < 0.52) b.k.tone('sawtooth', b.chord[line[i]] + 12, at(b, i), 0.005, 0.1, 0.9, { cut: 1500, vib: 14, slide: b.r(i + 9) < 0.3 ? -1 : 0 }); } },
  mall: { bpm: 72, root: 49, verb: 0.6, bass: [0, 9, 5, 7], chords: [[0, 4, 7, 11, 14], [-3, 0, 4, 7, 11], [5, 9, 12, 16], [7, 11, 14, 17]], play: (b) => {
    b.k.pad(b.chord.map((c) => c + 12), b.t, b.beat * 4.4, 0.022, 1250); b.k.kick(b.t, 0.5); b.k.kick(b.t + 2.5 * b.beat, 0.4); b.k.snare(b.t + b.beat, 0.24, true); b.k.snare(b.t + 3 * b.beat, 0.24, true); for (let i = 0; i < 8; i++) b.k.hiss(b.t + (i * b.beat) / 2, 0.03, 0.06, 8500);
    b.k.tone('triangle', b.bass - 12 - (b.bass > 54 ? 12 : 0), b.t, 0.02, 0.34, 0.7, { cut: 600, hold: 0.4 }); b.k.tone('triangle', b.bass - 12 - (b.bass > 54 ? 12 : 0), b.t + 2.5 * b.beat, 0.02, 0.28, 0.5, { cut: 600 });
    for (let i = 0; i < 4; i++) if (b.r(i + 11) < 0.62) b.k.tone('sawtooth', b.chord[(b.r(i + 14) * b.chord.length) | 0] + 24, b.t + i * b.beat + (b.r(i) < 0.4 ? b.beat / 2 : 0), 0.05, 0.038, 0.9, { cut: 1700, vib: 16, det: 5, slide: -1 }); if (b.n % 2) [0, 1, 2, 3].forEach((i) => b.k.bell(b.chord[i] + 24, b.t + 3 * b.beat + i * 0.09, 0.045, 1.6, 2)); } },
  midnight: { bpm: 68, swing: 0.14, root: 48, verb: 0.55, bass: [0, 8, 5, 7], chords: [[0, 3, 7, 10, 14], [8, 12, 15, 19], [5, 8, 12, 15], [7, 11, 17, 20]], play: (b) => {
    b.k.tone('triangle', b.bass - 12, b.t, 0.012, 0.36, 0.9, { cut: 500 }); b.k.tone('triangle', b.bass - 12 + 7, b.t + 2 * b.beat, 0.012, 0.28, 0.8, { cut: 500 }); b.k.hiss(b.t + b.beat, 0.05, 0.35, 3000, 'bandpass', true); b.k.hiss(b.t + 3 * b.beat, 0.05, 0.35, 3000, 'bandpass', true); for (const e of [0, 2, 3, 5, 6]) b.k.tone('sine', 62 + (e % 3) * 5, at(b, e), 0.003, 0.06, 0.1, { slide: 5 });
    b.chord.forEach((c, i) => b.k.bell(c + 12, b.t + i * 0.09, 0.07, 2.6, 3)); for (let e = 2; e < 8; e++) if (b.r(e + 5) < 0.38) b.k.bell(b.chord[(b.r(e + 25) * b.chord.length) | 0] + 24, at(b, e), 0.07, 1.7, 4); b.k.pad(b.chord.slice(0, 3), b.t, b.beat * 4.2, 0.016, 700, 'triangle'); } },
};

export class Band {
  private timer = 0; private next = -1; private kit: Kit; private bar: number;
  constructor(private ctx: AudioContext, out: AudioNode, private id: string, private now: () => number) { const t = TUNES[id]; this.kit = new Kit(ctx, out, t.verb, TRIM[id]); this.bar = 240 / t.bpm; }
  get running() { return this.timer !== 0; }
  start() { if (this.timer) return; this.next = -1; this.timer = window.setInterval(() => this.fill(), 120); this.fill(); }
  stop() { clearInterval(this.timer); this.timer = 0; }
  private fill() {
    const wall = this.now() / 1000; if (this.next < 0) this.next = Math.ceil(wall / this.bar);
    while (this.next * this.bar < wall + 0.6) { const lead = this.next * this.bar - wall; if (lead > -0.05) renderBar(this.kit, this.id, this.next, this.ctx.currentTime + Math.max(0.02, lead)); this.next++; }
  }
}
function renderBar(kit: Kit, id: string, n: number, t: number) {
  const u = TUNES[id], i = ((n % 4) + 4) % 4, s = id.length * 7919 + n * 131;
  u.play({ t, beat: 60 / u.bpm, n, k: kit, swing: u.swing ?? 0, chord: u.chords[i].map((c) => c + u.root), bass: u.root + u.bass[i], r: (k) => hash(s + k * 977) });
}
/** For tests: a few bars rendered offline. */
export async function sample(id: string, bars = 4) { const len = (240 / TUNES[id].bpm) * bars, ctx = new OfflineAudioContext(1, Math.ceil(44100 * (len + 1)), 44100), kit = new Kit(ctx, ctx.destination, TUNES[id].verb, TRIM[id]); for (let i = 0; i < bars; i++) renderBar(kit, id, 100 + i, 0.05 + i * (240 / TUNES[id].bpm)); return ctx.startRendering(); }
