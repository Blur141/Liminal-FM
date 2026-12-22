// The tuner. Every station has a signal chain that opens as you walk in; whatever
// is left over is static. Streams are only opened when you get close.
import { Band } from './band.ts';
import { STATIONS, type Station } from '../../shared/stations.ts';
import { onAir, signal } from '../../shared/world.ts';

interface Deck { s: Station; gain: GainNode; filter: BiquadFilterNode; el?: HTMLAudioElement; band?: Band; mode: 'off' | 'opening' | 'live' | 'band'; idle: number; retry: number; fails: number; plain?: boolean; giveUp?: number }

export class Radio {
  ctx: AudioContext | null = null;
  volume = 0.8; muted = false; hiss = true;
  level = 0; beat = 0; station: Station | null = null;
  /** Where voices join: past the music's own volume, so they stay clear. */ voices!: GainNode; duck = 0; private ducked = 0;
  private master!: GainNode; private sfx!: GainNode; private meter!: AnalyserNode; private bins!: Uint8Array<ArrayBuffer>; private decks: Deck[] = [];
  private noise!: GainNode; private noiseTone!: BiquadFilterNode; private rain!: GainNode; private train!: GainNode; private avg = 0.2; private engine!: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode; skid: GainNode }; private crackle!: AudioBuffer;
  constructor(private now: () => number, private streams: boolean) {}

  /** Must be called from a tap or key press: browsers keep audio shut until then. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!C) return;
    const c = this.ctx = new C({ latencyHint: 'interactive' }); void c.resume();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3;
    this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(comp).connect(c.destination); this.voices = c.createGain(); this.voices.connect(comp); this.sfx = c.createGain(); this.sfx.connect(comp);
    this.meter = c.createAnalyser(); this.meter.fftSize = 256; this.meter.smoothingTimeConstant = 0.55; this.bins = new Uint8Array(this.meter.frequencyBinCount);
    for (const s of STATIONS) { const gain = c.createGain(), filter = c.createBiquadFilter(); gain.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 500; filter.connect(gain); gain.connect(this.master); gain.connect(this.meter); this.decks.push({ s, gain, filter, mode: 'off', idle: 0, retry: 0, fails: 0 }); }
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.985 + w * 0.09; d[i] = w * 0.28 + b * 0.75 + (Math.random() < 0.00035 ? (Math.random() * 2 - 1) * 1.6 : 0); }
    this.crackle = buf;
    { const a = c.createOscillator(), b2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), n = c.createBufferSource(), nf = c.createBiquadFilter(), skid = c.createGain(); a.type = 'sawtooth'; b2.type = 'square'; a.frequency.value = 40; b2.frequency.value = 20; f.type = 'lowpass'; f.frequency.value = 240; g.gain.value = 0; a.connect(f); b2.connect(f); f.connect(g).connect(this.sfx); a.start(); b2.start(); n.buffer = buf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 2100; nf.Q.value = 3; skid.gain.value = 0; n.connect(nf).connect(skid).connect(this.sfx); n.start(); this.engine = { a, b: b2, f, g, skid }; }
    const loop = (type: BiquadFilterType, f: number) => { const n = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); n.buffer = buf; n.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = 0.7; g.gain.value = 0; n.connect(fl).connect(g).connect(this.master); n.start(); return [g, fl] as const; };
    [this.noise, this.noiseTone] = loop('bandpass', 1500); [this.rain] = loop('lowpass', 2600); [this.train] = loop('lowpass', 240);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void c.resume(); });
  }
  /** `quiet`: try the stream again behind the house band, and only swap once it is really playing. */
  private open(k: Deck, quiet = false) {
    const c = this.ctx!;
    if (!this.streams) return this.useBand(k);
    if (!quiet) k.mode = 'opening';
    const el = k.el = new Audio(); if (!k.plain) el.crossOrigin = 'anonymous'; el.preload = 'none'; el.src = `https://${k.fails % 2 ? 'ice2' : 'ice1'}.somafm.com/${k.s.channel}-128-mp3`;
    // Plain mode: the stream refused cross-origin use, so it can't pass through the filter and is mixed by volume alone.
    if (k.plain) el.volume = 0; else c.createMediaElementSource(el).connect(k.filter);
    const fail = () => { if (k.el !== el) return; if (!k.plain && k.mode === 'opening') { this.shut(k); k.plain = true; return this.open(k); } k.plain = false; k.fails++; this.shut(k, true); this.useBand(k); k.retry = performance.now() + 45_000; };
    el.addEventListener('playing', () => { if (k.el === el) { clearTimeout(k.giveUp); k.band?.stop(); k.mode = 'live'; } }); el.addEventListener('error', fail); el.addEventListener('ended', fail);
    el.play().catch((e: Error) => { if (e.name !== 'AbortError') fail(); }); k.giveUp = window.setTimeout(() => { if (k.mode !== 'live') fail(); }, 12_000);
  }
  private useBand(k: Deck) { k.band ??= new Band(this.ctx!, k.filter, k.s.id, this.now); k.band.start(); k.mode = 'band'; }
  private shut(k: Deck, keepBand = false) { clearTimeout(k.giveUp); if (!keepBand) k.band?.stop(); if (k.el) { const el = k.el; k.el = undefined; el.pause(); el.removeAttribute('src'); el.load(); } k.mode = 'off'; }
  /** Live from SomaFM, or the house band standing in. */
  source(id: string) { return this.decks.find((k) => k.s.id === id)?.mode ?? 'off'; }

  update(x: number, z: number, hour: number, dt: number, rain: number, train: number, inCar = false) {
    // A car radio has a proper aerial: it always holds on to the nearest station, a little muffled.
    let hold: Station | null = null; if (inCar) { let bd = 1e9; for (const s of STATIONS) { const d = Math.hypot(x - s.x, z - s.z) - s.radius * 0.5; if (!s.hidden && onAir(s, hour) && d < bd) { bd = d; hold = s; } } }
    let best: Station | null = null, top = 0; const lv: [Deck | null, number][] = [];
    STATIONS.forEach((s, i) => { const v = onAir(s, hour) ? Math.max(signal(s, x, z), s === hold ? 0.5 : 0) : 0; if (v > top) { top = v; best = s; } lv.push([this.decks[i] ?? null, v]); });
    this.station = best; this.level = top; const c = this.ctx; if (!c) { this.beat = 0.5 + 0.5 * Math.sin(performance.now() / 240); return; }
    const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.18) => p.setTargetAtTime(v, t, k);
    this.ducked += ((this.duck > 0.04 ? 1 : 0) - this.ducked) * Math.min(1, dt * (this.duck > 0.04 ? 9 : 1.4)); const vol = this.muted ? 0 : this.volume ** 1.5; set(this.master.gain, vol * (1 - 0.62 * this.ducked), 0.08); set(this.sfx.gain, this.muted ? 0 : Math.max(0.25, this.volume) ** 1.5, 0.08);
    for (const [k, v] of lv) {
      if (!k) continue; if (k.plain && k.el) k.el.volume = this.muted ? 0 : Math.min(1, v * this.volume ** 1.5 * 0.85 * (1 - 0.62 * this.ducked)); set(k.gain.gain, v * (k.mode === 'band' ? 0.95 : 0.85)); set(k.filter.frequency, 420 + 17_000 * v ** 2.2);
      if (v > 0.004) { k.idle = 0; if (k.mode === 'off') this.open(k); else if (k.mode === 'band' && this.streams && !k.el && k.retry < performance.now()) this.open(k, true); }
      else if (k.mode !== 'off' && (k.idle += dt) > 6) this.shut(k);
    }
    const opening = this.decks.some((k) => k.mode === 'opening' && k.gain.gain.value > 0.05) ? 0.5 : 0, st = this.hiss ? Math.max((1 - top) ** 1.6, opening) : 0;
    set(this.noise.gain, st * 0.05); set(this.noiseTone.frequency, 900 + 1500 * (0.5 + 0.5 * Math.sin(x * 0.31 + z * 0.23))); set(this.rain.gain, rain * 0.13, 0.6); set(this.train.gain, train * 0.9, 0.25);
    this.meter.getByteFrequencyData(this.bins); if (this.decks.some((k) => k.plain && k.mode === 'live' && k.s === best)) { this.beat = 0.4 + 0.35 * Math.sin(performance.now() / 260); return; } let e = 0; for (let i = 1; i < 9; i++) e += this.bins[i] / 255; e /= 8; this.avg += (e - this.avg) * Math.min(1, dt * 1.2); const hit = Math.max(0, Math.min(1, (e - this.avg) * 6 + e * 0.35)); this.beat += (hit - this.beat) * Math.min(1, dt * (hit > this.beat ? 26 : 8));
  }
  /** Small sounds of the interface, tuned to a chord so they never clash. */
  blip(kind: 'step' | 'pop' | 'card' | 'purr' | 'ui', far = 0) {
    const c = this.ctx; if (!c || this.muted) return; const t = c.currentTime, one = (f: number, at: number, len: number, g: number, type: OscillatorType = 'sine') => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0.0001, t + at); a.gain.linearRampToValueAtTime(g * Math.max(0.05, 1 - far / 24), t + at + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(a).connect(this.sfx); o.start(t + at); o.stop(t + at + len + 0.02); };
    if (kind === 'step') one(90 + Math.random() * 40, 0, 0.05, 0.05, 'triangle'); else if (kind === 'pop') { one(520, 0, 0.12, 0.09); one(780, 0.05, 0.14, 0.07); } else if (kind === 'ui') one(660, 0, 0.06, 0.04); else if (kind === 'card') [392, 523, 659, 784, 1047].forEach((f, i) => one(f, i * 0.085, 0.7, 0.08)); else for (let i = 0; i < 26; i++) one(46 + (i % 2) * 5, i * 0.045, 0.045, 0.16, 'sawtooth');
  }
  /** One engine's worth of sound: the car that matters most to you. `speed` 0..1, `gain` 0 when there is none. */
  motor(speed: number, gain: number, skid: number) { const c = this.ctx; if (!c) return; const t = c.currentTime, e = this.engine, gear = (speed * 3.2) % 1, hz = 34 + speed * 46 + gear * 26; e.a.frequency.setTargetAtTime(hz, t, 0.05); e.b.frequency.setTargetAtTime(hz / 2, t, 0.05); e.f.frequency.setTargetAtTime(190 + speed * 620, t, 0.08); e.g.gain.setTargetAtTime(gain * (0.1 + speed * 0.1), t, 0.1); e.skid.gain.setTargetAtTime(skid * gain * 0.35, t, 0.05); }
  /** Cartoon noises. `far` is how many steps away it happened. */
  bang(kind: 'jump' | 'flip' | 'whiff' | 'punch' | 'ko' | 'floor' | 'clap' | 'yowl' | 'yelp' | 'woof' | 'zap' | 'boot' | 'boing' | 'honk' | 'crash' | 'door', far = 0) {
    const c = this.ctx, k = Math.max(0, 1 - far / 26); if (!c || this.muted || !k) return; const t = c.currentTime;
    const slide = (type: OscillatorType, f0: number, f1: number, at: number, len: number, g: number, vib = 0) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(f1, t + at + len); if (vib) { const l = c.createOscillator(), d = c.createGain(); l.frequency.value = vib; d.gain.value = f0 * 0.09; l.connect(d).connect(o.frequency); l.start(t + at); l.stop(t + at + len); } a.gain.setValueAtTime(0.0001, t + at); a.gain.linearRampToValueAtTime(g * k, t + at + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(a).connect(this.sfx); o.start(t + at); o.stop(t + at + len + 0.02); };
    const puff = (f: number, q: number, at: number, len: number, g: number, f1 = f) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.crackle; b.type = 'bandpass'; b.frequency.setValueAtTime(f, t + at); b.frequency.exponentialRampToValueAtTime(f1, t + at + len); b.Q.value = q; a.gain.setValueAtTime(g * k, t + at); a.gain.exponentialRampToValueAtTime(0.0001, t + at + len); s.connect(b).connect(a).connect(this.sfx); s.start(t + at, Math.random() * 2); s.stop(t + at + len + 0.02); };
    switch (kind) {
      case 'jump': slide('sine', 210, 480, 0, 0.17, 0.13); break; case 'flip': slide('sine', 300, 1100, 0, 0.34, 0.12); break; case 'boing': slide('triangle', 130, 420, 0, 0.32, 0.2, 17); break;
      case 'honk': for (const [f, at, len] of [[370, 0, 0.12], [466, 0, 0.12], [370, 0.17, 0.3], [466, 0.17, 0.3]]) { slide('square', f, f * 0.99, at, len, 0.07); slide('sawtooth', f, f * 0.99, at, len, 0.05); } break;
      case 'crash': puff(700, 0.5, 0, 0.35, 2.2, 240); slide('sine', 120, 40, 0, 0.25, 0.6); puff(4200, 4, 0.03, 0.3, 0.8); break; case 'door': slide('sine', 160, 75, 0, 0.1, 0.4); puff(1500, 1, 0, 0.05, 0.8); break;
      case 'whiff': puff(900, 1.2, 0, 0.15, 0.5, 2600); break; case 'punch': puff(1900, 0.8, 0, 0.07, 1.5); slide('sine', 190, 58, 0, 0.17, 0.55); break;
      case 'ko': puff(1300, 0.6, 0, 0.16, 2); slide('sine', 150, 38, 0, 0.36, 0.7); slide('triangle', 1250, 190, 0.12, 0.75, 0.13, 7); break; case 'floor': slide('sine', 95, 40, 0, 0.2, 0.55); puff(500, 0.7, 0, 0.14, 0.9); break;
      case 'clap': puff(2400, 1.1, 0, 0.09, 1.9); slide('triangle', 880, 1320, 0.05, 0.25, 0.09); break; case 'boot': slide('sine', 170, 70, 0, 0.14, 0.5); puff(800, 1, 0, 0.06, 0.9); break;
      case 'yowl': slide('sawtooth', 560, 1050, 0, 0.2, 0.09, 13); slide('sawtooth', 1050, 380, 0.19, 0.5, 0.09, 13); break; case 'yelp': slide('triangle', 700, 1350, 0, 0.1, 0.22); slide('triangle', 1250, 620, 0.12, 0.16, 0.2); break;
      case 'woof': for (const at of [0, 0.21]) { slide('sawtooth', 290, 135, at, 0.12, 0.17); puff(650, 1.5, at, 0.1, 0.8); } break; case 'zap': puff(3800, 3, 0, 0.3, 2.4); slide('square', 90, 60, 0, 0.32, 0.13, 40); slide('square', 1900, 300, 0, 0.2, 0.06); break;
    }
  }
}
