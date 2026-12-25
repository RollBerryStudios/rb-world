import * as THREE from 'three';
import { mulberry32 } from '../../core/math';
import { qualityProfile } from '../quality';
import type { SmokeAnchor } from '../types';
import { smokeTexture } from './textures';
import { natureUniforms, type Quality } from './uniforms';

const PER_ANCHOR = 22;
const LIFE = 8.5;

/**
 * Kaminrauch: weiche, kamerazugewandte Partikel (instanzierte Quads, EIN Drawcall), die aufsteigen,
 * sich ausdehnen, verblassen und mit dem Wind (Richtung aus natureUniforms.uWindDir) abdriften.
 * Beleuchtung über natureUniforms (Umgebung + Sonne/Mond) und three.js-Nebel.
 */
export class SmokeSystem {
  readonly object: THREE.Object3D;
  private mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private iPos: THREE.InstancedBufferAttribute;
  private iData: THREE.InstancedBufferAttribute; // size, alpha, rot, shade
  private n: number;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private age: Float32Array;
  private life: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private shade: Float32Array;
  private timers: Float32Array;
  private next: Int32Array;
  private rnd = mulberry32(4242);
  /** Partikelbudget (Profil `particles`): weniger, dafür etwas dichtere Wölkchen */
  private rate = 1;
  private alphaGain = 1;

  constructor(private anchors: SmokeAnchor[]) {
    this.n = Math.max(1, anchors.length * PER_ANCHOR);
    const n = this.n;
    this.px = new Float32Array(n);
    this.py = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.age = new Float32Array(n).fill(1e9);
    this.life = new Float32Array(n).fill(LIFE);
    this.rot = new Float32Array(n);
    this.spin = new Float32Array(n);
    this.shade = new Float32Array(n);
    this.timers = new Float32Array(anchors.length);
    this.next = new Int32Array(anchors.length);
    for (let i = 0; i < anchors.length; i++) this.timers[i] = this.rnd() * 0.5;

    this.geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.iData = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.iPos.setUsage(THREE.DynamicDrawUsage);
    this.iData.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.iPos);
    this.geo.setAttribute('iData', this.iData);
    this.geo.instanceCount = n;

    const U = natureUniforms;
    const mat = new THREE.ShaderMaterial({
      name: 'ChimneySmoke',
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uMap: { value: smokeTexture() },
        uAmbient: U.uAmbient,
        uSunColor: U.uSunColor,
        uSunDir: U.uSunDir,
      },
      vertexShader: /* glsl */ `
        attribute vec3 iPos;
        attribute vec4 iData;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vShade;
        varying float vUp;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vAlpha = iData.y;
          vShade = iData.w;
          float c = cos(iData.z), s = sin(iData.z);
          vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iData.x;
          vUp = position.y + 0.5;
          vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
          mvPosition.xy += q;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uAmbient;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vShade;
        varying float vUp;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          vec4 t = texture2D(uMap, vUv);
          float a = t.a * vAlpha;
          if (a < 0.004) discard;
          vec3 base = vec3(0.86, 0.85, 0.84) * vShade * t.rgb;
          vec3 irr = uAmbient * 1.15 + uSunColor * (0.45 + 0.35 * vUp) * max(uSunDir.y + 0.15, 0.0);
          vec3 col = base * irr * RECIPROCAL_PI;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'smoke';
    this.mesh.frustumCulled = false;
    // Positionen kommen als Weltkoordinaten aus iPos → Objektmatrix bleibt die Einheitsmatrix
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 10;
    this.object = this.mesh;
    // Vorlauf, damit von Beginn an Rauch steht
    for (let i = 0; i < 70; i++) this.update(0.12, 0.4);
  }

  private emit(a: number) {
    const anc = this.anchors[a];
    const slot = a * PER_ANCHOR + this.next[a];
    this.next[a] = (this.next[a] + 1) % PER_ANCHOR;
    const r = this.rnd;
    const s = anc.scale;
    this.px[slot] = anc.pos.x + (r() - 0.5) * 0.15 * s;
    this.py[slot] = anc.pos.y + 0.1;
    this.pz[slot] = anc.pos.z + (r() - 0.5) * 0.15 * s;
    this.vx[slot] = (r() - 0.5) * 0.12;
    this.vy[slot] = 0.75 + r() * 0.35;
    this.vz[slot] = (r() - 0.5) * 0.12;
    this.age[slot] = 0;
    this.life[slot] = LIFE * (0.75 + r() * 0.4) * (0.8 + 0.2 * s);
    this.rot[slot] = r() * Math.PI * 2;
    this.spin[slot] = (r() - 0.5) * 0.35;
    this.shade[slot] = 0.85 + r() * 0.25;
  }

  /** Qualitätsstufe: Ausstoßrate nach Partikelbudget (Puffergröße bleibt) */
  setQuality(q: Quality): void {
    const p = Math.min(1, Math.max(0.25, qualityProfile(q).particles));
    this.rate = p;
    this.alphaGain = Math.min(1.35, 1 / Math.sqrt(p));
  }

  /** dt in Sekunden, wind 0..1 (Stärke; Richtung aus natureUniforms.uWindDir) */
  update(dt: number, wind: number): void {
    const dir = natureUniforms.uWindDir.value;
    const windSpeed = 0.25 + wind * 1.4;
    for (let a = 0; a < this.anchors.length; a++) {
      this.timers[a] -= dt;
      const interval = 0.38 / Math.sqrt(Math.max(0.3, this.anchors[a].scale)) / this.rate;
      let guard = 0;
      while (this.timers[a] <= 0 && guard++ < 4) {
        this.timers[a] += interval * (0.8 + this.rnd() * 0.4);
        this.emit(a);
      }
    }
    const P = this.iPos.array as Float32Array;
    const D = this.iData.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt);
      const life = this.life[i];
      if (age >= life) {
        D[i * 4 + 1] = 0;
        D[i * 4] = 0;
        continue;
      }
      const t = age / life;
      const drag = Math.exp(-dt * 0.45);
      this.vy[i] *= drag;
      const w = windSpeed * Math.min(1, t * 2.2 + 0.15);
      this.vx[i] += (dir.x * w - this.vx[i]) * Math.min(1, dt * 0.9);
      this.vz[i] += (dir.y * w - this.vz[i]) * Math.min(1, dt * 0.9);
      this.px[i] += this.vx[i] * dt;
      this.py[i] += (this.vy[i] + 0.12) * dt;
      this.pz[i] += this.vz[i] * dt;
      this.rot[i] += this.spin[i] * dt;
      const anc = this.anchors[Math.floor(i / PER_ANCHOR)];
      const s = anc ? anc.scale : 1;
      P[i * 3] = this.px[i];
      P[i * 3 + 1] = this.py[i];
      P[i * 3 + 2] = this.pz[i];
      D[i * 4] = (0.45 + Math.pow(t, 0.7) * 3.2) * s;
      D[i * 4 + 1] = Math.min(1, t * 9) * Math.pow(1 - t, 1.5) * 0.72 * this.alphaGain;
      D[i * 4 + 2] = this.rot[i];
      D[i * 4 + 3] = this.shade[i] * (1 - t * 0.25);
    }
    this.iPos.needsUpdate = true;
    this.iData.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
