import * as THREE from 'three';
import { Kit, shade, rockGeo, staveLatheGeo, type B2Mats, type PartOpts } from './b2_kit';
import { armsGeo } from './figure_parts';
import { bellowsOutline, horseshoeGeo, mushroomGeo, scrollGeo, tubeGeo, turnedGeo, type Profile } from './goods';

/**
 * Bauteile für Möbel und Einbauten (Version 3.2): gemauerte Körper aus einzelnen Steinen, gedrechselte Beine,
 * Sitzbretter mit Mulde, Rahmenfüllungen, Beschläge.
 */

export interface MasonryOpts {
  color: string;
  /** Steinhöhe und mittlere Steinlänge (m) */
  course?: number;
  stone?: number;
  /** Seiten, die Steine bekommen (Vorgabe: vorn und beide Flanken) */
  faces?: string;
  /** Vorstand der Steine vor dem Kern (m) */
  proud?: number;
}

/**
 * Gemauerter Quader: dunkler Mörtelkern mit einzeln gesetzten, gefasten Steinen vor den Flächen
 * (`f` vorn +Z, `b` hinten, `l` −X, `r` +X). Außenmaß = w × h × d, Unterkante y.
 */
export function masonry(k: Kit, b2: B2Mats, w: number, h: number, d: number, x: number, y: number, z: number, rnd: () => number, o: MasonryOpts): void {
  const S = b2.rockVC;
  const p = o.proud ?? 0.035;
  const faces = o.faces ?? 'flr';
  k.boxB(S, w - p * 1.6, h, d - p * 1.6, x, y, z, { color: shade(o.color, 0.42), sharp: true });
  const rows = Math.max(1, Math.round(h / (o.course ?? 0.19)));
  const rh = h / rows, len = o.stone ?? 0.34, gap = 0.012;
  const side = (span: number, along: (u: number) => [number, number], ry: number, corner: number): void => {
    for (let r = 0; r < rows; r++) {
      let u = -span / 2;
      const off = r % 2 ? 0.62 : 1;
      let first = true;
      while (u < span / 2 - 0.01) {
        let l = len * (first ? off : 0.72 + rnd() * 0.6);
        if (span / 2 - u - l < len * 0.45) l = span / 2 - u;
        first = false;
        const [px, pz] = along(u + l / 2);
        const t = p * (1.5 + rnd() * 0.5);
        // Steine an den Ecken greifen um die Kante
        k.box(S, l - gap, rh - gap, t + corner, px, y + rh * (r + 0.5), pz, { ry, rz: (rnd() - 0.5) * 0.012, color: shade(o.color, 0.8 + rnd() * 0.34), uvScale: 1.1 });
        u += l;
      }
    }
  };
  if (faces.includes('f')) side(w, (u) => [x + u, z + d / 2 - p * 0.75], 0, 0.01);
  if (faces.includes('b')) side(w, (u) => [x - u, z - d / 2 + p * 0.75], Math.PI, 0.01);
  if (faces.includes('l')) side(d - p, (u) => [x - w / 2 + p * 0.75, z + u], -Math.PI / 2, 0.01);
  if (faces.includes('r')) side(d - p, (u) => [x + w / 2 - p * 0.75, z - u], Math.PI / 2, 0.01);
}

/** Scheitrechter Sturz bzw. Segmentbogen aus Keilsteinen über einer Öffnung der Breite w, Unterkante y */
export function voussoirs(k: Kit, b2: B2Mats, w: number, h: number, d: number, x: number, y: number, z: number, rise: number, color: string, rnd: () => number, n = 9): void {
  const R = rise > 0.01 ? (w * w / 4 + rise * rise) / (2 * rise) : 40;
  const a = Math.asin(Math.min(1, w / 2 / R));
  for (let i = 0; i < n; i++) {
    const t = -a + ((i + 0.5) / n) * 2 * a;
    const key = i === (n - 1) / 2 ? 1.16 : 1;
    k.box(b2.rockVC, ((2 * a * R) / n) * 1.06 - 0.012, h * key, d * (key > 1 ? 1.06 : 1), x + Math.sin(t) * (R + h / 2), y + rise - R + Math.cos(t) * (R + (h * key) / 2), z, { rz: -t, color: shade(color, 0.85 + rnd() * 0.28), uvScale: 1.1 });
  }
}

/** Radien eines gedrechselten Beins über die Länge (Anteil, Radiusfaktor); 1 = voller Kantenklotz */
const LEG: [number, number][] = [[0, 0.72], [0.05, 0.95], [0.09, 0.62], [0.13, 0.55], [0.2, 0.7], [0.45, 1], [0.62, 0.78], [0.68, 0.58], [0.71, 0.92], [0.74, 0.92], [0.77, 0.6]];

/** Gedrehtes Tischbein: Fuß bei y, Höhe h, größter Radius r; oben ein Kantenklotz zum Einzapfen */
export function turnedLeg(k: Kit, W: THREE.Material, r: number, h: number, x: number, y: number, z: number, color: string): void {
  for (let i = 0; i + 1 < LEG.length; i++) {
    const [t0, r0] = LEG[i], [t1, r1] = LEG[i + 1];
    k.cylB(W, r * r0, (t1 - t0) * h, x, y + t0 * h, z, { color, seg: 10, top: r1 / r0, open: true });
  }
  k.boxB(W, r * 2, h * 0.24, r * 2, x, y + h * 0.76, z, { color });
}

/** Rahmentür/Füllung: Rahmenhölzer, zurückgesetzte Füllung mit Spiegel. Mitte unten bei (x, y), Vorderseite +Z bei z */
export function panelDoor(k: Kit, W: THREE.Material, w: number, h: number, x: number, y: number, z: number, color: string, fields = 1): void {
  const f = Math.min(0.075, w * 0.2), t = 0.026;
  for (const s of [-1, 1]) k.boxB(W, f, h, t, x + s * (w / 2 - f / 2), y, z, { color });
  for (let i = 0; i <= fields; i++) k.boxB(W, w - 2 * f, f, t * 0.96, x, y + (i * (h - f)) / fields, z, { color: shade(color, 1.05) });
  const fh = (h - f) / fields - f;
  for (let i = 0; i < fields; i++) {
    const y0 = y + f + (i * (h - f)) / fields;
    k.boxB(W, w - 2 * f, fh, 0.008, x, y0, z - 0.008, { color: shade(color, 0.72), sharp: true });
    if (w > 0.2) k.boxB(W, w - 2 * f - 0.05, fh - 0.05, 0.016, x, y0 + 0.025, z - 0.003, { color: shade(color, 1.12) });
  }
}

/** Langband: Eisenband mit gegabelter Spitze und Nagelköpfen, beginnt bei x und läuft in Richtung dir */
export function strapHinge(k: Kit, b2: B2Mats, len: number, x: number, y: number, z: number, dir: 1 | -1, h = 0.045): void {
  const M = b2.metal, c = '#34332f';
  k.box(M, len * 0.86, h, 0.01, x + dir * len * 0.43, y, z, { color: c });
  k.cyl(M, h * 0.42, h * 1.25, x, y, z + 0.004, { seg: 8, color: c });
  for (const s of [-1, 1]) k.box(M, len * 0.18, h * 0.42, 0.009, x + dir * len * 0.91, y + s * h * 0.42, z, { color: c, rz: dir * s * 0.5 });
  k.box(M, len * 0.16, h * 0.4, 0.009, x + dir * len * 0.95, y, z, { color: c });
  const fk = k.withDetail('fine');
  for (const t of [0.14, 0.42, 0.72]) fk.sphere(M, h * 0.17, h * 0.17, 0.007, x + dir * len * t, y, z + 0.005, { color: '#5a5852', w: 6, h: 4 });
}

/** Ringgriff auf einer Rosette */
export function ringPull(k: Kit, b2: B2Mats, r: number, x: number, y: number, z: number, color = '#34332f'): void {
  k.cyl(b2.metal, r * 0.62, 0.008, x, y, z, { rx: Math.PI / 2, seg: 10, color });
  k.sphere(b2.metal, r * 0.24, r * 0.24, r * 0.3, x, y + r * 0.12, z + 0.008, { color, w: 8, h: 5 });
  k.geo(ringGeo(), b2.metal, x, y - r * 0.8, z + 0.016, r, r, r, { color, rx: -0.12 });
}

let ring: THREE.BufferGeometry | null = null;
const ringGeo = (): THREE.BufferGeometry => (ring ??= new THREE.TorusGeometry(1, 0.13, 6, 16));

/** Glühende und schwarze Kohlen, Asche, ein gemauertes oder eisernes Bett der Größe w × d bei y */
export function coalBed(k: Kit, b2: B2Mats, w: number, d: number, x: number, y: number, z: number, rnd: () => number, n: number, seed: number): void {
  k.geo(rockGeo(seed, 1, 0.25), b2.soot, x, y, z, w * 0.52, 0.045, d * 0.52);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()), hot = q < 0.55 + rnd() * 0.2;
    const s = 0.028 + rnd() * 0.03;
    k.geo(rockGeo(seed + 1 + (i % 7), 0, 0.35), hot ? (i % 3 ? b2.ember('#ff7a20', 2.0) : b2.ember('#ff5a10', 2.8)) : b2.soot, x + Math.cos(a) * q * w * 0.48, y + 0.035 * (1 - q * q) + s * 0.35, z + Math.sin(a) * q * d * 0.48, s, s * 0.75, s * 0.9, { ry: rnd() * 6 });
  }
}

/** Umgebung der Bauteile: Zusatzmaterialien, Holz und reine Vertexfarbe */
export interface PartEnv {
  b2: B2Mats;
  W: THREE.Material;
  VC: THREE.Material;
}

/** Geformtes Kleinteil mit eigenen Farben setzen (gleichmäßig skaliert) */
export function put(k: Kit, g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, o: PartOpts = {}, s = 1): void {
  k.geo(g, mat, x, y, z, s, s, s, { ...o, keepColors: true });
}

/** Schriftrolle, liegt bei y */
export function scrollAt(e: PartEnv, k: Kit, x: number, y: number, z: number, len: number, ry = 0): void {
  put(k, scrollGeo(len), e.VC, x, y, z, { ry });
}

/** Offene Kiste/Trog aus Brettern: Außenmaß w × h × d, Unterkante y */
export function openBox(e: PartEnv, k: Kit, w: number, h: number, d: number, x: number, y: number, z: number, color: string): void {
  const t = Math.min(0.022, w * 0.08);
  k.boxB(e.W, w - t, t, d - t, x, y, z, { color: shade(color, 0.7) });
  const n = h > 0.14 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const hh = h / n - 0.004, yy = y + (i * h) / n;
    for (const s of [-1, 1]) {
      k.boxB(e.W, w, hh, t, x, yy, z + s * (d / 2 - t / 2), { color: shade(color, 0.92 + ((i + s + 1) % 3) * 0.07) });
      k.boxB(e.W, t, hh, d - 2 * t, x + s * (w / 2 - t / 2), yy, z, { color: shade(color, 0.88 + ((i + s + 2) % 3) * 0.07) });
    }
  }
}

/** Kupferpfanne/-topf mit Stiel */
export function copperPot(e: PartEnv, k: Kit, x: number, y: number, z: number, hang = false): void {
  const kk = hang ? k.at(x, y, z, 0, 1, Math.PI / 2 - 0.12, 0) : k.at(x, y, z, 0.4);
  put(kk, turnedGeo([[0, 0], [0.09, 0], [0.115, 0.015], [0.125, 0.06], [0.125, 0.115], [0.133, 0.12], [0.13, 0.125], [0.118, 0.118], [0.116, 0.05], [0.09, 0.012], [0, 0.01]], 20, '#b06c42'), e.b2.metal, 0, 0, 0);
  put(kk, tubeGeo([[0, 0.1, -0.12], [0, 0.105, -0.18], [0, 0.115, -0.3]], [0.011, 0.008, 0.012], 7, '#4a4744'), e.b2.metal, 0, 0, 0);
}

let axe: THREE.BufferGeometry | null = null;
/** Beilkopf (Einheitsmaß): Schaft bei der Mitte, Schneide nach +Z */
export function axeHead(): THREE.BufferGeometry {
  if (!axe) {
    const s = new THREE.Shape();
    s.moveTo(-0.3, 0.28);
    s.lineTo(0.35, 0.24);
    s.quadraticCurveTo(0.7, 0.3, 1.1, 0.56);
    s.quadraticCurveTo(1.32, 0, 1.0, -0.66);
    s.quadraticCurveTo(0.65, -0.32, 0.35, -0.24);
    s.lineTo(-0.3, -0.28);
    s.closePath();
    axe = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.09, bevelSegments: 2, curveSegments: 6 });
    axe.translate(0, 0, -0.05);
    // zur Schneide hin dünner
    const p = axe.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1.15 - 0.85 * Math.min(1, Math.max(0, p.getX(i) / 1.15))));
    axe.rotateY(-Math.PI / 2);
    axe.computeVertexNormals();
  }
  return axe;
}

/** Eimer aus Dauben (oder Blech) mit Reifen und Henkel */
export function bucketAt(e: PartEnv, k: Kit, x: number, y: number, z: number, iron = false, s = 1): void {
  const kk = k.at(x, y, z, 0.3, s);
  const prof: Profile = [[0, 0], [0.12, 0], [0.12, 0], [0.152, 0.22], [0.152, 0.22], [0.14, 0.22], [0.14, 0.22], [0.11, 0.02], [0, 0.02]];
  if (iron) put(kk, turnedGeo(prof, 18, '#45423e', 1), e.b2.metal, 0, 0, 0);
  else kk.geo(staveLatheGeo('eimer', prof.filter((_, i) => ![2, 4, 6].includes(i)), '#a07c50', 12), e.W, 0, 0, 0, 1, 1, 1, { keepColors: true });
  for (const yy of [0.035, 0.165]) {
    const r = 0.12 + yy * 0.1455;
    put(kk, turnedGeo([[r - 0.002, 0], [r + 0.005, 0], [r + 0.005, 0], [r + 0.0075, 0.02], [r + 0.0075, 0.02], [r, 0.02]], 18, iron ? '#5a5650' : '#45423e', 1, 0), e.b2.metal, 0, yy, 0);
  }
  put(kk, tubeGeo([[-0.152, 0.2, 0], [-0.15, 0.27, 0.03], [0, 0.32, 0.09], [0.15, 0.27, 0.03], [0.152, 0.2, 0]], 0.005, 6, '#4a4744'), e.b2.metal, 0, 0, 0);
}

/** Tintenfass mit Feder */
export function inkwell(e: PartEnv, k: Kit, x: number, y: number, z: number): void {
  put(k, turnedGeo([[0, 0], [0.034, 0], [0.038, 0.008], [0.034, 0.034], [0.018, 0.044], [0.021, 0.052], [0.012, 0.052], [0.011, 0.04]], 14, '#26283a'), e.b2.gloss, x, y, z);
  put(k, quillGeo(), e.VC, x, y + 0.02, z, { ry: 0.6 });
}

let quill: THREE.BufferGeometry | null = null;
/** Schreibfeder: Kiel mit gebogener Fahne, steht schräg aus dem Ursprung */
export function quillGeo(): THREE.BufferGeometry {
  if (!quill) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], n = 12;
    const at = (t: number): [number, number] => [0.02 + 0.1 * t + 0.05 * t * t, 0.24 * t - 0.03 * t * t];
    for (let i = 0; i <= n; i++) {
      const t = i / n, [x, y] = at(t), w = t < 0.25 ? 0.0018 : 0.022 * Math.sin(Math.min(1, (t - 0.22) / 0.78) * Math.PI) ** 0.6 + 0.001;
      for (const [u, f] of [[-1, 0.86], [0, 0.55], [0.75, 0.95]]) {
        pos.push(x + u * w * 0.5, y - u * w * 0.35, u * w);
        const c = new THREE.Color('#ece6d8').multiplyScalar(f + (u && i % 2 ? 0.07 : 0));
        col.push(c.r, c.g, c.b);
      }
      if (i) for (const j of [0, 1]) { const a = (i - 1) * 3 + j, b = a + 1, c = i * 3 + j, d = c + 1; idx.push(a, b, d, a, d, c, a, d, b, a, c, d); }
    }
    quill = new THREE.BufferGeometry();
    quill.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    quill.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    quill.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    quill.setIndex(idx);
  }
  return quill;
}

/** Hufeisen mit Radius r */
export function horseshoe(e: PartEnv, k: Kit, x: number, y: number, z: number, r: number, o: PartOpts): void {
  put(k, horseshoeGeo(), e.b2.metal, x, y, z, o, r);
}

let ingot: THREE.BufferGeometry | null = null;
/** Gegossener Barren 0,17 × 0,05 × 0,075 (Mitte im Ursprung), oben schmaler */
export function ingotGeo(): THREE.BufferGeometry {
  if (!ingot) {
    const s = new THREE.Shape();
    s.moveTo(-0.037, 0);
    s.lineTo(0.037, 0);
    s.lineTo(0.027, 0.05);
    s.lineTo(-0.027, 0.05);
    s.closePath();
    ingot = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.007, bevelSegments: 2 });
    ingot.translate(0, -0.025, -0.075);
    ingot.computeVertexNormals();
  }
  return ingot;
}

let saw: THREE.BufferGeometry | null = null;
/** Sägeblatt, hängt von y = 0 herab; Zähne nach +X */
export function sawBlade(): THREE.BufferGeometry {
  if (!saw) {
    const s = new THREE.Shape();
    s.moveTo(-0.045, 0);
    s.lineTo(0.045, 0);
    const n = 20;
    for (let i = 0; i < n; i++) {
      s.lineTo(0.052 - (i / n) * 0.012, -0.01 - (i / n) * 0.36);
      s.lineTo(0.042 - (i / n) * 0.012, -0.014 - (i / n) * 0.36);
    }
    s.lineTo(-0.005, -0.38);
    s.closePath();
    saw = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false });
  }
  return saw;
}

/** Küchenmesser, liegt bei y */
export function knifeAt(e: PartEnv, k: Kit, x: number, y: number, z: number, ry: number): void {
  const kk = k.at(x, y, z, ry);
  const a = armsGeo('dagger', '#b4b8be', '#5a3a24', '#6a6458', 1);
  const h = { rz: Math.PI / 2, rx: Math.PI / 2 };
  if (a.metal) put(kk, a.metal, e.b2.metal, 0, 0.008, 0, h, 0.8);
  if (a.matte) put(kk, a.matte, e.VC, 0, 0.008, 0, h, 0.8);
}

/** Pilz mit Hutfarbe nach Lage */
export function mushroomAt(e: PartEnv, k: Kit, x: number, y: number, z: number, s: number): void {
  put(k, mushroomGeo('#8a5a38', '#e2d6bc'), e.VC, x, y, z, { rx: 0.2, rz: x > 0 ? -0.25 : 0.25 }, s);
}

/** Eintopf-Oberfläche im Kessel: Brühe mit Gemüsestücken */
export function stewSurface(e: PartEnv, k: Kit, r: number, y: number, rnd: () => number): void {
  k.cylB(e.b2.gloss, r, 0.006, 0, y - 0.006, 0, { color: '#7a4222', seg: 20 });
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.28, q = Math.sqrt(rnd()) * r * 0.82;
    k.geo(rockGeo(300 + (i % 4), 0, 0.2), e.b2.gloss, Math.cos(a) * q, y, Math.sin(a) * q, 0.02, 0.012, 0.018, { ry: a, color: ['#c87a34', '#6c8a3c', '#c8b48a', '#8a4a34'][i % 4] });
  }
}

/** Waffe der Figurenwerkstatt in die Welt setzen (Griff im Ursprung, Klinge nach +Y) */
export function armsAt(e: PartEnv, k: Kit, kind: string, x: number, y: number, z: number, o: PartOpts = {}, colors: [string, string, string] = ['#b6bac2', '#4a3020', '#a08040']): void {
  const a = armsGeo(kind, ...colors, 1);
  if (a.metal) put(k, a.metal, e.b2.metal, x, y, z, o);
  if (a.matte) put(k, a.matte, e.VC, x, y, z, o);
  if (a.glow) put(k, a.glow, e.b2.unlit, x, y, z, o);
}

/** Rundschild, Mitte im Ursprung des Rahmens, Bemalung nach +Z */
export function roundShield(e: PartEnv, k: Kit, r: number, color: string, second: string): void {
  const a = armsGeo('shield_round', color, second, '#8a8e96', 2);
  const o = { ry: -Math.PI / 2 }, s = r / 0.29;
  if (a.metal) put(k, a.metal, e.b2.metal, 0, -0.02 * s, -0.05 * s, o, s);
  if (a.matte) put(k, a.matte, e.VC, 0, -0.02 * s, -0.05 * s, o, s);
}

// ── Flache Holzteile mit geschwungenem Umriss ──

const flat = new Map<string, THREE.BufferGeometry>();
function extruded(key: string, depth: number, bevel: number, draw: (s: THREE.Shape) => void, place: (g: THREE.BufferGeometry) => void): THREE.BufferGeometry {
  let g = flat.get(key);
  if (!g) {
    const s = new THREE.Shape();
    draw(s);
    g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 });
    g.translate(0, 0, bevel - depth / 2);
    place(g);
    flat.set(key, g);
  }
  return g;
}

/** Brett Nr. i von n einer runden Platte (Radius r), Oberseite y = 0,0035 */
export function discBoard(r: number, n: number, i: number): THREE.BufferGeometry {
  const w = (2 * r) / n, x0 = -r + i * w + 0.002, x1 = x0 + w - 0.004;
  return extruded(`disc${r.toFixed(3)}|${n}|${i}`, 0.007, 0.002, (s) => {
    const y = (x: number): number => Math.sqrt(Math.max(0, r * r - x * x));
    for (let j = 0; j <= 6; j++) { const x = x0 + ((x1 - x0) * j) / 6; if (j) s.lineTo(x, y(x)); else s.moveTo(x, y(x)); }
    for (let j = 6; j >= 0; j--) { const x = x0 + ((x1 - x0) * j) / 6; s.lineTo(x, -y(x)); }
    s.closePath();
  }, (g) => g.rotateX(-Math.PI / 2));
}

/** Sitzbrett w × d mit runden Ecken und Mulde, Oberkante y = 0 */
export function seatBoard(w: number, d: number, t: number): THREE.BufferGeometry {
  const key = `seat${w}|${d}|${t}`;
  let g = flat.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, t, d, 10, 1, 10);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (w / 2), z = p.getZ(i) / (d / 2), top = p.getY(i) > 0;
      // Ecken runden, vorn etwas breiter als hinten
      const r = Math.max(1, (Math.abs(x) ** 6 + Math.abs(z) ** 6) ** (1 / 6));
      const sx = (x / r) * (1 + 0.05 * z);
      const e = Math.min(1 - Math.abs(x), 1 - Math.abs(z));
      p.setXYZ(i, (sx * w) / 2, top ? -0.012 * Math.min(1, e * 2.4) * (1 - 0.6 * Math.exp(-((x / 0.18) ** 2)) * (z > 0 ? z : 0)) - (e < 0.02 ? 0.004 : 0) : -t, ((z / r) * d) / 2);
    }
    g.computeVertexNormals();
    flat.set(key, g);
  }
  return g;
}

/** Lehnensprosse: Breite w, Höhe h, nach hinten gebogen, Oberkante geschweift; Mitte im Ursprung */
export function ladderSlat(w: number, h: number): THREE.BufferGeometry {
  return extruded(`slat${w}|${h}`, 0.018, 0.004, (s) => {
    s.moveTo(-w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2);
    s.lineTo(w / 2, h * 0.28);
    s.quadraticCurveTo(w * 0.22, h * 0.36, 0, h * 0.62);
    s.quadraticCurveTo(-w * 0.22, h * 0.36, -w / 2, h * 0.28);
    s.closePath();
  }, (g) => {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.03 * (1 - ((2 * p.getX(i)) / w) ** 2));
    g.computeVertexNormals();
  });
}

/** Bankwange: 0,28 tief, 0,4 hoch, unten ausgesägt; steht in der YZ-Ebene */
export function benchCheek(): THREE.BufferGeometry {
  return extruded('cheek', 0.05, 0.006, (s) => {
    s.moveTo(-0.15, 0);
    s.lineTo(-0.07, 0);
    s.quadraticCurveTo(-0.05, 0.12, 0, 0.13);
    s.quadraticCurveTo(0.05, 0.12, 0.07, 0);
    s.lineTo(0.15, 0);
    s.quadraticCurveTo(0.1, 0.1, 0.105, 0.2);
    s.quadraticCurveTo(0.11, 0.33, 0.14, 0.4);
    s.lineTo(-0.14, 0.4);
    s.quadraticCurveTo(-0.11, 0.33, -0.105, 0.2);
    s.quadraticCurveTo(-0.1, 0.1, -0.15, 0);
  }, (g) => g.rotateY(Math.PI / 2));
}

/** Seitenwange einer Kirchenbank mit geschwungenem Kopf; Vorderseite +Z */
export function pewEnd(): THREE.BufferGeometry {
  return extruded('pewend', 0.07, 0.009, (s) => {
    s.moveTo(-0.28, 0);
    s.lineTo(0.28, 0);
    s.lineTo(0.28, 0.46);
    s.bezierCurveTo(0.27, 0.62, 0.06, 0.58, 0.04, 0.8);
    s.bezierCurveTo(0.04, 0.88, 0.02, 0.92, -0.03, 0.96);
    s.bezierCurveTo(0.04, 1.06, -0.05, 1.16, -0.13, 1.1);
    s.bezierCurveTo(-0.2, 1.06, -0.22, 1.0, -0.24, 0.92);
    s.lineTo(-0.28, 0.5);
    s.closePath();
  }, (g) => g.rotateY(-Math.PI / 2));
}

/** Platte eines Blasebalgs, liegt bei y = 0 (Dicke 0,035) */
export function bellowsPlate(): THREE.BufferGeometry {
  return extruded('bellowsplate', 0.036, 0.006, (s) => {
    for (let i = 0; i < 32; i++) { const [x, z] = bellowsOutline(i / 32); if (i) s.lineTo(x, z); else s.moveTo(x, z); }
    s.closePath();
  }, (g) => { g.rotateX(-Math.PI / 2); g.translate(0, 0.018, 0); });
}

/** Gewand einer stehenden Statue: Höhe 1,42 (Hals), Falten vom Gürtel zum Saum, Fußspitze unter dem Saum */
export function robeGeo(color: string): THREE.BufferGeometry {
  const key = `robe${color}`;
  let g = flat.get(key);
  if (!g) {
    const nu = 72, rows: [number, number, number, number][] = [
      // y, Radius x, Radius z, Faltentiefe
      [0, 0.37, 0.31, 0.034], [0.04, 0.36, 0.3, 0.036], [0.25, 0.31, 0.255, 0.033], [0.5, 0.265, 0.215, 0.027], [0.75, 0.225, 0.18, 0.019], [0.92, 0.19, 0.152, 0.012], [0.985, 0.168, 0.135, 0.006], [1.01, 0.174, 0.14, 0.004], [1.035, 0.168, 0.137, 0.006], [1.12, 0.183, 0.155, 0.009], [1.22, 0.198, 0.168, 0.006], [1.31, 0.206, 0.145, 0.004], [1.375, 0.19, 0.112, 0.003], [1.42, 0.125, 0.085, 0.002], [1.45, 0.07, 0.062, 0],
    ];
    const nv = 44, pos: number[] = [], col: number[] = [], idx: number[] = [];
    const C = new THREE.Color(color);
    for (let j = 0; j <= nv; j++) {
      const f = (j / nv) * (rows.length - 1), i0 = Math.min(rows.length - 2, Math.floor(f)), t = f - i0;
      const [y, rx, rz, dep] = [0, 1, 2, 3].map((q) => rows[i0][q] + (rows[i0 + 1][q] - rows[i0][q]) * t);
      for (let i = 0; i < nu; i++) {
        const a = (i / nu) * Math.PI * 2;
        const w = a * 11 + 0.9 * Math.sin(a * 3 + y * 2.2) + y * 0.6;
        const fold = Math.sin(w) * 0.7 + 0.3 * Math.sin(w * 2.1 + 1);
        // rechtes Knie leicht vorgestellt
        const knee = 0.045 * Math.exp(-(((a - 0.35) / 0.35) ** 2) - (((y - 0.5) / 0.24) ** 2));
        const bust = y > 1.08 && y < 1.32 ? 0.028 * (Math.exp(-(((a - 0.48) / 0.3) ** 2)) + Math.exp(-(((a - 5.8) / 0.3) ** 2))) * Math.sin(((y - 1.08) / 0.24) * Math.PI) : 0;
        pos.push(Math.sin(a) * (rx + fold * dep), y, Math.cos(a) * (rz + fold * dep + knee + bust));
        const l = 0.84 + 0.13 * fold * Math.min(1, dep * 40) + 0.04 * (y / 1.4);
        col.push(Math.min(1, C.r * l), Math.min(1, C.g * l), Math.min(1, C.b * l));
        if (j < nv) { const b = j * nu + i, c = j * nu + ((i + 1) % nu); idx.push(b, c, c + nu, b, c + nu, b + nu); }
      }
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    flat.set(key, g);
  }
  return g;
}

/** Strahlensonne (Scheibe Radius r) mit Gesichtsring und abwechselnd geraden und gewellten Strahlen, Vorderseite +Z */
export function sunDisc(k: Kit, gold: THREE.Material, r: number, color?: string): void {
  k.geo(sunGeo(), gold, 0, 0, 0, r, r, r, { color });
}

let sun: THREE.BufferGeometry | null = null;
function sunGeo(): THREE.BufferGeometry {
  if (!sun) {
    const s = new THREE.Shape(), n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, h = Math.PI / n, R = i % 2 ? 1.75 : 2.15, wob = i % 2 ? 0.1 : 0;
      const P = (q: number, b: number): [number, number] => [Math.sin(b) * q, Math.cos(b) * q];
      if (!i) s.moveTo(...P(1.08, a - h * 0.62));
      else s.lineTo(...P(1.08, a - h * 0.62));
      s.quadraticCurveTo(...P(1.4, a - h * 0.4 + wob), ...P(R, a + wob * 0.6));
      s.quadraticCurveTo(...P(1.4, a + h * 0.4 + wob), ...P(1.08, a + h * 0.62));
    }
    s.closePath();
    const rays = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 4 });
    rays.translate(0, 0, -0.05);
    const disc = new THREE.LatheGeometry([[0, 0.24], [0.5, 0.21], [0.78, 0.15], [0.84, 0.1], [0.88, 0.2], [0.98, 0.22], [1.04, 0.12], [1.04, -0.12], [0, -0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
    disc.rotateX(Math.PI / 2);
    const parts = [rays, disc].map((g) => (g.index ? g.toNonIndexed() : g));
    const pos: number[] = [], nor: number[] = [];
    for (const g of parts) { pos.push(...(g.getAttribute('position').array as Float32Array)); nor.push(...(g.getAttribute('normal').array as Float32Array)); }
    sun = new THREE.BufferGeometry();
    sun.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sun.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  }
  return sun;
}

/** Eichenwappen von Eichenfurt als flaches Relief (Höhe 0,75), Vorderseite +Z */
export function oakCrest(): THREE.BufferGeometry {
  return extruded('oakcrest', 0.014, 0.003, (s) => {
    // Stamm und Wurzeln, Krone aus Bögen
    s.moveTo(-0.17, -0.37);
    s.quadraticCurveTo(-0.05, -0.33, -0.045, -0.2);
    s.lineTo(-0.045, -0.08);
    const c: [number, number, number][] = [[-0.17, -0.06, 0.09], [-0.27, 0.05, 0.1], [-0.24, 0.2, 0.1], [-0.12, 0.3, 0.1], [0.03, 0.34, 0.1], [0.17, 0.27, 0.1], [0.27, 0.15, 0.1], [0.26, 0.0, 0.1], [0.14, -0.07, 0.08]];
    c.forEach(([x, y, r]) => {
      const a = Math.atan2(y - 0.1, x);
      s.quadraticCurveTo(x + Math.cos(a + 0.9) * r * 0.9, y + Math.sin(a + 0.9) * r * 0.9, x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75);
      s.quadraticCurveTo(x + Math.cos(a - 0.7) * r * 1.1, y + Math.sin(a - 0.7) * r * 1.1, x + Math.cos(a - 1.4) * r * 0.55, y + Math.sin(a - 1.4) * r * 0.55);
    });
    s.lineTo(0.045, -0.08);
    s.lineTo(0.045, -0.2);
    s.quadraticCurveTo(0.05, -0.33, 0.17, -0.37);
    s.closePath();
  }, () => undefined);
}

/** Korinthisch vereinfachtes Kapitell: Blattkranz um einen Kelch, Radius r, Höhe h */
export function leafCapital(k: Kit, S: THREE.Material, r: number, h: number, x: number, y: number, z: number, color: string): void {
  put(k, turnedGeo([[r, 0], [r * 1.1, h * 0.06], [r * 1.02, h * 0.12], [r * 1.02, h * 0.5], [r * 1.25, h * 0.85], [r * 1.42, h]], 20, color), S, x, y, z);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 8; i++) {
    const a = ((i + ring * 0.5) / 8) * Math.PI * 2, c = Math.sin(a), s = Math.cos(a), hh = h * (ring ? 0.88 : 0.55);
    k.geo(acanthus(), S, x + c * r * 1.0, y + h * 0.1, z + s * r * 1.0, r * 0.62, hh, r * 0.62, { ry: a, color: shade(color, ring ? 0.97 : 1.06) });
  }
}

/** Akanthusblatt (Höhe 1, Breite 1), unten bei y = 0, Spitze rollt nach +Z */
function acanthus(): THREE.BufferGeometry {
  let g = flat.get('acanthus');
  if (!g) {
    g = new THREE.PlaneGeometry(1, 1, 6, 9);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, v = p.getY(i) + 0.5;
      const w = 0.5 * Math.sin(Math.min(1, 0.22 + v * 0.8) * Math.PI) ** 0.6 * (1 - 0.14 * Math.abs(Math.sin(v * 12)));
      const roll = Math.max(0, v - 0.68) / 0.32;
      p.setXYZ(i, u * w, v - roll * roll * 0.2, 0.08 + 0.22 * v + roll * 0.42 - Math.abs(u) * 0.12 * (1 - roll) + (Math.abs(u) < 0.2 ? 0.05 : 0));
    }
    // Rückseite mit eigener Fläche, damit das Blatt nicht einseitig verschwindet
    const front = g.toNonIndexed(), pos = Array.from(front.getAttribute('position').array), n = pos.length;
    for (let i = 0; i < n; i += 9) for (const o of [0, 6, 3]) pos.push(pos[i + o], pos[i + o + 1], pos[i + o + 2] - 0.03);
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    flat.set('acanthus', g);
  }
  return g;
}
