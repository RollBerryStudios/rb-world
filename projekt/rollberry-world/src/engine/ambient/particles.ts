import * as THREE from 'three';
import { lateObjects } from '../post/late';
import { createPointsMaterial, pointScale, type PointsMaterialOptions } from './materials';

/**
 * Punktwolke mit fester Kapazität (ein Drawcall). Positionen/Farben/Größen werden auf der CPU geschrieben.
 */
export class PointsLayer {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  readonly capacity: number;
  protected pos: Float32Array;
  protected col: Float32Array;
  protected size: Float32Array;
  private posAttr: THREE.BufferAttribute;
  private colAttr: THREE.BufferAttribute;
  private sizeAttr: THREE.BufferAttribute;
  /** Anzahl gezeichneter Punkte */
  count = 0;

  constructor(capacity: number, opts: PointsMaterialOptions & { name: string; renderOrder?: number }) {
    this.capacity = capacity;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 4);
    this.size = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aColor', this.colAttr);
    g.setAttribute('aSize', this.sizeAttr);
    g.setDrawRange(0, 0);
    this.material = createPointsMaterial(opts);
    this.points = new THREE.Points(g, this.material);
    this.points.name = opts.name;
    lateObjects.add(this.points);
    this.points.frustumCulled = false;
    this.points.renderOrder = opts.renderOrder ?? 5;
    this.points.visible = false;
    const scaleU = this.material.uniforms.uScale;
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const h = renderer.getRenderTarget()?.height ?? renderer.domElement.height;
      scaleU.value = pointScale(camera, h);
    };
  }

  set(i: number, x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number): void {
    const p = i * 3, c = i * 4;
    this.pos[p] = x;
    this.pos[p + 1] = y;
    this.pos[p + 2] = z;
    this.size[i] = size;
    this.col[c] = r;
    this.col[c + 1] = g;
    this.col[c + 2] = b;
    this.col[c + 3] = a;
  }

  /** nach dem Schreiben aufrufen */
  commit(count: number): void {
    this.count = Math.min(count, this.capacity);
    const g = this.points.geometry;
    g.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    if (this.count === 0) return;
    for (const a of [this.posAttr, this.colAttr, this.sizeAttr]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    lateObjects.delete(this.points);
    this.points.geometry.dispose();
    this.material.dispose();
    this.points.removeFromParent();
  }
}

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size0: number;
  size1: number;
  /** lineare Farbe */
  r: number;
  g: number;
  b: number;
  alpha: number;
  /** m/s² nach unten (negativ = Auftrieb) */
  gravity?: number;
  /** Luftwiderstand je s */
  drag?: number;
  /** Bodenhöhe: Teilchen bleibt liegen bzw. verschwindet beim Aufprall */
  floor?: number;
}

/** Einfache CPU-Teilchen (Staub, Spritzer, Atem, Regentropfen-Kronen) */
export class ParticlePool extends PointsLayer {
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private a0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private floor: Float32Array;
  private alive = 0;
  /** Wind (m/s) wirkt auf leichte Teilchen (drag > 0) */
  windX = 0;
  windZ = 0;

  constructor(capacity: number, opts: PointsMaterialOptions & { name: string; renderOrder?: number }) {
    super(capacity, opts);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.s0 = new Float32Array(capacity);
    this.s1 = new Float32Array(capacity);
    this.a0 = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.floor = new Float32Array(capacity);
  }

  get active(): number {
    return this.alive;
  }

  emit(o: EmitOptions): void {
    let i = this.alive;
    if (i >= this.capacity) {
      // ältestes (kürzeste Restlebenszeit) ersetzen
      i = 0;
      let best = Infinity;
      for (let k = 0; k < this.capacity; k++) {
        const rem = this.maxLife[k] - this.life[k];
        if (rem < best) {
          best = rem;
          i = k;
        }
      }
    } else this.alive++;
    const p = i * 3;
    this.pos[p] = o.x;
    this.pos[p + 1] = o.y;
    this.pos[p + 2] = o.z;
    this.vel[p] = o.vx ?? 0;
    this.vel[p + 1] = o.vy ?? 0;
    this.vel[p + 2] = o.vz ?? 0;
    this.life[i] = 0;
    this.maxLife[i] = Math.max(0.02, o.life);
    this.s0[i] = o.size0;
    this.s1[i] = o.size1;
    this.a0[i] = o.alpha;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.floor[i] = o.floor ?? -1e9;
    const c = i * 4;
    this.col[c] = o.r;
    this.col[c + 1] = o.g;
    this.col[c + 2] = o.b;
    this.col[c + 3] = 0;
    this.size[i] = o.size0;
  }

  update(dt: number): void {
    let n = this.alive;
    for (let i = 0; i < n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        n--;
        this.copy(n, i);
        i--;
        continue;
      }
      const p = i * 3;
      const d = this.drag[i];
      const k = Math.exp(-d * dt);
      this.vel[p] = (this.vel[p] - this.windX) * k + this.windX;
      this.vel[p + 1] = this.vel[p + 1] * k - this.grav[i] * dt;
      this.vel[p + 2] = (this.vel[p + 2] - this.windZ) * k + this.windZ;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      if (this.pos[p + 1] < this.floor[i]) {
        this.pos[p + 1] = this.floor[i];
        this.vel[p] *= 0.3;
        this.vel[p + 1] = 0;
        this.vel[p + 2] *= 0.3;
      }
      const t = this.life[i] / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      // kurz einblenden, dann ausklingen
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t * 0.3);
      this.col[i * 4 + 3] = this.a0[i] * fade;
    }
    this.alive = n;
    this.commit(n);
  }

  private copy(from: number, to: number): void {
    if (from === to) return;
    for (let k = 0; k < 3; k++) {
      this.pos[to * 3 + k] = this.pos[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
    }
    for (let k = 0; k < 4; k++) this.col[to * 4 + k] = this.col[from * 4 + k];
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.s0[to] = this.s0[from];
    this.s1[to] = this.s1[from];
    this.a0[to] = this.a0[from];
    this.grav[to] = this.grav[from];
    this.drag[to] = this.drag[from];
    this.floor[to] = this.floor[from];
    this.size[to] = this.size[from];
  }

  clear(): void {
    this.alive = 0;
    this.commit(0);
  }
}
