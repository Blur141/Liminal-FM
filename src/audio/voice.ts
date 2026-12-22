// Talking to whoever is standing next to you. The microphone is thinned to 16 kHz,
// packed at 4 bits a sample and sent only while you are actually speaking; the
// server passes it to people in earshot. Works the same in every browser.
import { VOICE_FRAME } from '../../shared/protocol.ts';
import { loudness } from '../../shared/play.ts';
import type { Radio } from './radio.ts';

const RATE = 16_000, N = 640;                        // 40 ms
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const TURN = [-1, -1, -1, -1, 2, 4, 6, 8], pin = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** IMA ADPCM. Every frame carries its own starting point, so a lost one costs 40 ms and no more. */
export class Packer {
  private last = 0; private idx = 0;
  pack(pcm: Float32Array): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(VOICE_FRAME); out[0] = this.last & 255; out[1] = (this.last >> 8) & 255; out[2] = this.idx;
    for (let i = 0; i < N; i++) {
      const s = pin(Math.round(pcm[i] * 32767), -32768, 32767), step = STEPS[this.idx]; let d = s - this.last, c = 0; if (d < 0) { c = 8; d = -d; } let v = step >> 3;
      if (d >= step) { c |= 4; d -= step; v += step; } if (d >= step >> 1) { c |= 2; d -= step >> 1; v += step >> 1; } if (d >= step >> 2) { c |= 1; v += step >> 2; }
      this.last = pin(this.last + (c & 8 ? -v : v), -32768, 32767); this.idx = pin(this.idx + TURN[c & 7], 0, 88); out[4 + (i >> 1)] |= i & 1 ? c << 4 : c;
    } return out;
  }
}
export function unpack(b: Uint8Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(N); let last = ((b[0] | (b[1] << 8)) << 16) >> 16, idx = pin(b[2], 0, 88);
  for (let i = 0; i < N; i++) { const c = i & 1 ? b[4 + (i >> 1)] >> 4 : b[4 + (i >> 1)] & 15, step = STEPS[idx]; let v = step >> 3; if (c & 4) v += step; if (c & 2) v += step >> 1; if (c & 1) v += step >> 2; last = pin(last + (c & 8 ? -v : v), -32768, 32767); idx = pin(idx + TURN[c & 7], 0, 88); out[i] = last / 32768; }
  return out;
}

const WORKLET = `
class Mic extends AudioWorkletProcessor { constructor(){super();this.a=0;this.n=0;this.p=0;this.o=new Float32Array(${N});this.k=0;}
  process(i){const c=i[0][0];if(c){const r=${RATE}/sampleRate;for(let j=0;j<c.length;j++){this.a+=c[j];this.n++;this.p+=r;if(this.p>=1){this.p-=1;this.o[this.k++]=this.a/this.n;this.a=0;this.n=0;if(this.k===${N}){this.port.postMessage(this.o,[this.o.buffer]);this.o=new Float32Array(${N});this.k=0;}}}}return true;}}
registerProcessor('lfm-mic',Mic);
class Ear extends AudioWorkletProcessor { constructor(){super();this.b=new Float32Array(32768);this.w=0;this.r=0;this.f=0;this.on=false;this.q=0;this.h=0;this.live=true;
    this.port.onmessage=e=>{if(!e.data){this.live=false;return}for(const v of e.data)this.b[this.w++&32767]=v;this.q=0;if(this.w-this.r>9600)this.r=this.w-1920;};}
  process(_,o){const c=o[0][0],s=${RATE}/sampleRate;this.q++;if(!this.on&&this.w>this.r&&(this.w-this.r>=1920||this.q>50)){this.on=true;this.f=0;}
    for(let j=0;j<c.length;j++){let v=0;if(this.on){if(this.w-this.r<3){this.on=false;this.r=this.w;}else{const a=this.b[this.r&32767],d=this.b[(this.r+1)&32767];v=a+(d-a)*this.f;this.f+=s;while(this.f>=1){this.f-=1;this.r++;}}}this.h+=(v-this.h)*(this.on?.75:.05);c[j]=this.h;}
    for(let k=1;k<o[0].length;k++)o[0][k].set(c);return this.live;}}
registerProcessor('lfm-ear',Ear);`;

interface Speaker { node: AudioWorkletNode; gain: GainNode; pan: StereoPannerNode; until: number; level: number }
export class Voice {
  /** Is our own microphone open? */ on = false; level = 0; volume = 1; hearing = true;
  private people = new Map<string, Speaker>(); private ready: Promise<void> | null = null; private stream: MediaStream | null = null; private mic: AudioWorkletNode | null = null; private src: MediaStreamAudioSourceNode | null = null;
  private pack = new Packer(); private floor = 0.004; private hold = 0; private before: Float32Array | null = null;
  constructor(private radio: Radio, private send: (f: Uint8Array<ArrayBuffer>) => void) {}
  private load() { const c = this.radio.ctx!; return this.ready ??= c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))).catch((e) => { this.ready = null; throw e; }); }

  /** Returns a sentence for the person if it didn't work, null if it did. */
  async open(): Promise<string | null> {
    const c = this.radio.ctx; if (!c?.audioWorklet || !navigator.mediaDevices?.getUserMedia) return 'This browser can’t use the microphone here.';
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { const n = (e as Error).name; return n === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in your browser, then try again.' : n === 'NotFoundError' ? 'No microphone found.' : 'The microphone didn’t start. Is another app using it?'; }
    try { await this.load(); this.src = c.createMediaStreamSource(this.stream); this.mic = new AudioWorkletNode(c, 'lfm-mic'); const quiet = c.createGain(); quiet.gain.value = 0; this.src.connect(this.mic).connect(quiet).connect(c.destination); this.mic.port.onmessage = (e) => this.said(e.data as Float32Array); }
    catch { this.close(); return 'Voice could not start in this browser.'; }
    this.stream.getTracks()[0].addEventListener('ended', () => { if (this.on) { this.close(); this.onLost(); } }); this.on = true; return null;
  }
  onLost = () => {};
  close() { this.on = false; this.level = 0; this.hold = 0; this.before = null; this.stream?.getTracks().forEach((t) => t.stop()); this.src?.disconnect(); this.mic?.disconnect(); this.stream = this.mic = this.src = null; }
  private said(f: Float32Array) {
    let e = 0; for (const v of f) e += v * v; const r = Math.sqrt(e / N); this.floor += (r - this.floor) * (r < this.floor ? 0.2 : 0.004);
    const loud = r > Math.max(0.009, this.floor * 2.4); this.level = Math.max(loud ? Math.min(1, r * 9) : 0, this.level * 0.7);
    if (loud) { if (!this.hold && this.before) this.send(this.pack.pack(this.before)); this.hold = 12; } else if (this.hold) this.hold--;
    if (this.hold) { this.send(this.pack.pack(f)); this.before = null; } else this.before = f;
  }

  hear(id: string, frame: Uint8Array) {
    const c = this.radio.ctx; if (!c || !this.hearing || frame.length !== VOICE_FRAME) return; const pcm = unpack(frame); let s = this.people.get(id);
    if (!s) { void this.load().then(() => { if (this.people.has(id)) return; const node = new AudioWorkletNode(c, 'lfm-ear', { numberOfInputs: 0, outputChannelCount: [1] }), gain = c.createGain(), pan = c.createStereoPanner(), lo = c.createBiquadFilter(), hi = c.createBiquadFilter(); lo.type = 'highpass'; lo.frequency.value = 130; hi.type = 'lowpass'; hi.frequency.value = 6500; gain.gain.value = 0; node.connect(lo).connect(hi).connect(gain).connect(pan).connect(this.radio.voices); this.people.set(id, { node, gain, pan, until: 0, level: 0 }); this.hear(id, frame); }).catch(() => {}); return; }
    let e = 0; for (const v of pcm) e += v * v; s.level = Math.min(1, Math.sqrt(e / N) * 7); s.until = performance.now() + 220; s.node.port.postMessage(pcm, [pcm.buffer]);
  }
  /** Place each voice where its owner is standing. `dx` is to the right of the screen. */
  place(id: string, dist: number, dx: number, muted: boolean): number {
    const s = this.people.get(id), c = this.radio.ctx; if (!s || !c) return 0; const g = muted || !this.hearing ? 0 : loudness(dist);
    s.gain.gain.setTargetAtTime(g * this.volume * 1.5, c.currentTime, 0.06); s.pan.pan.setTargetAtTime(Math.max(-0.75, Math.min(0.75, dx / 12)), c.currentTime, 0.08); return performance.now() < s.until ? s.level * g : 0;
  }
  drop(id: string) { const s = this.people.get(id); if (!s) return; s.node.port.postMessage(null); s.node.disconnect(); s.pan.disconnect(); this.people.delete(id); }
  clear() { for (const id of [...this.people.keys()]) this.drop(id); }
}
