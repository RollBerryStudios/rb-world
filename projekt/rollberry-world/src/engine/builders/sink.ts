import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Heightfield } from '../../world/heightfield';
import type { WalkBox } from '../../world/walk';
import type { AreaUpdateContext, BuiltArea, Collider, DoorVisual, LightAnchor, SmokeAnchor } from '../types';
import type { MaterialLibrary } from './materials';
import { activeBuildAtlas, type AtlasSurface } from './atlas';
import { PLAIN_MAX_SIZE, PLAIN_MAX_TRIS, PLAIN_MIN_TRIS, plainForm } from './plainform';
import {
  CLS_BASE, CLS_CORE, CLS_DETAIL_CAST, CLS_FAR, CLS_NEAR_CAST, FORM_FAR, FORM_FULL, FORM_NEAR, StaticBatch, StaticLod, autoDetail, detailClass, indexGeometry, weld, morton2, type BatchEntries, type SinkDetail,
} from './staticlod';

export type { SinkDetail } from './staticlod';

export interface SinkAddOptions {
  /** Vertex-Farbe (nur für Materialien mit vertexColors) */
  color?: THREE.ColorRepresentation;
  /** 'box' = Welt-UVs per Box-Projektion (Standard für texturierte Materialien), 'keep' = vorhandene UVs */
  uv?: 'box' | 'keep';
  /** Meter pro Texturwiederholung bei 'box' (Standard 2) */
  uvScale?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /**
   * Detailstufe (PERF2, siehe staticlod.ts): 'core' (Standard, immer sichtbar), 'near' (bis zur Gebäude-Fernform),
   * 'detail' (bis detailDistance, Schatten nur nah), 'fine' (Winziges, ohne Schatten). Automatisch nach Größe:
   * < 0,3 m → 'fine', 'core' < 1,2 m → 'near' – außer bei leuchtenden Materialien oder `exactDetail`.
   */
  detail?: SinkDetail;
  /** Detailstufe genau übernehmen (keine automatische Einstufung) */
  exactDetail?: boolean;
  /** false: keine einfache Zweitform erzeugen (bereits zusammengefasste Netze mit eigener Fernform) */
  plain?: boolean;
  /** Bezugspunkt (Welt) für die Zellzuordnung – hält ein Objekt in EINER Zelle; sonst Mitte des Teils */
  anchor?: { x: number; z: number };
  /** vorhandene Vertex-Farben übernehmen (statt einer Einheitsfarbe), z. B. Farbverläufe der Stollenwände */
  keepColors?: boolean;
}

interface SinkItem {
  g: THREE.BufferGeometry;
  cls: number;
  /** Bezugspunkt x/z (NaN = Mitte der Bounding-Sphere) */
  ax: number;
  az: number;
}

interface Bucket {
  mat: THREE.Material;
  cast: boolean;
  recv: boolean;
  items: SinkItem[];
}

const _s = new THREE.Vector3();

/** Leuchtende/unbeleuchtete Materialien (Glas, Glut, Laternen) bleiben auch als Kleinteil sichtbar */
function isGlowing(mat: THREE.Material): boolean {
  if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return true;
  const e = (mat as THREE.MeshStandardMaterial).emissive;
  return !!e && e.r + e.g + e.b > 0.001;
}

/** Größte Ausdehnung eines Teils nach Skalierung durch `matrix` (drehungsunabhängig, lokale Bounding-Box) */
function partSize(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4): number {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const e = matrix?.elements;
  const sx = e ? _s.set(e[0], e[1], e[2]).length() : 1;
  const sy = e ? _s.set(e[4], e[5], e[6]).length() : 1;
  const sz = e ? _s.set(e[8], e[9], e[10]).length() : 1;
  return Math.max((bb.max.x - bb.min.x) * sx, (bb.max.y - bb.min.y) * sy, (bb.max.z - bb.min.z) * sz);
}

/**
 * Sammelt statische Geometrie und führt sie pro Material zusammen (wenige Drawcalls).
 * Alle Geometrien werden in nicht-indizierte Form mit position/normal/uv(/color) gebracht und beim Zusammenführen
 * wieder indiziert (bitgleiche Vertices geteilt).
 *
 * - `build(tile)`: einfache Meshes (bewegliche Objekte: Türblätter, Truhen …)
 * - `buildStatic(cell)`: Chargen mit Detailstufen und Zellen für ganze Bereiche (siehe staticlod.ts)
 */
export class GeometrySink {
  private buckets = new Map<string, Bucket>();

  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix?: THREE.Matrix4, opts: SinkAddOptions = {}): void {
    let detail: SinkDetail = opts.detail ?? 'core';
    const glow = isGlowing(mat);
    if (detail !== 'fine' && !opts.exactDetail && !glow) detail = autoDetail(detail, partSize(geo, matrix));
    const tris = (geo.index?.count ?? geo.getAttribute('position').count) / 3;
    if (tris >= PLAIN_MIN_TRIS && tris <= PLAIN_MAX_TRIS && opts.plain !== false && !glow && !mat.transparent && detail !== 'far' && detail !== 'mid' && partSize(geo, matrix) <= PLAIN_MAX_SIZE) {
      const e = matrix?.elements, len = (k: number): number => (e ? Math.hypot(e[k], e[k + 1], e[k + 2]) : 1);
      const { near, far } = plainForm(geo, len(0), len(4), len(8));
      if (far) {
        this.push(geo, mat, matrix, opts, detail, near ? FORM_FULL : FORM_FULL | FORM_NEAR);
        if (near) this.push(near, mat, matrix, opts, detail, near === far ? FORM_NEAR | FORM_FAR : FORM_NEAR);
        if (far !== near) this.push(far, mat, matrix, opts, detail, FORM_FAR);
        return;
      }
    }
    this.push(geo, mat, matrix, opts, detail, 0);
  }

  private push(geo: THREE.BufferGeometry, mat: THREE.Material, matrix: THREE.Matrix4 | undefined, opts: SinkAddOptions, detail: SinkDetail, form: number): void {
    const g = placed(geo, matrix);
    const count = g.getAttribute('position').count;
    const uvMode = opts.uv ?? 'box';
    if (uvMode === 'box' || !g.getAttribute('uv')) applyBoxUV(g, opts.uvScale ?? 2);
    const wantsColor = (mat as THREE.MeshStandardMaterial).vertexColors === true;
    const own = g.getAttribute('color');
    if (wantsColor && opts.keepColors && own && own.itemSize === 3) {
      // eigene Farben behalten
    } else if (wantsColor) {
      const c = new THREE.Color(opts.color ?? '#ffffff');
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        arr[i * 3] = c.r;
        arr[i * 3 + 1] = c.g;
        arr[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    } else if (g.getAttribute('color')) {
      g.deleteAttribute('color');
    }
    const cast = opts.castShadow ?? true;
    const recv = opts.receiveShadow ?? true;
    const key = `${mat.uuid}|${cast}|${recv}`;
    let b = this.buckets.get(key);
    if (!b) {
      b = { mat, cast, recv, items: [] };
      this.buckets.set(key, b);
    }
    b.items.push({ g, cls: detailClass(detail, cast) | form, ax: opts.anchor ? opts.anchor.x : NaN, az: opts.anchor ? opts.anchor.z : NaN });
  }

  /** Erzeugt pro Material ein Mesh. Große Buckets werden in räumliche Kacheln (tile m) geteilt, damit Frustum-Culling greift. */
  build(tile = 0): THREE.Group {
    const group = new THREE.Group();
    group.name = 'static-merged';
    // einfache Materialien → gemeinsames Atlas-Material (ein Mesh je Objekt statt eines je Material, siehe atlas.ts)
    const atlas = activeBuildAtlas();
    const groups = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; geos: THREE.BufferGeometry[] }>();
    for (const b of this.buckets.values()) {
      const surf = atlas?.eligible(b.mat) ?? null;
      const key = surf ? `atlas|${b.mat.side}|${surf.shiny}|${b.cast}|${b.recv}` : `${b.mat.uuid}|${b.cast}|${b.recv}`;
      let e = groups.get(key);
      if (!e) groups.set(key, (e = { mat: surf ? atlas!.material(b.mat.side, surf.shiny) : b.mat, cast: b.cast, recv: b.recv, geos: [] }));
      for (const it of b.items) {
        if (it.cls > CLS_BASE && !(it.cls & FORM_FULL)) continue; // bewegliche Objekte: nur die volle Form
        if (surf) bakeAtlasSurface(it.g, surf);
        e.geos.push(it.g);
      }
    }
    for (const b of groups.values()) {
      const geos = b.geos;
      const parts = tile > 0 ? splitByTile(geos, tile) : [geos];
      for (const list of parts) {
        if (!list.length) continue;
        const merged = mergeGeometries(list, false);
        if (!merged) continue;
        const ig = indexGeometry(merged);
        ig.computeBoundingSphere();
        const mesh = new THREE.Mesh(ig, b.mat);
        mesh.castShadow = b.cast;
        mesh.receiveShadow = b.recv;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        group.add(mesh);
      }
    }
    this.buckets.clear();
    return group;
  }

  /**
   * Statische Chargen für einen ganzen Bereich: je Material (und Schattenempfang) EINE indizierte Geometrie,
   * sortiert nach Zelle (Raster `cell` m, Z-Ordnung) und Detailklasse; Steuerung über das gelieferte `StaticLod`.
   */
  buildStatic(cell = 16): { group: THREE.Group; lod: StaticLod } {
    const group = new THREE.Group();
    group.name = 'static-merged';
    group.userData.staticLod = true; // bleibt als Gruppe erhalten (Messung/Aufschlüsselung)
    group.matrixAutoUpdate = false;
    // Zellen zuordnen
    const cellIndex = new Map<string, number>();
    const cellCoords: [number, number][] = [];
    const boxes: number[] = [];
    const itemCell = new Map<SinkItem, number>();
    const tmpBox = new THREE.Box3();
    for (const b of this.buckets.values()) {
      for (const it of b.items) {
        const bb = boundsOf(floats(it.g, 'position'), tmpBox);
        let ax = it.ax, az = it.az;
        if (!Number.isFinite(ax) || !Number.isFinite(az)) {
          bb.getCenter(_s);
          ax = _s.x;
          az = _s.z;
        }
        const cx = Math.floor(ax / cell), cz = Math.floor(az / cell);
        const key = `${cx},${cz}`;
        let ci = cellIndex.get(key);
        if (ci === undefined) {
          ci = cellCoords.length;
          cellIndex.set(key, ci);
          cellCoords.push([cx, cz]);
          boxes.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
        }
        itemCell.set(it, ci);
        const o = ci * 6;
        boxes[o] = Math.min(boxes[o], tmpBox.min.x);
        boxes[o + 1] = Math.min(boxes[o + 1], tmpBox.min.y);
        boxes[o + 2] = Math.min(boxes[o + 2], tmpBox.min.z);
        boxes[o + 3] = Math.max(boxes[o + 3], tmpBox.max.x);
        boxes[o + 4] = Math.max(boxes[o + 4], tmpBox.max.y);
        boxes[o + 5] = Math.max(boxes[o + 5], tmpBox.max.z);
      }
    }
    // Z-Ordnung der Zellen → benachbarte Zellen liegen im Indexpuffer meist hintereinander
    const order = new Uint32Array(cellCoords.length);
    {
      const ids = cellCoords.map((_, i) => i);
      const code = cellCoords.map(([x, z]) => morton2(x + 32768, z + 32768));
      ids.sort((a, b) => code[a] - code[b]);
      ids.forEach((id, rank) => (order[id] = rank));
    }
    const lod = new StaticLod(new Float32Array(boxes));
    // Buckets gleichen Materials (Schattenwurf ist Teil der Klasse) zusammenlegen; einfache Materialien gehen in das
    // gemeinsame Atlas-Material (Farbe in die Vertex-Farben, Ebene/Rauheit/Relief/Metall je Vertex, siehe atlas.ts)
    const atlas = activeBuildAtlas();
    const byMat = new Map<string, { mat: THREE.Material; recv: boolean; items: SinkItem[]; atlas: boolean }>();
    const surfOf = new Map<SinkItem, AtlasSurface>();
    for (const b of this.buckets.values()) {
      const surf = atlas?.eligible(b.mat) ?? null;
      const key = surf ? `atlas|${b.mat.side}|${surf.shiny}|${b.recv}` : `${b.mat.uuid}|${b.recv}`;
      let m = byMat.get(key);
      if (!m) byMat.set(key, (m = { mat: surf ? atlas!.material(b.mat.side, surf.shiny) : b.mat, recv: b.recv, items: [], atlas: !!surf }));
      for (const it of b.items) {
        if (surf) surfOf.set(it, surf);
        m.items.push(it);
      }
    }
    for (const { mat, recv, items, atlas: inAtlas } of byMat.values()) {
      if (!items.length) continue;
      items.sort((a, b) => order[itemCell.get(a)!] - order[itemCell.get(b)!] || drawRank(a.cls) - drawRank(b.cls));
      const hasColor = inAtlas || !!items[0].g.getAttribute('color');
      let verts = 0;
      for (const it of items) verts += it.g.getAttribute('position').count;
      // 1. Eckpunkte je Teil zusammenlegen (gemeinsame Ecken gibt es praktisch nur innerhalb eines Teils)
      const index32 = new Uint32Array(verts);
      const firsts: Uint32Array[] = [];
      const eCell: number[] = [], eCls: number[] = [], eStart: number[] = [], eCount: number[] = [];
      let v = 0, total = 0, area = 0;
      let cast = false;
      for (const it of items) {
        const g = it.g;
        const n = g.getAttribute('position').count;
        const src = [floats(g, 'position'), floats(g, 'normal'), floats(g, 'uv')];
        const sizes = [3, 3, 2];
        const c = g.getAttribute('color');
        if (c && c.itemSize === 3) {
          src.push(floats(g, 'color'));
          sizes.push(3);
        }
        const first = weld(src, sizes, n, index32, v, total);
        firsts.push(first);
        total += first.length;
        area += triangleArea(src[0], n);
        const ci = itemCell.get(it)!;
        const last = eCls.length - 1;
        if (last >= 0 && eCell[last] === ci && eCls[last] === it.cls) eCount[last] += n;
        else {
          eCell.push(ci);
          eCls.push(it.cls);
          eStart.push(v);
          eCount.push(n);
        }
        const base = it.cls & CLS_BASE;
        if (base === CLS_CORE || base === CLS_NEAR_CAST || base === CLS_DETAIL_CAST || base === CLS_FAR) cast = true;
        v += n;
      }
      // 2. Eindeutige Eckpunkte aller Teile hintereinander; Farbe und Oberfläche des Atlas gleich hier eintragen
      const pos = new Float32Array(total * 3);
      const nor = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      const col = hasColor ? new Float32Array(total * 3) : null;
      const layerArr = inAtlas ? new Float32Array(total) : null;
      const surfArr = inAtlas ? new Float32Array(total * 3) : null;
      let o = 0;
      items.forEach((it, k) => {
        const g = it.g, first = firsts[k];
        const gp = floats(g, 'position'), gn = floats(g, 'normal'), gu = floats(g, 'uv');
        const ca = g.getAttribute('color');
        const gc = ca && ca.itemSize === 3 ? floats(g, 'color') : null;
        const s = surfOf.get(it);
        const cr = s ? s.color.r : 1, cg = s ? s.color.g : 1, cb = s ? s.color.b : 1;
        for (let i = 0; i < first.length; i++, o++) {
          const a = first[i] * 3, b = o * 3;
          pos[b] = gp[a]; pos[b + 1] = gp[a + 1]; pos[b + 2] = gp[a + 2];
          nor[b] = gn[a]; nor[b + 1] = gn[a + 1]; nor[b + 2] = gn[a + 2];
          uv[o * 2] = gu[first[i] * 2]; uv[o * 2 + 1] = gu[first[i] * 2 + 1];
          if (col) {
            col[b] = gc ? gc[a] * cr : cr;
            col[b + 1] = gc ? gc[a + 1] * cg : cg;
            col[b + 2] = gc ? gc[a + 2] * cb : cb;
          }
          if (s && layerArr && surfArr) {
            layerArr[o] = s.layer;
            surfArr[b] = s.roughness; surfArr[b + 1] = s.bumpScale; surfArr[b + 2] = s.metalness;
          }
        }
        g.dispose();
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (layerArr && surfArr) {
        geo.setAttribute('atlasLayer', new THREE.BufferAttribute(layerArr, 1));
        geo.setAttribute('atlasSurf', new THREE.BufferAttribute(surfArr, 3));
      }
      geo.setIndex(new THREE.BufferAttribute(total <= 65535 ? Uint16Array.from(index32) : index32, 1));
      const entries: BatchEntries = {
        cell: cellCoords.length <= 65535 ? Uint16Array.from(eCell) : Uint32Array.from(eCell),
        cls: Uint8Array.from(eCls),
        start: Uint32Array.from(eStart),
        count: Uint32Array.from(eCount),
      };
      const batch = new StaticBatch(lod, geo, mat, entries, cast, recv);
      batch.name = 'static-merged.batch';
      // Großflächige Chargen (Wände, Dächer) zuerst zeichnen: sie verdecken viel → frühe Tiefenprüfung spart Pixelarbeit
      // dahinter (Details, Gelände). Undurchsichtig, daher ohne Einfluss auf das Bild.
      if (!(mat as THREE.Material).transparent && area > OCCLUDER_AREA * Math.floor(verts / 3)) batch.renderOrder = -1;
      group.add(batch);
    }
    this.buckets.clear();
    group.updateMatrix();
    return { group, lod };
  }
}

/**
 * Zeichenfolge der Detailklassen innerhalb einer Zelle (Index = CLS_*): Aufgesetztes zuerst, der Kern zuletzt. Die
 * Nahformen und Einrichtung verdecken den Kern dahinter, die Tiefenprüfung verwirft ihn dann ohne Pixelarbeit.
 */
const DRAW_RANK = [5, 6, 4, 3, 2, 1, 0, 7, 8];
/** volle Formen, dann Teile ohne Zweitform, dann die Zweitformen: Jede Formstufe bleibt je Zelle (fast) ein Abschnitt */
const FORM_RANK: Record<number, number> = { [FORM_FULL]: 0, [FORM_FULL | FORM_NEAR]: 10, 0: 20, [FORM_NEAR]: 30, [FORM_NEAR | FORM_FAR]: 40, [FORM_FAR]: 50 };
const drawRank = (cls: number): number => DRAW_RANK[cls & CLS_BASE] + FORM_RANK[cls - (cls & CLS_BASE)];

/** mittlere Dreiecksfläche (m²), ab der eine Charge als Verdecker gilt */
const OCCLUDER_AREA = 0.35;

/** Summe der Dreiecksflächen (nicht indiziert, `verts` Ecken) */
function triangleArea(pos: Float32Array, verts: number): number {
  let sum = 0;
  const n = Math.floor(verts / 3);
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2];
    const vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    sum += 0.5 * Math.sqrt(x * x + y * y + z * z);
  }
  return sum;
}

/** Umgebender Quader eines Positionsfelds (wie `computeBoundingBox`, ohne Zwischenobjekte) */
function boundsOf(p: Float32Array, out: THREE.Box3): THREE.Box3 {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  out.min.set(x0, y0, z0);
  out.max.set(x1, y1, z1);
  return out;
}

function floats(g: THREE.BufferGeometry, name: string): Float32Array {
  const a = g.getAttribute(name).array;
  return a instanceof Float32Array ? a : new Float32Array(a as ArrayLike<number>);
}

function splitByTile(geos: THREE.BufferGeometry[], tile: number): THREE.BufferGeometry[][] {
  const map = new Map<string, THREE.BufferGeometry[]>();
  for (const g of geos) {
    g.computeBoundingSphere();
    const c = g.boundingSphere!.center;
    const key = `${Math.floor(c.x / tile)},${Math.floor(c.z / tile)}`;
    let arr = map.get(key);
    if (!arr) map.set(key, (arr = []));
    arr.push(g);
  }
  return [...map.values()];
}

const _n3 = new THREE.Matrix3();

/**
 * Nicht indizierte Kopie eines Teils am Zielort (nur position/normal/uv/color). Rechnet wie `toNonIndexed` und
 * `applyMatrix4` von three, aber direkt auf den Feldern: Beim Laden laufen hier Millionen Eckpunkte durch.
 */
function placed(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4): THREE.BufferGeometry {
  const idx = geo.index, P = geo.getAttribute('position'), n = idx ? idx.count : P.count;
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = geo.getAttribute(name);
    if (!a) continue;
    const s = a.itemSize, out = new Float32Array(n * s);
    if (a.array instanceof Float32Array && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
      const src = a.array;
      if (!idx) out.set(src.subarray(0, n * s));
      else {
        const ia = idx.array;
        for (let i = 0, o = 0; i < n; i++) for (let j = 0, q = ia[i] * s; j < s; j++) out[o++] = src[q + j];
      }
    } else {
      for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) out[i * s + j] = a.getComponent(idx ? idx.getX(i) : i, j);
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, s));
  }
  if (matrix) {
    const p = g.getAttribute('position').array, e = matrix.elements;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      p[i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const na = g.getAttribute('normal');
    if (na) {
      const v = na.array, m = _n3.getNormalMatrix(matrix).elements;
      for (let i = 0; i < v.length; i += 3) {
        const x = v[i], y = v[i + 1], z = v[i + 2];
        const a = m[0] * x + m[3] * y + m[6] * z, b = m[1] * x + m[4] * y + m[7] * z, c = m[2] * x + m[5] * y + m[8] * z;
        const k = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
        v[i] = a * k;
        v[i + 1] = b * k;
        v[i + 2] = c * k;
      }
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  return g;
}

/** Welt-UVs per Box-Projektion (dominante Achse der Dreiecksnormale) */
export function applyBoxUV(g: THREE.BufferGeometry, scale = 2): void {
  const pos = g.getAttribute('position');
  const count = pos.count;
  const uv = new Float32Array(count * 2);
  const p = pos.array instanceof Float32Array && !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? pos.array : Float32Array.from({ length: count * 3 }, (_, i) => pos.getComponent(Math.floor(i / 3), i % 3));
  for (let i = 0; i + 2 < count; i += 3) {
    const o = i * 3;
    const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2];
    const vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const flat = ay >= ax && ay >= az, side = ax >= az, sx = Math.sign(nx || 1), sz = Math.sign(nz || 1);
    for (let k = 0; k < 3; k++) {
      const q = o + k * 3, x = p[q], y = p[q + 1], z = p[q + 2];
      uv[(i + k) * 2] = (flat ? x : side ? z * sx : -x * sz) / scale;
      uv[(i + k) * 2 + 1] = (flat ? z : y) / scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Sammelbehälter für einen Bereich – wird von allen Buildern befüllt und am Ende zu BuiltArea. */
export interface BuildContext {
  mats: MaterialLibrary;
  hf?: Heightfield;
  sink: GeometrySink;
  /** für bewegliche/aus- und einblendbare Objekte (Türen, Truhen, Handles) */
  root: THREE.Group;
  colliders: Collider[];
  lights: LightAnchor[];
  smoke: SmokeAnchor[];
  doors: Record<string, DoorVisual>;
  handles: Record<string, THREE.Object3D>;
  updaters: ((dt: number, ctx: AreaUpdateContext) => void)[];
  groundAt?: (x: number, z: number) => number;
  /** begehbare Flächen (Stufen, Treppen, Podeste) – siehe src/world/walk.ts */
  walk: WalkBox[];
}

export function createBuildContext(mats: MaterialLibrary, hf?: Heightfield): BuildContext {
  const root = new THREE.Group();
  return { mats, hf, sink: new GeometrySink(), root, colliders: [], lights: [], smoke: [], doors: {}, handles: {}, updaters: [], walk: [] };
}

/** Namen reiner Behälter (Einheitsmatrix, ohne eigene Bedeutung), deren Kinder direkt ins Elternobjekt wandern */
const FLAT_CONTAINERS = new Set(['parts', 'door-leaf', 'static-merged']);
/** Teile, die die Welt zur Laufzeit bewegt (Truhendeckel, Käfigtür, Gittertor) */
const DYNAMIC_NAMES = new Set(['lid', 'door', 'leaf']);

function isIdentity(o: THREE.Object3D): boolean {
  return o.position.lengthSq() === 0 && o.quaternion.x === 0 && o.quaternion.y === 0 && o.quaternion.z === 0 && o.scale.x === 1 && o.scale.y === 1 && o.scale.z === 1;
}

/** Leere Zwischen-Gruppen auflösen (weniger Objekte im Szenendurchlauf) */
function flattenContainers(root: THREE.Object3D): void {
  const list: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o === root || !(o as THREE.Group).isGroup || !FLAT_CONTAINERS.has(o.name) || !o.parent || !o.visible) return;
    if (Object.keys(o.userData).length || !isIdentity(o) || o instanceof StaticBatch) return;
    list.push(o);
  });
  for (const g of list) {
    const p = g.parent;
    if (!p) continue;
    for (const c of [...g.children]) p.add(c);
    p.remove(g);
  }
}

/**
 * Statisches nicht mehr jedes Bild neu zusammensetzen: lokale Matrix einmal berechnen (`matrixAutoUpdate = false`).
 * Ausgenommen: Türdrehpunkte, Truhendeckel/Käfigtüren/Gittertore (DYNAMIC_NAMES) und mit `userData.dynamic`
 * markierte Objekte (Boot, Wasserrad) samt Nachfahren.
 */
function freezeStatic(root: THREE.Object3D, dynamic: Set<THREE.Object3D>): void {
  const visit = (o: THREE.Object3D): void => {
    if (dynamic.has(o) || DYNAMIC_NAMES.has(o.name) || o.userData.dynamic) return;
    if (o !== root) {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
}

/**
 * Schließt einen Bereich ab: statische Geometrie → Chargen mit Detailstufen (`cell` = Zellgröße in m),
 * Detailsteuerung folgt der Kamera (Updater), Reichweiten über `BuiltArea.lod.setQuality`.
 */
export function finalizeBuildContext(ctx: BuildContext, cell = 16): BuiltArea {
  const { group, lod } = ctx.sink.buildStatic(cell > 0 ? cell : 16);
  // grobe Zellen = Browser ohne Mehrfach-Zeichnen (siehe World): Abschnitte verschmelzen statt vorn → hinten
  lod.frontToBack = cell < 32;
  ctx.root.add(group);
  flattenContainers(ctx.root);
  freezeStatic(ctx.root, new Set(Object.values(ctx.doors).map((d) => d.pivot)));
  const updaters = ctx.updaters;
  updaters.push((_dt, u) => lod.update(u.camera.position, u.playerPos));
  return {
    root: ctx.root,
    colliders: ctx.colliders,
    lights: ctx.lights,
    smoke: ctx.smoke,
    doors: ctx.doors,
    handles: ctx.handles,
    groundAt: ctx.groundAt,
    walk: ctx.walk,
    lod,
    update(dt, uctx) {
      for (const u of updaters) u(dt, uctx);
    },
    dispose() {
      lod.dispose();
      ctx.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !(o instanceof StaticBatch)) m.geometry.dispose();
      });
    },
  };
}

/** Matrix-Helfer: Position, Drehung um Y, Skalierung */
export function trs(x: number, y: number, z: number, rotY = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(sx, sy, sz));
  return m;
}

/**
 * Teil für das Atlas-Material vorbereiten: Materialfarbe in die Vertex-Farben einrechnen (ohne eigene Farben: die
 * Materialfarbe selbst), Ebene sowie Rauheit/Reliefstärke/Metall je Vertex.
 */
function bakeAtlasSurface(g: THREE.BufferGeometry, s: AtlasSurface): void {
  const n = g.getAttribute('position').count;
  const own = g.getAttribute('color');
  const col = new Float32Array(n * 3);
  const { r, g: gg, b } = s.color;
  if (own && own.itemSize === 3) {
    const a = own.array as Float32Array;
    for (let i = 0; i < n; i++) {
      col[i * 3] = a[i * 3] * r;
      col[i * 3 + 1] = a[i * 3 + 1] * gg;
      col[i * 3 + 2] = a[i * 3 + 2] * b;
    }
  } else {
    for (let i = 0; i < n; i++) {
      col[i * 3] = r;
      col[i * 3 + 1] = gg;
      col[i * 3 + 2] = b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('atlasLayer', new THREE.BufferAttribute(new Float32Array(n).fill(s.layer), 1));
  const surf = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    surf[i * 3] = s.roughness;
    surf[i * 3 + 1] = s.bumpScale;
    surf[i * 3 + 2] = s.metalness;
  }
  g.setAttribute('atlasSurf', new THREE.BufferAttribute(surf, 3));
}
