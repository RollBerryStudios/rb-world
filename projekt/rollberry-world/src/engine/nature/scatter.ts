import * as THREE from 'three';
import { SHADOW_PROXY_LAYER, type ShadowCull, type ViewCull } from './cull';
import type { VegMaterials } from './vegmat';

/** Ein gestreutes Objekt (Baum, Busch, Fels …) */
export interface ScatterItem {
  x: number;
  y: number;
  z: number;
  rot: number;
  s: number;
  /** zusätzlicher Höhen-Faktor */
  sy?: number;
  tiltX?: number;
  tiltZ?: number;
  tint?: THREE.Color;
}

export interface LodSpec {
  geometry: THREE.BufferGeometry;
  /** bis zu dieser Entfernung (XZ zur Kamera) wird diese Stufe verwendet */
  maxDist: number;
  castShadow: boolean;
  /** eigenes Material dieser Stufe (z. B. Impostor), sonst das der Schicht */
  material?: THREE.Material;
  /** Schatten empfangen (Standard: Einstellung der Schicht). Fernstufen: aus (spart die Schattenabfrage je Pixel) */
  receiveShadow?: boolean;
}

export interface ScatterOptions {
  tint?: boolean;
  receiveShadow?: boolean;
  step?: number;
  /** LOD-Grenzen je Instanz um ±jitter streuen (kein sichtbarer Ring, an dem alle zugleich wechseln) */
  jitter?: number;
  /** Schatten nur bis zu dieser Entfernung (XZ zur Kamera), zusätzlich zur Reichweite der Schatten-Stufen */
  shadowDistance?: number;
  /**
   * Ab dieser Entfernung wirft die Instanz ihren Schatten mit `shadowFarGeometry` (eigener Stellvertreter
   * `shadowMeshFar`); davor mit der feinsten Stufe.
   */
  shadowNear?: number;
  /** so viele Stufen vor allem Übrigen zeichnen, die fernen danach (Bäume: nahe Kronen verdecken viel) */
  nearFirst?: number;
  shadowFarGeometry?: THREE.BufferGeometry;
  /**
   * Geometrie des nahen Schatten-Stellvertreters (Standard: die der feinsten Stufe). Für Schichten mit einer
   * zusätzlichen Feinstufe (nur „Hoch“, nah) wirft die volle Form den Schatten – der Schatten bleibt so in allen
   * Qualitätsstufen gleich teuer.
   */
  shadowGeometry?: THREE.BufferGeometry;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Kantenlänge der Zellen (m), nach denen die Instanzen sortiert werden */
const CELL = 16;

/**
 * Instanzierte Streuschicht mit Detailstufen.
 *
 * Die Instanzen liegen nach 16-m-Zellen sortiert vor. Bei Kamerabewegung/-drehung (siehe `ViewCull`) werden
 * nur Zellen im erweiterten Sichtkegel nach Entfernung auf die LOD-Meshes verteilt (ein Drawcall je Stufe);
 * jenseits der letzten Stufe entfallen sie. Schatten wirft ein eigener Stellvertreter (`shadowMesh`, Ebene 1):
 * er enthält die Instanzen im Bereich der Schattenkamera – auch außerhalb des Bildes –, damit Schatten von
 * Bäumen hinter der Kamera erhalten bleiben, während die Hauptansicht nur Sichtbares zeichnet.
 */
export class ScatterLayer {
  readonly meshes: THREE.InstancedMesh[] = [];
  /** Schatten-Stellvertreter (nur Schattenkamera), `null` wenn keine Stufe Schatten wirft */
  readonly shadowMesh: THREE.InstancedMesh | null = null;
  /** Schatten-Stellvertreter mit vereinfachter Geometrie für fernere Instanzen (optional) */
  readonly shadowMeshFar: THREE.InstancedMesh | null = null;
  readonly count: number;
  private mats: Float32Array;
  private xs: Float32Array;
  private zs: Float32Array;
  private tints: Float32Array | null;
  private tintAttrs: (THREE.InstancedBufferAttribute | null)[] = [];
  /** Zellen: Instanzbereich [start, end), Mittelpunkt, Radius */
  private cellStart: Int32Array;
  private cellEnd: Int32Array;
  private cellX: Float32Array;
  private cellY: Float32Array;
  private cellZ: Float32Array;
  private cellR: Float32Array;
  /** Zellen nach Entfernung zur Kamera (Zeichenreihenfolge) */
  private cellOrder: Uint16Array;
  private cellNear: Float32Array;
  private lastX = Infinity;
  private lastZ = Infinity;
  private lastView = -1;
  private lastShadow = -1;
  private radius: number;
  private meanY = 0;
  private step: number;
  private counts: number[];
  private max2: number[];
  private shadowDirty = true;
  /** Faktor je Instanz auf die quadrierte Entfernung (LOD-Streuung), `null` = keine */
  private jit: Float32Array | null = null;
  private shadowDist: number;
  private shadowNear: number;

  constructor(
    readonly name: string,
    items: ScatterItem[],
    readonly lods: LodSpec[],
    readonly materials: VegMaterials,
    opts: ScatterOptions = {},
  ) {
    const n = items.length;
    this.count = n;
    this.step = opts.step ?? 4;
    this.shadowDist = opts.shadowDistance ?? Infinity;
    this.shadowNear = opts.shadowFarGeometry ? (opts.shadowNear ?? Infinity) : Infinity;
    // nach Zellen sortieren (Reihenfolge innerhalb einer Zelle bleibt erhalten)
    const keyOf = (it: ScatterItem) => Math.floor(it.x / CELL) * 4096 + Math.floor(it.z / CELL);
    const order = items.map((it, i) => ({ it, i, k: keyOf(it) })).sort((a, b) => a.k - b.k || a.i - b.i);
    this.mats = new Float32Array(n * 16);
    this.xs = new Float32Array(n);
    this.zs = new Float32Array(n);
    this.tints = opts.tint ? new Float32Array(n * 3) : null;
    let maxS = 0;
    const starts: number[] = [];
    let prevKey = NaN;
    for (let i = 0; i < n; i++) {
      const it = order[i].it;
      if (order[i].k !== prevKey) {
        starts.push(i);
        prevKey = order[i].k;
      }
      _e.set(it.tiltX ?? 0, it.rot, it.tiltZ ?? 0, 'YXZ');
      _q.setFromEuler(_e);
      _p.set(it.x, it.y, it.z);
      _s.set(it.s, it.s * (it.sy ?? 1), it.s);
      _m.compose(_p, _q, _s);
      _m.toArray(this.mats, i * 16);
      this.xs[i] = it.x;
      this.zs[i] = it.z;
      this.meanY += it.y / Math.max(1, n);
      maxS = Math.max(maxS, it.s * Math.max(1, it.sy ?? 1));
      if (this.tints) {
        const t = it.tint;
        this.tints[i * 3] = t ? t.r : 1;
        this.tints[i * 3 + 1] = t ? t.g : 1;
        this.tints[i * 3 + 2] = t ? t.b : 1;
      }
    }
    if (opts.jitter) {
      // deterministisch aus der Position: 1/(1±j)² auf d², d. h. Grenze je Instanz um ±j verschoben
      this.jit = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const h = Math.sin(this.xs[i] * 12.9898 + this.zs[i] * 78.233) * 43758.5453;
        const r = (h - Math.floor(h)) * 2 - 1;
        const f = 1 + r * opts.jitter;
        this.jit[i] = 1 / (f * f);
      }
    }
    let geoR = 0;
    let geoCy = 0;
    for (const l of lods) {
      if (!l.geometry.boundingSphere) l.geometry.computeBoundingSphere();
      const bs = l.geometry.boundingSphere!;
      geoR = Math.max(geoR, bs.radius + bs.center.length());
      geoCy = Math.max(geoCy, bs.center.y);
    }
    this.radius = geoR * maxS;
    // Zellgrenzen + Hüllkugeln
    const C = starts.length;
    this.cellStart = new Int32Array(C);
    this.cellEnd = new Int32Array(C);
    this.cellX = new Float32Array(C);
    this.cellY = new Float32Array(C);
    this.cellZ = new Float32Array(C);
    this.cellR = new Float32Array(C);
    this.cellNear = new Float32Array(C);
    this.cellOrder = Uint16Array.from({ length: C }, (_, c) => c);
    for (let c = 0; c < C; c++) {
      const a = starts[c], b = c + 1 < C ? starts[c + 1] : n;
      this.cellStart[c] = a;
      this.cellEnd[c] = b;
      let mx = 0, my = 0, mz = 0;
      for (let i = a; i < b; i++) {
        mx += this.xs[i];
        my += this.mats[i * 16 + 13];
        mz += this.zs[i];
      }
      mx /= b - a;
      my /= b - a;
      mz /= b - a;
      let r = 0;
      for (let i = a; i < b; i++) {
        const dy = this.mats[i * 16 + 13] - my;
        r = Math.max(r, Math.sqrt((this.xs[i] - mx) ** 2 + dy * dy + (this.zs[i] - mz) ** 2));
      }
      this.cellX[c] = mx;
      this.cellY[c] = my + geoCy * maxS * 0.5;
      this.cellZ[c] = mz;
      this.cellR[c] = r + this.radius;
    }
    this.counts = new Array<number>(lods.length).fill(0);
    // maxDist ≤ 0: Stufe abgeschaltet (z. B. Feinstufe außer bei „Hoch“) – auch für Instanzen genau an der Kamera
    this.max2 = lods.map((l) => (l.maxDist > 0 ? l.maxDist * l.maxDist : -1));
    for (let k = 0; k < lods.length; k++) {
      const mesh = new THREE.InstancedMesh(lods[k].geometry, lods[k].material ?? materials.material, Math.max(1, n));
      mesh.name = `nature.${name}.lod${k}`;
      if (opts.nearFirst !== undefined) mesh.renderOrder = k < opts.nearFirst ? -2 : 1;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = lods[k].receiveShadow ?? opts.receiveShadow ?? true;
      if (!lods[k].material) mesh.customDepthMaterial = materials.depth;
      mesh.matrixAutoUpdate = false;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
      if (this.tints) {
        // Geometrie wird zwischen Schichten geteilt → Attribut als Klon pro Mesh
        const geo = lods[k].geometry.clone();
        const attr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aTint', attr);
        mesh.geometry = geo;
        this.tintAttrs.push(attr);
      } else this.tintAttrs.push(null);
      this.meshes.push(mesh);
    }
    if (lods.some((l) => l.castShadow)) {
      // Stellvertreter mit der Geometrie der feinsten Stufe (bzw. `shadowGeometry`); Tiefenmaterial mit Wind wie bisher
      const sm = new THREE.InstancedMesh(opts.shadowGeometry ?? lods[0].geometry, materials.material, Math.max(1, n));
      sm.name = `nature.${name}.shadow`;
      sm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      sm.count = 0;
      sm.castShadow = true;
      sm.receiveShadow = false;
      sm.customDepthMaterial = materials.depth;
      sm.matrixAutoUpdate = false;
      sm.layers.set(SHADOW_PROXY_LAYER);
      sm.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
      sm.visible = false;
      this.shadowMesh = sm;
      if (opts.shadowFarGeometry) {
        const fm = new THREE.InstancedMesh(opts.shadowFarGeometry, materials.material, Math.max(1, n));
        fm.name = `nature.${name}.shadowFar`;
        fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        fm.count = 0;
        fm.castShadow = true;
        fm.receiveShadow = false;
        fm.customDepthMaterial = materials.depth;
        fm.matrixAutoUpdate = false;
        fm.layers.set(SHADOW_PROXY_LAYER);
        fm.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
        fm.visible = false;
        this.shadowMeshFar = fm;
      }
    }
  }

  /** Größte Entfernung, in der eine Stufe Schatten wirft (begrenzt durch die Schattenreichweite) */
  private shadowRange(): number {
    let r = 0;
    for (const l of this.lods) if (l.castShadow) r = Math.max(r, l.maxDist);
    return Math.min(r, this.shadowDist);
  }

  /**
   * Instanzen neu verteilen, wenn sich die Kamera um mehr als `step` Meter bewegt hat oder (mit `view`)
   * die Sichtprüfung neu berechnet wurde.
   */
  update(cx: number, cz: number, force = false, view?: ViewCull): void {
    const viewChanged = !!view && view.version !== this.lastView;
    if (!force && !viewChanged && Math.hypot(cx - this.lastX, cz - this.lastZ) < this.step) return;
    if (Math.hypot(cx - this.lastX, cz - this.lastZ) >= this.step) this.shadowDirty = true;
    this.lastX = cx;
    this.lastZ = cz;
    this.lastView = view?.version ?? -1;
    const L = this.lods.length;
    const max2 = this.max2;
    const lastMax = this.lods[L - 1].maxDist;
    const counts = this.counts;
    counts.fill(0);
    const arrays = this.meshes.map((m) => m.instanceMatrix.array as Float32Array);
    const tArrays = this.tintAttrs.map((a) => (a ? (a.array as Float32Array) : null));
    const C = this.cellStart.length;
    // nahe Zellen zuerst: Was sie verdecken, verwirft die Tiefenprüfung (Laub überlappt sich vielfach)
    const near = this.cellNear, order = this.cellOrder;
    for (let c = 0; c < C; c++) near[c] = (this.cellX[c] - cx) ** 2 + (this.cellZ[c] - cz) ** 2;
    order.sort((a, b) => near[a] - near[b]);
    const jit = this.jit;
    const reach = isFinite(lastMax) && jit ? lastMax * 1.25 : lastMax;
    for (let q = 0; q < C; q++) {
      const c = order[q], cr = this.cellR[c];
      if (isFinite(reach) && Math.sqrt(near[c]) - cr > reach) continue;
      if (view && !view.sphere(this.cellX[c], this.cellY[c], this.cellZ[c], cr)) continue;
      for (let i = this.cellStart[c], e = this.cellEnd[c]; i < e; i++) {
        const dx = this.xs[i] - cx, dz = this.zs[i] - cz;
        const d2 = (dx * dx + dz * dz) * (jit ? jit[i] : 1);
        let k = 0;
        while (k < L && d2 > max2[k]) k++;
        if (k >= L) continue;
        const n = counts[k]++;
        arrays[k].set(this.mats.subarray(i * 16, i * 16 + 16), n * 16);
        const ta = tArrays[k];
        if (ta && this.tints) {
          ta[n * 3] = this.tints[i * 3];
          ta[n * 3 + 1] = this.tints[i * 3 + 1];
          ta[n * 3 + 2] = this.tints[i * 3 + 2];
        }
      }
    }
    for (let k = 0; k < L; k++) {
      const mesh = this.meshes[k];
      mesh.count = counts[k];
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, Math.max(1, counts[k]) * 16);
      mesh.instanceMatrix.needsUpdate = true;
      const ta = this.tintAttrs[k];
      if (ta) {
        ta.clearUpdateRanges();
        ta.addUpdateRange(0, Math.max(1, counts[k]) * 3);
        ta.needsUpdate = true;
      }
      const finite = isFinite(this.lods[k].maxDist);
      const r = finite ? this.lods[k].maxDist * (jit ? 1.25 : 1) + this.radius : 400;
      mesh.boundingSphere!.center.set(finite ? cx : 0, this.meanY, finite ? cz : 0);
      mesh.boundingSphere!.radius = r;
      mesh.visible = counts[k] > 0;
    }
  }

  /** Schatten-Stellvertreter für den aktuellen Schattenbereich füllen (nur bei Änderung) */
  updateShadow(cx: number, cz: number, shadow: ShadowCull): void {
    const sm = this.shadowMesh;
    if (!sm) return;
    const fm = this.shadowMeshFar;
    if (!shadow.active || !this.castsShadow) {
      sm.visible = false;
      if (fm) fm.visible = false;
      this.lastShadow = shadow.version;
      return;
    }
    if (shadow.version === this.lastShadow && !this.shadowDirty) return;
    this.lastShadow = shadow.version;
    this.shadowDirty = false;
    const range = this.shadowRange();
    const r2 = range * range;
    const near2 = this.shadowNear * this.shadowNear;
    const arr = sm.instanceMatrix.array as Float32Array;
    const farr = fm ? (fm.instanceMatrix.array as Float32Array) : null;
    let n = 0;
    let nf = 0;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
    const C = this.cellStart.length;
    for (let c = 0; c < C; c++) {
      const cdx = this.cellX[c] - cx, cdz = this.cellZ[c] - cz;
      if (isFinite(range) && Math.sqrt(cdx * cdx + cdz * cdz) - this.cellR[c] > range) continue;
      if (!shadow.sphere(this.cellX[c], this.cellY[c], this.cellZ[c], this.cellR[c])) continue;
      for (let i = this.cellStart[c], e = this.cellEnd[c]; i < e; i++) {
        const dx = this.xs[i] - cx, dz = this.zs[i] - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;
        if (farr && d2 > near2) {
          farr.set(this.mats.subarray(i * 16, i * 16 + 16), nf * 16);
          nf++;
        } else {
          arr.set(this.mats.subarray(i * 16, i * 16 + 16), n * 16);
          n++;
        }
      }
      minX = Math.min(minX, this.cellX[c] - this.cellR[c]);
      maxX = Math.max(maxX, this.cellX[c] + this.cellR[c]);
      minZ = Math.min(minZ, this.cellZ[c] - this.cellR[c]);
      maxZ = Math.max(maxZ, this.cellZ[c] + this.cellR[c]);
      minY = Math.min(minY, this.cellY[c] - this.cellR[c]);
      maxY = Math.max(maxY, this.cellY[c] + this.cellR[c]);
    }
    const finish = (m: THREE.InstancedMesh, count: number) => {
      m.count = count;
      m.visible = count > 0;
      if (count > 0) {
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, count * 16);
        m.instanceMatrix.needsUpdate = true;
        const bs = m.boundingSphere!;
        bs.center.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
        bs.radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2;
      }
    };
    finish(sm, n);
    if (fm) finish(fm, nf);
  }

  /** Schattenreichweite und Grenze fein/vereinfacht (Qualitätswechsel) */
  setShadowRange(distance: number, near?: number): void {
    this.shadowDist = distance;
    if (near !== undefined && this.shadowMeshFar) this.shadowNear = near;
    this.shadowDirty = true;
  }

  setMaxDist(k: number, d: number): void {
    this.lods[k].maxDist = d;
    this.max2[k] = d > 0 ? d * d : -1;
    this.lastX = Infinity;
    this.shadowDirty = true;
  }

  setCastShadow(k: number, on: boolean): void {
    this.lods[k].castShadow = on;
    this.shadowDirty = true;
    if (this.shadowMesh && !this.lods.some((l) => l.castShadow)) {
      this.shadowMesh.visible = false;
      if (this.shadowMeshFar) this.shadowMeshFar.visible = false;
    }
  }

  /** Wirft die Schicht (bei der aktuellen Qualität) Schatten? */
  get castsShadow(): boolean {
    return this.lods.some((l) => l.castShadow);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
    this.shadowMesh?.dispose();
    this.shadowMeshFar?.dispose();
    for (const l of this.lods) l.geometry.dispose();
  }
}
