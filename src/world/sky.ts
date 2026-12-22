// Light for every hour of the city day, and the weather that falls through it.
import * as THREE from 'three';
import type { Weather } from '../../shared/world.ts';

interface Key { h: number; fog: string; sky: string; bounce: string; hemi: number; sun: string; power: number; elev: number; az: number; night: number; deep: string; glint: string }
const KEYS: Key[] = [
  { h: 0,    fog: '#1d4048', sky: '#6ea3ad', bounce: '#274246', hemi: 1.2, sun: '#a9d6e0', power: 0.75, elev: 52, az: 150, night: 1,    deep: '#12343c', glint: '#3f7f88' },
  { h: 4.6,  fog: '#234a52', sky: '#7aa9b0', bounce: '#33494a', hemi: 1.2, sun: '#b6d8dc', power: 0.7,  elev: 40, az: 160, night: 1,    deep: '#173c44', glint: '#4a8790' },
  { h: 6.2,  fog: '#eab9a6', sky: '#e6c9c4', bounce: '#8f7468', hemi: 1.6,  sun: '#ffc09a', power: 2.0,  elev: 20, az: 60,  night: 0.45, deep: '#7f99a0', glint: '#ffd9c2' },
  { h: 8.5,  fog: '#cfe5e2', sky: '#e5f3f2', bounce: '#b0a48e', hemi: 2.0,  sun: '#fff0d4', power: 2.7,  elev: 42, az: 78,  night: 0,    deep: '#5fa9b3', glint: '#d9f7f3' },
  { h: 13,   fog: '#c5e4e6', sky: '#e9f6f6', bounce: '#b5a98f', hemi: 2.1,  sun: '#fff6e2', power: 2.8,  elev: 58, az: 110, night: 0,    deep: '#4ea3b0', glint: '#d2f5f3' },
  { h: 16.8, fog: '#f2d3ae', sky: '#f3dfc6', bounce: '#a98f72', hemi: 1.8,  sun: '#ffd79a', power: 2.8,  elev: 32, az: 24,  night: 0.05, deep: '#6f9fa0', glint: '#ffe9bf' },
  { h: 18.6, fog: '#e58f78', sky: '#d99aa0', bounce: '#7a5658', hemi: 1.35, sun: '#ff9a62', power: 2.2,  elev: 16, az: 14,  night: 0.5,  deep: '#74646f', glint: '#ffb48c' },
  { h: 20,   fog: '#5c6277', sky: '#8a93ad', bounce: '#40474f', hemi: 1.05, sun: '#c3b4d6', power: 0.9,  elev: 34, az: 140, night: 0.88, deep: '#33505f', glint: '#8f97ad' },
  { h: 21.5, fog: '#214750', sky: '#6ea3ad', bounce: '#274246', hemi: 1.2, sun: '#a9d6e0', power: 0.75, elev: 48, az: 146, night: 1,    deep: '#153a43', glint: '#458891' },
  { h: 24,   fog: '#1d4048', sky: '#6ea3ad', bounce: '#274246', hemi: 1.2, sun: '#a9d6e0', power: 0.75, elev: 52, az: 150, night: 1,    deep: '#12343c', glint: '#3f7f88' },
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Sky {
  hemi = new THREE.HemisphereLight(); sun = new THREE.DirectionalLight();
  fog = new THREE.Fog('#c5e4e6', 60, 130);
  deep = new THREE.Color(); glint = new THREE.Color(); night = 0; wet = 0; rainNow = 0;
  private a = new THREE.Color(); private b = new THREE.Color(); private grey = new THREE.Color();
  private haze = 0;
  private rain: THREE.LineSegments; private rainMat: THREE.ShaderMaterial;
  private splash: THREE.InstancedMesh; private drops: { x: number; z: number; t: number }[] = [];

  constructor(scene: THREE.Scene, small: boolean) {
    scene.fog = this.fog; scene.background = this.fog.color;
    const { sun } = this; sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    const c = sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 130; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
    scene.add(this.hemi, sun, sun.target);
    const N = small ? 900 : 1700, pos = new Float32Array(N * 6), seed = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const x = Math.random(), z = Math.random(), y = Math.random(); pos.set([x, y, z, x, y, z], i * 6); seed[i * 2] = 0; seed[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.BufferAttribute(seed, 1));
    // Drops live in a box that follows the camera but stay fixed in the world, so walking feels like walking through it.
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { at: { value: new THREE.Vector3() }, t: { value: 0 }, amount: { value: 0 }, station: { value: 1 }, col: { value: new THREE.Color('#dff4fb') } },
      vertexShader: `attribute float end; varying float a; uniform vec3 at; uniform float t,amount,station;
        void main(){ vec3 B=vec3(54.,24.,54.); vec3 p=position*B; p.y=mod(p.y-t*30.,B.y); p.x=mod(p.x-at.x,B.x)-B.x*.5+at.x; p.z=mod(p.z-at.z,B.z)-B.z*.5+at.z;
          float in_=step(abs(p.x),20.5)*step(-45.,p.z)*step(p.z,-19.5)*station; float keep=step(fract(position.x*91.7),max(amount,in_*.8));
          a=keep*(1.-end*.85)*.5; p.y+=end*.95; p.x-=end*.12; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: 'varying float a; uniform vec3 col; void main(){ if(a<.01) discard; gl_FragColor=vec4(col,a); }',
    });
    this.rain = new THREE.LineSegments(g, this.rainMat); this.rain.frustumCulled = false; this.rain.renderOrder = 5; scene.add(this.rain);
    const S = small ? 40 : 90; this.splash = new THREE.InstancedMesh(new THREE.RingGeometry(0.8, 1, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e6f8fd', transparent: true, opacity: 0.4, depthWrite: false }), S); this.splash.frustumCulled = false; this.splash.renderOrder = 3; scene.add(this.splash);
    for (let i = 0; i < S; i++) this.drops.push({ x: 0, z: 0, t: Math.random() });
  }
  update(hour: number, weather: Weather, t: number, dt: number, at: THREE.Vector3, dist: number) {
    let i = 1; while (KEYS[i].h < hour) i++; const p = KEYS[i - 1], q = KEYS[i], k = (hour - p.h) / (q.h - p.h);
    const col = (out: THREE.Color, x: string, y: string) => out.set(x).lerp(this.b.set(y), k);
    const want = weather === 'rain' ? 1 : weather === 'drizzle' ? 0.4 : 0, slow = Math.min(1, dt * 0.35), snap = dt > 1 ? 1 : slow;
    this.rainNow += (want - this.rainNow) * snap; const nearStation = Math.abs(at.x) < 24 && at.z < -17 ? 0.8 : 0; this.wet += (Math.max(want, nearStation * 0.6) - this.wet) * Math.min(1, dt * 0.8 + (snap === 1 ? 1 : 0));
    this.haze += ((weather === 'fog' ? 1 : want * 0.35) - this.haze) * snap;
    const dull = this.rainNow * 0.45 + this.haze * 0.25;
    col(this.fog.color, p.fog, q.fog); this.night = mix(p.night, q.night, k); this.grey.set(this.night > 0.6 ? '#2a4a50' : '#aebfbe'); this.fog.color.lerp(this.grey, dull);
    this.fog.near = dist + mix(20, -9, this.haze); this.fog.far = dist + mix(74, 34, this.haze);
    col(this.hemi.color, p.sky, q.sky); col(this.hemi.groundColor, p.bounce, q.bounce); this.hemi.intensity = mix(p.hemi, q.hemi, k);
    col(this.sun.color, p.sun, q.sun); this.sun.intensity = mix(p.power, q.power, k) * (1 - dull * 0.9);
    const e = (mix(p.elev, q.elev, k) * Math.PI) / 180, a = (mix(p.az, q.az, k) * Math.PI) / 180;
    const sx = Math.round(at.x), sz = Math.round(at.z); this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + Math.cos(e) * Math.cos(a) * 60, Math.sin(e) * 60, sz + Math.cos(e) * Math.sin(a) * 60);
    this.sun.target.updateMatrixWorld();
    col(this.deep, p.deep, q.deep).lerp(this.a.copy(this.grey), dull * 0.6); col(this.glint, p.glint, q.glint);
    const u = this.rainMat.uniforms; u.at.value.copy(at); u.t.value = t; u.amount.value = this.rainNow;
    const m = new THREE.Matrix4(); this.drops.forEach((d, n) => { d.t += dt * 2.6; if (d.t > 1) { d.t = Math.random() * 0.2; d.x = at.x + (Math.random() - 0.5) * 44; d.z = at.z + (Math.random() - 0.5) * 44; } const wet = Math.random() < 2 && (this.rainNow > 0.15 || (Math.abs(d.x) < 20 && d.z < -20 && d.z > -38)); const s = wet ? d.t * 0.34 : 0; m.makeScale(s, 1, s).setPosition(d.x, 0.11, d.z); this.splash.setMatrixAt(n, m); }); this.splash.instanceMatrix.needsUpdate = true;
  }
}
