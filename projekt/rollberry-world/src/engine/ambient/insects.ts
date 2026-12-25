import * as THREE from 'three';
import type { Heightfield } from '../../world/heightfield';
import type { Habitat } from './habitat';
import type { FaunaCtx } from './birds';
import { createFlapMaterial } from './materials';
import { PointsLayer } from './particles';
import { smoothstep } from './random';

/**
 * Kleintiere nahe der Kamera: Schmetterlinge (Wiesen/Blumen, tagsüber, trocken), Libellen (Fluss),
 * Glühwürmchen (warme Nächte: Waldränder, Lichtung, Ufer) und Motten an Laternen.
 * Ein Pool je Art wird um die Kamera herum auf die nächsten Lebensraum-Punkte verteilt (keine Kosten in der Ferne).
 */

function insectGeometry(): THREE.BufferGeometry {
  const P: number[] = [];
  const W: number[] = [];
  const tri = (a: number[], b: number[], c: number[], w: number) => {
    P.push(...a, ...b, ...c);
    W.push(w, w, w);
  };
  // Leib (schmal, entlang z)
  tri([0, 0.01, 0.22], [-0.025, 0, -0.3], [0.025, 0, -0.3], 0);
  // Vorder- und Hinterflügel je Seite
  for (const s of [-1, 1]) {
    tri([0.02 * s, 0, 0.12], [0.5 * s, 0, 0.32], [0.46 * s, 0, -0.04], 1);
    tri([0.02 * s, 0, 0.12], [0.46 * s, 0, -0.04], [0.02 * s, 0, -0.02], 1);
    tri([0.02 * s, 0, -0.02], [0.38 * s, 0, -0.1], [0.24 * s, 0, -0.34], 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1));
  g.computeVertexNormals();
  return g;
}

interface Flyer {
  kind: 'butterfly' | 'dragonfly';
  home: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
  t: number;
  phase: number;
  color: THREE.Color;
  rest: number;
  yaw: number;
  alive: number;
}

const BUTTERFLY_COLORS = ['#f2a33a', '#f6f1dc', '#f0d24a', '#7fa8e8', '#e8743c', '#d9c6f0'].map((c) => new THREE.Color(c));
const DRAGONFLY_COLORS = ['#2f8fb0', '#3aa27a', '#2a6fc4', '#8a3a2e'].map((c) => new THREE.Color(c));

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _s = new THREE.Vector3();
const _v = new THREE.Vector3();

export interface InsectCounts {
  butterflies: number;
  dragonflies: number;
  fireflies: number;
  mothsPerLantern: number;
  lanterns: number;
}

export class InsectLife {
  readonly mesh: THREE.InstancedMesh;
  readonly glow: PointsLayer;
  readonly moths: PointsLayer;
  private flapAttr: THREE.InstancedBufferAttribute;
  private flyers: Flyer[] = [];
  private hf: Heightfield;
  private habitat: Habitat;
  private counts: InsectCounts;
  private reassignT = 0;
  private fireflyHomes: THREE.Vector3[] = [];
  private lanternSel: THREE.Vector3[] = [];

  constructor(hf: Heightfield, habitat: Habitat, counts: InsectCounts) {
    this.hf = hf;
    this.habitat = habitat;
    this.counts = counts;
    const cap = Math.max(1, counts.butterflies + counts.dragonflies);
    const geo = insectGeometry();
    this.flapAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFlap', this.flapAttr);
    this.mesh = new THREE.InstancedMesh(geo, createFlapMaterial(0xffffff, 'insects', { emissive: 0x111111 }), cap);
    this.mesh.name = 'ambient.insects';
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.count = 0;
    for (let i = 0; i < counts.butterflies; i++) this.flyers.push(this.mk('butterfly', BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length]));
    for (let i = 0; i < counts.dragonflies; i++) this.flyers.push(this.mk('dragonfly', DRAGONFLY_COLORS[i % DRAGONFLY_COLORS.length]));
    this.glow = new PointsLayer(Math.max(1, counts.fireflies), { name: 'ambient.fireflies', additive: true, soft: 0, fog: false, renderOrder: 6, minPx: 2.5 });
    this.moths = new PointsLayer(Math.max(1, counts.mothsPerLantern * counts.lanterns), { name: 'ambient.moths', soft: 0, renderOrder: 6, minPx: 2 });
  }

  private mk(kind: Flyer['kind'], color: THREE.Color): Flyer {
    return { kind, home: new THREE.Vector3(0, -1000, 0), pos: new THREE.Vector3(0, -1000, 0), vel: new THREE.Vector3(), target: new THREE.Vector3(), t: Math.random() * 10, phase: Math.random() * 10, color, rest: 0, yaw: Math.random() * 6, alive: 0 };
  }

  get instances(): number {
    return this.mesh.count + this.glow.count + this.moths.count;
  }

  /** Lebensraumpunkte in Kameranähe neu verteilen (alle ~1,5 s) */
  private reassign(c: FaunaCtx): void {
    const cam = c.camera;
    const near = (list: THREE.Vector3[], r: number) => list.filter((p) => Math.abs(p.x - cam.x) < r && Math.abs(p.z - cam.z) < r && Math.hypot(p.x - cam.x, p.z - cam.z) < r);
    const flowers = near(this.habitat.flowers, 45);
    const water: THREE.Vector3[] = [];
    for (const r of this.habitat.river) {
      if (Math.hypot(r.x - cam.x, r.z - cam.z) > 50) continue;
      water.push(new THREE.Vector3(r.x, this.habitat.waterLevel, r.z));
    }
    let bi = 0, di = 0;
    for (const f of this.flyers) {
      const list = f.kind === 'butterfly' ? flowers : water;
      const idx = f.kind === 'butterfly' ? bi++ : di++;
      const far = f.home.y < -500 || Math.hypot(f.home.x - cam.x, f.home.z - cam.z) > 55;
      if (!list.length) {
        f.alive = 0;
        continue;
      }
      if (!far && f.alive > 0) continue;
      const base = list[(idx * 7 + Math.floor(Math.random() * list.length)) % list.length];
      const off = f.kind === 'butterfly' ? 3 : this.habitat.river[0]?.w * 0.4 || 3;
      const x = base.x + (Math.random() - 0.5) * off * 2, z = base.z + (Math.random() - 0.5) * off * 2;
      const gy = f.kind === 'butterfly' ? this.hf.heightAt(x, z) : Math.max(this.habitat.waterLevel, this.hf.heightAt(x, z));
      f.home.set(x, gy, z);
      f.pos.set(x, gy + 0.6, z);
      f.target.copy(f.pos);
      f.alive = 0.001;
    }
    this.fireflyHomes = near(this.habitat.glow, 40);
    this.lanternSel = this.habitat.lanterns
      .filter((l) => Math.hypot(l.x - cam.x, l.z - cam.z) < 32)
      .sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z))
      .slice(0, this.counts.lanterns);
  }

  update(c: FaunaCtx, interior: boolean): void {
    const dt = c.dt;
    this.reassignT -= dt;
    if (this.reassignT <= 0) {
      this.reassignT = 1.5;
      this.reassign(c);
    }
    const day = 1 - c.nightFactor;
    const h = c.minute / 60;
    const dry = 1 - smoothstep(0.05, 0.3, c.rain);
    const calm = 1 - smoothstep(0.55, 0.9, c.wind);
    const bflyOn = !interior && day > 0.7 && dry * calm > 0.3 && h > 8 && h < 18.5;
    const dflyOn = !interior && day > 0.75 && dry > 0.5 && h > 9.5 && h < 18;
    let n = 0;
    const fl = this.flapAttr.array as Float32Array;
    for (const f of this.flyers) {
      const on = f.kind === 'butterfly' ? bflyOn : dflyOn;
      f.alive = on && f.alive > 0 ? Math.min(1, f.alive + dt * 0.5) : Math.max(0, f.alive - dt);
      if (f.alive <= 0 || f.home.y < -500) continue;
      f.t += dt;
      if (f.kind === 'butterfly') this.butterfly(f, dt, c);
      else this.dragonfly(f, dt);
      const sp = f.vel.length();
      if (sp > 0.15) {
        const ty = Math.atan2(f.vel.x, f.vel.z);
        let d = ty - f.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        f.yaw += d * (1 - Math.exp(-10 * dt));
      }
      const resting = f.rest > 0;
      _e.set(f.kind === 'dragonfly' ? 0 : resting ? 0 : -0.2, f.yaw, 0, 'YXZ');
      _q.setFromEuler(_e);
      const sc = (f.kind === 'butterfly' ? 0.11 : 0.13) * Math.min(1, f.alive * 3);
      if (f.kind === 'dragonfly') _s.set(sc * 0.6, sc, sc * 1.5);
      else _s.setScalar(sc);
      _m.compose(f.pos, _q, _s);
      this.mesh.setMatrixAt(n, _m);
      this.mesh.setColorAt(n, f.color);
      f.phase += dt * (f.kind === 'dragonfly' ? 55 : resting ? 1.5 : 17);
      const amp = f.kind === 'dragonfly' ? 0.25 : resting ? 0.9 : 1.4;
      fl[n * 2] = f.kind === 'butterfly' && resting ? 1.2 + Math.sin(f.phase) * 0.6 : Math.sin(f.phase) * amp;
      fl[n * 2 + 1] = 0;
      n++;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
      this.flapAttr.needsUpdate = true;
    }
    this.updateGlow(c, interior);
  }

  private butterfly(f: Flyer, dt: number, c: FaunaCtx): void {
    if (f.rest > 0) {
      f.rest -= dt;
      f.vel.set(0, 0, 0);
      // aufgescheucht
      if (Math.hypot(c.player.x - f.pos.x, c.player.z - f.pos.z) < 1.6) f.rest = 0;
      return;
    }
    if (f.pos.distanceTo(f.target) < 0.3 || f.t > 4) {
      f.t = 0;
      if (Math.random() < 0.25) {
        // auf einer Blüte ausruhen
        const x = f.home.x + (Math.random() - 0.5) * 4, z = f.home.z + (Math.random() - 0.5) * 4;
        f.target.set(x, this.hf.heightAt(x, z) + 0.35, z);
        f.rest = -1;
      } else {
        const x = f.home.x + (Math.random() - 0.5) * 6, z = f.home.z + (Math.random() - 0.5) * 6;
        f.target.set(x, this.hf.heightAt(x, z) + 0.5 + Math.random() * 1.4, z);
      }
    }
    _v.subVectors(f.target, f.pos);
    const d = _v.length();
    if (f.rest < 0 && d < 0.12) {
      f.rest = 2 + Math.random() * 5;
      return;
    }
    _v.multiplyScalar(1.2 / Math.max(d, 0.2));
    // taumelnder Flug
    _v.x += Math.sin(f.phase * 0.37) * 0.9;
    _v.y += Math.sin(f.phase * 0.53) * 0.8;
    _v.z += Math.cos(f.phase * 0.41) * 0.9;
    f.vel.lerp(_v, 1 - Math.exp(-4 * dt));
    f.pos.addScaledVector(f.vel, dt);
  }

  private dragonfly(f: Flyer, dt: number): void {
    // schweben, dann blitzartig versetzen
    if (f.t > 1.2 + (f.phase % 1.7)) {
      f.t = 0;
      const a = Math.random() * Math.PI * 2, r = 0.8 + Math.random() * 2.5;
      const x = f.home.x + Math.cos(a) * r * 1.5, z = f.home.z + Math.sin(a) * r * 1.5;
      f.target.set(x, Math.max(this.habitat.waterLevel, this.hf.heightAt(x, z)) + 0.35 + Math.random() * 0.8, z);
    }
    _v.subVectors(f.target, f.pos);
    const d = _v.length();
    const sp = d > 0.25 ? 5.5 : 0.3;
    _v.multiplyScalar(sp / Math.max(d, 0.05));
    _v.y += Math.sin(f.phase * 0.05) * 0.1;
    f.vel.lerp(_v, 1 - Math.exp(-12 * dt));
    f.pos.addScaledVector(f.vel, dt);
  }

  private updateGlow(c: FaunaCtx, interior: boolean): void {
    const h = c.minute / 60;
    const night = smoothstep(0.55, 0.9, c.nightFactor);
    const warm = (h > 20.5 || h < 2.5) ? 1 : 0.4;
    const ffOn = !interior && night > 0 && c.rain < 0.25;
    let n = 0;
    if (ffOn) {
      const homes = this.fireflyHomes;
      const per = homes.length ? Math.ceil(this.glow.capacity / homes.length) : 0;
      for (let i = 0; i < this.glow.capacity && homes.length; i++) {
        const home = homes[Math.floor(i / Math.max(1, per)) % homes.length];
        const s = i * 12.9898;
        const t = c.time * 0.35 + s;
        const x = home.x + Math.sin(t * 0.7 + s) * 3.5 + Math.sin(t * 1.9) * 0.6;
        const z = home.z + Math.cos(t * 0.6 + s * 0.5) * 3.5 + Math.cos(t * 1.7) * 0.6;
        const y = this.hf.heightAt(x, z) + 0.5 + (Math.sin(t * 0.9 + s * 2) * 0.5 + 0.5) * 1.6;
        // Blinkmuster: kurzes Aufglühen, lange Pause, je Tier eigener Takt
        const ph = (c.time * (0.3 + (i % 7) * 0.04) + (s % 1)) % 1;
        const blink = ph < 0.35 ? Math.sin((ph / 0.35) * Math.PI) ** 2 : 0;
        const a = (0.3 + 0.7 * blink) * night * warm;
        this.glow.set(n++, x, y, z, 0.22 + blink * 0.2, 0.8, 1.0, 0.3, a);
      }
    }
    this.glow.commit(n);
    // Motten: kreisen unruhig um nahe Laternen
    let m = 0;
    const lampOn = !interior && c.nightFactor > 0.35 && c.rain < 0.5;
    if (lampOn) {
      const per = this.counts.mothsPerLantern;
      for (let li = 0; li < this.lanternSel.length; li++) {
        const L = this.lanternSel[li];
        for (let k = 0; k < per; k++) {
          const s = li * 7.1 + k * 3.3;
          const t = c.time * (2.2 + (k % 3) * 0.6) + s;
          const r = 0.25 + 0.2 * Math.sin(t * 0.37 + s);
          const x = L.x + Math.cos(t) * r + Math.sin(t * 2.3) * 0.08;
          const z = L.z + Math.sin(t * 1.13) * r;
          const y = L.y + Math.sin(t * 0.8 + s) * 0.25 + 0.05;
          this.moths.set(m++, x, y, z, 0.06, 0.95, 0.9, 0.78, 0.9 * smoothstep(0.35, 0.7, c.nightFactor));
        }
      }
    }
    this.moths.commit(m);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
    this.glow.dispose();
    this.moths.dispose();
  }
}
