import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import type { Habitat } from './habitat';
import type { FaunaCtx } from './birds';
import { createRippleMaterial } from './materials';
import type { ParticlePool } from './particles';
import { smoothstep } from './random';

/**
 * Leben am und im Wasser: springende Fische (mit Spritzern und Wellenringen) und Regenringe
 * auf der Wasseroberfläche nahe der Kamera.
 */

function fishGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  // flacher Spindelkörper + Schwanzflosse (Länge 1 entlang z)
  const P = [
    0, 0, 0.5, 0, 0.12, 0, 0, -0.12, 0,
    0, 0.12, 0, 0, 0, -0.32, 0, -0.12, 0,
    0, 0, -0.28, 0, 0.16, -0.5, 0, -0.16, -0.5,
    0, 0, 0.5, 0.06, 0, 0, 0, 0.12, 0,
    0, 0, 0.5, 0, -0.12, 0, 0.06, 0, 0,
    0, 0, 0.5, 0, 0.12, 0, -0.06, 0, 0,
    0, 0, 0.5, -0.06, 0, 0, 0, -0.12, 0,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}

interface Jump {
  t: number;
  dur: number;
  x: number;
  z: number;
  dx: number;
  dz: number;
  h: number;
  len: number;
  splashed: boolean;
}

interface Ripple {
  x: number;
  z: number;
  age: number;
  life: number;
  r: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export class WaterLife {
  readonly fish: THREE.InstancedMesh;
  readonly ripples: THREE.InstancedMesh;
  private ageAttr: THREE.InstancedBufferAttribute;
  private jumps: Jump[] = [];
  private rings: Ripple[] = [];
  private nextJump = 3;
  private rainAcc = 0;
  private hf: Heightfield;
  private habitat: Habitat;
  private splash: ParticlePool;
  private maxRipples: number;

  constructor(hf: Heightfield, habitat: Habitat, splash: ParticlePool, maxRipples: number) {
    this.hf = hf;
    this.habitat = habitat;
    this.splash = splash;
    this.maxRipples = Math.max(4, maxRipples);
    this.fish = new THREE.InstancedMesh(fishGeometry(), new THREE.MeshStandardMaterial({ color: 0xb8c4c8, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }), 3);
    this.fish.name = 'ambient.fish';
    this.fish.frustumCulled = false;
    this.fish.count = 0;
    this.fish.visible = false;
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.ageAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxRipples), 1).setUsage(THREE.DynamicDrawUsage);
    plane.setAttribute('aAge', this.ageAttr);
    this.ripples = new THREE.InstancedMesh(plane, createRippleMaterial(), this.maxRipples);
    this.ripples.name = 'ambient.ripples';
    this.ripples.frustumCulled = false;
    this.ripples.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ripples.count = 0;
    this.ripples.visible = false;
    this.ripples.renderOrder = 3;
  }

  get instances(): number {
    return this.fish.count + this.ripples.count;
  }

  private waterPointNear(cam: THREE.Vector3, maxDist: number): { x: number; z: number } | null {
    const cand = this.habitat.river.filter((r) => Math.hypot(r.x - cam.x, r.z - cam.z) < maxDist);
    if (!cand.length) return null;
    for (let k = 0; k < 6; k++) {
      const r = cand[Math.floor(Math.random() * cand.length)];
      const x = r.x + (Math.random() - 0.5) * r.w * 0.8, z = r.z + (Math.random() - 0.5) * r.w * 0.8;
      if (this.hf.waterDepthAt(x, z) > 0.3) return { x, z };
    }
    return null;
  }

  addRipple(x: number, z: number, r: number, life: number): void {
    if (this.rings.length >= this.maxRipples) this.rings.shift();
    this.rings.push({ x, z, r, life, age: 0 });
  }

  update(c: FaunaCtx, interior: boolean): void {
    const dt = c.dt;
    const wl = this.habitat.waterLevel + 0.02;
    if (interior) {
      this.fish.visible = false;
      this.ripples.visible = false;
      return;
    }
    // Fische springen öfter in der Dämmerung, nicht bei Sturm
    const h = c.minute / 60;
    const dusk = smoothstep(17.5, 19.5, h) * (1 - smoothstep(21.5, 22.5, h)) + smoothstep(5, 6.5, h) * (1 - smoothstep(8, 9.5, h));
    const rate = (0.05 + 0.25 * dusk) * (c.wind > 0.8 ? 0.2 : 1);
    this.nextJump -= dt * rate * 4;
    if (this.nextJump <= 0) {
      this.nextJump = 1 + Math.random() * 3;
      const p = this.waterPointNear(c.camera, 45);
      if (p && this.jumps.length < 3) {
        const a = Math.random() * Math.PI * 2;
        this.jumps.push({ t: 0, dur: 0.55 + Math.random() * 0.25, x: p.x, z: p.z, dx: Math.sin(a), dz: Math.cos(a), h: 0.35 + Math.random() * 0.35, len: 0.6 + Math.random() * 0.6, splashed: false });
        this.addRipple(p.x, p.z, 0.9, 1.6);
        this.droplets(p.x, wl, p.z, 6);
      }
    }
    let n = 0;
    for (const j of this.jumps) {
      j.t += dt;
      const k = j.t / j.dur;
      if (k >= 1 && !j.splashed) {
        j.splashed = true;
        const ex = j.x + j.dx * j.len, ez = j.z + j.dz * j.len;
        this.addRipple(ex, ez, 1.2, 2);
        this.droplets(ex, wl, ez, 10);
        c.sound('fish', ex, wl, ez, 0.6);
      }
      if (k >= 1) continue;
      _p.set(j.x + j.dx * j.len * k, wl + 4 * j.h * k * (1 - k) - 0.05, j.z + j.dz * j.len * k);
      const pitch = -Math.atan((4 * j.h * (1 - 2 * k)) / j.len);
      _e.set(pitch, Math.atan2(j.dx, j.dz), Math.sin(j.t * 30) * 0.3, 'YXZ');
      _q.setFromEuler(_e);
      _s.setScalar(0.28);
      _m.compose(_p, _q, _s);
      this.fish.setMatrixAt(n++, _m);
    }
    this.jumps = this.jumps.filter((j) => j.t < j.dur + 0.1);
    this.fish.count = n;
    this.fish.visible = n > 0;
    if (n) this.fish.instanceMatrix.needsUpdate = true;

    // Regenringe auf dem Wasser
    if (c.rain > 0.05) {
      this.rainAcc += dt * c.rain * 28;
      while (this.rainAcc >= 1) {
        this.rainAcc -= 1;
        const p = this.waterPointNear(c.camera, 22);
        if (p) this.addRipple(p.x, p.z, 0.25 + Math.random() * 0.25, 0.7 + Math.random() * 0.4);
      }
    }
    let m = 0;
    const ages = this.ageAttr.array as Float32Array;
    for (const r of this.rings) {
      r.age += dt;
      const a = r.age / r.life;
      if (a >= 1) continue;
      _p.set(r.x, wl, r.z);
      _q.identity();
      _s.set(r.r * 2, 1, r.r * 2);
      _m.compose(_p, _q, _s);
      this.ripples.setMatrixAt(m, _m);
      ages[m] = Math.max(0.01, a);
      m++;
    }
    this.rings = this.rings.filter((r) => r.age < r.life);
    this.ripples.count = m;
    this.ripples.visible = m > 0;
    if (m) {
      this.ripples.instanceMatrix.needsUpdate = true;
      this.ageAttr.needsUpdate = true;
    }
  }

  private droplets(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.2;
      this.splash.emit({ x, y: y + 0.05, z, vx: Math.cos(a) * s, vy: 1.8 + Math.random() * 1.8, vz: Math.sin(a) * s, life: 0.5 + Math.random() * 0.3, size0: 0.05, size1: 0.03, r: 0.85, g: 0.9, b: 0.95, alpha: 0.85, gravity: 9.8, floor: y - 0.05 });
    }
  }

  dispose(): void {
    this.fish.geometry.dispose();
    (this.fish.material as THREE.Material).dispose();
    this.ripples.geometry.dispose();
    (this.ripples.material as THREE.Material).dispose();
    this.fish.removeFromParent();
    this.ripples.removeFromParent();
  }
}
