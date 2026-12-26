import * as THREE from 'three';
import { hash2, mulberry32 } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import { qualityProfile } from '../quality';
import type { ViewCull } from './cull';
import type { ColliderIndex, GroundInfo } from './ground';
import { grassTuftGeometry } from './plants';
import type { Quality } from './uniforms';
import { createVegMaterials, type VegMaterials } from './vegmat';
import { plazaLift } from './ground_decals';

const CHUNK = 8;

/** Fleckenrauschen für die Grasfarbe (trockene/satte Stellen, LOOK N2) */
const patchNoise = new SimplexNoise(6262);

interface Chunk {
  n: number;
  mats: Float32Array;
  tints: Float32Array;
  normals: Float32Array;
  /** Ausdünnungs-Schwelle je Büschel (0..1) */
  rand: Float32Array;
}

/** Grundabstand der Büschel bei Dichte 1 (m) */
const BASE_SPACING = 0.45;
/** Ferne Büschel höchstens so stark vergrößert */
const THIN_MAX_SCALE = 1.35;
/** Rand der Vorauswahl (m): deckt die Bewegung bis zur nächsten Neuverteilung ab */
const KEEP_MARGIN = 3;

export interface GrassParams {
  /** äußerer Rand (m): dort ist das Gras weich ausgeblendet */
  radius: number;
  /** bis hier volle Dichte, danach Dichte (near/d)² */
  near: number;
  spacing: number;
}

/**
 * Gras aus dem Qualitätsprofil: Reichweite `grassDistance`, Abstand aus `grassDensity`. Volle Dichte nur nah,
 * danach dünnt das Gras mit 1/d² aus (gleich viele Büschel je Meter Entfernung) und blendet zum Rand weich aus.
 */
export function grassParams(q: Quality): GrassParams {
  const p = qualityProfile(q);
  const radius = p.grassDistance;
  return { radius, near: Math.min(13, radius * 0.45), spacing: BASE_SPACING / Math.sqrt(Math.max(0.05, p.grassDensity)) };
}

/** Dichte (0..1) in Entfernung d: voll bis `near`, danach (near/d)² */
export function grassDensityAt(d: number, near: number): number {
  return d <= near ? 1 : (near * near) / (d * d);
}

/**
 * Vorauswahl auf der CPU: Büschel mit Schwelle `r` in Entfernung `d` wird gezeichnet, wenn es nach einer
 * Bewegung um höchstens `margin` sichtbar sein könnte (der Shader blendet dann exakt).
 */
export function grassKeep(d: number, r: number, g: GrassParams, margin = KEEP_MARGIN): boolean {
  const dm = Math.max(0, d - margin);
  if (dm > g.radius) return false;
  return r <= grassDensityAt(dm, g.near);
}

/** Instanzpuffer eines Büschel-Meshes (Matrix + Tönung + Bodennormale + Schwelle) */
class TuftBuffer {
  readonly mesh: THREE.InstancedMesh;
  readonly tint: THREE.InstancedBufferAttribute;
  readonly normal: THREE.InstancedBufferAttribute;
  readonly rand: THREE.InstancedBufferAttribute;
  count = 0;
  constructor(geo: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number, name: string) {
    const mk = (k: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * k), k);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.tint = mk(3);
    this.normal = mk(3);
    this.rand = mk(1);
    geo.setAttribute('aTint', this.tint);
    geo.setAttribute('aGroundN', this.normal);
    geo.setAttribute('aRand', this.rand);
    const m = new THREE.InstancedMesh(geo, material, capacity);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.boundingSphere = new THREE.Sphere();
    this.mesh = m;
  }

  /** Instanz i eines Chunks anhängen; false = voll */
  push(c: Chunk, i: number): boolean {
    const n = this.count;
    if (n >= this.capacity) return false;
    (this.mesh.instanceMatrix.array as Float32Array).set(c.mats.subarray(i * 16, i * 16 + 16), n * 16);
    const t = this.tint.array as Float32Array, nn = this.normal.array as Float32Array;
    t[n * 3] = c.tints[i * 3];
    t[n * 3 + 1] = c.tints[i * 3 + 1];
    t[n * 3 + 2] = c.tints[i * 3 + 2];
    nn[n * 3] = c.normals[i * 3];
    nn[n * 3 + 1] = c.normals[i * 3 + 1];
    nn[n * 3 + 2] = c.normals[i * 3 + 2];
    (this.rand.array as Float32Array)[n] = c.rand[i];
    this.count = n + 1;
    return true;
  }

  /** ganzen Chunk anhängen (Blockkopie); false = voll */
  pushAll(c: Chunk): boolean {
    const n = this.count;
    if (n + c.n > this.capacity) return false;
    (this.mesh.instanceMatrix.array as Float32Array).set(c.mats.subarray(0, c.n * 16), n * 16);
    (this.tint.array as Float32Array).set(c.tints.subarray(0, c.n * 3), n * 3);
    (this.normal.array as Float32Array).set(c.normals.subarray(0, c.n * 3), n * 3);
    (this.rand.array as Float32Array).set(c.rand.subarray(0, c.n), n);
    this.count = n + c.n;
    return true;
  }

  commit(cx: number, cy: number, cz: number, r: number): void {
    const m = this.mesh;
    const n = this.count;
    m.count = n;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, Math.max(1, n) * 16);
    m.instanceMatrix.needsUpdate = true;
    TuftBuffer.touch(this.tint, n * 3);
    TuftBuffer.touch(this.normal, n * 3);
    TuftBuffer.touch(this.rand, n);
    m.boundingSphere!.center.set(cx, cy, cz);
    m.boundingSphere!.radius = r;
  }

  private static touch(a: THREE.InstancedBufferAttribute, len: number): void {
    a.clearUpdateRanges();
    a.addUpdateRange(0, Math.max(1, len));
    a.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** Ab hier (m hinter `near`) zeichnet die Fernstufe der Büschel (7 Halme als je ein Dreieck statt 10 × 3) */
const FAR_TUFT_OFFSET = 2;

/**
 * Grasbüschel um den Spieler: deterministische 8×8-m-Chunks (gecacht), aus denen bei Bewegung/Drehung die
 * sichtbaren Büschel in zwei InstancedMeshes kopiert werden (nah: volle Büschel, fern: vereinfachte).
 * Der Vertex-Shader dünnt mit der Entfernung aus und lässt die Büschel zum Rand hin im Boden versinken
 * (weiches Ausblenden); Farbe = Terrainfarbe am Standort. Opak, doppelseitig, wirft keine Schatten.
 */
export class GrassField {
  /** nahe Büschel (volle Form) */
  readonly mesh: THREE.InstancedMesh;
  /** ferne Büschel (vereinfachte Form) */
  readonly meshFar: THREE.InstancedMesh;
  private nearBuf: TuftBuffer;
  private farBuf: TuftBuffer;
  private mats: VegMaterials;
  private chunks = new Map<number, Chunk>();
  private g: GrassParams;
  private cx = Infinity;
  private cz = Infinity;
  private q: Quality;
  private center = new THREE.Vector3();

  /**
   * @param bare kahle Stellen (zertretener Boden an Lager, Bau, Stollen): dort wächst kein Gras, am Rand ausgedünnt
   */
  constructor(private info: GroundInfo, private cidx: ColliderIndex, quality: Quality, private bare: readonly { x: number; z: number; r: number }[] = []) {
    this.q = quality;
    this.g = grassParams(quality);
    this.mats = createVegMaterials(
      {
        key: 'grass',
        amp: 0.16,
        freq: 1.9,
        tint: true,
        noFlip: true,
        groundNormal: true,
        clearView: 1.1,
        ao: 0.12,
        fade: { center: this.center, near: 10, far: 20 },
        thin: { near: this.g.near, maxScale: THIN_MAX_SCALE },
      },
      { side: THREE.DoubleSide },
    );
    // Kapazität für den ungünstigsten Fall (volle Grasdichte überall, dichteste Stufe):
    // nah = volle Scheibe bis near + Abstand + Rand, fern = Ring mit 1/d² → 2π·n²·ln(R/n)
    let capNear = 0, capFar = 0;
    for (const q of ['ultra', 'high', 'medium', 'low'] as Quality[]) {
      const g = grassParams(q);
      const per = 1 / (g.spacing * g.spacing);
      const n = g.near + FAR_TUFT_OFFSET + KEEP_MARGIN;
      capNear = Math.max(capNear, Math.ceil(Math.PI * n * n * per * 1.25));
      capFar = Math.max(capFar, Math.ceil(2 * Math.PI * n * n * Math.log(Math.max(1.2, (g.radius + KEEP_MARGIN) / n)) * per * 1.3));
    }
    this.nearBuf = new TuftBuffer(grassTuftGeometry(3, 10), this.mats.material, capNear, 'nature.grass');
    this.farBuf = new TuftBuffer(grassTuftGeometry(3, 7, 1), this.mats.material, capFar, 'nature.grass.far');
    this.mesh = this.nearBuf.mesh;
    this.meshFar = this.farBuf.mesh;
    this.applyQuality();
  }

  /** Kahle Stelle? Innen kein Gras, zum Rand hin zunehmend (r = Zufallszahl der Halme) */
  private isBare(x: number, z: number, r: number): boolean {
    for (const b of this.bare) {
      const d = Math.hypot(x - b.x, z - b.z) / b.r;
      if (d < 0.55) return true;
      if (d < 0.95 && r > (d - 0.55) / 0.4) return true;
    }
    return false;
  }

  private applyQuality() {
    this.g = grassParams(this.q);
    const { radius, near } = this.g;
    // weicher Rand: die äußersten 20 % schrumpfen weg
    this.mats.fadeUniform!.value.set(radius * 0.8, radius);
    this.mats.thinUniform!.value.set(near, THIN_MAX_SCALE);
    this.mesh.visible = radius > 0;
    this.meshFar.visible = radius > 0;
    this.chunks.clear();
    this.cx = Infinity;
    this.lastView = -1;
  }

  setQuality(q: Quality) {
    if (q === this.q) return;
    this.q = q;
    this.applyQuality();
  }

  private chunk(cx: number, cz: number): Chunk {
    const key = (cx + 1000) * 4096 + (cz + 1000);
    let c = this.chunks.get(key);
    if (c) return c;
    const { spacing } = this.g;
    const info = this.info;
    const hf = info.hf;
    const rnd = mulberry32(Math.floor(hash2(cx, cz, 77) * 4294967296));
    const n1 = Math.floor(CHUNK / spacing);
    const mats = new Float32Array(n1 * n1 * 16);
    const tints = new Float32Array(n1 * n1 * 3);
    const normals = new Float32Array(n1 * n1 * 3);
    const rand = new Float32Array(n1 * n1);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    const lim = hf.size / 2 - 2;
    let n = 0;
    for (let j = 0; j < n1; j++) {
      for (let i = 0; i < n1; i++) {
        const x = cx * CHUNK + (i + rnd()) * spacing;
        const z = cz * CHUNK + (j + rnd()) * spacing;
        const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
        if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
        const d = info.sample(info.grass, x, z);
        // dünner Bewuchs heißt kürzeres Gras, nicht einzelne Büschel auf nackter Fläche
        if (r1 > Math.sqrt(d) * 1.1) continue;
        if (this.cidx.blocked(x, z, 0.12)) continue;
        if (this.isBare(x, z, r4)) continue;
        const meadow = info.sample(info.meadow, x, z);
        const forest = info.sample(info.forest, x, z);
        const sc = (0.27 + r2 * 0.17) * (0.72 + 0.5 * meadow) * (1 - forest * 0.25) * (0.5 + 0.5 * Math.min(1, d * 1.35));
        p.set(x, hf.heightAt(x, z) + plazaLift(hf.layout.plazas, x, z), z);
        q.setFromAxisAngle(up, r3 * Math.PI * 2);
        s.set(0.2 + sc * 0.55, sc * (0.8 + r4 * 0.6), 0.2 + sc * 0.55);
        m.compose(p, q, s);
        m.toArray(mats, n * 16);
        info.sampleColor(x, z, col);
        // Farbe: Bodenfarbe am Standort, dazu Flecken (trocken-gelblich / satt-bläulich) und Streuung je Büschel
        const v = 0.92 + r4 * 0.2;
        const pn = patchNoise.noise2(x * 0.13, z * 0.13) + patchNoise.noise2(x * 0.41 + 7, z * 0.41 - 3) * 0.35;
        const dry = Math.min(1, Math.max(0, (pn - 0.15) * 1.6)) * (1 - forest);
        const lush = Math.min(1, Math.max(0, (-pn - 0.2) * 1.6));
        tints[n * 3] = col.r * v * (0.98 + 0.16 * dry - 0.06 * lush);
        tints[n * 3 + 1] = col.g * v * (1.02 + 0.02 * dry);
        tints[n * 3 + 2] = col.b * v * (0.9 - 0.14 * dry + 0.06 * lush);
        const gn = hf.normalAt(x, z);
        normals[n * 3] = gn[0];
        normals[n * 3 + 1] = gn[1];
        normals[n * 3 + 2] = gn[2];
        // Ausdünnungs-Schwelle aus der Position (die Zufallsfolge – und damit die Verteilung – bleibt wie bisher)
        rand[n] = hash2(Math.round(x * 64), Math.round(z * 64), 911);
        n++;
      }
    }
    c = { n, mats, tints, normals, rand };
    this.chunks.set(key, c);
    return c;
  }

  private lastView = -1;

  /**
   * @param view optionale Sicht-Prüfung: nur Chunks im (erweiterten) Sichtkegel werden gezeichnet;
   *             neu verteilt wird beim Chunkwechsel oder wenn die Sicht-Prüfung neu berechnet wurde.
   */
  update(px: number, pz: number, view?: ViewCull): void {
    this.center.set(px, 0, pz);
    const g = this.g;
    const { radius } = g;
    if (radius <= 0) return;
    const cx = Math.floor(px / CHUNK), cz = Math.floor(pz / CHUNK);
    const vv = view?.version ?? -1;
    // neu verteilen bei Chunkwechsel, neuer Sicht-Prüfung oder spätestens nach KEEP_MARGIN Metern Bewegung
    const moved = (px - this.fillX) ** 2 + (pz - this.fillZ) ** 2 > KEEP_MARGIN * KEEP_MARGIN * 0.8;
    if (cx === this.cx && cz === this.cz && vv === this.lastView && !moved) return;
    this.cx = cx;
    this.cz = cz;
    this.lastView = vv;
    this.fillX = px;
    this.fillZ = pz;
    const hf = this.info.hf;
    const span = Math.ceil(radius / CHUNK) + 1;
    const nb = this.nearBuf, fb = this.farBuf;
    nb.count = 0;
    fb.count = 0;
    const reach = radius + KEEP_MARGIN;
    const r2 = (reach + CHUNK * 0.75) ** 2;
    // Chunks ganz im Bereich voller Dichte und naher Büschel werden als Block kopiert
    const switchD = g.near + FAR_TUFT_OFFSET;
    const fullR = Math.min(g.near + KEEP_MARGIN, switchD) - CHUNK * 0.71;
    const sw2 = switchD * switchD;
    outer: for (let dz = -span; dz <= span; dz++) {
      for (let dx = -span; dx <= span; dx++) {
        const ccx = (cx + dx + 0.5) * CHUNK, ccz = (cz + dz + 0.5) * CHUNK;
        const cd2 = (ccx - px) ** 2 + (ccz - pz) ** 2;
        if (cd2 > r2) continue;
        if (view && !view.sphere(ccx, hf.heightAt(ccx, ccz) + 0.3, ccz, CHUNK * 0.75 + 1)) continue;
        const c = this.chunk(cx + dx, cz + dz);
        if (!c.n) continue;
        if (fullR > 0 && cd2 < fullR * fullR) {
          if (!nb.pushAll(c)) break outer;
          continue;
        }
        for (let i = 0; i < c.n; i++) {
          const x = c.mats[i * 16 + 12], z = c.mats[i * 16 + 14];
          const d2 = (x - px) ** 2 + (z - pz) ** 2;
          if (!grassKeep(Math.sqrt(d2), c.rand[i], g)) continue;
          if (!(d2 < sw2 ? nb : fb).push(c, i)) break outer;
        }
      }
    }
    const cy = hf.heightAt(px, pz);
    nb.commit(px, cy, pz, switchD + CHUNK + 3);
    fb.commit(px, cy, pz, radius + CHUNK + 3);
    // alte Chunks verwerfen
    if (this.chunks.size > 400) {
      for (const [k] of this.chunks) {
        const kx = Math.floor(k / 4096) - 1000, kz = (k % 4096) - 1000;
        if (Math.abs(kx - cx) > span + 3 || Math.abs(kz - cz) > span + 3) this.chunks.delete(k);
      }
    }
  }

  /** Anzahl gezeichneter Büschel (Messung) */
  get drawn(): number {
    return this.mesh.count + this.meshFar.count;
  }

  private fillX = Infinity;
  private fillZ = Infinity;

  dispose(): void {
    this.nearBuf.dispose();
    this.farBuf.dispose();
    this.mats.material.dispose();
    this.mats.depth.dispose();
  }
}
