import * as THREE from 'three';
import { clamp, smoothstep } from '../../core/math';
import { SimplexNoise } from '../../core/noise';
import type { TerrainLayout, Vec2 } from '../../data/types';
import { pointInPolygon, type Heightfield } from '../../world/heightfield';
import { PLAZA_REPEAT } from '../builders/groundData';
import { SLOPE_RANGE } from '../builders/surfaceData';
import { GROUND_NEAR, GROUND_TILT, groundDetailReady, groundTex } from './groundTex';
import { dirtTexture, furrowTexture } from './textures';

/** Chaikin-Glättung (Endpunkte bleiben erhalten) */
export function chaikin(pts: readonly Vec2[], iterations: number): Vec2[] {
  let p: Vec2[] = pts.map((q) => [q[0], q[1]]);
  for (let it = 0; it < iterations; it++) {
    if (p.length < 3) return p;
    const out: Vec2[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

/** Gleichmäßig abgetastete Polylinie mit Tangenten und Bogenlänge */
export function resample(pts: readonly Vec2[], step: number): { x: number; z: number; tx: number; tz: number; s: number }[] {
  const out: { x: number; z: number; tx: number; tz: number; s: number }[] = [];
  let total = 0;
  const segLen: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segLen.push(l);
    total += l;
  }
  const n = Math.max(2, Math.ceil(total / step) + 1);
  let seg = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / (n - 1)) * total;
    while (seg < segLen.length - 1 && acc + segLen[seg] < s) {
      acc += segLen[seg];
      seg++;
    }
    const t = segLen[seg] > 0 ? (s - acc) / segLen[seg] : 0;
    const a = pts[seg], b = pts[seg + 1];
    out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx: 0, tz: 0, s });
  }
  for (let k = 0; k < out.length; k++) {
    const a = out[Math.max(0, k - 1)], b = out[Math.min(out.length - 1, k + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[k].tx = (b.x - a.x) / l;
    out[k].tz = (b.z - a.z) / l;
  }
  return out;
}

/**
 * Ausblendung der Boden-Aufkleber mit der Entfernung (m): (Beginn, Ende). Dahinter zeigt das Gelände den Weg
 * über seine Vertexfarben (Wege/Platz sind dort eingemischt); die Kacheln jenseits des Endes entfallen ganz.
 */
export const decalFade = { value: new THREE.Vector2(200, 260) };

/** Feuchte des Bodens (0 … 1); nur die glänzende Fassung („Ultra“) wertet sie aus */
export const groundWet = { value: 0 };

type DecalKind = 'road' | 'field' | 'plaza';

/** Weicher Rand (Beginn und volle Deckung der Alphawerte); aus der Nähe bestimmen Krume und Kiesel die Kante */
const softEdge = (lo: number, hi: number): string => /* glsl */ `
  float decalA = diffuseColor.a;
  diffuseColor.a = smoothstep(${lo.toFixed(3)}, ${hi.toFixed(3)}, decalA);
  #if DECAL_NEAR
  float decalN = 1.0 - smoothstep(16.0, 30.0, vDecalD);
  if (decalN > 0.0) {
    vec4 gn = groundNear(vDecalXZ);
    float m = ${((lo + hi) / 2).toFixed(3)} - (gn.g - 0.5) * 0.7;
    diffuseColor.a = mix(diffuseColor.a, smoothstep(m - 0.06, m + 0.08, decalA), decalN);
    diffuseColor.rgb *= 1.0 + (gn.g - 0.5) * 1.1 * decalN;
    decalSl = (gn.ba * 2.0 - 1.00392) * ${SLOPE_RANGE.toFixed(1)} * decalN;
  }
  #endif`;

const DECAL_COLOR: Record<DecalKind, string> = {
  // Pflaster: der Rand löst sich nach der Steinhöhe auf – zuerst verschwinden Fugen und niedrige Steine
  plaza: /* glsl */ `
  float decalH = sampledDiffuseColor.a;
  diffuseColor.a = smoothstep(0.0, 0.1, vColor.a * 1.1 - (1.0 - decalH));
  #if DECAL_NEAR
  decalSl = (texture2D(uPlazaSurf, vMapUv).rg * 2.0 - 1.00392) * ${SLOPE_RANGE.toFixed(1)};
  #endif`,
  road: softEdge(0.16, 0.52),
  field: softEdge(0.05, 0.6),
};

/** Rauheit der glänzenden Fassung: trocken → nass */
const WET_ROUGH: Record<DecalKind, string> = {
  plaza: 'mix(texture2D(uPlazaSurf, vMapUv).a, 0.16 + 0.24 * decalH, uGroundWet * 0.9)',
  road: 'mix(0.95, 0.42, uGroundWet * 0.9)',
  field: 'mix(0.97, 0.6, uGroundWet * 0.9)',
};

const DECAL_MAP: Record<DecalKind, () => THREE.Texture> = { road: dirtTexture, field: furrowTexture, plaza: () => groundTex.plazaMap };

/**
 * Material der Boden-Aufkleber. `gloss`: physikalisches Material mit Glanz (Himmelslicht auf dem Pflaster, nasser
 * Boden bei Regen) – nur „Ultra“, sonst matt wie bisher.
 */
function decalMaterial(kind: DecalKind, gloss = false): THREE.Material {
  const p: THREE.MeshLambertMaterialParameters = { map: DECAL_MAP[kind](), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
  const m = gloss ? new THREE.MeshStandardMaterial({ ...p, roughness: 1, metalness: 0 }) : new THREE.MeshLambertMaterial(p);
  m.name = `nature.${kind}`;
  const near = () => (groundDetailReady() ? 1 : 0);
  const vary = 'varying float vDecalD;\nvarying vec2 vDecalXZ;';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDecalFade = decalFade;
    sh.uniforms.uGroundWet = groundWet;
    sh.uniforms.uGroundNear = { value: groundTex.detail };
    sh.uniforms.uPlazaSurf = { value: groundTex.plazaSurf };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${vary}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDecalD = length(mvPosition.xyz);\nvDecalXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n#define DECAL_NEAR ${near()}\nuniform vec2 uDecalFade;\nuniform float uGroundWet;\nuniform sampler2D uPlazaSurf;\n${vary}\nvec2 decalSl = vec2(0.0);\n${GROUND_NEAR}${GROUND_TILT}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${DECAL_COLOR[kind]}\ndiffuseColor.a *= 1.0 - smoothstep(uDecalFade.x, uDecalFade.y, vDecalD);${gloss ? '\ndiffuseColor.rgb *= 1.0 - 0.42 * uGroundWet;' : ''}`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n#if DECAL_NEAR\nnormal = groundTilt(normal, decalSl);\n#endif')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = ${WET_ROUGH[kind]};`);
  };
  m.customProgramCacheKey = () => `nature-decal-${kind}-${gloss ? 1 : 0}-${near()}`;
  return m;
}

interface Buf {
  pos: number[];
  nor: number[];
  col: number[];
  uv: number[];
  idx: number[];
}
const newBuf = (): Buf => ({ pos: [], nor: [], col: [], uv: [], idx: [] });

function toGeometry(b: Buf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Querschnitt der Wege (LOOK N2): dunklere, festgefahrene Fahrspuren (|k| = 0,45), heller Mittelrücken, hell-staubige
 * Ränder mit Kies und ein grasiger, dunklerer Saum; Pfade/Trampelpfade mit Grasstreifen in der Mitte.
 */
const ROAD_STYLE: Record<'road' | 'path' | 'trail', { color: string; edge: number; center: number; rut: number; grassCenter: number; ridge: number; rim: number }> = {
  road: { color: '#c8b896', edge: 0.75, center: 1, rut: 0.76, grassCenter: 0, ridge: 1.05, rim: 1.06 },
  path: { color: '#b49c78', edge: 0.6, center: 1, rut: 0.82, grassCenter: 0.35, ridge: 1.03, rim: 1.05 },
  trail: { color: '#9c8664', edge: 0.55, center: 0.9, rut: 0.86, grassCenter: 0.6, ridge: 1.0, rim: 1.04 },
};

/** Höhe der Pflasterfläche über dem Gelände (m) */
const PLAZA_LIFT = 0.045;
/** So weit stehen Halme am Pflasterrand höher, damit ihre Füße nicht unter den Steinen verschwinden */
export function plazaLift(plazas: readonly { pos: Vec2; radius: number }[], x: number, z: number): number {
  for (const p of plazas) {
    const over = p.radius + 1.4 - Math.hypot(x - p.pos[0], z - p.pos[1]);
    if (over > 0) return (PLAZA_LIFT + 0.015) * Math.min(1, over / 0.7); // Büschel beginnen 1,5 cm unter ihrem Fußpunkt
  }
  return 0;
}

/** Straßen, Wege und Pfade als geländefolgende Bänder (ein Drawcall) */
export function buildRoads(hf: Heightfield): THREE.Mesh {
  const L = hf.layout;
  const b = newBuf();
  const noise = new SimplexNoise(321);
  const grassCol = new THREE.Color('#6c8448');
  const rutCol = new THREE.Color('#6e5a40');
  const tmp = new THREE.Color();
  for (const road of L.roads) {
    const st = ROAD_STYLE[road.kind];
    const base = new THREE.Color(st.color);
    const hw = road.width / 2;
    const pts = chaikin(road.points, 2);
    // Enden: verbunden mit anderer Straße/Platz? → etwas verlängern, sonst ausblenden
    const connected = (p: Vec2) => {
      for (const r of L.roads) {
        if (r === road) continue;
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i], c = r.points[i + 1];
          const vx = c[0] - a[0], vz = c[1] - a[1];
          const l2 = vx * vx + vz * vz;
          const t = clamp(((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / (l2 || 1), 0, 1);
          if (Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t) < r.width / 2 + 0.8) return true;
        }
      }
      for (const pl of L.plazas) if (Math.hypot(p[0] - pl.pos[0], p[1] - pl.pos[1]) < pl.radius + 1) return true;
      return false;
    };
    const startConn = connected(road.points[0]);
    const endConn = connected(road.points[road.points.length - 1]);
    // Verlängerung an verbundenen Enden
    if (startConn && pts.length >= 2) {
      const a = pts[0], c = pts[1];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      pts[0] = [a[0] - ((c[0] - a[0]) / l) * 0.8, a[1] - ((c[1] - a[1]) / l) * 0.8];
    }
    if (endConn && pts.length >= 2) {
      const n = pts.length;
      const a = pts[n - 1], c = pts[n - 2];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      pts[n - 1] = [a[0] - ((c[0] - a[0]) / l) * 0.8, a[1] - ((c[1] - a[1]) / l) * 0.8];
    }
    const samples = resample(pts, 0.9);
    const total = samples[samples.length - 1].s;
    // Querschnitt: Abstände (× hw) und Farbe/Alpha
    const cols = [-1 - st.edge / hw, -1, -0.78, -0.45, -0.18, 0, 0.18, 0.45, 0.78, 1, 1 + st.edge / hw];
    const start = b.pos.length / 3;
    for (const s of samples) {
      const nx = -s.tz, nzv = s.tx;
      let endFade = 1;
      if (!startConn) endFade = Math.min(endFade, smoothstep(0, 2.2, s.s));
      if (!endConn) endFade = Math.min(endFade, smoothstep(0, 2.2, total - s.s));
      const wob = noise.noise2(s.s * 0.12, road.width) * 0.18;
      for (let c = 0; c < cols.length; c++) {
        const k = cols[c];
        const off = k * hw * (1 + (Math.abs(k) >= 1 ? wob : 0));
        const x = s.x + nx * off;
        const z = s.z + nzv * off;
        const y = hf.heightAt(x, z) + 0.035;
        const n = hf.normalAt(x, z);
        b.pos.push(x, y, z);
        b.nor.push(n[0], n[1], n[2]);
        const ak = Math.abs(k);
        let a = ak > 1.001 ? 0 : ak > 0.99 ? 0.62 : st.center + (1 - st.center) * ak;
        if (ak < 0.01) a = st.center * (1 - st.grassCenter * 0.35);
        a *= endFade;
        tmp.copy(base);
        if (Math.abs(ak - 0.45) < 0.01) tmp.multiplyScalar(st.rut).lerp(rutCol, 0.25);
        else if (Math.abs(ak - 0.18) < 0.01) tmp.multiplyScalar(st.ridge);
        else if (Math.abs(ak - 0.78) < 0.01) tmp.multiplyScalar(st.rim);
        else if (ak > 0.99) tmp.lerp(grassCol, 0.3);
        if (ak < 0.2) tmp.lerp(grassCol, st.grassCenter * (ak < 0.01 ? 1 : 0.4));
        const v = 0.93 + noise.noise2(x * 0.3, z * 0.3) * 0.07;
        b.col.push(tmp.r * v, tmp.g * v, tmp.b * v, a);
        b.uv.push(off / 3.2, s.s / 3.2);
      }
    }
    const nc = cols.length;
    for (let r = 0; r < samples.length - 1; r++) {
      for (let c = 0; c < nc - 1; c++) {
        const i0 = start + r * nc + c;
        const i1 = i0 + 1, i2 = i0 + nc, i3 = i2 + 1;
        // Spalten laufen nach links (+Normale), Zeilen entlang der Straße → CCW von oben
        b.idx.push(i0, i1, i2, i1, i3, i2);
      }
    }
  }
  const mesh = new THREE.Mesh(toGeometry(b), decalMaterial('road'));
  mesh.name = 'nature.roads';
  mesh.receiveShadow = true;
  mesh.renderOrder = -3;
  return mesh;
}

/** Marktplatz-Pflaster als runde, geländefolgende Scheibe mit ausfransendem Rand */
export function buildPlazas(hf: Heightfield): THREE.Mesh | null {
  const L = hf.layout;
  if (!L.plazas.length) return null;
  const b = newBuf();
  const noise = new SimplexNoise(77);
  for (const p of L.plazas) {
    const R = p.radius + 1.4;
    const rings = Math.ceil(R / 0.8);
    const start = b.pos.length / 3;
    const segs = Math.max(24, Math.ceil((Math.PI * 2 * R) / 0.9));
    // Mittelpunkt
    const centerIdx = start;
    const pushV = (x: number, z: number, a: number) => {
      const y = hf.heightAt(x, z) + PLAZA_LIFT;
      const n = hf.normalAt(x, z);
      b.pos.push(x, y, z);
      b.nor.push(n[0], n[1], n[2]);
      const v = 0.95 + noise.noise2(x * 0.15, z * 0.15) * 0.08;
      b.col.push(v, v * 0.985, v * 0.96, a);
      b.uv.push(x / PLAZA_REPEAT, z / PLAZA_REPEAT);
    };
    pushV(p.pos[0], p.pos[1], 1);
    for (let r = 1; r <= rings; r++) {
      const rr = (r / rings) * R;
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const x = p.pos[0] + Math.cos(ang) * rr;
        const z = p.pos[1] + Math.sin(ang) * rr;
        const edgeN = noise.noise2(Math.cos(ang) * 2.2 + p.pos[0], Math.sin(ang) * 2.2) * 0.9;
        const a = 1 - smoothstep(p.radius - 0.9 + edgeN, p.radius + 1.3 + edgeN, rr);
        pushV(x, z, clamp(a, 0, 1));
      }
    }
    for (let s = 0; s < segs; s++) {
      const a = start + 1 + s, c = start + 1 + ((s + 1) % segs);
      b.idx.push(centerIdx, c, a);
    }
    for (let r = 1; r < rings; r++) {
      const r0 = start + 1 + (r - 1) * segs;
      const r1 = r0 + segs;
      for (let s = 0; s < segs; s++) {
        const s1 = (s + 1) % segs;
        b.idx.push(r0 + s, r0 + s1, r1 + s, r0 + s1, r1 + s1, r1 + s);
      }
    }
  }
  const mesh = new THREE.Mesh(toGeometry(b), decalMaterial('plaza'));
  mesh.name = 'nature.plaza';
  mesh.receiveShadow = true;
  mesh.renderOrder = -2;
  return mesh;
}

/** Vorzeichenbehafteter Abstand zum Polygonrand (> 0 innen) */
export function polygonSignedDistance(x: number, z: number, poly: readonly Vec2[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], az = poly[j][1], bx = poly[i][0], bz = poly[i][1];
    const vx = bx - ax, vz = bz - az;
    const l2 = vx * vx + vz * vz;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / (l2 || 1), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return pointInPolygon(x, z, poly) ? d : -d;
}

const FIELD_TINT: Record<TerrainLayout['fields'][number]['crop'], string | null> = {
  wheat: '#b09366',
  cabbage: '#7c5c40',
  vegetables: '#77583c',
  soil: '#866244',
  herbs: '#6a4c34',
  pasture: null,
};

/** Richtung der Furchen eines Feldes (entlang der längsten Kante) */
export function fieldAngle(poly: readonly Vec2[]): number {
  let best = 0, ang = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], c = poly[(i + 1) % poly.length];
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (l > best) {
      best = l;
      ang = Math.atan2(c[1] - a[1], c[0] - a[0]);
    }
  }
  return ang;
}

/** Felder: Furchen-Decals mit weichem Rand (ein Drawcall) */
export function buildFieldDecals(hf: Heightfield): THREE.Mesh | null {
  const L = hf.layout;
  const b = newBuf();
  const noise = new SimplexNoise(55);
  for (const f of L.fields) {
    const tintHex = FIELD_TINT[f.crop];
    if (!tintHex) continue;
    const tint = new THREE.Color(tintHex);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of f.polygon) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const step = 0.9;
    minX -= 1.2; minZ -= 1.2; maxX += 1.2; maxZ += 1.2;
    const nx = Math.ceil((maxX - minX) / step) + 1;
    const nzc = Math.ceil((maxZ - minZ) / step) + 1;
    const ang = fieldAngle(f.polygon);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const start = b.pos.length / 3;
    const alpha: number[] = [];
    for (let j = 0; j < nzc; j++) {
      for (let i = 0; i < nx; i++) {
        const x = minX + i * step, z = minZ + j * step;
        const sd = polygonSignedDistance(x, z, f.polygon) + noise.noise2(x * 0.4, z * 0.4) * 0.35;
        const a = smoothstep(-0.5, 0.9, sd);
        alpha.push(a);
        const y = hf.heightAt(x, z) + 0.04;
        const n = hf.normalAt(x, z);
        b.pos.push(x, y, z);
        b.nor.push(n[0], n[1], n[2]);
        const v = 0.92 + noise.noise2(x * 0.08, z * 0.08) * 0.1;
        b.col.push(tint.r * v, tint.g * v, tint.b * v, a);
        // u quer zu den Furchen (Kachel 2 m, 4 Furchen), v entlang
        const along = x * ca + z * sa;
        const across = -x * sa + z * ca;
        b.uv.push(across / 2, along / 2);
      }
    }
    for (let j = 0; j < nzc - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        if (alpha[k] + alpha[k + 1] + alpha[k + nx] + alpha[k + nx + 1] <= 0.001) continue;
        const i0 = start + k, i1 = i0 + 1, i2 = i0 + nx, i3 = i2 + 1;
        b.idx.push(i0, i2, i1, i1, i2, i3);
      }
    }
  }
  if (!b.idx.length) return null;
  const mesh = new THREE.Mesh(toGeometry(b), decalMaterial('field'));
  mesh.name = 'nature.fields';
  mesh.receiveShadow = true;
  mesh.renderOrder = -4;
  return mesh;
}

/**
 * Boden-Aufkleber in Kacheln (PERF2): jede Kachel ein eigenes Mesh (gleiche Attribute, eigener Index und eigene
 * Hüllkugel) → Frustum-Culling verwirft Wege hinter der Kamera, und Kacheln jenseits von `decalFade.y` werden
 * gar nicht gezeichnet. Name und Material bleiben je Ursprungs-Mesh erhalten.
 */
export class DecalTiles {
  readonly group = new THREE.Group();
  private tiles: { mesh: THREE.Mesh; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  private gloss = false;
  private matte = new Map<THREE.Mesh, THREE.Material>();
  private shiny = new Map<DecalKind, THREE.Material>();

  constructor(meshes: THREE.Mesh[], tile = 80) {
    this.group.name = 'nature.decals';
    this.group.matrixAutoUpdate = false;
    for (const src of meshes) {
      for (const g of splitGeometryXZ(src.geometry, tile)) {
        const m = new THREE.Mesh(g, src.material);
        m.name = src.name;
        m.receiveShadow = src.receiveShadow;
        m.castShadow = false;
        m.renderOrder = src.renderOrder;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        const b = g.boundingBox!;
        this.group.add(m);
        this.tiles.push({ mesh: m, minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z });
      }
    }
  }

  /** glänzende Fassung („Ultra“) oder matte; die glänzende entsteht beim ersten Gebrauch */
  setGloss(on: boolean): void {
    // die Nahstruktur kann mit der Stufe gekommen oder gegangen sein (groundTex.ts)
    for (const { mesh } of this.tiles) (this.matte.get(mesh) ?? (mesh.material as THREE.Material)).needsUpdate = true;
    for (const m of this.shiny.values()) m.needsUpdate = true;
    if (on === this.gloss) return;
    this.gloss = on;
    for (const { mesh } of this.tiles) {
      const matte = this.matte.get(mesh) ?? (mesh.material as THREE.Material);
      this.matte.set(mesh, matte);
      let m = matte;
      if (on) {
        const kind = matte.name.slice('nature.'.length) as DecalKind;
        m = this.shiny.get(kind) ?? decalMaterial(kind, true);
        this.shiny.set(kind, m);
      }
      mesh.material = m;
    }
  }

  /** Kacheln jenseits der Ausblendung ausblenden (Kamera in XZ) */
  update(camX: number, camZ: number): void {
    const far = decalFade.value.y;
    for (const t of this.tiles) {
      const dx = Math.max(t.minX - camX, 0, camX - t.maxX);
      const dz = Math.max(t.minZ - camZ, 0, camZ - t.maxZ);
      t.mesh.visible = dx * dx + dz * dz < far * far;
    }
  }

  dispose(): void {
    const mats = new Set<THREE.Material>([...this.matte.values(), ...this.shiny.values()]);
    for (const t of this.tiles) {
      t.mesh.geometry.dispose();
      mats.add(t.mesh.material as THREE.Material);
    }
    for (const m of mats) m.dispose();
  }
}

/** Teilt eine indizierte Geometrie nach Dreiecks-Schwerpunkt in XZ-Kacheln (Attribute werden geteilt) */
export function splitGeometryXZ(geo: THREE.BufferGeometry, tile: number): THREE.BufferGeometry[] {
  const index = geo.index!.array;
  const pos = geo.getAttribute('position');
  const buckets = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const k = (Math.floor(cx / tile) + 512) * 1024 + (Math.floor(cz / tile) + 512);
    let arr = buckets.get(k);
    if (!arr) buckets.set(k, (arr = []));
    arr.push(a, b, c);
  }
  const out: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  for (const idx of buckets.values()) {
    const g = new THREE.BufferGeometry();
    for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.getAttribute(name));
    g.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    const box = new THREE.Box3();
    for (const k of idx) box.expandByPoint(v.fromBufferAttribute(pos, k));
    g.boundingBox = box;
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    out.push(g);
  }
  return out;
}
