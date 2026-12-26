import * as THREE from 'three';
import type { SinkAddOptions, SinkDetail } from './sink';
import type { MaterialLibrary } from './materials';
import type { ColliderBox, ColliderCircle } from '../types';
import { mulberry32, hashString } from '../../core/math';
import * as TX from './b2_tex';
import { MIN_BEVEL_SIDE, bevelFor, boxShape, logShape, type ShapeLook } from './kit_shapes';

/**
 * Teil B2 – gemeinsame Bauhelfer: gecachte Grundgeometrien, ein Transform-„Kit“, das Teile
 * relativ zu einem Rahmen in eine GeometrySink legt, lokale Zusatzmaterialien (pro MaterialLibrary
 * gecacht), Collider-/Flächen-Helfer.
 */

export interface Sinkish {
  add(geo: THREE.BufferGeometry, mat: THREE.Material, matrix?: THREE.Matrix4, opts?: SinkAddOptions): void;
}

export interface PartOpts {
  color?: THREE.ColorRepresentation;
  rx?: number;
  ry?: number;
  rz?: number;
  uvScale?: number;
  uv?: 'box' | 'keep';
  cast?: boolean;
  recv?: boolean;
  /** Detailstufe dieses Teils (sonst die des Kits; winzige Teile werden automatisch 'fine') */
  detail?: SinkDetail;
  /** eigene Vertex-Farben der Geometrie behalten (statt `color`) */
  keepColors?: boolean;
  /** Quader: scharfe Kanten und Box-Projektion (für aneinanderstoßende Wand- und Bodenflächen) */
  sharp?: boolean;
  /** false: keine einfache Zweitform (Bogensteine: gröbere Kanten ließen Licht durch die Fugen) */
  plain?: boolean;
}

// ───────────────────────────── Geometrie-Cache ─────────────────────────────

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const GEO = {
  box: () => cached('box', () => new THREE.BoxGeometry(1, 1, 1)),
  /** Zylinder Radius 1 (unten), Höhe 1, zentriert; ratio = Radius oben */
  cyl: (seg = 10, ratio = 1, open = false) =>
    cached(`cyl${seg}|${ratio}|${open}`, () => new THREE.CylinderGeometry(ratio, 1, 1, seg, 1, open)),
  sphere: (w = 10, h = 7) => cached(`sph${w}|${h}`, () => new THREE.SphereGeometry(1, w, h)),
  hemi: (w = 10, h = 4) => cached(`hemi${w}|${h}`, () => new THREE.SphereGeometry(1, w, h, 0, Math.PI * 2, 0, Math.PI / 2)),
  cone: (seg = 8) => cached(`cone${seg}`, () => new THREE.ConeGeometry(1, 1, seg)),
  ico: (detail = 0) => cached(`ico${detail}`, () => new THREE.IcosahedronGeometry(1, detail)),
  dodeca: () => cached('dodeca', () => new THREE.DodecahedronGeometry(1, 0)),
  torus: (tube = 0.25, rs = 6, ts = 14, arc = Math.PI * 2) =>
    cached(`tor${tube}|${rs}|${ts}|${arc}`, () => new THREE.TorusGeometry(1, tube, rs, ts, arc)),
  lathe: (key: string, pts: [number, number][], seg = 12) =>
    cached(`lathe:${key}|${seg}`, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)),
  plane: () => cached('plane', () => new THREE.PlaneGeometry(1, 1)),
  circle: (seg = 16) => cached(`circle${seg}`, () => new THREE.CircleGeometry(1, seg)),
  custom: <T extends THREE.BufferGeometry>(key: string, make: () => T) => cached(`custom:${key}`, make),
};

/**
 * LOOK: Drehkörper aus Dauben (Fässer, Bottiche): je Daube eigener Holzton und eine dunkle Fuge, Farben als
 * Vertex-Farben (Tönung `tint` eingebacken) – sichtbare Dauben ohne zusätzliche Textur oder Drawcall.
 * Profil wie `GEO.lathe` ([Radius, Höhe] von unten nach oben); Deckel/Boden (Radius 0) einfarbig.
 */
export function staveLatheGeo(key: string, pts: [number, number][], tint: THREE.ColorRepresentation, staves = 16, seam = 0.07): THREE.BufferGeometry {
  const tc = new THREE.Color(tint);
  return cached(`stave:${key}|${tc.getHexString()}|${staves}|${seam}`, () => {
    const rnd = mulberry32(hashString(key) + staves * 31);
    const tones = Array.from({ length: staves }, () => 0.8 + rnd() * 0.3);
    const segN: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1];
      let nr = y1 - y0, ny = -(r1 - r0);
      const L = Math.hypot(nr, ny) || 1;
      nr /= L; ny /= L;
      segN.push([nr, ny]);
    }
    const isCap = (i: number) => Math.abs(pts[i + 1][1] - pts[i][1]) < 1e-5;
    // geglättete Normalen je Profilpunkt (nur zwischen Mantelabschnitten)
    const ptN = (i: number, seg: number): [number, number] => {
      const a = segN[seg];
      const other = i === seg ? seg - 1 : seg + 1;
      if (other < 0 || other >= segN.length || isCap(other) || isCap(seg)) return a;
      const b = segN[other];
      const x = a[0] + b[0], y = a[1] + b[1];
      const l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    const TAU = Math.PI * 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1];
      const cap = isCap(i);
      const n0 = ptN(i, i), n1 = ptN(i + 1, i);
      for (let k = 0; k < staves; k++) {
        const parts: [number, number, number][] = cap ? [[k, k + 1, 0.78]] : [[k, k + seam, 0.4], [k + seam, k + 1, tones[k]]];
        for (const [f0, f1, tone] of parts) {
          const a0 = (f0 / staves) * TAU, a1 = (f1 / staves) * TAU;
          const P = (r: number, y: number, a: number) => [r * Math.sin(a), y, r * Math.cos(a)];
          const N = (n: [number, number], a: number) => [n[0] * Math.sin(a), n[1], n[0] * Math.cos(a)];
          const A = P(r0, y0, a0), B = P(r0, y0, a1), C = P(r1, y1, a1), D = P(r1, y1, a0);
          const nA = N(n0, a0), nB = N(n0, a1), nC = N(n1, a1), nD = N(n1, a0);
          const tris: [number[], number[], number[], number[], number[], number[]][] = [];
          if (r0 > 1e-5) tris.push([A, B, C, nA, nB, nC]);
          if (r1 > 1e-5) tris.push([A, C, D, nA, nC, nD]);
          for (const [p0, p1, p2, q0, q1, q2] of tris) {
            pos.push(...p0, ...p1, ...p2);
            nor.push(...q0, ...q1, ...q2);
            for (let v = 0; v < 3; v++) col.push(tc.r * tone, tc.g * tone, tc.b * tone);
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  });
}

/**
 * Unregelmäßiger Stein/Felsbrocken (deterministisch nach seed), Radius ≈ 1. Seit Version 3.0 gerundet: Buckel, von
 * Bruchflächen gekappt, mit weichen Normalen statt sichtbarer Dreiecke. `detail` 0 = Kiesel, 1 = Felsen.
 */
export function rockGeo(seed: number, detail = 1, rough = 0.28): THREE.BufferGeometry {
  return cached(`rock${seed}|${detail}|${rough}`, () => {
    const g = new THREE.IcosahedronGeometry(1, detail === 0 ? 1 : 4);
    const rnd = mulberry32(seed * 7919 + 13);
    const dir = (): THREE.Vector3 => new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    // Buckel: wenige breite Wellen in zufällige Richtungen, dazu Bruchebenen
    const waves = Array.from({ length: 7 }, (_, i) => ({ d: dir(), f: 1.6 + i * 0.75, a: rnd() * 6.28, w: 0.62 / (1 + i * 0.5) }));
    const cuts = Array.from({ length: detail === 0 ? 4 : 8 }, () => ({ n: dir(), o: 1 - rough * (0.5 + rnd() * 0.9) }));
    const shape = (p: THREE.Vector3): THREE.Vector3 => {
      let h = 0;
      for (const w of waves) h += Math.sin(p.dot(w.d) * w.f + w.a) * w.w;
      p.multiplyScalar(1 + h * rough * 0.42);
      for (const c of cuts) {
        const k = p.dot(c.n) - c.o, soft = 0.07;
        if (k > -soft) p.addScaledVector(c.n, -(k > soft ? k : ((k + soft) * (k + soft)) / (4 * soft)) * 0.93);
      }
      return p;
    };
    return sculptStone(g, shape, detail === 0 ? 0.22 : 0.07);
  });
}

/** Kugelnetz nach `shape` (Einheitsrichtung → Punkt) formen, weiche Normalen aus der Form selbst */
function sculptStone(g: THREE.BufferGeometry, shape: (p: THREE.Vector3) => THREE.Vector3, e: number): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
  const nor = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    // auf vier Stellen runden: gemeinsame Ecken der Dreiecke bleiben bitgleich (werden beim Zusammenführen geteilt)
    v.set(Math.round(v.x * 1e4) / 1e4, Math.round(v.y * 1e4) / 1e4, Math.round(v.z * 1e4) / 1e4);
    t1.set(v.y, -v.x, 0);
    if (t1.lengthSq() < 0.05) t1.set(0, v.z, -v.y);
    t1.normalize();
    t2.crossVectors(v, t1);
    a.copy(shape(q.copy(v).addScaledVector(t1, e).normalize())).sub(shape(q.copy(v).addScaledVector(t1, -e).normalize()));
    b.copy(shape(q.copy(v).addScaledVector(t2, e).normalize())).sub(shape(q.copy(v).addScaledVector(t2, -e).normalize()));
    n.crossVectors(a, b).normalize();
    if (n.dot(v) < 0) n.negate();
    nor.set([n.x, n.y, n.z], i * 3);
    shape(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** Hinkelstein: kantige Säule (−1…1), nach oben schmaler, mit schrägem Bruch als Kopf */
export function menhirGeo(seed: number): THREE.BufferGeometry {
  return cached(`menhir${seed}`, () => {
    const rnd = mulberry32(seed * 6131 + 5);
    const slope = (rnd() < 0.5 ? -1 : 1) * (0.22 + rnd() * 0.2), slopeZ = (rnd() - 0.5) * 0.3, top = 0.6 + rnd() * 0.14, bend = (rnd() - 0.5) * 0.18, ph = rnd() * 6;
    return sculptStone(
      new THREE.IcosahedronGeometry(1, 6),
      (p) => {
        const r = Math.pow(p.x ** 4 + p.y ** 4 + p.z ** 4, -0.25);
        p.multiplyScalar(r);
        const t = (p.y + 1) / 2;
        const w = 1.04 - (1.04 - top) * t * t + 0.05 * Math.sin(p.y * 5 + ph) + 0.035 * Math.sin(p.y * 11 + p.x * 3 + ph * 2);
        const x = p.x * w + bend * t * t, z = p.z * w * (1 + 0.07 * Math.sin(p.x * 4 + ph));
        const y = p.y + Math.max(0, t - 0.4) * (x * slope + z * slopeZ) + 0.03 * Math.sin(x * 6 + z * 5 + ph);
        return p.set(x, y, z);
      },
      0.06,
    );
  });
}

/** Behauener Monolith für Inschriften (m): Fuß bei y = −0,35, Kopf schräg bei ≈ 1,85, ebene Vorderseite bei z = 0,235 */
export function carvedStoneGeo(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 4409 + 21);
  const slope = -0.2 - rnd() * 0.2, ph = rnd() * 6, lean = (rnd() - 0.5) * 0.05;
  return sculptStone(
    new THREE.IcosahedronGeometry(1, 7),
    (p) => {
      p.multiplyScalar(Math.pow(p.x ** 6 + p.y ** 6 + p.z ** 6, -1 / 6));
      const t = (p.y + 1) / 2;
      // Kanten bestoßen, Seiten und Rücken leicht wellig
      const chip = 1 - 0.05 * Math.max(0, Math.sin(p.y * 7 + ph) * Math.sin(p.y * 17 + p.x * 4 + ph));
      const x = p.x * 0.49 * (1 - 0.2 * t) * chip + lean * t;
      const z = p.z * 0.262 * (1 - 0.05 * t) + (p.z < 0 ? 0.012 * Math.sin(p.x * 5 + p.y * 6 + ph) : 0);
      const y = -0.35 + 2.2 * t + Math.max(0, t - 0.7) * 3.3 * (x * slope) + 0.02 * Math.sin(x * 14 + ph) * t;
      // Schauseite geglättet; am Rand fällt sie rund ab
      const over = z - 0.215;
      return p.set(x, y, over > 0 ? 0.215 + 0.02 * (1 - Math.exp(-over / 0.012)) : z);
    },
    0.035,
  );
}

/**
 * Stein mit bemoosten Oberseiten: Eckenfarben (Grundton → Moos nach Neigung) für `keepColors`. `sx/sy/sz` = spätere
 * Skalierung – sie bestimmt, welche Flächen am Ende nach oben zeigen. Ersetzt die früheren aufgelegten Moosscheiben.
 */
export function mossy(geo: THREE.BufferGeometry, color: string, sx: number, sy: number, sz: number, amount = 1): THREE.BufferGeometry {
  const g = geo.clone();
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const base = new THREE.Color(color), moss = new THREE.Color('#6f8c44'), c = new THREE.Color();
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * sx, y = p.getY(i) * sy, z = p.getZ(i) * sz;
    const nx = n.getX(i) / sx, ny = n.getY(i) / sy, nz = n.getZ(i) / sz;
    const up = ny / Math.hypot(nx, ny, nz);
    const v = Math.sin(x * 3.1 + z * 1.7) * 0.5 + Math.sin(z * 4.3 - x * 2.2 + y * 2) * 0.35 + Math.sin(x * 9 + z * 7.3) * 0.15;
    c.copy(base).multiplyScalar(0.93 + 0.1 * Math.sin(x * 1.3 + y * 2.1 + z));
    const t = Math.min(1, Math.max(0, (up + v * 0.22 - (1.02 - 0.42 * amount)) / 0.3));
    c.lerp(moss, t * t * (3 - 2 * t) * 0.92);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// ───────────────────────────── Kit ─────────────────────────────

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

/** Holzmaterialien (Textur 'grain'): Maserung folgt dem Teil statt der Welt */
const GRAINED = new WeakSet<THREE.Material>();
/** Texturen für Flächen (Putz, Dielen, Pflaster, Fels): Quader daraus bleiben scharfkantig und weltprojiziert */
const SURFACES = new WeakSet<THREE.Texture>();
/** Mauerwerk: Blöcke bekommen Fasen, lange Mauerstücke stoßen scharfkantig aneinander */
const MASONRY = new WeakSet<THREE.Texture>();

function flatSided(mat: THREE.Material, size: number): boolean {
  const map = (mat as THREE.MeshStandardMaterial).map;
  return !!map && (SURFACES.has(map) || (size > 2.4 && MASONRY.has(map)));
}

const _w = new THREE.Vector3();

/** Zufallswert 0…1 eines Teils aus seiner Lage (gleiche Lage ⇒ gleiches Aussehen) */
function seedAt(m: THREE.Matrix4, w: number, h: number, d: number): number {
  _w.setFromMatrixPosition(m);
  const v = Math.sin(_w.x * 127.1 + _w.y * 311.7 + _w.z * 74.7 + w * 53.3 + h * 19.9 + d * 91.1) * 43758.5453;
  return v - Math.floor(v);
}

export class Kit {
  constructor(
    public sink: Sinkish,
    public m: THREE.Matrix4 = new THREE.Matrix4(),
    /** Detailstufe aller Teile dieses Kits (PERF2; Standard 'core') */
    public detail?: SinkDetail,
    /** Bezugspunkt (Welt) für die Detailzelle – hält ein Objekt in EINER Zelle */
    public anchor?: { x: number; z: number },
  ) {}

  /** Untergeordneter Rahmen (Position, Drehung um Y, gleichmäßige Skalierung, optional Neigung) */
  at(x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0): Kit {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(s, s, s));
    return new Kit(this.sink, this.m.clone().multiply(local), this.detail, this.anchor);
  }

  /** Rahmen mit nicht-uniformer Skalierung */
  atS(x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number): Kit {
    _e.set(0, ry, 0);
    _q.setFromEuler(_e);
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.clone(), new THREE.Vector3(sx, sy, sz));
    return new Kit(this.sink, this.m.clone().multiply(local), this.detail, this.anchor);
  }

  withSink(sink: Sinkish): Kit {
    return new Kit(sink, this.m.clone(), this.detail, this.anchor);
  }

  /** Gleicher Rahmen, andere Detailstufe */
  withDetail(detail: SinkDetail | undefined): Kit {
    return new Kit(this.sink, this.m, detail, this.anchor);
  }

  /** Bezugspunkt = Ursprung dieses Rahmens (Welt) */
  anchored(): Kit {
    const e = this.m.elements;
    return new Kit(this.sink, this.m, this.detail, { x: e[12], z: e[14] });
  }

  point(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }

  part(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, o: PartOpts = {}): void {
    _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    const full = this.m.clone().multiply(_m);
    this.sink.add(geo, mat, full, { color: o.color, uv: o.uv, uvScale: o.uvScale, castShadow: o.cast, receiveShadow: o.recv, detail: o.detail ?? this.detail, anchor: this.anchor, keepColors: o.keepColors, plain: o.plain });
  }

  /** Quader, zentriert */
  box(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, o: PartOpts = {}): void {
    _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _q.setFromEuler(_e);
    this.block(mat, w, h, d, new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(1, 1, 1)), o);
  }

  /** Quader in fertiger Größe unter `local`: gefaste Kanten, bei Holz Maserung längs, eigener Ton je Teil */
  private block(mat: THREE.Material, w: number, h: number, d: number, local: THREE.Matrix4, o: PartOpts): void {
    const full = this.m.clone().multiply(local);
    const base = { uvScale: o.uvScale, castShadow: o.cast, receiveShadow: o.recv, detail: o.detail ?? this.detail, anchor: this.anchor };
    if (o.sharp || o.uv === 'keep' || flatSided(mat, Math.max(w, h, d))) {
      this.sink.add(GEO.box(), mat, full.multiply(_m.makeScale(w, h, d)), { ...base, color: o.color, uv: o.uv, keepColors: o.keepColors });
      return;
    }
    const grained = GRAINED.has(mat);
    const vc = (mat as THREE.MeshStandardMaterial).vertexColors === true;
    // Winzige Teile ohne Fase: man sieht sie nicht, sie kostet nur Dreiecke
    const b = Math.min(w, h, d) >= MIN_BEVEL_SIDE && Math.max(w, h, d) >= 0.06 ? bevelFor(w, h, d) : 0;
    const look: ShapeLook = { seed: seedAt(full, w, h, d), grain: grained ? (o.uvScale ?? 2) : undefined, color: vc ? new THREE.Color(o.color ?? '#ffffff') : undefined, wear: grained ? 1.2 : 1.08 };
    this.sink.add(boxShape(w, h, d, b, look), mat, full, { ...base, uv: grained ? 'keep' : 'box', keepColors: vc });
  }

  /** Quader mit Unterkante bei y */
  boxB(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, o?: PartOpts): void {
    this.box(mat, w, h, d, x, y + h / 2, z, o);
  }

  /** Zylinder, zentriert; top = Radiusverhältnis oben/unten */
  cyl(mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, o: PartOpts & { seg?: number; top?: number; open?: boolean } = {}): void {
    const src = GEO.cyl(o.seg ?? 10, o.top ?? 1, o.open ?? false);
    if (!GRAINED.has(mat) || o.uv === 'keep' || o.keepColors) {
      this.part(src, mat, x, y, z, r, h, r, o);
      return;
    }
    this.part(this.log(src, mat, r, h, x, y, z, o), mat, x, y, z, r, h, r, { ...o, uv: 'keep', keepColors: true });
  }

  private log(src: THREE.BufferGeometry, mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, o: PartOpts): THREE.BufferGeometry {
    const vc = (mat as THREE.MeshStandardMaterial).vertexColors === true;
    _w.set(x, y, z);
    const seed = seedAt(new THREE.Matrix4().makeTranslation(_w).premultiply(this.m), r, h, r);
    return logShape(src, r, h, { seed, grain: o.uvScale ?? 2, color: vc ? new THREE.Color(o.color ?? '#ffffff') : undefined });
  }

  /** Zylinder mit Unterkante bei y */
  cylB(mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, o: PartOpts & { seg?: number; top?: number; open?: boolean } = {}): void {
    this.cyl(mat, r, h, x, y + h / 2, z, o);
  }

  sphere(mat: THREE.Material, rx: number, ry: number, rz: number, x: number, y: number, z: number, o: PartOpts & { w?: number; h?: number } = {}): void {
    this.part(GEO.sphere(o.w ?? 10, o.h ?? 7), mat, x, y, z, rx, ry, rz, o);
  }

  cone(mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, o: PartOpts & { seg?: number } = {}): void {
    this.part(GEO.cone(o.seg ?? 8), mat, x, y, z, r, h, r, o);
  }

  geo(g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, o?: PartOpts): void {
    this.part(g, mat, x, y, z, sx, sy, sz, o);
  }

  /** Stab/Balken von A nach B (Querschnitt w × d, bzw. Zylinder bei seg) */
  rod(mat: THREE.Material, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, o: PartOpts & { seg?: number; d?: number } = {}): void {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    if (len < 1e-5) return;
    dir.divideScalar(len);
    const q = new THREE.Quaternion().setFromUnitVectors(_up, dir);
    const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    if (!o.seg) {
      this.block(mat, w, len, o.d ?? w, new THREE.Matrix4().compose(_p.set(mx, my, mz), q, _s.set(1, 1, 1)), o);
      return;
    }
    const grained = GRAINED.has(mat);
    const geo = grained ? this.log(GEO.cyl(o.seg), mat, w, len, mx, my, mz, o) : GEO.cyl(o.seg);
    const full = this.m.clone().multiply(_m.compose(_p.set(mx, my, mz), q, _s.set(w, len, o.d ?? w)));
    this.sink.add(geo, mat, full, { color: o.color, uv: grained ? 'keep' : o.uv, keepColors: grained, uvScale: o.uvScale, castShadow: o.cast, receiveShadow: o.recv, detail: o.detail ?? this.detail, anchor: this.anchor });
  }
}

// ───────────────────────────── Farben & Zufall ─────────────────────────────

export function shade(hex: THREE.ColorRepresentation, f: number): string {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * f);
  c.g = Math.min(1, c.g * f);
  c.b = Math.min(1, c.b * f);
  return `#${c.getHexString()}`;
}

export function mix(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number): string {
  const c = new THREE.Color(a).lerp(new THREE.Color(b), t);
  return `#${c.getHexString()}`;
}

export function rngFor(key: string | number): () => number {
  return mulberry32(typeof key === 'number' ? key : hashString(key));
}

export const pick = <T>(rnd: () => number, arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length];

// Holztöne (Vertex-Farben auf vertexColorWood; Textur ist hell → Töne eher hell wählen)
export const WOOD = {
  dark: '#6e5038',
  mid: '#a87c54',
  light: '#d0a878',
  red: '#9a6040',
  old: '#8a7a68',
  oak: '#b88c5c',
  black: '#4a3a2c',
  pale: '#e0c8a0',
};

// ───────────────────────────── Lokale Zusatzmaterialien ─────────────────────────────

export interface B2Mats {
  /** glänzend, Vertex-Farben (Flaschen, Glasuren, Äpfel) */
  gloss: THREE.MeshStandardMaterial;
  /** Metall mit Vertex-Farben (Werkzeuge, Waffen, Töpfe) */
  metal: THREE.MeshStandardMaterial;
  /** Gold/Messing, auch ohne Environment-Map gut sichtbar */
  gold: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  /** unbeleuchtet, Vertex-Farben (leuchtende Kleinteile, Glut, Runen-Punkte) */
  unlit: THREE.MeshBasicMaterial;
  /** Holz doppelseitig (Bootsrumpf, Körbe) */
  woodDS: THREE.MeshStandardMaterial;
  /** Stoff mit Vertex-Farben, doppelseitig */
  fabricVC: THREE.MeshStandardMaterial;
  /** Naturstein mit Vertex-Farben */
  stoneVC: THREE.MeshStandardMaterial;
  /** Quaderstein mit Vertex-Farben (Statuen, Gräber) */
  ashlarVC: THREE.MeshStandardMaterial;
  /** Innenflächen mit Vertex-Farben (eingebackene Verschattung): Putz, Dielen, Steinplatten, Pflaster */
  plasterVC: THREE.MeshStandardMaterial;
  planksVC: THREE.MeshStandardMaterial;
  flagVC: THREE.MeshStandardMaterial;
  cobbleVC: THREE.MeshStandardMaterial;
  /** polierter, heller Stein mit Vertex-Farben ohne Fugen (Statuen) */
  marble: THREE.MeshStandardMaterial;
  /** Laub/Pflanzen (flach schattiert, doppelseitig) */
  leaf: THREE.MeshStandardMaterial;
  /** Stroh/Heu mit Vertex-Farbe */
  strawVC: THREE.MeshStandardMaterial;
  /** stehendes Wasser (Tröge, Fässer) */
  waterStill: THREE.MeshStandardMaterial;
  /** Wasseroberfläche Brunnen (animiert über Geometrie) */
  water: THREE.MeshStandardMaterial;
  /** Wasserstrahlen (Textur-Scrolling) */
  jet: THREE.MeshStandardMaterial;
  /** Papier mit Schrift (UV keep) */
  paper: THREE.MeshStandardMaterial;
  /** Holzschild mit Brandschrift (UV keep) */
  signText: THREE.MeshStandardMaterial;
  /** Landkarte (UV keep) */
  map: THREE.MeshStandardMaterial;
  /** gravierte Steininschrift (UV keep) */
  engraved: THREE.MeshStandardMaterial;
  /** Schichtkerben, durchsichtige Auflage auf Stein (UV keep) */
  tally: THREE.MeshStandardMaterial;
  /** Teppiche (UV keep) */
  rug: (v: number) => THREE.MeshStandardMaterial;
  /** Buntglasfenster (leuchtend, UV keep) */
  stained: THREE.MeshStandardMaterial;
  /** leuchtende Runen (additiv, UV keep) */
  runes: THREE.MeshBasicMaterial;
  /** Spinnweben (alphaTest, UV keep) */
  cobweb: THREE.MeshLambertMaterial;
  /** Lichtbahnen aus Fenstern (additiv, UV keep) */
  shaft: THREE.MeshBasicMaterial;
  /** helles „Draußen“ hinter Türen/Treppenausgängen */
  outside: THREE.MeshBasicMaterial;
  /** immer leuchtendes Laternenglas (Innenräume) */
  lanternLit: THREE.MeshStandardMaterial;
  /** Ruß/Schwärze (Feuerstellen) */
  soot: THREE.MeshStandardMaterial;
  /** rauer Fels (Gruft, Höhle) */
  rock: THREE.MeshStandardMaterial;
  /** Naturstein/verwitterter Stein mit Vertex-Farben (Findlinge, Menhire, Grabsteine) */
  rockVC: THREE.MeshStandardMaterial;
  /** festgetretene Erde mit Steinchen, Tönung per Vertex-Farbe */
  earthVC: THREE.MeshStandardMaterial;
  /** Runenkreis am Boden (additiv, UV keep) */
  runeCircle: THREE.MeshBasicMaterial;
  /** Öffnung ins Dunkle (Treppenschacht) */
  void: THREE.MeshBasicMaterial;
  /** pulsierende Glut, je Farbe */
  ember: (hex: string, intensity?: number) => THREE.MeshStandardMaterial;
  /** alle Glutmaterialien (für Animation) */
  embers: Map<string, { mat: THREE.MeshStandardMaterial; base: number }>;
}

const b2Cache = new WeakMap<MaterialLibrary, B2Mats>();

export function b2mats(mats: MaterialLibrary): B2Mats {
  let m = b2Cache.get(mats);
  if (m) return m;
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const grainMap = mats.wood.map ?? null;
  const grainBump = mats.wood.bumpMap ?? null;
  const fabricMap = mats.fabric('#ffffff').map ?? null;
  const stoneMap = mats.stoneWall.map ?? null;
  const stoneBump = mats.stoneWall.bumpMap ?? null;
  const ashlarMap = mats.ashlar.map ?? null;
  const plasterRef = mats.plaster('#ffffff'), planksRef = mats.planks('#ffffff');
  const strawMap = mats.roof('thatch').map ?? null;
  const rugMats = new Map<number, THREE.MeshStandardMaterial>();
  const embers = new Map<string, { mat: THREE.MeshStandardMaterial; base: number }>();
  const writing = TX.writingTexture();
  const sign = TX.signTexture();
  const mapT = TX.mapTexture();
  const stainedT = TX.stainedGlassTexture();
  const runeT = TX.runeTexture();
  const webT = TX.cobwebTexture();
  const earthT = TX.earthTextures();
  const shaftT = TX.shaftTexture();
  const jetT = TX.jetTexture();
  m = {
    gloss: std({ vertexColors: true, roughness: 0.22, metalness: 0.05 }),
    metal: std({ vertexColors: true, roughness: 0.4, metalness: 0.55 }),
    gold: std({ color: '#e8b848', roughness: 0.32, metalness: 0.45, emissive: new THREE.Color('#4a3008'), emissiveIntensity: 0.35 }),
    brass: std({ map: mats.brass.map ?? null, color: '#d0a050', roughness: 0.38, metalness: 0.45, emissive: new THREE.Color('#2a1a04'), emissiveIntensity: 0.3 }),
    unlit: new THREE.MeshBasicMaterial({ vertexColors: true }),
    woodDS: std({ vertexColors: true, map: grainMap, bumpMap: grainBump, bumpScale: 0.4, roughness: 0.8, side: THREE.DoubleSide }),
    fabricVC: std({ vertexColors: true, map: fabricMap, roughness: 0.95, side: THREE.DoubleSide }),
    stoneVC: std({ vertexColors: true, map: stoneMap, bumpMap: stoneBump, bumpScale: 1.2, roughness: 0.93 }),
    ashlarVC: std({ vertexColors: true, map: ashlarMap, roughness: 0.85 }),
    plasterVC: std({ vertexColors: true, map: plasterRef.map, bumpMap: plasterRef.bumpMap, bumpScale: 0.35, roughness: 0.95 }),
    planksVC: std({ vertexColors: true, map: planksRef.map, bumpMap: planksRef.bumpMap, bumpScale: 0.6, roughness: 0.82 }),
    flagVC: std({ vertexColors: true, map: mats.flagstone.map, bumpMap: mats.flagstone.bumpMap, bumpScale: 1, roughness: 0.9 }),
    cobbleVC: std({ vertexColors: true, map: mats.cobble.map, bumpMap: mats.cobble.bumpMap, bumpScale: 1.4, roughness: 0.95 }),
    marble: std({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
    leaf: std({ vertexColors: true, roughness: 0.88, flatShading: true, side: THREE.DoubleSide }),
    strawVC: std({ vertexColors: true, map: strawMap, roughness: 0.95 }),
    waterStill: std({ color: '#3d5a62', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.86 }),
    water: std({ color: '#4f8090', roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.8, emissive: new THREE.Color('#0c2630'), emissiveIntensity: 1 }),
    jet: std({ map: jetT, color: '#e0f2ff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, roughness: 0.15, emissive: new THREE.Color('#3a5a6a'), emissiveIntensity: 0.6 }),
    paper: std({ map: writing, roughness: 0.9 }),
    signText: std({ map: sign, roughness: 0.85 }),
    map: std({ map: mapT, roughness: 0.9 }),
    engraved: std({ map: TX.engravedTexture(), roughness: 0.92 }),
    tally: std({ map: TX.tallyTexture(), roughness: 0.95, transparent: true, depthWrite: false }),
    rug(v: number) {
      const key = ((v % 3) + 3) % 3;
      let r = rugMats.get(key);
      if (!r) {
        r = std({ map: TX.rugTexture(key), roughness: 0.97 });
        rugMats.set(key, r);
      }
      return r;
    },
    stained: std({ map: stainedT, emissive: new THREE.Color('#ffffff'), emissiveMap: stainedT, emissiveIntensity: 1.25, roughness: 0.4 }),
    runes: new THREE.MeshBasicMaterial({ map: runeT, color: '#7ab8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    cobweb: new THREE.MeshLambertMaterial({ map: webT, transparent: true, opacity: 0.8, alphaTest: 0.05, depthWrite: false, side: THREE.DoubleSide }),
    shaft: new THREE.MeshBasicMaterial({ map: shaftT, color: '#fff0d0', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    outside: new THREE.MeshBasicMaterial({ color: '#e8eef0' }),
    lanternLit: std({ color: '#ffe8b0', emissive: new THREE.Color('#ffb050'), emissiveIntensity: 1.6, roughness: 0.4 }),
    soot: std({ color: '#1c1714', roughness: 1 }),
    // Fels aus der Bibliothek (gleiche Texturen wie im Bau-Atlas; dort im Hintergrund erzeugt)
    rock: std({ map: mats.rockPair.map, bumpMap: mats.rockPair.bump, bumpScale: 2.2, color: '#8a857c', roughness: 0.96 }),
    earthVC: std({ vertexColors: true, map: earthT.map, bumpMap: earthT.bump, bumpScale: 1.6, roughness: 0.97 }),
    rockVC: std({ vertexColors: true, map: mats.rockPair.map, bumpMap: mats.rockPair.bump, bumpScale: 1.8, roughness: 0.95 }),
    runeCircle: new THREE.MeshBasicMaterial({ map: TX.runeCircleTexture(), color: '#6aa8ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    void: new THREE.MeshBasicMaterial({ color: '#0a0806' }),
    ember(hex: string, intensity = 2.2) {
      const key = `${hex}|${intensity}`;
      let e = embers.get(key);
      if (!e) {
        e = { mat: std({ color: hex, emissive: new THREE.Color(hex), emissiveIntensity: intensity, roughness: 1 }), base: intensity };
        embers.set(key, e);
      }
      return e.mat;
    },
    embers,
  };
  for (const g of [mats.wood, mats.woodLight, mats.timber, mats.vertexColorWood, m.woodDS]) GRAINED.add(g);
  for (const g of [mats.planks('#ffffff'), mats.plaster('#ffffff'), mats.cobble, mats.flagstone, m.rock]) if (g.map) SURFACES.add(g.map);
  for (const g of [mats.stoneWall, mats.ashlar]) if (g.map) MASONRY.add(g.map);
  b2Cache.set(mats, m);
  return m;
}

// ───────────────────────────── Collider & Koordinaten ─────────────────────────────

/** lokale (lx, lz) eines um rot gedrehten Objekts bei (px, pz) → Welt */
export function rotXZ(px: number, pz: number, rot: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [px + lx * c + lz * s, pz - lx * s + lz * c];
}

export function boxCol(x: number, z: number, hw: number, hd: number, rot: number, y0: number, y1: number, tag: string, id?: string, blocksView?: boolean): ColliderBox {
  const c: ColliderBox = { kind: 'box', x, z, hw, hd, rot, y0, y1, tag };
  if (id) c.id = id;
  if (blocksView === false) c.blocksView = false;
  return c;
}

export function circleCol(x: number, z: number, r: number, y0: number, y1: number, tag: string, id?: string, blocksView?: boolean): ColliderCircle {
  const c: ColliderCircle = { kind: 'circle', x, z, r, y0, y1, tag };
  if (id) c.id = id;
  if (blocksView === false) c.blocksView = false;
  return c;
}

/** Collider-Rechteck eines lokal versetzten Teils (Rahmen px,pz,rot) */
export function localBoxCol(px: number, pz: number, rot: number, lx: number, lz: number, hw: number, hd: number, y0: number, y1: number, tag: string, id?: string): ColliderBox {
  const [x, z] = rotXZ(px, pz, rot, lx, lz);
  return boxCol(x, z, hw, hd, rot, y0, y1, tag, id);
}

// ───────────────────────────── Abstellflächen (Innenräume) ─────────────────────────────

export interface Surface {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rot: number;
  y: number;
}

const surfaceReg = new WeakMap<object, Surface[]>();

export function registerSurface(ctx: object, s: Surface): void {
  let arr = surfaceReg.get(ctx);
  if (!arr) surfaceReg.set(ctx, (arr = []));
  arr.push(s);
}

/** Oberkante einer registrierten Fläche unter (x,z), falls nahe an yHint (sonst yHint) */
export function snapToSurface(ctx: object, x: number, z: number, yHint: number, tol = 0.14): number {
  const arr = surfaceReg.get(ctx);
  if (!arr) return yHint;
  let best = yHint;
  let bestD = tol;
  for (const s of arr) {
    const dx = x - s.x;
    const dz = z - s.z;
    const c = Math.cos(s.rot);
    const sn = Math.sin(s.rot);
    // Welt → lokal (Inverse von rotXZ)
    const lx = dx * c - dz * sn;
    const lz = dx * sn + dz * c;
    if (Math.abs(lx) > s.hw + 0.02 || Math.abs(lz) > s.hd + 0.02) continue;
    const d = Math.abs(s.y - yHint);
    if (d <= bestD) {
      bestD = d;
      best = s.y;
    }
  }
  return best;
}

// ───────────────────────────── Sonstiges ─────────────────────────────

/** Lathe-Punkte aus kompakter Liste [r, y, r, y, ...] */
export function lp(...v: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i], v[i + 1]]);
  return out;
}

export function hashUnit(s: string): number {
  return (hashString(s) % 100000) / 100000;
}
