import * as THREE from 'three';

/**
 * Schlankes Skelett für prozedurale Kreaturen: Ruhelage im Modellraum (Knochen achsparallel),
 * lokale Posen als Quaternionen + Versatz, Vorwärtskinematik und Zweigelenk-IK.
 */

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Vector3();
const _eu = new THREE.Euler();
const _qu = new THREE.Quaternion();
const _ql = new THREE.Quaternion();

export interface BoneDef {
  name: string;
  parent: number;
  /** Ruheposition im Modellraum */
  pos: THREE.Vector3;
}

export class CreatureRig {
  readonly n: number;
  readonly names: string[];
  readonly parent: number[];
  readonly rest: THREE.Vector3[];
  readonly restLocal: THREE.Vector3[];
  /** lokale Rotation (Pose) */
  readonly q: THREE.Quaternion[];
  /** lokaler Versatz (Pose), addiert zur Ruhelage */
  readonly off: THREE.Vector3[];
  /** lokale Skalierung (Pose) */
  readonly scale: THREE.Vector3[];
  private chains: number[][] = [];
  bones: THREE.Bone[] = [];

  constructor(defs: BoneDef[]) {
    this.n = defs.length;
    this.names = defs.map((d) => d.name);
    this.parent = defs.map((d) => d.parent);
    this.rest = defs.map((d) => d.pos.clone());
    this.restLocal = defs.map((d) => (d.parent < 0 ? d.pos.clone() : d.pos.clone().sub(defs[d.parent].pos)));
    this.q = defs.map(() => new THREE.Quaternion());
    this.off = defs.map(() => new THREE.Vector3());
    this.scale = defs.map(() => new THREE.Vector3(1, 1, 1));
    for (let i = 0; i < this.n; i++) {
      const c: number[] = [];
      let k = i;
      while (k >= 0) {
        c.unshift(k);
        k = this.parent[k];
      }
      this.chains.push(c);
    }
  }

  reset(): void {
    for (let i = 0; i < this.n; i++) {
      this.q[i].identity();
      this.off[i].set(0, 0, 0);
      this.scale[i].set(1, 1, 1);
    }
  }

  /** lokale Rotation als Euler (Reihenfolge YXZ: Gieren, Nicken, Rollen) */
  rot(b: number, x: number, y: number, z: number, order: THREE.EulerOrder = 'YXZ'): void {
    _eu.set(x, y, z, order);
    this.q[b].setFromEuler(_eu);
  }

  /** zusätzliche lokale Rotation nachmultiplizieren */
  mulRot(b: number, x: number, y: number, z: number): void {
    _eu.set(x, y, z, 'YXZ');
    _q2.setFromEuler(_eu);
    this.q[b].multiply(_q2);
  }

  /** Modellraum-Position und -Rotation eines Knochens in der aktuellen Pose (ohne Skalierung) */
  fk(b: number, outP: THREE.Vector3, outQ: THREE.Quaternion): void {
    outP.set(0, 0, 0);
    outQ.identity();
    const chain = this.chains[b];
    for (let i = 0; i < chain.length; i++) {
      const k = chain[i];
      _p.copy(this.restLocal[k]).add(this.off[k]).applyQuaternion(outQ);
      outP.add(_p);
      outQ.multiply(this.q[k]);
    }
  }

  /** Lokale Rotation so setzen, dass der Knochen im Modellraum die Rotation qw hat */
  setWorldRot(b: number, qw: THREE.Quaternion): void {
    const p = this.parent[b];
    if (p < 0) {
      this.q[b].copy(qw);
      return;
    }
    this.fk(p, _v0, _q);
    this.q[b].copy(_q.invert()).multiply(qw);
  }

  /**
   * Zweigelenk-IK: upper → lower → end. Das Endgelenk (Ruheposition von end) erreicht target,
   * das Mittelgelenk zeigt Richtung pole (Modellraum).
   */
  ik2(upper: number, lower: number, end: number, target: THREE.Vector3, pole: THREE.Vector3): void {
    const a = this.rest[lower].distanceTo(this.rest[upper]);
    const b = this.rest[end].distanceTo(this.rest[lower]);
    const pu = this.parent[upper];
    this.fk(pu, _v0, _q);
    const root = _v1.copy(this.restLocal[upper]).add(this.off[upper]).applyQuaternion(_q).add(_v0);
    _n.subVectors(target, root);
    let d = _n.length();
    if (d < 1e-6) _n.set(0, -1, 0), (d = 1e-6);
    _n.divideScalar(d);
    d = Math.min(Math.max(d, Math.abs(a - b) + 1e-4), (a + b) * 0.9999);
    _m.copy(pole).addScaledVector(_n, -pole.dot(_n));
    if (_m.lengthSq() < 1e-8) _m.set(0, 0, 1).addScaledVector(_n, -_n.z);
    _m.normalize();
    const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
    const sinA = Math.sqrt(1 - cosA * cosA);
    const udir = _v2.copy(_n).multiplyScalar(cosA).addScaledVector(_m, sinA);
    // Gelenk J und Richtung des unteren Segments
    const J = _v3.copy(root).addScaledVector(udir, a);
    const tEnd = _p.copy(root).addScaledVector(_n, d);
    const ldir = tEnd.sub(J).normalize();
    // Oberes Segment: Ruherichtung → udir
    const restU = _m.subVectors(this.rest[lower], this.rest[upper]).normalize();
    const qu = _qu.setFromUnitVectors(restU, udir);
    // Unteres Segment: (qu · Ruherichtung) → ldir
    const restL = _n.subVectors(this.rest[end], this.rest[lower]).normalize().applyQuaternion(qu);
    const ql = _ql.setFromUnitVectors(restL, ldir).multiply(qu);
    // in lokale Rotationen umrechnen
    this.q[upper].copy(_q).invert().multiply(qu);
    this.q[lower].copy(qu).invert().multiply(ql);
  }

  /** Knochen erzeugen (Hierarchie, Ruhelage) */
  createBones(): THREE.Bone[] {
    const bones: THREE.Bone[] = [];
    for (let i = 0; i < this.n; i++) {
      const b = new THREE.Bone();
      b.name = this.names[i];
      b.position.copy(this.restLocal[i]);
      bones.push(b);
    }
    for (let i = 0; i < this.n; i++) if (this.parent[i] >= 0) bones[this.parent[i]].add(bones[i]);
    this.bones = bones;
    return bones;
  }

  /** Pose auf die THREE-Knochen übertragen */
  apply(): void {
    const bones = this.bones;
    for (let i = 0; i < this.n; i++) {
      const b = bones[i];
      b.quaternion.copy(this.q[i]);
      b.position.copy(this.restLocal[i]).add(this.off[i]);
      b.scale.copy(this.scale[i]);
    }
  }
}

/** SkinnedMesh aus Geometrie + Skelett (Ruhelage = Bindungspose) */
export function makeSkinnedMesh(geo: THREE.BufferGeometry, rig: CreatureRig, mats: THREE.Material[], castShadow: boolean): THREE.SkinnedMesh {
  const bones = rig.createBones();
  const inverses = rig.rest.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  const skeleton = new THREE.Skeleton(bones, inverses);
  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.add(bones[0]);
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.castShadow = castShadow;
  mesh.receiveShadow = castShadow;
  if (geo.boundingSphere) mesh.boundingSphere = geo.boundingSphere.clone();
  if (geo.boundingBox) mesh.boundingBox = geo.boundingBox.clone();
  return mesh;
}

// ───────────────────────────── Geometrie-Cache ─────────────────────────────

interface CacheEntry {
  geo: THREE.BufferGeometry;
  refs: number;
  buildMs: number;
}
const cache = new Map<string, CacheEntry>();

/** ist die Geometrie schon gebaut? */
export const hasGeometry = (key: string): boolean => cache.has(key);

/** Geteilte Geometrie je Kreaturenart (Referenzzählung; gleiche Art = gleiche Geometrie) */
export function acquireGeometry(key: string, build: () => THREE.BufferGeometry): { geo: THREE.BufferGeometry; buildMs: number } {
  let e = cache.get(key);
  if (!e) {
    const t0 = performance.now();
    const geo = build();
    e = { geo, refs: 0, buildMs: performance.now() - t0 };
    cache.set(key, e);
  }
  e.refs++;
  return { geo: e.geo, buildMs: e.buildMs };
}

export function releaseGeometry(key: string): void {
  const e = cache.get(key);
  if (!e) return;
  e.refs--;
  if (e.refs <= 0) {
    e.geo.dispose();
    cache.delete(key);
  }
}

/** Anzahl gehaltener Geometrien (Leckprüfung in der Testbühne) */
export function cachedGeometryCount(): number {
  return cache.size;
}
