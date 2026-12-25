import * as THREE from 'three';
import { clamp, mulberry32, smoothstep } from '../../core/math';

/**
 * Prozedurale Pflanzen-/Fels-Geometrien (Vertexfarben, Attribut `aVeg` für Wind/Tönung).
 * Alle Geometrien haben ihren Ursprung am Fuß (y = 0) und sind für InstancedMesh gedacht.
 */

type V3 = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = (hex: string) => new THREE.Color(hex);

// ───────────────────────── Rauschen ─────────────────────────

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 3D-Wertrauschen −1..1 */
export function vnoise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  const x00 = L(c(0, 0, 0), c(1, 0, 0), u), x10 = L(c(0, 1, 0), c(1, 1, 0), u);
  const x01 = L(c(0, 0, 1), c(1, 0, 1), u), x11 = L(c(0, 1, 1), c(1, 1, 1), u);
  return L(L(x00, x10, v), L(x01, x11, v), w) * 2 - 1;
}

// ───────────────────────── Akkumulator ─────────────────────────

export class GeoAcc {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  veg: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  hasUv = false;

  get count() {
    return this.p.length / 3;
  }

  vert(p: V3, n: V3, c: THREE.Color, sway: number, tint: number, u = 0, v = 0): number {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.c.push(c.r, c.g, c.b);
    this.veg.push(sway, tint);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }

  /** Dreieck; mit `hint` wird die Reihenfolge so gewählt, dass die Flächennormale zum Hinweis zeigt */
  tri(a: number, b: number, c: number, hint?: V3) {
    if (hint) {
      const P = this.p;
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      if (nx * hint.x + ny * hint.y + nz * hint.z < 0) {
        this.idx.push(a, c, b);
        return;
      }
    }
    this.idx.push(a, b, c);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aVeg', new THREE.Float32BufferAttribute(this.veg, 2));
    if (this.hasUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// ───────────────────────── Grundformen ─────────────────────────

interface TubeOpts {
  radial: number;
  color: (p: V3, n: V3, t: number, ang: number) => THREE.Color;
  sway: (p: V3) => number;
  cap?: boolean;
}

/** Verjüngte Röhre entlang eines Pfades (Stämme, Äste) */
function tube(acc: GeoAcc, path: V3[], radii: number[], o: TubeOpts) {
  const n = path.length;
  const T: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
    T.push(b.clone().sub(a).normalize());
  }
  // Paralleltransport des Rahmens
  let N = Math.abs(T[0].y) < 0.9 ? v3(0, 1, 0).cross(T[0]).normalize() : v3(1, 0, 0).cross(T[0]).normalize();
  const rings: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const axis = T[i - 1].clone().cross(T[i]);
      const s = axis.length();
      if (s > 1e-6) {
        const ang = Math.asin(clamp(s, -1, 1));
        N.applyAxisAngle(axis.normalize(), ang);
      }
    }
    const B = T[i].clone().cross(N).normalize();
    N = B.clone().cross(T[i]).normalize();
    const ring: number[] = [];
    for (let j = 0; j <= o.radial; j++) {
      const ang = (j / o.radial) * Math.PI * 2;
      const dir = N.clone().multiplyScalar(Math.cos(ang)).add(B.clone().multiplyScalar(Math.sin(ang)));
      const p = path[i].clone().addScaledVector(dir, radii[i]);
      const t = i / (n - 1);
      ring.push(acc.vert(p, dir, o.color(p, dir, t, ang), o.sway(p), 0));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < o.radial; j++) {
      const a = rings[i][j], b = rings[i][j + 1], c = rings[i + 1][j], d = rings[i + 1][j + 1];
      const mid = path[i].clone().add(path[i + 1]).multiplyScalar(0.5);
      const hint = v3(acc.p[a * 3], acc.p[a * 3 + 1], acc.p[a * 3 + 2]).sub(mid);
      acc.tri(a, b, c, hint);
      acc.tri(b, d, c, hint);
    }
  }
  if (o.cap) {
    const last = path[n - 1];
    const tip = last.clone().addScaledVector(T[n - 1], radii[n - 1] * 1.5);
    const ti = acc.vert(tip, T[n - 1], o.color(tip, T[n - 1], 1, 0), o.sway(tip), 0);
    const ring = rings[n - 1];
    for (let j = 0; j < o.radial; j++) acc.tri(ring[j], ring[j + 1], ti, T[n - 1]);
  }
}

interface BlobOpts {
  detail: number;
  squash: number;
  seed: number;
  rough: number;
  /** Zentrum der Krone für weiche, „volumige“ Normalen */
  crownCenter: V3;
  normalBlend: number;
  /** `cav` = −1 (Mulde zwischen Blattbüscheln) … 1 (vorstehender Büschel) */
  color: (p: V3, n: V3, cav: number) => THREE.Color;
  sway: (p: V3) => number;
  tint: number;
  flatBottom?: number;
  /** feine Büschel-Beulen (Anteil des Radius, Standard 0) */
  lumps?: number;
}

const icoCache = new Map<number, Float32Array>();
function unitIco(detail: number): Float32Array {
  let a = icoCache.get(detail);
  if (!a) {
    a = new THREE.IcosahedronGeometry(1, detail).getAttribute('position').array as Float32Array;
    icoCache.set(detail, a);
  }
  return a;
}

/** Ikosaeder als indizierte Liste (gemeinsame Ecken: ≈ 1/5 der Vertices der nicht indizierten Form) */
const icoIdxCache = new Map<number, { pos: Float32Array; idx: number[] }>();
function unitIcoIndexed(detail: number): { pos: Float32Array; idx: number[] } {
  let e = icoIdxCache.get(detail);
  if (!e) {
    const src = unitIco(detail);
    const map = new Map<string, number>();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const key = `${Math.round(src[i] * 1e4)},${Math.round(src[i + 1] * 1e4)},${Math.round(src[i + 2] * 1e4)}`;
      let k = map.get(key);
      if (k === undefined) {
        k = pos.length / 3;
        map.set(key, k);
        pos.push(src[i], src[i + 1], src[i + 2]);
      }
      idx.push(k);
    }
    e = { pos: new Float32Array(pos), idx };
    icoIdxCache.set(detail, e);
  }
  return e;
}

/**
 * Laubballen/Busch-Ballen als verbeulte Ikosaeder-Kugel (indiziert, weich schattiert). Die Beulen bilden
 * Blattbüschel; die Farbfunktion erhält die Wölbung (`cav`), um Mulden dunkler und Büschel heller zu tönen.
 */
function blob(acc: GeoAcc, center: V3, radius: number, o: BlobOpts) {
  const { pos, idx } = unitIcoIndexed(o.detail);
  const s = o.seed * 7.31;
  const base = acc.count;
  const lumps = o.lumps ?? 0;
  const span = o.rough * 1.5 + lumps + 1e-6;
  for (let i = 0; i < pos.length; i += 3) {
    const d = v3(pos[i], pos[i + 1], pos[i + 2]).normalize();
    const n1 = vnoise3(d.x * 2.1 + s, d.y * 2.1 - s, d.z * 2.1 + s * 0.5);
    const n2 = vnoise3(d.x * 4.3 - s, d.y * 4.3, d.z * 4.3 + s);
    const n3 = lumps > 0 ? Math.abs(vnoise3(d.x * 7.7 + s * 0.3, d.y * 7.7 + 3.1, d.z * 7.7 - s)) * 2 - 0.6 : 0;
    const off = o.rough * n1 + o.rough * 0.5 * n2 + lumps * n3;
    const disp = 1 + off;
    const p = d.clone().multiplyScalar(radius * disp);
    p.y *= o.squash;
    if (o.flatBottom !== undefined && p.y < -radius * o.flatBottom) p.y = -radius * o.flatBottom + (p.y + radius * o.flatBottom) * 0.15;
    p.add(center);
    const toC = p.clone().sub(o.crownCenter).normalize();
    const nrm = d.clone().multiplyScalar(1 - o.normalBlend).addScaledVector(toC, o.normalBlend).normalize();
    const cav = clamp(off / span, -1, 1);
    acc.vert(p, nrm, o.color(p, nrm, cav), o.sway(p), o.tint);
  }
  for (let i = 0; i < idx.length; i++) acc.idx.push(base + idx[i]);
}

/**
 * Tannen-Etage: hängender Zweigkranz mit gezacktem Rand. Profil konkav (Spitze → Mittelring → Zweigspitzen),
 * dadurch wirkt die Etage wie ein Kranz aus Zweigen statt wie ein glatter Kegel. Die Zweigspitzen hängen,
 * der Mittelring liegt zwischen den Spitzen versetzt. `side`: 1 = Spitze/Kern, 0 = Mittelring, 2 = Zweigspitze,
 * −1 = Unterseite.
 */
function firTier(acc: GeoAcc, base: V3, r: number, h: number, seg: number, phase: number, colorFn: (p: V3, n: V3, side: number) => THREE.Color, sway: (p: V3) => number, droop = 1) {
  const apex = base.clone().add(v3(0, h, 0));
  const outer: { p: V3; n: V3 }[] = [];
  const mid: { p: V3; n: V3 }[] = [];
  for (let j = 0; j <= seg; j++) {
    const ang = (j / seg) * Math.PI * 2 + phase;
    const tip = j % 2 === 0 ? 1 : 0;
    const wob = 1 + 0.07 * Math.sin(j * 2.3 + phase * 3.1);
    const rr = r * (tip ? 1.08 : 0.78) * wob;
    const p = base.clone().add(v3(Math.cos(ang) * rr, tip ? (-0.24 * (r / 2.4) - 0.06) * droop : 0.1, Math.sin(ang) * rr));
    const nrm = v3(Math.cos(ang) * h, r * 0.9, Math.sin(ang) * h).normalize().lerp(v3(Math.cos(ang), 0.9, Math.sin(ang)).normalize(), 0.45).normalize();
    outer.push({ p, n: nrm });
    // Mittelring: halb versetzt, etwas eingezogen und angehoben (konkaves Profil)
    const am = ang + Math.PI / seg;
    const rm = r * (tip ? 0.5 : 0.56);
    const pm = base.clone().add(v3(Math.cos(am) * rm, h * 0.36 + (tip ? 0.04 : 0), Math.sin(am) * rm));
    const nm = v3(Math.cos(am), 1.25, Math.sin(am)).normalize();
    mid.push({ p: pm, n: nm });
  }
  // gemeinsame Ecken (indiziert): Spitze, Mittelring, Zweigspitzen oben, Zweigspitzen unten
  const upN = v3(0, 1, 0);
  const ia = acc.vert(apex, upN, colorFn(apex, upN, 1), sway(apex), 1);
  const im: number[] = mid.map((m) => acc.vert(m.p, m.n, colorFn(m.p, m.n, 0), sway(m.p), 1));
  const io: number[] = outer.map((o, j) => acc.vert(o.p, o.n, colorFn(o.p, o.n, j % 2 === 0 ? 2 : 0), sway(o.p), 1));
  for (let j = 0; j < seg; j++) {
    // Spitze → Mittelring
    acc.tri(im[j], im[j + 1], ia, mid[j].p.clone().add(mid[j + 1].p).multiplyScalar(0.5).sub(base).setY(0.6));
    // Mittelring → Zweigspitzen (zwei Dreiecke je Abschnitt)
    const hint = outer[j].p.clone().add(outer[j + 1].p).multiplyScalar(0.5).sub(base).setY(0.4);
    acc.tri(io[j], io[j + 1], im[j], hint);
    acc.tri(im[j === 0 ? seg - 1 : j - 1], io[j], im[j], hint);
  }
  // Unterseite (flacher, umgedrehter Kegel)
  const under = base.clone().add(v3(0, h * 0.28, 0));
  const dn = v3(0, -1, 0);
  const iu = acc.vert(under, dn, colorFn(under, dn, -1), sway(under), 1);
  const iun: number[] = outer.map((o) => acc.vert(o.p, dn, colorFn(o.p, dn, -1), sway(o.p), 1));
  for (let j = 0; j < seg; j++) acc.tri(iun[j], iun[j + 1], iu, dn);
}

/** Gebogener Halm/Blatt als Streifen (doppelseitig zu rendern) */
function blade(
  acc: GeoAcc,
  root: V3,
  dir: V3,
  height: number,
  width: number,
  bend: number,
  segs: number,
  colorFn: (t: number) => THREE.Color,
  swayScale: number,
  tint: number,
  uvs = false,
) {
  const side = v3(-dir.z, 0, dir.x).normalize();
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  const ids: [number, number][] = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const p = root.clone().add(v3(0, height * t * (1 - bend * 0.35 * t * t), 0)).addScaledVector(dir, bend * height * t * t);
    const w = width * (1 - t * 0.85) * (s === segs ? 0 : 1);
    const nrm = v3(0, 1, 0);
    const c = colorFn(t);
    const sw = Math.pow(t, 1.5) * swayScale;
    if (s === segs) {
      const i = acc.vert(p, nrm, c, sw, tint, 0.5, 1);
      ids.push([i, i]);
    } else {
      const a = acc.vert(p.clone().addScaledVector(side, -w / 2), nrm, c, sw, tint, 0, t);
      const b = acc.vert(p.clone().addScaledVector(side, w / 2), nrm, c, sw, tint, 1, t);
      ids.push([a, b]);
    }
  }
  if (uvs) acc.hasUv = true;
  for (let s = 0; s < segs; s++) {
    const [a, b] = ids[s];
    const [c, d] = ids[s + 1];
    acc.idx.push(a, b, c);
    if (c !== d) acc.idx.push(b, d, c);
  }
}

// ───────────────────────── Bäume ─────────────────────────

export interface TreeGeo {
  /** feinste Stufe (nur nah bei „Hoch“): gleiche Ballen, feiner unterteilt und stärker verbeult */
  fine: THREE.BufferGeometry;
  lod0: THREE.BufferGeometry;
  lod1: THREE.BufferGeometry;
  trunkRadius: number;
  height: number;
}

/** Stufe der Baumgeometrie: 2 = fein, 1 = voll, 0 = vereinfacht */
type TreeLod = 0 | 1 | 2;

interface Clump {
  c: V3;
  r: number;
  squash: number;
  /** Farbton des Büschels (Variation innerhalb der Krone) */
  tone: THREE.Color;
}

/** Laubfarben je Baumart: Grundtöne (je Büschel gewählt), Lichtkante, Tiefe */
interface LeafPalette {
  tones: string[];
  hi: string;
}

const PALETTE: Record<'oak' | 'birch' | 'bush', LeafPalette> = {
  oak: { tones: ['#46702a', '#527c2e', '#3f6626', '#5a7f30', '#4b7432'], hi: '#a5b84c' },
  birch: { tones: ['#729c3e', '#7fa646', '#6a933c', '#88a84a'], hi: '#c6cc62' },
  bush: { tones: ['#3f6a2a', '#47722c', '#3a6228', '#4f7630'], hi: '#8fa646' },
};

/**
 * Farbe eines Laubbüschels: innen/unten dunkel (Selbstverschattung der Krone), oben Lichtkante, Mulden zwischen
 * den Blattbüscheln dunkler, vorstehende Büschel heller; leichte Zufallsstreuung je Ecke.
 */
function crownColorFn(crown: V3, crownR: number, crownH: number, hi: THREE.Color, rnd: () => number) {
  const tmp = new THREE.Color();
  return (tone: THREE.Color) => (p: V3, n: V3, cav: number) => {
    const rx = (p.x - crown.x) / crownR, ry = (p.y - crown.y) / crownH, rz = (p.z - crown.z) / crownR;
    const dist = Math.hypot(rx, ry, rz);
    const ao = smoothstep(0.15, 1.0, dist);
    const up = n.y * 0.5 + 0.5;
    const below = smoothstep(0.05, -0.8, ry);
    tmp.copy(tone).multiplyScalar((0.44 + 0.42 * ao + 0.22 * up) * (1 - 0.28 * below));
    tmp.lerp(hi, smoothstep(0.5, 1.0, up) * ao * 0.42 * (0.4 + 0.6 * Math.max(cav, 0)));
    tmp.multiplyScalar((0.84 + 0.26 * (cav * 0.5 + 0.5)) * (0.95 + rnd() * 0.1));
    return tmp.clone();
  };
}

function swayFn(H: number) {
  return (p: V3) => clamp(Math.pow(Math.max(p.y, 0) / H, 1.6), 0, 1.2) * (1 + Math.hypot(p.x, p.z) * 0.08);
}

function barkColorFn(base: THREE.Color, top: THREE.Color, H: number, seed: number, moss?: THREE.Color) {
  return (p: V3, n: V3, _t: number, ang: number) => {
    const c = base.clone().lerp(top, clamp(p.y / H, 0, 1));
    // Borkenrillen: längs gestreckt (Rauschen schnell um den Umfang, langsam in der Höhe)
    const streak = vnoise3(Math.cos(ang) * 2 + seed, p.y * 1.3, Math.sin(ang) * 2);
    const groove = vnoise3(Math.cos(ang) * 6.5 - seed, p.y * 0.45, Math.sin(ang) * 6.5);
    c.multiplyScalar((0.85 + streak * 0.18) * (0.9 + 0.14 * Math.abs(groove)));
    if (moss && p.y < 1.1 && n.z < 0.25) c.lerp(moss, (1 - p.y / 1.1) * 0.6 * clamp(0.25 - n.z, 0, 1));
    return c;
  };
}

/** Büschel auf einer Ellipsoid-Schale (Goldener-Winkel-Spirale), oben dichter, unten offener */
function shellClumps(rnd: () => number, crown: V3, CR: number, CH: number, n: number, rMin: number, rMax: number, yTop: number, yBot: number, tones: THREE.Color[], squash: number): Clump[] {
  const out: Clump[] = [];
  const phase = rnd() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const y = yTop - t * (yTop - yBot) + (rnd() - 0.5) * 0.12;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = k * 2.39996 + phase + (rnd() - 0.5) * 0.5;
    const shell = 0.66 + rnd() * 0.12;
    const c = crown.clone().add(v3(Math.cos(phi) * rr * CR * shell, y * CH * shell, Math.sin(phi) * rr * CR * shell));
    const r = (rMin + rnd() * (rMax - rMin)) * (1 - 0.18 * Math.max(0, -y));
    out.push({ c, r, squash: squash * (0.92 + rnd() * 0.14), tone: tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.93 + rnd() * 0.14) });
  }
  return out;
}

/** Laubkrone aus Büscheln je Stufe: fein (Unterteilung 2), voll (1), vereinfacht (0, größere und weniger Ballen) */
function addCrown(acc: GeoAcc, clumps: Clump[], core: Clump, lod: TreeLod, seed: number, crown: V3, color: (tone: THREE.Color) => (p: V3, n: V3, cav: number) => THREE.Color, sway: (p: V3) => number, rough: number, nb: number) {
  // fein: alle Büschel; voll: ≈ drei Viertel davon, etwas größer (gleiche Silhouette); vereinfacht: jedes dritte, groß
  const list = lod === 0 ? clumps.filter((_, i) => i % 3 === 0) : lod === 1 ? clumps.filter((_, i) => i % 4 !== 3) : clumps;
  const all = [core, ...list];
  let k = 0;
  for (const b of all) {
    const isCore = b === core;
    const grow = lod === 0 ? (isCore ? 1.12 : 1.42) : lod === 1 && !isCore ? 1.09 : 1;
    blob(acc, b.c, b.r * grow, {
      detail: isCore ? (lod === 2 ? 1 : 0) : lod === 2 ? 2 : lod === 1 ? 1 : 0,
      squash: b.squash,
      seed: seed * 13 + k++,
      rough: lod === 2 ? rough * 0.85 : rough,
      lumps: lod === 2 ? 0.1 : lod === 1 ? 0.045 : 0,
      crownCenter: crown,
      normalBlend: nb,
      color: color(b.tone),
      sway,
      tint: 1,
    });
  }
}

export function oakTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 97 + 13);
  const Ht = 2.3 + rnd() * 1.0;
  const lean = v3((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5);
  const trunkTop = v3(lean.x, Ht, lean.z);
  const crown = v3(lean.x * 1.2, Ht + 2.5 + rnd() * 0.5, lean.z * 1.2);
  const CR = 3.4 + rnd() * 0.5, CH = 2.5 + rnd() * 0.4;
  const H = crown.y + 2.6;
  const sway = swayFn(H);
  const bark = barkColorFn(col('#4a3a2c'), col('#6a5642'), H, seed, col('#4f6a2c'));
  const pal = PALETTE.oak;
  const tones = pal.tones.map(col);
  const color = crownColorFn(crown, CR, CH, col(pal.hi), rnd);

  const clumps = shellClumps(rnd, crown, CR, CH, 15, 1.05, 1.45, 0.92, -0.5, tones, 0.84);
  const core: Clump = { c: crown.clone().add(v3(0, -0.1, 0)), r: CR * 0.66, squash: CH / CR * 1.05, tone: tones[0].clone().multiplyScalar(0.85) };
  // Äste vom Stammkopf zu den unteren/mittleren Büscheln (unter der Krone sichtbar)
  const branches: { path: V3[]; radii: number[] }[] = [];
  const low = clumps.filter((c) => c.c.y < crown.y + CH * 0.15);
  const nb = Math.min(low.length, 4 + Math.floor(rnd() * 2));
  for (let i = 0; i < nb; i++) {
    const tgt = low[Math.floor((i / nb) * low.length)].c;
    const startY = Ht * (0.8 + rnd() * 0.18);
    const s = v3(lean.x * (startY / Ht), startY, lean.z * (startY / Ht));
    const e = tgt.clone().lerp(s, 0.22);
    const m = s.clone().lerp(e, 0.5).add(v3(0, 0.35 + rnd() * 0.3, 0));
    branches.push({ path: [s, m, e], radii: [0.17, 0.11, 0.06] });
  }
  branches.push({ path: [trunkTop.clone().setY(Ht - 0.3), trunkTop.clone().add(v3(0, 1.3, 0)), crown.clone().add(v3(0, 0.6, 0))], radii: [0.2, 0.13, 0.07] });
  // Wurzelanläufe
  const roots: { path: V3[]; radii: number[] }[] = [];
  const nr = 4 + Math.floor(rnd() * 2);
  for (let i = 0; i < nr; i++) {
    const a = (i / nr) * Math.PI * 2 + rnd() * 0.6;
    const len = 0.75 + rnd() * 0.45;
    roots.push({ path: [v3(0, 0.45, 0), v3(Math.cos(a) * len * 0.45, 0.1, Math.sin(a) * len * 0.45), v3(Math.cos(a) * len, -0.12, Math.sin(a) * len)], radii: [0.24, 0.13, 0.04] });
  }

  const build = (lod: TreeLod) => {
    const acc = new GeoAcc();
    const radial = lod === 2 ? 10 : lod === 1 ? 7 : 5;
    const tp = [v3(0, -0.3, 0), v3(0, 0.25, 0), v3(lean.x * 0.35, Ht * 0.4, lean.z * 0.35), v3(lean.x * 0.75, Ht * 0.75, lean.z * 0.75), trunkTop];
    tube(acc, lod > 0 ? tp : [tp[0], tp[2], tp[4]], lod > 0 ? [0.62, 0.5, 0.4, 0.34, 0.28] : [0.6, 0.4, 0.28], { radial, color: bark, sway });
    if (lod > 0) for (const b of branches) tube(acc, b.path, b.radii, { radial: lod === 2 ? 6 : 4, color: bark, sway, cap: true });
    if (lod === 2) for (const r of roots) tube(acc, r.path, r.radii, { radial: 4, color: bark, sway: () => 0, cap: true });
    addCrown(acc, clumps, core, lod, seed, crown, color, sway, 0.16, 0.55);
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), trunkRadius: 0.42, height: H };
}

export function firTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 131 + 7);
  const H = 9.5 + rnd() * 3.5;
  const sway = (p: V3) => clamp(Math.pow(Math.max(p.y, 0) / H, 1.8), 0, 1) * (1 + Math.hypot(p.x, p.z) * 0.06);
  const bark = barkColorFn(col('#3e3026'), col('#5a4636'), H, seed);
  const dark = col(['#22422b', '#26472d', '#1f3f2a'][seed % 3]);
  const light = col('#426f3e');
  const fresh = col('#6a8f48');
  const tmp = new THREE.Color();
  const y0 = 1.5 + rnd() * 0.6;
  const tiers = 7 + Math.floor(rnd() * 2);
  const R = 2.3 + rnd() * 0.5;
  const tierTone: number[] = Array.from({ length: 12 }, () => 0.9 + rnd() * 0.18);
  let curTier = 0;
  const colorFn = (p: V3, n: V3, side: number) => {
    const t = clamp((p.y - y0) / (H - y0), 0, 1);
    tmp.copy(dark).lerp(light, t * 0.5 + (side === 1 ? 0.22 : 0));
    if (side === 2) tmp.lerp(fresh, 0.3 + t * 0.2);
    if (side === -1) tmp.multiplyScalar(0.36);
    else tmp.multiplyScalar((0.7 + 0.32 * (n.y * 0.5 + 0.5)) * (side === 0 ? 0.86 : 1));
    tmp.multiplyScalar(tierTone[curTier % tierTone.length] * (0.95 + rnd() * 0.1));
    return tmp.clone();
  };
  const build = (lod: TreeLod) => {
    const acc = new GeoAcc();
    tube(acc, [v3(0, -0.3, 0), v3(0, y0 + 0.5, 0), v3(0, H * 0.9, 0)], [0.3, 0.22, 0.07], { radial: lod === 2 ? 8 : lod === 1 ? 7 : 5, color: bark, sway });
    const n = lod === 2 ? tiers + 2 : lod === 1 ? tiers : 3;
    for (let i = 0; i < n; i++) {
      curTier = i;
      const t = i / (n - 1);
      const r = R * (1 - t * 0.8) * (lod > 0 ? 0.92 + ((seed * 7 + i * 3) % 5) * 0.04 : 1.02);
      const ch = lod === 2 ? 2.4 - t * 0.9 : lod === 1 ? 2.7 - t * 1.0 : 3.6 - t * 1.0;
      const baseY = y0 + t * (H - y0 - ch);
      const seg = lod === 2 ? 18 : lod === 1 ? 10 : 8;
      if (lod === 0) firTierSimple(acc, v3(((i * 37) % 7) * 0.02 - 0.06, baseY, 0), r, ch, seg, (i * 1.7 + seed) % 3, colorFn, sway);
      else firTier(acc, v3(((i * 37) % 7) * 0.02 - 0.06, baseY, 0), r, ch, seg, (i * 1.7 + seed) % 3, colorFn, sway, 1 - t * 0.4);
    }
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), trunkRadius: 0.3, height: H };
}

/** Einfache Tannen-Etage (Fernstufe): gezackter Kegel + Unterseite */
function firTierSimple(acc: GeoAcc, base: V3, r: number, h: number, seg: number, phase: number, colorFn: (p: V3, n: V3, side: number) => THREE.Color, sway: (p: V3) => number) {
  const apex = base.clone().add(v3(0, h, 0));
  const ring: { p: V3; n: V3 }[] = [];
  for (let j = 0; j <= seg; j++) {
    const ang = (j / seg) * Math.PI * 2 + phase;
    const tip = j % 2 === 0 ? 1 : 0;
    const rr = r * (tip ? 1.08 : 0.8);
    const p = base.clone().add(v3(Math.cos(ang) * rr, tip ? -0.22 * (r / 2.4) - 0.05 : 0.12, Math.sin(ang) * rr));
    const nrm = v3(Math.cos(ang) * h, r * 0.9, Math.sin(ang) * h).normalize().lerp(v3(Math.cos(ang), 0.9, Math.sin(ang)).normalize(), 0.45).normalize();
    ring.push({ p, n: nrm });
  }
  for (let j = 0; j < seg; j++) {
    const a = ring[j], b = ring[j + 1];
    const ia = acc.vert(a.p, a.n, colorFn(a.p, a.n, 0), sway(a.p), 1);
    const ib = acc.vert(b.p, b.n, colorFn(b.p, b.n, 0), sway(b.p), 1);
    const an = a.n.clone().add(b.n).normalize().lerp(v3(0, 1, 0), 0.5).normalize();
    const ic = acc.vert(apex, an, colorFn(apex, an, 1), sway(apex), 1);
    acc.tri(ia, ib, ic, a.p.clone().add(b.p).multiplyScalar(0.5).sub(base).setY(0.3));
  }
  const under = base.clone().add(v3(0, h * 0.28, 0));
  const dn = v3(0, -1, 0);
  const iu = acc.vert(under, dn, colorFn(under, dn, -1), sway(under), 1);
  for (let j = 0; j < seg; j++) {
    const a = ring[j], b = ring[j + 1];
    const ia = acc.vert(a.p, dn, colorFn(a.p, dn, -1), sway(a.p), 1);
    const ib = acc.vert(b.p, dn, colorFn(b.p, dn, -1), sway(b.p), 1);
    acc.tri(ia, ib, iu, dn);
  }
}

export function birchTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 53 + 29);
  const H = 8 + rnd() * 2.5;
  const sway = swayFn(H);
  const white = col('#ddd8cc');
  const darkMark = col('#36332e');
  const barkFn = (p: V3, _n: V3, _t: number, ang: number) => {
    const c = white.clone();
    const band = vnoise3(Math.cos(ang) * 1.5 + seed, p.y * 3.1, Math.sin(ang) * 1.5);
    if (band > 0.45) c.lerp(darkMark, 0.85);
    // waagrechte Korkporen (Lentizellen)
    const pore = vnoise3(Math.cos(ang) * 0.6 - seed, p.y * 9.5, Math.sin(ang) * 0.6);
    if (pore > 0.62) c.lerp(darkMark, 0.45);
    if (p.y < 0.9) c.lerp(col('#4a443a'), (1 - p.y / 0.9) * 0.85);
    c.multiplyScalar(0.9 + vnoise3(p.y * 5, ang, seed) * 0.08);
    return c;
  };
  const pal = PALETTE.birch;
  const tones = pal.tones.map(col);
  const crown = v3(0, H * 0.7, 0);
  const CR = 1.8 + rnd() * 0.3, CH = 2.6 + rnd() * 0.4;
  const color = crownColorFn(crown, CR, CH, col(pal.hi), rnd);
  const curve = [0, 0.3, 0.55, 0.75, 0.9, 1].map((t, i) => v3(Math.sin(t * 3 + seed) * 0.25 * t, t * H * 0.95 - (i === 0 ? 0.25 : 0), Math.cos(t * 2.5 + seed) * 0.2 * t));
  const clumps = shellClumps(rnd, crown, CR, CH, 13, 0.78, 1.08, 0.95, -0.62, tones, 1.1);
  // Birkenlaub hängt: äußere Büschel leicht abgesenkt
  for (const c of clumps) c.c.y -= Math.hypot(c.c.x - crown.x, c.c.z - crown.z) * 0.12;
  const core: Clump = { c: crown.clone().add(v3(curve[4].x, 0.2, curve[4].z)), r: CR * 0.62, squash: (CH / CR) * 0.95, tone: tones[0].clone().multiplyScalar(0.85) };
  const branches: { path: V3[]; radii: number[] }[] = [];
  const nb = 6;
  for (let i = 0; i < nb; i++) {
    const tgt = clumps[Math.floor(((i + 0.5) / nb) * clumps.length)].c;
    const t = clamp((tgt.y - H * 0.3) / (H * 0.7), 0.35, 0.9);
    const s = curve[0].clone().lerp(curve[5], t);
    s.y = t * H * 0.95 - 0.6;
    const e = tgt.clone().lerp(s, 0.25);
    branches.push({ path: [s, s.clone().lerp(e, 0.5).add(v3(0, 0.15, 0)), e], radii: [0.05, 0.035, 0.02] });
  }
  const build = (lod: TreeLod) => {
    const acc = new GeoAcc();
    const radii = [0.22, 0.17, 0.13, 0.1, 0.07, 0.04];
    if (lod > 0) {
      // feiner unterteilter Stamm für Rindenbänder
      const segs = lod === 2 ? 14 : 8;
      const fine: V3[] = [];
      const fr: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const k = Math.min(4, Math.floor(t * 5));
        const u = t * 5 - k;
        fine.push(curve[k].clone().lerp(curve[k + 1], u));
        fr.push(radii[k] + (radii[k + 1] - radii[k]) * u);
      }
      tube(acc, fine, fr, { radial: lod === 2 ? 8 : 6, color: barkFn, sway });
      for (const b of lod === 2 ? branches : branches.slice(0, 4)) tube(acc, b.path, b.radii, { radial: 3, color: barkFn, sway, cap: true });
    } else {
      tube(acc, [curve[0], curve[2], curve[5]], [0.22, 0.13, 0.04], { radial: 5, color: barkFn, sway });
    }
    addCrown(acc, clumps, core, lod, seed, crown, color, sway, 0.17, 0.5);
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), trunkRadius: 0.2, height: H };
}

// ───────────────────────── Sträucher, Bodenpflanzen ─────────────────────────

/** Busch aus mehreren Laubbüscheln; `detail` 0 = Fernstufe (gleiche Ballen, gröber unterteilt) */
export function bushGeometry(seed: number, detail = 1): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 71 + 5);
  const acc = new GeoAcc();
  const center = v3(0, 0.38, 0);
  const pal = PALETTE.bush;
  const tones = pal.tones.map(col);
  const color = crownColorFn(center.clone().add(v3(0, 0.1, 0)), 0.95, 0.6, col(pal.hi), rnd);
  const sway = (p: V3) => clamp(p.y / 1.2, 0, 1) * 0.6;
  const n = detail ? 5 : 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const d = i === 0 ? 0 : 0.36 + rnd() * 0.18;
    const r = (i === 0 ? 0.6 : 0.36 + rnd() * 0.13) * (detail ? 1 : 1.12);
    const tone = tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.92 + rnd() * 0.16);
    blob(acc, v3(Math.cos(a) * d, 0.4 + rnd() * 0.16 + (i === 0 ? 0.14 : 0), Math.sin(a) * d), r, {
      detail,
      squash: 0.85,
      seed: seed * 5 + i,
      rough: 0.17,
      lumps: detail ? 0.05 : 0,
      crownCenter: center,
      normalBlend: 0.6,
      color: color(tone),
      sway,
      tint: 1,
      flatBottom: 0.55,
    });
  }
  return acc.build();
}

export function fernGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 41 + 3);
  const acc = new GeoAcc();
  acc.hasUv = true;
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rnd() * 0.5;
    const len = 0.75 + rnd() * 0.35;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-out.z, 0, out.x);
    const w = 0.34;
    const segs = 4;
    const lift = 0.55 + rnd() * 0.25;
    const ids: [number, number][] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Bogen: steigt auf, neigt sich nach außen und unten
      const p = out.clone().multiplyScalar(len * t).add(v3(0, Math.sin(t * Math.PI * 0.85) * lift * len * 0.75 - t * t * 0.1, 0));
      const twist = (rnd() - 0.5) * 0.15;
      const sd = side.clone().add(v3(0, twist, 0)).normalize();
      const nrm = v3(0, 1, 0).lerp(out, 0.2).normalize();
      const c = new THREE.Color(0.75 + t * 0.35, 0.78 + t * 0.32, 0.72 + t * 0.3);
      const sw = Math.pow(t, 1.3) * 0.9;
      const ia = acc.vert(p.clone().addScaledVector(sd, -w / 2), nrm, c, sw, 1, 0, t);
      const ib = acc.vert(p.clone().addScaledVector(sd, w / 2), nrm, c, sw, 1, 1, t);
      ids.push([ia, ib]);
    }
    for (let s = 0; s < segs; s++) {
      const [a0, b0] = ids[s], [a1, b1] = ids[s + 1];
      acc.idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  return acc.build();
}

export function rockGeometry(seed: number, big: boolean): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 19 + 1);
  const src = unitIco(1);
  const s = seed * 3.7;
  const stretch = v3(1.15 + rnd() * 0.35, big ? 0.62 + rnd() * 0.2 : 0.55 + rnd() * 0.2, 0.85 + rnd() * 0.3);
  // Schnittebenen für kantige Bruchflächen
  const planes: { n: V3; o: number }[] = [];
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2;
    const el = k === 0 ? 1.35 : (rnd() - 0.25) * 1.1;
    planes.push({ n: v3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize(), o: k === 0 ? 0.62 : 0.66 + rnd() * 0.2 });
  }
  const pos: V3[] = [];
  for (let i = 0; i < src.length; i += 3) {
    const d = v3(src[i], src[i + 1], src[i + 2]).normalize();
    const p = d.clone().multiplyScalar(1 + 0.2 * vnoise3(d.x * 1.4 + s, d.y * 1.4, d.z * 1.4 - s) + 0.06 * vnoise3(d.x * 4 - s, d.y * 4 + s, d.z * 4));
    for (const pl of planes) {
      const k = p.dot(pl.n);
      if (k > pl.o) p.addScaledVector(pl.n, -(k - pl.o) * 0.92);
    }
    pos.push(p.multiply(stretch));
  }
  let minY = Infinity;
  for (const p of pos) minY = Math.min(minY, p.y);
  const sink = minY + (big ? 0.28 : 0.22) * stretch.y;
  const acc = new GeoAcc();
  const gray = col(big ? '#8b867c' : '#8f897f');
  const warm = col('#8e8270');
  const dark = col('#5c574f');
  const moss = col('#5f7536');
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i].clone().setY(pos[i].y - sink);
    const b = pos[i + 1].clone().setY(pos[i + 1].y - sink);
    const c = pos[i + 2].clone().setY(pos[i + 2].y - sink);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-10) continue;
    n.normalize();
    const cen = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    const fc = gray.clone().lerp(warm, rnd() * 0.6).multiplyScalar(0.84 + rnd() * 0.18);
    fc.lerp(dark, smoothstep(0.2, -0.6, n.y) * 0.55);
    const mossW = smoothstep(0.45, 0.9, n.y) * smoothstep(-0.35, 0.35, vnoise3(cen.x * 2 + s, cen.y * 2, cen.z * 2));
    fc.lerp(moss, mossW * 0.8);
    const ia = acc.vert(a, n, fc, 0, 0);
    const ib = acc.vert(b, n, fc, 0, 0);
    const ic = acc.vert(c, n, fc, 0, 0);
    acc.tri(ia, ib, ic, n);
  }
  return acc.build();
}

/** Grasbüschel; `segs` = Abschnitte je Halm (Fernstufe: 1 → ein Dreieck je Halm) */
export function grassTuftGeometry(seed: number, blades = 7, segs = 2): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 11 + 2);
  const acc = new GeoAcc();
  for (let i = 0; i < blades; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.07;
    const root = v3(Math.cos(a) * r, -0.02, Math.sin(a) * r);
    const dir = v3(Math.cos(a + (rnd() - 0.5)), 0, Math.sin(a + (rnd() - 0.5)));
    const h = 0.6 + rnd() * 0.45;
    const w = 0.12 + rnd() * 0.05;
    // dunkler Halmgrund (Tiefe im Büschel), helle, leicht gelbliche Spitzen
    blade(acc, root, dir, h, w * (segs < 2 ? 1.15 : 1), 0.25 + rnd() * 0.35, segs, (t) => new THREE.Color(0.6 + t * 0.5, 0.63 + t * 0.45, 0.6 + t * 0.3), 1, 1);
  }
  return acc.build();
}

/** Blüte als Stern aus `petals` Drachenform-Blättern (leicht gewölbt), Mitte gelb, Blätter getönt (aVeg.y = 1) */
function flowerHead(acc: GeoAcc, top: V3, pr: number, petals: number, cup: number, center: THREE.Color, sw: number, phase: number) {
  const up = v3(0, 1, 0);
  const ic = acc.vert(top.clone().add(v3(0, 0.01, 0)), up, center, sw, 0);
  const w = Math.PI / petals;
  for (let k = 0; k < petals; k++) {
    const pa = (k / petals) * Math.PI * 2 + phase;
    const L = acc.vert(top.clone().add(v3(Math.cos(pa - w * 0.75) * pr * 0.55, cup * 0.4, Math.sin(pa - w * 0.75) * pr * 0.55)), up, new THREE.Color(0.92, 0.92, 0.92), sw, 1);
    const T = acc.vert(top.clone().add(v3(Math.cos(pa) * pr, cup, Math.sin(pa) * pr)), up, new THREE.Color(1.04, 1.04, 1.04), sw, 1);
    const R = acc.vert(top.clone().add(v3(Math.cos(pa + w * 0.75) * pr * 0.55, cup * 0.4, Math.sin(pa + w * 0.75) * pr * 0.55)), up, new THREE.Color(0.92, 0.92, 0.92), sw, 1);
    acc.tri(ic, L, T, up);
    acc.tri(ic, T, R, up);
  }
}

/** Wiesenblumen-Büschel: Blattrosette, mehrere Stängel mit fünfzähligen Sternblüten */
export function flowerGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 23 + 9);
  const acc = new GeoAcc();
  const stemC = col('#4f7a2e');
  const center = col('#e8c040');
  // Blätter
  for (let i = 0; i < 4; i++) {
    const a = rnd() * Math.PI * 2;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.16 + rnd() * 0.08, 0.05, 0.5, 2, (t) => stemC.clone().multiplyScalar(0.7 + t * 0.4), 0.6, 0);
  }
  const heads = 5;
  for (let i = 0; i < heads; i++) {
    const a = (i / heads) * Math.PI * 2 + rnd() * 0.8;
    const r = 0.03 + rnd() * 0.14;
    const h = 0.22 + rnd() * 0.24;
    const top = v3(Math.cos(a) * r, h, Math.sin(a) * r);
    // Stängel (schmaler Streifen)
    blade(acc, v3(Math.cos(a) * r * 0.4, 0, Math.sin(a) * r * 0.4), v3(Math.cos(a), 0, Math.sin(a)), h, 0.018, 0.15, 1, () => stemC, 0.9, 0);
    flowerHead(acc, top, 0.06 + rnd() * 0.03, 5, 0.012 + rnd() * 0.012, center, 0.9, rnd() * 6.3);
  }
  return acc.build();
}

/** Blütenkerze (Lupine/Fingerhut-artig): zwei Ähren aus Quirlen kleiner Blüten über einer Blattrosette */
export function flowerSpikeGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 31 + 17);
  const acc = new GeoAcc();
  const stemC = col('#4a7230');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.5;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.2 + rnd() * 0.08, 0.06, 0.6, 2, (t) => stemC.clone().multiplyScalar(0.65 + t * 0.45), 0.5, 0);
  }
  for (let sIdx = 0; sIdx < 2; sIdx++) {
    const a = rnd() * Math.PI * 2;
    const base = v3(Math.cos(a) * 0.05 * sIdx, 0, Math.sin(a) * 0.05 * sIdx);
    const h = 0.5 + rnd() * 0.25 - sIdx * 0.1;
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    blade(acc, base, dir, h, 0.022, 0.08, 1, () => stemC, 0.9, 0);
    const whorls = 4;
    for (let w = 0; w < whorls; w++) {
      const t = 0.45 + (w / whorls) * 0.5;
      const c = base.clone().add(v3(0, h * t, 0)).addScaledVector(dir, 0.08 * h * t * t);
      const pr = 0.055 * (1 - t * 0.55);
      const sw = Math.pow(t, 1.5) * 0.95;
      const up = v3(0, 1, 0);
      const ic = acc.vert(c, up, new THREE.Color(0.8, 0.8, 0.8), sw, 1);
      for (let k = 0; k < 3; k++) {
        const pa = (k / 3) * Math.PI * 2 + w * 1.1;
        const ox = Math.cos(pa), oz = Math.sin(pa);
        const L = acc.vert(c.clone().add(v3(ox * pr * 0.5 - oz * pr * 0.45, -pr * 0.3, oz * pr * 0.5 + ox * pr * 0.45)), up, new THREE.Color(0.95, 0.95, 0.95), sw, 1);
        const T = acc.vert(c.clone().add(v3(ox * pr, pr * 0.7, oz * pr)), up, new THREE.Color(1.05, 1.05, 1.05), sw, 1);
        const R = acc.vert(c.clone().add(v3(ox * pr * 0.5 + oz * pr * 0.45, -pr * 0.3, oz * pr * 0.5 - ox * pr * 0.45)), up, new THREE.Color(0.95, 0.95, 0.95), sw, 1);
        acc.tri(ic, L, T, up);
        acc.tri(ic, T, R, up);
      }
    }
  }
  return acc.build();
}

export function mushroomGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 29 + 4);
  const acc = new GeoAcc();
  const stemC = col('#e8e0cc');
  const n = 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.06 + rnd() * 0.1;
    const s = (i === 0 ? 1 : 0.55 + rnd() * 0.35) * 1.45;
    const base = v3(Math.cos(a) * d, 0, Math.sin(a) * d);
    const h = 0.12 * s;
    const tilt = v3((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.04);
    tube(acc, [base.clone().add(v3(0, -0.02, 0)), base.clone().add(v3(0, h, 0)).add(tilt)], [0.018 * s, 0.014 * s], {
      radial: 6,
      color: () => stemC.clone(),
      sway: () => 0,
    });
    // Hut
    const top = base.clone().add(v3(0, h, 0)).add(tilt);
    const capR = 0.055 * s;
    const rings = 3, seg = 8;
    const ringIds: number[][] = [];
    for (let r = 0; r <= rings; r++) {
      const phi = (r / rings) * Math.PI * 0.5;
      const ids: number[] = [];
      for (let k = 0; k <= seg; k++) {
        const th = (k / seg) * Math.PI * 2;
        const dir = v3(Math.cos(th) * Math.cos(phi), Math.sin(phi), Math.sin(th) * Math.cos(phi));
        const p = top.clone().add(v3(dir.x * capR, dir.y * capR * 0.75 - capR * 0.1, dir.z * capR));
        ids.push(acc.vert(p, dir, new THREE.Color(1, 1, 1), 0, 1));
      }
      ringIds.push(ids);
    }
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < seg; k++) {
        const hint = v3(0, 1, 0);
        const a0 = ringIds[r][k], a1 = ringIds[r][k + 1], b0 = ringIds[r + 1][k], b1 = ringIds[r + 1][k + 1];
        const pa = v3(acc.p[a0 * 3], acc.p[a0 * 3 + 1], acc.p[a0 * 3 + 2]).sub(top);
        hint.copy(pa);
        acc.tri(a0, a1, b0, hint);
        if (r < rings - 1) acc.tri(a1, b1, b0, hint);
      }
    }
    // Unterseite (Lamellen)
    const gill = col('#d8ccb0');
    const ci = acc.vert(top.clone().add(v3(0, -capR * 0.05, 0)), v3(0, -1, 0), gill, 0, 0);
    for (let k = 0; k < seg; k++) {
      const pa = ringIds[0][k], pb = ringIds[0][k + 1];
      const ia = acc.vert(v3(acc.p[pa * 3], acc.p[pa * 3 + 1], acc.p[pa * 3 + 2]), v3(0, -1, 0), gill, 0, 0);
      const ib = acc.vert(v3(acc.p[pb * 3], acc.p[pb * 3 + 1], acc.p[pb * 3 + 2]), v3(0, -1, 0), gill, 0, 0);
      acc.tri(ci, ia, ib, v3(0, -1, 0));
    }
    // Tupfen
    for (let k = 0; k < 4; k++) {
      const th = rnd() * Math.PI * 2, ph = 0.35 + rnd() * 0.8;
      const dir = v3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph));
      const p = top.clone().add(v3(dir.x * capR * 1.02, dir.y * capR * 0.77 - capR * 0.1, dir.z * capR * 1.02));
      const t1 = v3(-dir.z, 0, dir.x).normalize().multiplyScalar(capR * 0.13);
      const t2 = dir.clone().cross(t1).normalize().multiplyScalar(capR * 0.13);
      const white = col('#f4efe6');
      const i0 = acc.vert(p.clone().add(t1), dir, white, 0, 0);
      const i1 = acc.vert(p.clone().add(t2), dir, white, 0, 0);
      const i2 = acc.vert(p.clone().sub(t1), dir, white, 0, 0);
      const i3 = acc.vert(p.clone().sub(t2), dir, white, 0, 0);
      acc.tri(i0, i1, i2, dir);
      acc.tri(i0, i2, i3, dir);
    }
  }
  return acc.build();
}

export function reedGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 37 + 8);
  const acc = new GeoAcc();
  const g0 = col('#3f5e2a'), g1 = col('#a9a85a'), dry = col('#b8a468');
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.24;
    const h = 0.85 + rnd() * 0.8;
    // Halme je Blatt leicht unterschiedlich: sattgrün, gelbgrün, vereinzelt trocken-strohig
    const tip = rnd() < 0.18 ? dry : g1;
    const shade = 0.85 + rnd() * 0.25;
    blade(acc, v3(Math.cos(a) * r, -0.05, Math.sin(a) * r), v3(Math.cos(a), 0, Math.sin(a)), h, 0.05, 0.12 + rnd() * 0.3, 3, (t) => g0.clone().lerp(tip, t * t).multiplyScalar(shade * (0.75 + 0.3 * t)), 1, 0);
  }
  // Rohrkolben
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.15;
    const h = 1.25 + rnd() * 0.45;
    const base = v3(Math.cos(a) * r, 0, Math.sin(a) * r);
    tube(acc, [base, base.clone().add(v3(0, h, 0))], [0.012, 0.009], { radial: 4, color: () => g0.clone(), sway: (p) => Math.pow(p.y / 1.7, 1.5) });
    tube(acc, [base.clone().add(v3(0, h, 0)), base.clone().add(v3(0, h + 0.2, 0))], [0.035, 0.03], {
      radial: 6,
      color: () => col('#5a3a22'),
      sway: (p) => Math.pow(p.y / 1.7, 1.5),
      cap: true,
    });
  }
  return acc.build();
}

export function wheatGeometry(): THREE.BufferGeometry {
  const acc = new GeoAcc();
  acc.hasUv = true;
  const planes = 3;
  const w = 0.7, h = 1;
  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI;
    const dx = Math.cos(a) * w * 0.5, dz = Math.sin(a) * w * 0.5;
    const ids: number[] = [];
    for (let s = 0; s <= 2; s++) {
      const t = s / 2;
      const c = new THREE.Color().setScalar(0.72 + t * 0.32);
      const n = v3(0, 1, 0);
      const sw = Math.pow(t, 1.4);
      ids.push(acc.vert(v3(-dx, t * h, -dz), n, c, sw, 1, 0, t));
      ids.push(acc.vert(v3(dx, t * h, dz), n, c, sw, 1, 1, t));
    }
    for (let s = 0; s < 2; s++) {
      const a0 = ids[s * 2], b0 = ids[s * 2 + 1], a1 = ids[s * 2 + 2], b1 = ids[s * 2 + 3];
      acc.idx.push(a0, b0, a1, b0, b1, a1);
    }
  }
  return acc.build();
}

export function cabbageGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 43 + 6);
  const acc = new GeoAcc();
  const headC = col('#a6c890');
  const leafC = col('#5f8e5a');
  const center = v3(0, 0.13, 0);
  blob(acc, center, 0.15, {
    detail: 1,
    squash: 0.85,
    seed: seed * 3,
    rough: 0.08,
    crownCenter: center,
    normalBlend: 0.7,
    color: (p, n) => headC.clone().multiplyScalar(0.75 + 0.3 * (n.y * 0.5 + 0.5)),
    sway: () => 0.05,
    tint: 1,
  });
  const leaves = 6;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + rnd() * 0.4;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-out.z, 0, out.x);
    const ids: number[][] = [];
    for (let s = 0; s <= 2; s++) {
      const t = s / 2;
      const row: number[] = [];
      for (let k = -1; k <= 1; k++) {
        const width = 0.16 * Math.sin((0.3 + t * 0.7) * Math.PI) + 0.02;
        const cup = Math.abs(k) * 0.05;
        const p = out.clone().multiplyScalar(0.06 + t * 0.2).add(v3(0, 0.02 + Math.sin(t * Math.PI * 0.8) * 0.16 + cup, 0)).addScaledVector(side, k * width * 0.5);
        const n = v3(0, 1, 0).lerp(out, 0.25 + t * 0.3).normalize();
        const c = leafC.clone().lerp(col('#9cc08a'), k === 0 ? 0.4 : 0).multiplyScalar(0.75 + t * 0.35);
        row.push(acc.vert(p, n, c, 0.15 * t, 1));
      }
      ids.push(row);
    }
    for (let s = 0; s < 2; s++) {
      for (let k = 0; k < 2; k++) {
        const a0 = ids[s][k], a1 = ids[s][k + 1], b0 = ids[s + 1][k], b1 = ids[s + 1][k + 1];
        acc.idx.push(a0, b0, a1, a1, b0, b1);
        acc.idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
  }
  return acc.build();
}

/** Möhren-/Lauchkraut: kleiner dunkelgrüner Blattbüschel */
export function leafyGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 61 + 1);
  const acc = new GeoAcc();
  const g = col('#3f7030');
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    blade(acc, v3(0, 0, 0), v3(Math.cos(a), 0, Math.sin(a)), 0.28 + rnd() * 0.15, 0.06, 0.45, 2, (t) => g.clone().multiplyScalar(0.6 + t * 0.6), 0.8, 1);
  }
  return acc.build();
}

/** Kräuterpflanze: buschiger Ballen + Blütenähren (getönt) */
export function herbGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 67 + 2);
  const acc = new GeoAcc();
  const center = v3(0, 0.14, 0);
  const leafC = col('#6a8a58');
  blob(acc, center, 0.2, {
    detail: 1,
    squash: 0.75,
    seed: seed * 2 + 1,
    rough: 0.2,
    crownCenter: center,
    normalBlend: 0.7,
    color: (_p, n) => leafC.clone().multiplyScalar(0.7 + 0.35 * (n.y * 0.5 + 0.5)),
    sway: () => 0.2,
    tint: 0,
    flatBottom: 0.4,
  });
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.14;
    const h = 0.32 + rnd() * 0.16;
    const root = v3(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    blade(acc, root, dir, h * 0.6, 0.02, 0.1, 1, () => leafC.clone(), 0.8, 0);
    const top = root.clone().add(v3(0, h * 0.55, 0)).addScaledVector(dir, 0.01);
    blade(acc, top, dir, h * 0.45, 0.05, 0.1, 2, (t) => new THREE.Color().setScalar(0.8 + t * 0.25), 1, 1);
  }
  return acc.build();
}

export function stumpGeometry(seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 73 + 3);
  const acc = new GeoAcc();
  const bark = barkColorFn(col('#4a3a2c'), col('#5a4836'), 0.6, seed, col('#5a7a30'));
  const h = 0.4 + rnd() * 0.25;
  tube(acc, [v3(0, -0.2, 0), v3(0, 0.1, 0), v3(0, h, 0)], [0.55, 0.42, 0.38], { radial: 9, color: bark, sway: () => 0 });
  // Schnittfläche
  const ring = new THREE.Color('#a88a62');
  const core = new THREE.Color('#c8a87a');
  const top = v3(0, h + 0.01, 0);
  const ci = acc.vert(top, v3(0, 1, 0), core, 0, 0);
  const seg = 9;
  const ids: number[] = [];
  for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2;
    ids.push(acc.vert(v3(Math.cos(a) * 0.38, h - 0.02 + Math.sin(a * 3) * 0.02, Math.sin(a) * 0.38), v3(0, 1, 0), ring, 0, 0));
  }
  for (let k = 0; k < seg; k++) acc.tri(ci, ids[k], ids[k + 1], v3(0, 1, 0));
  return acc.build();
}
