import * as THREE from 'three';
import { lateObjects } from '../post/late';

/**
 * Partikelsystem für Kampfeffekte: ein THREE.Points-Objekt mit festem Pufferpool
 * (CPU-Simulation, kein Neuanlegen von Objekten zur Laufzeit). Additiv (Leuchten) oder normal gemischt (Rauch, Staub).
 * Eigener Shader mit Nebelunterstützung (Leuchten verblasst im Nebel statt die Nebelfarbe aufzuaddieren).
 */

const VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
#include <fog_pars_vertex>
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
varying vec4 vColor;
uniform float uSoft;
#include <fog_pars_fragment>
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float a = 1.0 - smoothstep(uSoft, 1.0, r);
  if (a <= 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #ifdef ADDITIVE
    gl_FragColor.rgb *= gl_FragColor.a;
  #endif
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    #ifdef ADDITIVE
      gl_FragColor.rgb *= 1.0 - fogFactor;
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
    #endif
  #endif
}
`;

export interface EmitOpts {
  /** Lebensdauer (s) */
  life: number;
  size0: number;
  size1: number;
  color: THREE.Color;
  /** Endfarbe (Standard = Anfangsfarbe) */
  color1?: THREE.Color;
  alpha?: number;
  gravity?: number;
  drag?: number;
  /** Ein-/Ausblenden: Anteil der Lebenszeit für das Einblenden */
  fadeIn?: number;
}

export class ParticleSystem {
  readonly points: THREE.Points;
  private cap: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col0: Float32Array;
  private col1: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private size: Float32Array;
  private sizes: Float32Array;
  private alpha: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private fadeIn: Float32Array;
  private aPos: THREE.BufferAttribute;
  private aColor: THREE.BufferAttribute;
  private aSize: THREE.BufferAttribute;
  private free: number[] = [];
  private high = 0;
  /** höchster im letzten Bild hochgeladener Index (zum Löschen ausgelaufener Reste) */
  private uploaded = 0;
  private mat: THREE.ShaderMaterial;
  active = 0;

  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col0 = new Float32Array(cap * 3);
    this.col1 = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.size = new Float32Array(cap * 2);
    this.sizes = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.fadeIn = new Float32Array(cap);
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3);
    this.aColor = new THREE.BufferAttribute(new Float32Array(cap * 4), 4);
    this.aSize = new THREE.BufferAttribute(this.sizes, 1);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aSize', this.aSize);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 780 }, uSoft: { value: additive ? 0.0 : 0.35 } }]),
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines: additive ? { ADDITIVE: '' } : {},
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true,
    });
    this.mat.name = additive ? 'fx-glow' : 'fx-smoke';
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 11;
    this.points.name = additive ? 'fx-particles-glow' : 'fx-particles-smoke';
    this.points.visible = false;
    lateObjects.add(this.points);
  }

  /** Bildschirmhöhe in Pixeln → Punktgrößenmaßstab (Größe in Metern) */
  setViewport(heightPx: number, fovDeg: number): void {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: EmitOpts): void {
    const i = this.free.pop();
    if (i === undefined) return;
    const k = i * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.vel[k] = vx;
    this.vel[k + 1] = vy;
    this.vel[k + 2] = vz;
    this.col0[k] = o.color.r;
    this.col0[k + 1] = o.color.g;
    this.col0[k + 2] = o.color.b;
    const c1 = o.color1 ?? o.color;
    this.col1[k] = c1.r;
    this.col1[k + 1] = c1.g;
    this.col1[k + 2] = c1.b;
    this.life[i] = o.life;
    this.maxLife[i] = o.life;
    this.size[i * 2] = o.size0;
    this.size[i * 2 + 1] = o.size1;
    this.alpha[i] = o.alpha ?? 1;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.fadeIn[i] = o.fadeIn ?? 0.1;
    if (i >= this.high) this.high = i + 1;
    this.active++;
    this.points.visible = true;
  }

  update(dt: number): void {
    const P = this.aPos.array as Float32Array;
    const C = this.aColor.array as Float32Array;
    let high = 0;
    for (let i = 0; i < this.high; i++) {
      if (this.life[i] <= 0) {
        this.sizes[i] = 0;
        C[i * 4 + 3] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      if (this.life[i] <= 0) {
        this.life[i] = 0;
        this.sizes[i] = 0;
        C[i * 4 + 3] = 0;
        this.free.push(i);
        this.active--;
        continue;
      }
      high = i + 1;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= d;
      this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt;
      this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      P[k] = this.pos[k];
      P[k + 1] = this.pos[k + 1];
      P[k + 2] = this.pos[k + 2];
      const t = 1 - this.life[i] / this.maxLife[i];
      const fi = this.fadeIn[i];
      const a = (t < fi ? t / fi : 1 - (t - fi) / (1 - fi)) * this.alpha[i];
      C[i * 4] = this.col0[k] + (this.col1[k] - this.col0[k]) * t;
      C[i * 4 + 1] = this.col0[k + 1] + (this.col1[k + 1] - this.col0[k + 1]) * t;
      C[i * 4 + 2] = this.col0[k + 2] + (this.col1[k + 2] - this.col0[k + 2]) * t;
      C[i * 4 + 3] = Math.max(0, a);
      this.sizes[i] = this.size[i * 2] + (this.size[i * 2 + 1] - this.size[i * 2]) * t;
    }
    this.high = high;
    this.points.geometry.setDrawRange(0, high);
    // Ruhende Systeme kosten nichts: nicht zeichnen und nichts hochladen. Sonst nur den belegten Bereich
    // übertragen (statt der vollen Puffer – bis zu ~50 KB je System und Bild).
    this.points.visible = high > 0;
    if (high === 0 && this.uploaded === 0) return;
    const n = Math.max(high, this.uploaded);
    this.uploaded = high;
    if (n === 0) return;
    this.aPos.clearUpdateRanges();
    this.aColor.clearUpdateRanges();
    this.aSize.clearUpdateRanges();
    this.aPos.addUpdateRange(0, n * 3);
    this.aColor.addUpdateRange(0, n * 4);
    this.aSize.addUpdateRange(0, n);
    this.aPos.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] > 0) {
        this.life[i] = 0;
        this.free.push(i);
      }
    }
    this.active = 0;
    this.high = 0;
    this.points.geometry.setDrawRange(0, 0);
    this.points.visible = false;
  }

  dispose(): void {
    lateObjects.delete(this.points);
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}
