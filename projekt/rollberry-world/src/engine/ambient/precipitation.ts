import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import { lateObjects } from '../post/late';
import { probeAt, type HeightProbe } from './habitat';
import type { ParticlePool } from './particles';

/**
 * Regen als Schlieren um die Kamera (GPU: Positionen werden im Vertex-Shader in einen Kasten um die Kamera
 * gefaltet – keine CPU-Arbeit je Tropfen) + Spritzer am Boden (CPU-Teilchen, wenige).
 * Unter Dächern des Dorfes (Höhenabtastung) fällt kein Regen. In Innenräumen unsichtbar.
 */

const RAIN_VS = /* glsl */ `
attribute vec4 aSeed;
attribute float aEnd;
uniform vec3 uCam;
uniform vec3 uBox;
uniform vec3 uFall;
uniform float uTime;
uniform float uLen;
uniform sampler2D uRoof;
uniform vec4 uRoofBox;
uniform float uRoofOn;
varying float vA;
#include <fog_pars_vertex>
void main() {
  vec3 origin = uCam - uBox * vec3(0.5, 0.45, 0.5);
  float speed = 0.85 + 0.3 * aSeed.w;
  vec3 p = aSeed.xyz * uBox + uFall * uTime * speed;
  vec3 rel = mod(p - origin, uBox);
  vec3 wp = origin + rel;
  vec3 dir = normalize(uFall);
  wp -= dir * uLen * speed * aEnd;
  // Kanten weich ausblenden (kein Aufploppen)
  vec3 e = abs(rel / uBox - 0.5) * 2.0;
  float edge = (1.0 - smoothstep(0.75, 1.0, e.x)) * (1.0 - smoothstep(0.75, 1.0, e.z)) * (1.0 - smoothstep(0.8, 1.0, e.y));
  float a = edge;
  if (uRoofOn > 0.5) {
    vec2 uv = (wp.xz - uRoofBox.xy) / uRoofBox.z;
    if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
      float roof = texture2D(uRoof, uv).r;
      if (roof > -500.0 && wp.y < roof + 0.1) a = 0.0;
    }
  }
  vA = a * mix(0.35, 1.0, aEnd);
  vec4 mvPosition = modelViewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RAIN_FS = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
#include <fog_pars_fragment>
void main() {
  float a = vA * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Precipitation {
  readonly lines: THREE.LineSegments;
  private mat: THREE.ShaderMaterial;
  private count: number;
  private hf: Heightfield;
  private splash: ParticlePool;
  private probe: HeightProbe | null = null;
  private roofTex: THREE.DataTexture | null = null;
  private splashAcc = 0;
  private time = 0;
  /** aktuelle (geglättete) Stärke 0..1 */
  intensity = 0;

  constructor(hf: Heightfield, splash: ParticlePool, drops: number) {
    this.hf = hf;
    this.splash = splash;
    this.count = Math.max(16, drops);
    const seeds = new Float32Array(this.count * 2 * 4);
    const ends = new Float32Array(this.count * 2);
    const pos = new Float32Array(this.count * 2 * 3);
    for (let i = 0; i < this.count; i++) {
      const s = [Math.random(), Math.random(), Math.random(), Math.random()];
      for (let k = 0; k < 2; k++) {
        seeds.set(s, (i * 2 + k) * 4);
        ends[i * 2 + k] = k;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uCam: { value: new THREE.Vector3() },
          uBox: { value: new THREE.Vector3(34, 20, 34) },
          uFall: { value: new THREE.Vector3(0, -11, 0) },
          uTime: { value: 0 },
          uLen: { value: 0.55 },
          uColor: { value: new THREE.Color(0.62, 0.68, 0.76) },
          uOpacity: { value: 0.4 },
          uRoof: { value: null },
          uRoofBox: { value: new THREE.Vector4(0, 0, 1, 0) },
          uRoofOn: { value: 0 },
        },
      ]),
      vertexShader: RAIN_VS,
      fragmentShader: RAIN_FS,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.name = 'ambient.rain';
    lateObjects.add(this.lines);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 8;
    this.lines.visible = false;
  }

  /** Dachhöhen des Dorfes (aus probeHeights) – Regen fällt dann nicht unter Vordächer/Dächer */
  setRoofProbe(p: HeightProbe | null): void {
    this.probe = p;
    this.roofTex?.dispose();
    this.roofTex = null;
    if (p) {
      const data = new Float32Array(p.res * p.res);
      for (let i = 0; i < data.length; i++) data[i] = Number.isFinite(p.h[i]) ? p.h[i] : -1000;
      const tex = new THREE.DataTexture(data, p.res, p.res, THREE.RedFormat, THREE.FloatType);
      tex.minFilter = THREE.NearestFilter;
      tex.magFilter = THREE.NearestFilter;
      tex.needsUpdate = true;
      this.roofTex = tex;
      this.mat.uniforms.uRoof.value = tex;
      this.mat.uniforms.uRoofBox.value.set(p.minX, p.minZ, p.size, 0);
    }
    this.mat.uniforms.uRoofOn.value = p ? 1 : 0;
  }

  get drawnDrops(): number {
    return this.lines.visible ? this.lines.geometry.drawRange.count / 2 : 0;
  }

  update(dt: number, cam: THREE.Vector3, rain: number, wind: number, windDir: number, storm: number, interior: boolean, nightFactor: number): void {
    const target = interior ? 0 : rain;
    // weich ein-/ausblenden (Innenraumwechsel, Regenbeginn)
    this.intensity += (target - this.intensity) * (1 - Math.exp(-dt * (target > this.intensity ? 1.5 : 2.5)));
    if (this.intensity < 0.01 || interior) {
      this.lines.visible = false;
      return;
    }
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uCam.value.copy(cam);
    const fall = 9 + 3 * this.intensity;
    const w = (1.5 + 6 * wind) * (0.6 + 0.4 * storm);
    u.uFall.value.set(Math.sin(windDir) * w, -fall, Math.cos(windDir) * w);
    u.uLen.value = 0.35 + 0.4 * this.intensity;
    u.uOpacity.value = (0.22 + 0.3 * this.intensity) * (1 - 0.45 * nightFactor);
    const n = Math.round(this.count * Math.min(1, 0.15 + this.intensity));
    this.lines.geometry.setDrawRange(0, n * 2);
    this.lines.visible = true;

    // Spritzer am Boden rund um die Kamera
    this.splashAcc += dt * this.intensity * 140;
    const night = 1 - 0.5 * nightFactor;
    while (this.splashAcc >= 1) {
      this.splashAcc -= 1;
      const a = Math.random() * Math.PI * 2, d = 1 + Math.sqrt(Math.random()) * 13;
      const x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d;
      let y = this.hf.heightAt(x, z);
      if (this.hf.waterDepthAt(x, z) > 0.05) continue;
      if (this.probe) {
        const r = probeAt(this.probe, x, z);
        if (Number.isFinite(r) && r > y + 0.15) {
          if (r > cam.y + 1) continue; // Dach über Augenhöhe: nicht sichtbar
          y = r;
        }
      }
      for (let k = 0; k < 2; k++) {
        const aa = Math.random() * Math.PI * 2;
        this.splash.emit({ x, y: y + 0.03, z, vx: Math.cos(aa) * 0.5, vy: 0.9 + Math.random() * 0.6, vz: Math.sin(aa) * 0.5, life: 0.22, size0: 0.035, size1: 0.02, r: 0.75, g: 0.8, b: 0.86, alpha: 0.6 * night, gravity: 9.8, floor: y });
      }
    }
  }

  dispose(): void {
    lateObjects.delete(this.lines);
    this.lines.geometry.dispose();
    this.mat.dispose();
    this.roofTex?.dispose();
    this.lines.removeFromParent();
  }
}
