import * as THREE from 'three';
import { clamp, lerp, mulberry32, smoothstep } from '../../core/math';
import { LEAF_ALPHA, LEAF_MEAN, LEAF_UV, leafTexture, type UvRect } from './leaves';
import { GeoAcc, blob, col, tube, v3, vnoise3, type V3 } from './plantgeo';
import { leafFragment } from './vegmat';

/**
 * Bäume und Sträucher aus Blattbüscheln: gewölbte Karten mit dem Laub-Atlas (`leaves.ts`), weich beleuchtet über
 * runde Kronen-Normalen, dazu ein dunkler, deckender Kern gegen Durchblicke. Stamm, Äste, Laub und Nadeln liegen
 * in EINER Geometrie mit einer Textur (ein Drawcall je Baumstufe). Ursprung am Fuß (y = 0).
 */

export interface TreeGeo {
  /** feinste Stufe (nur nah bei „Hoch“): mehr und stärker gewölbte Büschel, feinere Äste */
  fine: THREE.BufferGeometry;
  lod0: THREE.BufferGeometry;
  lod1: THREE.BufferGeometry;
  /**
   * nur für die Schattenkarte: deckende Ballen mit wenigen Blattkarten am Rand. Die sichtbaren Kronen bestehen aus
   * vielen überlappenden Karten – in der Schattenkarte kostete das im Wald mehr als das ganze übrige Bild.
   */
  shadow: THREE.BufferGeometry;
  /** Schattenform in der Ferne: nur deckende Körper, keine Blattkarten */
  shadowFar: THREE.BufferGeometry;
  trunkRadius: number;
  height: number;
}

/** Stufe der Baumgeometrie: 2 = fein, 1 = voll, 0 = vereinfacht */
export type TreeLod = 0 | 1 | 2;

/** Laubballen der Krone: Mitte, Radius, Stauchung, Farbton */
export interface Clump {
  c: V3;
  r: number;
  squash: number;
  tone: THREE.Color;
}

/** Laubfarben: Grundtöne (je Ballen gewählt), Lichtkante oben, kühler Schatten unten/innen */
interface LeafPalette {
  tones: string[];
  hi: string;
  deep: string;
}

const PALETTE: Record<'oak' | 'birch' | 'bush', LeafPalette> = {
  oak: { tones: ['#4c7a2b', '#5a8730', '#44702a', '#648b34', '#507d35'], hi: '#aec552', deep: '#2b5030' },
  birch: { tones: ['#7ba640', '#8ab04a', '#729c3c', '#95b44e'], hi: '#d6da6c', deep: '#4a7434' },
  bush: { tones: ['#47752c', '#507f2f', '#416d2a', '#588234'], hi: '#a2bb4e', deep: '#2a4c2d' },
};

type LeafColor = (p: V3, n: V3, clump: Clump, vary: number) => THREE.Color;

/**
 * Laubfarbe: Kronentiefe (innen/unten dunkel und kühl), Ballenschattierung (Oberseite jedes Ballens hell, Unterseite
 * im Schatten – dadurch lesen sich die Büschel als Etagen), warme Lichtkante oben.
 */
function leafColorFn(crown: V3, CR: number, CH: number, pal: LeafPalette): LeafColor {
  const hi = col(pal.hi), deep = col(pal.deep);
  const tmp = new THREE.Color();
  return (p, n, b, vary) => {
    const dist = Math.hypot((p.x - crown.x) / CR, (p.y - crown.y) / CH, (p.z - crown.z) / CR);
    const ry = (p.y - crown.y) / CH;
    const inner = 1 - smoothstep(0.35, 1.02, dist);
    const cy = clamp((p.y - b.c.y) / (b.r * b.squash), -1.2, 1.2);
    const lit = smoothstep(-1, 0.95, cy);
    const low = smoothstep(0.1, -0.85, ry);
    tmp.copy(b.tone).lerp(deep, clamp(inner * 0.75 + (1 - lit) * 0.42 + low * 0.28, 0, 0.92));
    tmp.lerp(hi, smoothstep(0.35, 1.05, cy) * smoothstep(-0.3, 0.7, ry) * (1 - inner) * 0.42 * (0.5 + 0.5 * n.y));
    tmp.multiplyScalar(((0.72 + 0.36 * lit) * (0.9 + vary * 0.2)) / LEAF_MEAN);
    return tmp.clone();
  };
}

export function swayFn(H: number) {
  return (p: V3) => clamp(Math.pow(Math.max(p.y, 0) / H, 1.6), 0, 1.2) * (1 + Math.hypot(p.x, p.z) * 0.08);
}

function barkColorFn(base: THREE.Color, top: THREE.Color, H: number, seed: number, moss?: THREE.Color) {
  return (p: V3, n: V3, _t: number, ang: number) => {
    const c = base.clone().lerp(top, clamp(p.y / H, 0, 1));
    const streak = vnoise3(Math.cos(ang) * 2 + seed, p.y * 1.3, Math.sin(ang) * 2);
    c.multiplyScalar((0.92 + streak * 0.14) / LEAF_MEAN);
    // Fuß: Bodenfeuchte dunkler, Moos auf der Schattenseite
    c.multiplyScalar(0.72 + 0.28 * smoothstep(-0.05, 0.9, p.y));
    if (moss && p.y < 1.6 && n.z < 0.35) c.lerp(moss.clone().multiplyScalar(1 / LEAF_MEAN), (1 - Math.max(p.y, 0) / 1.6) * 0.7 * clamp(0.35 - n.z, 0, 1));
    return c;
  };
}

/** Ballen auf einer Ellipsoid-Schale (Goldener-Winkel-Spirale) mit unregelmäßigem Umriss */
function shellClumps(rnd: () => number, crown: V3, CR: number, CH: number, n: number, rMin: number, rMax: number, yTop: number, yBot: number, tones: THREE.Color[], squash: number): Clump[] {
  const out: Clump[] = [];
  const phase = rnd() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const y = yTop - t * (yTop - yBot) + (rnd() - 0.5) * 0.12;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const phi = k * 2.39996 + phase + (rnd() - 0.5) * 0.5;
    const shell = 0.62 + rnd() * 0.16;
    const c = crown.clone().add(v3(Math.cos(phi) * rr * CR * shell, y * CH * shell, Math.sin(phi) * rr * CR * shell));
    const r = (rMin + rnd() * (rMax - rMin)) * (1 - 0.18 * Math.max(0, -y));
    out.push({ c, r, squash: squash * (0.92 + rnd() * 0.14), tone: tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.93 + rnd() * 0.14) });
  }
  return out;
}

export interface CardOpts {
  uv: UvRect;
  /** Karten je Ballen (gleichmäßig über die Kugel verteilt; verdeckte innen entfallen) */
  cards: number;
  /** Kantenlänge einer Karte (Anteil des Ballenradius) */
  size: number;
  /** Unterteilung je Kante (1 = flach, 2 = gewölbt) */
  seg: 1 | 2;
  /** Mittelpunkt der Krone (weiche Normalen, verdeckte Karten) */
  crown: V3;
  /** Anteil der Kronen-Normale gegenüber der Ballen-Normale */
  blend: number;
  color: LeafColor;
  sway: (p: V3) => number;
  /** 1 = Karten hängen (Zweigspitzen unten), 0 = beliebig gedreht */
  hang?: number;
  tint?: number;
}

const UP = v3(0, 1, 0);

/** Blattbüschel-Karten rund um einen Ballen */
export function leafCards(acc: GeoAcc, b: Clump, rnd: () => number, o: CardOpts): void {
  const inward = b.c.clone().sub(o.crown);
  const hasIn = inward.length() > 0.05;
  inward.normalize();
  const [u0, v0, u1, v1] = o.uv;
  const phase = rnd() * 6.283;
  for (let i = 0; i < o.cards; i++) {
    const y = 1 - (2 * (i + 0.5)) / o.cards;
    const rr = Math.sqrt(1 - y * y);
    const phi = i * 2.39996 + phase;
    const d = v3(Math.cos(phi) * rr, y, Math.sin(phi) * rr);
    const j1 = rnd(), j2 = rnd(), j3 = rnd(), j4 = rnd(), j5 = rnd();
    // zur Kronenmitte gewandte Karten verdeckt der Kern
    if (hasIn && d.dot(inward) < -0.55) continue;
    const c = b.c.clone().add(v3(d.x, d.y * b.squash, d.z).multiplyScalar(b.r * (0.54 + 0.38 * j1 * j2)));
    const f = d.clone().add(v3(j2 - 0.5, j3 - 0.35, j4 - 0.5).multiplyScalar(0.95)).normalize();
    const roll = (j5 - 0.5) * lerp(Math.PI * 2, 0.8, o.hang ?? 0);
    let R = Math.abs(f.y) > 0.96 ? v3(1, 0, 0) : UP.clone().cross(f).normalize();
    const U0 = f.clone().cross(R).normalize();
    R = R.clone().multiplyScalar(Math.cos(roll)).addScaledVector(U0, Math.sin(roll)).normalize();
    const U = f.clone().cross(R).normalize();
    const h = b.r * o.size * (0.86 + 0.28 * j1) * 0.5;
    const flip = j4 > 0.5;
    const m = o.seg;
    const base = acc.count;
    for (let q = 0; q <= m; q++) {
      for (let k = 0; k <= m; k++) {
        const x = (k / m) * 2 - 1, z = (q / m) * 2 - 1;
        // Wölbung: Ränder legen sich um den Ballen
        const sag = m > 1 ? 0.24 * (x * x + z * z) : 0;
        const p = c.clone().addScaledVector(R, x * h).addScaledVector(U, z * h).addScaledVector(f, -sag * h);
        const nb = p.clone().sub(b.c);
        nb.y /= b.squash;
        nb.normalize();
        const nc = p.clone().sub(o.crown).normalize();
        const n = nb.multiplyScalar(1 - o.blend).addScaledVector(nc, o.blend).addScaledVector(f, 0.25).normalize();
        const uu = flip ? 1 - k / m : k / m;
        acc.vert(p, n, o.color(p, n, b, j3), o.sway(p), o.tint ?? 1, u0 + (u1 - u0) * uu, v0 + (v1 - v0) * (q / m));
      }
    }
    for (let q = 0; q < m; q++) {
      for (let k = 0; k < m; k++) {
        const a = base + q * (m + 1) + k;
        acc.idx.push(a, a + 1, a + m + 2, a, a + m + 2, a + m + 1);
      }
    }
  }
}

interface CrownSpec {
  clumps: Clump[];
  core: Clump;
  crown: V3;
  uv: UvRect;
  color: LeafColor;
  sway: (p: V3) => number;
  cards: readonly [number, number, number];
  size: readonly [number, number, number];
  blend: number;
  hang?: number;
}

/** Laubkrone einer Stufe: deckender Kern, je Ballen ein kleiner dunkler Kern und Blattbüschel-Karten */
function addCrown(acc: GeoAcc, s: CrownSpec, lod: TreeLod, seed: number): void {
  const dark = (b: Clump, k: number) => (p: V3, n: V3) => s.color(p, n, b, 0.2).multiplyScalar(k);
  const list = s.clumps;
  const inner = (b: Clump, r: number, q: number, k: number, detail: number) =>
    blob(acc, b.c, r, { detail, squash: b.squash, seed: seed * 13 + q, rough: 0.14, crownCenter: s.crown, normalBlend: 0.6, color: dark(b, k), sway: s.sway, tint: 1, uv: LEAF_UV.carpet });
  inner(s.core, s.core.r, 0, 0.8, lod === 0 ? 0 : 1);
  if (lod > 0) s.clumps.forEach((b, i) => inner(b, b.r * 0.6, i + 1, 0.85, 0));
  const rnd = mulberry32(seed * 977 + 3);
  for (const b of list) {
    leafCards(acc, lod === 0 ? { ...b, r: b.r * 1.12 } : b, rnd, {
      uv: s.uv,
      cards: s.cards[lod],
      size: s.size[lod],
      seg: lod === 2 ? 2 : 1,
      crown: s.crown,
      blend: s.blend,
      color: s.color,
      sway: s.sway,
      hang: s.hang,
    });
  }
}

/** Krone für die Schattenkarte: je Ballen ein deckender Körper und eine Karte, die den Umriss ausfranst */
function addShadowCrown(acc: GeoAcc, s: CrownSpec, seed: number, card: number): void {
  const far = card <= 0;
  const plain = new THREE.Color(1, 1, 1);
  const body = (b: Clump, r: number, q: number, detail: number) =>
    blob(acc, b.c, r, { detail, squash: b.squash, seed: seed * 13 + q, rough: 0.14, crownCenter: s.crown, normalBlend: 0.6, color: () => plain, sway: s.sway, tint: 1, uv: LEAF_UV.carpet });
  body(s.core, s.core.r * (far ? 1.45 : 1.1), 0, 1);
  const rnd = mulberry32(seed * 977 + 3);
  s.clumps.forEach((b, i) => {
    if (far && i % 3 === 2) return;
    body(b, b.r * (far ? 0.86 : 0.74), i + 1, 0);
    if (far) return;
    // eine Karte quer durch den Ballen (Lage wechselt), etwas größer als er selbst
    const a = rnd() * Math.PI, tilt = (rnd() - 0.5) * 1.2;
    const R = v3(Math.cos(a), 0, Math.sin(a)), U = v3(-Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt));
    // liegende Karten sieht die hohe Sonne, stehende die tiefe
    if (i % 3 !== 0) U.set(-Math.sin(a), 0.35 * Math.sin(tilt), Math.cos(a)).normalize();
    const h = b.r * card, [u0, v0, u1, v1] = s.uv, base = acc.count;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = b.c.clone().addScaledVector(R, x * h).addScaledVector(U, z * h);
      acc.vert(p, UP, plain, s.sway(p), 1, x < 0 ? u0 : u1, z < 0 ? v0 : v1);
    }
    acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
}

export function oakTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 97 + 13);
  const Ht = 2.3 + rnd() * 1.0;
  const lean = v3((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5);
  const trunkTop = v3(lean.x, Ht, lean.z);
  const crown = v3(lean.x * 1.2, Ht + 2.5 + rnd() * 0.5, lean.z * 1.2);
  const CR = 3.5 + rnd() * 0.5, CH = 2.7 + rnd() * 0.4;
  const H = crown.y + 2.6;
  const sway = swayFn(H);
  const bark = barkColorFn(col('#5a4836'), col('#76624c'), H, seed, col('#5c7a34'));
  const pal = PALETTE.oak;
  const tones = pal.tones.map(col);
  const color = leafColorFn(crown, CR, CH, pal);

  const clumps = shellClumps(rnd, crown, CR, CH, 20, 0.95, 1.5, 0.96, -0.52, tones, 0.8);
  const core: Clump = { c: crown.clone().add(v3(0, -0.1, 0)), r: CR * 0.56, squash: CH / CR, tone: tones[0].clone().multiplyScalar(0.8) };
  // Äste vom Stammkopf zu den unteren/mittleren Ballen (unter der Krone sichtbar)
  const branches: { path: V3[]; radii: number[] }[] = [];
  const low = clumps.filter((c) => c.c.y < crown.y + CH * 0.15);
  const nb = Math.min(low.length, 5 + Math.floor(rnd() * 2));
  for (let i = 0; i < nb; i++) {
    const tgt = low[Math.floor((i / nb) * low.length)].c;
    const startY = Ht * (0.74 + rnd() * 0.24);
    const s = v3(lean.x * (startY / Ht), startY, lean.z * (startY / Ht));
    const e = tgt.clone();
    const m1 = s.clone().lerp(e, 0.35).add(v3((rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.3, (rnd() - 0.5) * 0.3));
    const m2 = s.clone().lerp(e, 0.7).add(v3((rnd() - 0.5) * 0.3, 0.3 + rnd() * 0.25, (rnd() - 0.5) * 0.3));
    branches.push({ path: [s, m1, m2, e], radii: [0.2, 0.14, 0.09, 0.04] });
  }
  branches.push({ path: [trunkTop.clone().setY(Ht - 0.3), trunkTop.clone().add(v3(0.1, 1.3, 0)), crown.clone().add(v3(0, 0.9, 0))], radii: [0.26, 0.16, 0.06] });
  // Wurzelanläufe
  const roots: { path: V3[]; radii: number[] }[] = [];
  const nr = 5 + Math.floor(rnd() * 2);
  for (let i = 0; i < nr; i++) {
    const a = (i / nr) * Math.PI * 2 + rnd() * 0.6;
    const len = 0.8 + rnd() * 0.55;
    const bend = (rnd() - 0.5) * 0.5;
    roots.push({
      path: [v3(Math.cos(a) * 0.22, 0.62, Math.sin(a) * 0.22), v3(Math.cos(a) * len * 0.55, 0.14, Math.sin(a) * len * 0.55), v3(Math.cos(a + bend) * len, -0.14, Math.sin(a + bend) * len)],
      radii: [0.2, 0.16, 0.05],
    });
  }

  const build = (lod: TreeLod) => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    const radial = lod === 2 ? 12 : lod === 1 ? 8 : 5;
    const tp = [v3(0, -0.3, 0), v3(0, 0.12, 0), v3(lean.x * 0.12, 0.55, lean.z * 0.12), v3(lean.x * 0.4, Ht * 0.45, lean.z * 0.4), v3(lean.x * 0.75, Ht * 0.76, lean.z * 0.75), trunkTop];
    const tr = [0.66, 0.54, 0.43, 0.37, 0.35, 0.3];
    const uv = LEAF_UV.rough;
    tube(acc, lod > 0 ? tp : [tp[0], tp[2], tp[5], crown], lod > 0 ? tr : [0.62, 0.42, 0.3, 0.12], { radial, color: bark, sway, uv });
    if (lod > 0) for (const b of branches) tube(acc, b.path, b.radii, { radial: lod === 2 ? 7 : 4, color: bark, sway, cap: true, uv });
    if (lod === 2) for (const r of roots) tube(acc, r.path, r.radii, { radial: 6, color: bark, sway: () => 0, cap: true, uv });
    addCrown(acc, spec, lod, seed);
    return acc.build();
  };
  const spec: CrownSpec = { clumps, core, crown, uv: LEAF_UV.broad, color, sway, cards: [5, 12, 22], size: [2.1, 1.5, 1.2], blend: 0.4 };
  const shadow = (card: number) => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    tube(acc, [v3(0, -0.3, 0), v3(lean.x * 0.4, Ht * 0.45, lean.z * 0.4), trunkTop, crown], [0.6, 0.38, 0.3, 0.12], { radial: 6, color: bark, sway, uv: LEAF_UV.rough });
    addShadowCrown(acc, spec, seed, card);
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), shadow: shadow(1.12), shadowFar: shadow(0), trunkRadius: 0.42, height: H };
}

/**
 * Fichte: Kränze aus Zweigen (gewölbte Nadelkarten). Jeder Ast steigt kurz an, hängt dann durch und lässt die
 * Seitenzweige fallen; innen dunkel, Triebspitzen frischgrün.
 */
export function firTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 131 + 7);
  const H = 9.5 + rnd() * 3.5;
  const sway = (p: V3) => clamp(Math.pow(Math.max(p.y, 0) / H, 1.8), 0, 1) * (1 + Math.hypot(p.x, p.z) * 0.06);
  const bark = barkColorFn(col('#4a3a2e'), col('#66503e'), H, seed, col('#4c6a34'));
  const dark = col(['#234a36', '#274e34', '#204636'][seed % 3]);
  const mid = col(['#38704a', '#407648', '#346a44'][seed % 3]);
  const fresh = col('#729c4c');
  const y0 = 1.1 + rnd() * 0.6;
  const R = 2.35 + rnd() * 0.5;
  const tmp = new THREE.Color();
  /** t = Lage auf dem Ast (0 Stamm … 1 Spitze), h = Höhe in der Krone, tone = Streuung je Ast */
  const needleColor = (t: number, h: number, edge: number, tone: number) => {
    tmp.copy(dark).lerp(mid, smoothstep(0.1, 0.75, t) * 0.85 + h * 0.15);
    tmp.lerp(fresh, smoothstep(0.62, 1.05, t) * (0.36 + 0.2 * h));
    tmp.multiplyScalar(((0.46 + 0.62 * smoothstep(0, 0.6, t)) * (1 - 0.12 * edge) * tone) / LEAF_MEAN);
    return tmp.clone();
  };
  const [u0, v0, u1, v1] = LEAF_UV.conifer;

  const bough = (acc: GeoAcc, y: number, ang: number, len: number, width: number, rise: number, droop: number, h: number, seg: number, cols: number, tone: number) => {
    const out = v3(Math.cos(ang), 0, Math.sin(ang));
    const side = v3(-out.z, 0, out.x);
    const rows: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const c = out.clone().multiplyScalar(0.04 + len * t * (1 - 0.08 * t)).add(v3(0, y + len * (rise * t - droop * t * t), 0));
      const slope = rise - 2 * droop * t;
      const up = v3(-out.x * slope, 1, -out.z * slope).normalize();
      for (let k = 0; k <= cols; k++) {
        const x = (k / cols) * 2 - 1;
        const w = width * 0.5;
        const p = c.clone().addScaledVector(side, x * w).add(v3(0, -Math.abs(x) * w * 0.75, 0));
        const n = up.clone().multiplyScalar(0.62).addScaledVector(out, 0.75 * (0.4 + 0.6 * t)).addScaledVector(side, x * 0.55).normalize();
        rows.push(acc.vert(p, n, needleColor(t, h, Math.abs(x), tone), sway(p) * (1 + 0.25 * t), 1, u0 + ((u1 - u0) * k) / cols, v0 + (v1 - v0) * t));
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let k = 0; k < cols; k++) {
        const a = rows[i * (cols + 1) + k], b = rows[i * (cols + 1) + k + 1], c = rows[(i + 1) * (cols + 1) + k], d = rows[(i + 1) * (cols + 1) + k + 1];
        acc.idx.push(a, b, d, a, d, c);
      }
    }
  };

  const build = (lod: TreeLod, shadow = false) => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    tube(acc, [v3(0, -0.3, 0), v3(0, 0.35, 0), v3(0, 1.4, 0), v3(0, H * 0.5, 0), v3(0, H * 0.94, 0)].filter((_, i) => lod > 0 || i % 2 === 0), [0.36, 0.27, 0.22, 0.15, 0.04].filter((_, i) => lod > 0 || i % 2 === 0), {
      radial: lod === 2 ? 9 : lod === 1 ? 6 : 4, color: bark, sway, uv: LEAF_UV.rough,
    });
    // dunkler Kern: schließt die Krone nach innen
    const core = needleColor(0.22, 0.3, 0, 1);
    const coreFn = (p: V3) => core.clone().multiplyScalar(0.9 + 0.5 * clamp((p.y - y0) / (H - y0), 0, 1));
    tube(acc, [v3(0, y0 + 0.05, 0), v3(0, y0 + 0.5, 0), v3(0, H * 0.55, 0), v3(0, H * 0.93, 0)], shadow ? [0.1, R * 0.52, R * 0.36, 0.08] : [0.1, R * 0.34, R * 0.2, 0.04], { radial: lod === 2 ? 8 : 5, color: coreFn, sway, tint: 1, uv: LEAF_UV.carpet });
    // Schattenkarte: breiter deckender Kern, dafür nur sieben Kränze zu vier Ästen
    const tiers = shadow ? 7 : lod === 2 ? 19 : lod === 1 ? 14 : 11;
    const r2 = mulberry32(seed * 313 + 11);
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const y = y0 + 0.15 + (H * 0.955 - y0) * (1 - Math.pow(1 - t, 1.3)) * 0.97;
      // Kegel mit leichtem Bauch, unregelmäßig
      const len = R * Math.pow(1 - t, 0.82) * (0.93 + 0.14 * r2()) + 0.42;
      const n = shadow ? 4 : Math.max(4, Math.round((lod === 2 ? 9 : lod === 1 ? 7 : 6) * (1 - 0.4 * t)));
      const ph = i * 2.1 + r2() * 0.7;
      const grow = lod === 0 ? 1.7 : lod === 1 ? 1.16 : 1;
      for (let k = 0; k < n; k++) {
        const l = len * (0.86 + 0.26 * r2());
        const rise = lerp(0.12, 0.3, t * t) + (r2() - 0.5) * 0.16;
        const droop = lerp(0.78, 0.95, t);
        bough(acc, y + (r2() - 0.5) * 0.24, ph + ((k + (r2() - 0.5) * 0.4) / n) * Math.PI * 2, l, Math.min(l * 1.02, 1.95) * grow, rise, droop, t, shadow ? 1 : lod === 2 ? 4 : 2, lod === 0 ? 1 : 2, 0.88 + 0.24 * r2());
      }
    }
    // Spitze: aufrechte Triebe
    for (let k = 0; k < (lod === 0 ? 2 : 3); k++) bough(acc, H * 0.93, (k * Math.PI * 2) / 3 + seed, 0.32, 0.36, 2.3, 0.5, 1, 1, 2, 1.05);
    return acc.build();
  };
  const shadowFar = () => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    // Stamm und drei gestufte Kegel in einem Zug
    const at = (t: number) => v3(0, y0 + (H - y0) * t, 0);
    tube(acc, [v3(0, -0.3, 0), at(0), at(0.03), at(0.34), at(0.35), at(0.64), at(0.65), at(1)], [0.3, 0.2, R * 1.02, R * 0.56, R * 0.8, R * 0.34, R * 0.52, 0.03], { radial: 7, color: () => dark.clone(), sway, uv: LEAF_UV.carpet });
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), shadow: build(0, true), shadowFar: shadowFar(), trunkRadius: 0.3, height: H };
}

export function birchTree(seed: number): TreeGeo {
  const rnd = mulberry32(seed * 53 + 29);
  const H = 8 + rnd() * 2.5;
  const sway = swayFn(H);
  const white = col('#e4dfd3');
  const darkMark = col('#38342f');
  const barkFn = (p: V3, _n: V3, _t: number, ang: number) => {
    const c = white.clone();
    const band = vnoise3(Math.cos(ang) * 1.5 + seed, p.y * 1.6, Math.sin(ang) * 1.5);
    if (band > 0.5) c.lerp(darkMark, 0.55);
    if (p.y < 1.0) c.lerp(col('#4a443a'), (1 - Math.max(p.y, 0)) * 0.8);
    // zur Krone hin rötlich braune Zweige
    c.lerp(col('#7a6354'), smoothstep(0.72, 0.98, p.y / H) * 0.6);
    return c.multiplyScalar(0.96 / LEAF_MEAN);
  };
  const pal = PALETTE.birch;
  const tones = pal.tones.map(col);
  const crown = v3(0, H * 0.67, 0);
  const CR = 1.95 + rnd() * 0.3, CH = 2.9 + rnd() * 0.4;
  const color = leafColorFn(crown, CR, CH, pal);
  const curve = [0, 0.3, 0.55, 0.75, 0.9, 1].map((t, i) => v3(Math.sin(t * 3 + seed) * 0.25 * t, t * H * 0.95 - (i === 0 ? 0.25 : 0), Math.cos(t * 2.5 + seed) * 0.2 * t));
  const clumps = shellClumps(rnd, crown, CR, CH, 22, 0.55, 0.98, 0.98, -0.82, tones, 1.15);
  // Birkenlaub hängt: äußere Ballen leicht abgesenkt
  for (const c of clumps) c.c.y -= Math.hypot(c.c.x - crown.x, c.c.z - crown.z) * 0.18;
  const core: Clump = { c: crown.clone().add(v3(curve[4].x, 0.15, curve[4].z)), r: CR * 0.42, squash: (CH / CR) * 0.95, tone: tones[0].clone().multiplyScalar(0.8) };
  const branches: { path: V3[]; radii: number[] }[] = [];
  const nb = 8;
  for (let i = 0; i < nb; i++) {
    const tgt = clumps[Math.floor(((i + 0.5) / nb) * clumps.length)].c;
    const t = clamp((tgt.y - H * 0.3) / (H * 0.7), 0.32, 0.9);
    const s = curve[0].clone().lerp(curve[5], t);
    s.y = t * H * 0.95 - 0.6;
    const e = tgt.clone().lerp(s, 0.12);
    branches.push({ path: [s, s.clone().lerp(e, 0.5).add(v3(0, 0.22, 0)), e], radii: [0.055, 0.036, 0.016] });
  }
  const build = (lod: TreeLod) => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    const uv = LEAF_UV.white;
    const radii = [0.23, 0.17, 0.13, 0.1, 0.07, 0.03];
    if (lod > 0) {
      const segs = lod === 2 ? 14 : 8;
      const fine: V3[] = [];
      const fr: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const k = Math.min(4, Math.floor(t * 5));
        const u = t * 5 - k;
        fine.push(curve[k].clone().lerp(curve[k + 1], u));
        fr.push(lerp(radii[k], radii[k + 1], u));
      }
      tube(acc, fine, fr, { radial: lod === 2 ? 9 : 6, color: barkFn, sway, uv });
      for (const b of lod === 2 ? branches : branches.slice(0, 5)) tube(acc, b.path, b.radii, { radial: lod === 2 ? 5 : 3, color: barkFn, sway, cap: true, uv });
    } else {
      tube(acc, [curve[0], curve[2], curve[5]], [0.22, 0.13, 0.04], { radial: 5, color: barkFn, sway, uv });
    }
    addCrown(acc, spec, lod, seed);
    return acc.build();
  };
  const spec: CrownSpec = { clumps, core, crown, uv: LEAF_UV.small, color, sway, cards: [5, 10, 17], size: [2.6, 2.05, 1.75], blend: 0.5, hang: 1 };
  const shadow = (card: number) => {
    const acc = new GeoAcc();
    acc.hasUv = true;
    tube(acc, [curve[0], curve[2], curve[5]], [0.22, 0.13, 0.04], { radial: 5, color: barkFn, sway, uv: LEAF_UV.white });
    addShadowCrown(acc, spec, seed, card);
    return acc.build();
  };
  return { fine: build(2), lod0: build(1), lod1: build(0), shadow: shadow(1.35), shadowFar: shadow(0), trunkRadius: 0.2, height: H };
}

/** Busch aus mehreren Laubballen; `detail` 0 = Fernstufe (weniger, größere Karten) */
export function bushGeometry(seed: number, detail = 1): THREE.BufferGeometry {
  const rnd = mulberry32(seed * 71 + 5);
  const acc = new GeoAcc();
  acc.hasUv = true;
  const center = v3(0, 0.36, 0);
  const pal = PALETTE.bush;
  const tones = pal.tones.map(col);
  const color = leafColorFn(center.clone().add(v3(0, 0.05, 0)), 0.92, 0.72, pal);
  const sway = (p: V3) => clamp(p.y / 1.2, 0, 1) * 0.6;
  const small = seed % 2 === 0;
  const clumps: Clump[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.7;
    const d = i === 0 ? 0 : 0.38 + rnd() * 0.16;
    const r = i === 0 ? 0.52 : 0.34 + rnd() * 0.12;
    clumps.push({ c: v3(Math.cos(a) * d, i === 0 ? 0.62 : 0.34 + rnd() * 0.18, Math.sin(a) * d), r, squash: 0.86, tone: tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.92 + rnd() * 0.16) });
  }
  const r2 = mulberry32(seed * 419 + 1);
  clumps.forEach((b, i) => {
    if (detail || i === 0 || i % 2) {
      blob(acc, b.c, b.r * (detail ? 0.7 : 0.8), { detail: detail && i === 0 ? 1 : 0, squash: b.squash, seed: seed * 5 + i, rough: 0.12, crownCenter: center, normalBlend: 0.6, color: (p, n) => color(p, n, b, 0.2).multiplyScalar(0.66), sway, tint: 1, uv: LEAF_UV.carpet });
    }
    leafCards(acc, b, r2, { uv: small ? LEAF_UV.small : LEAF_UV.broad, cards: detail ? 12 : 6, size: detail ? 1.6 : 2, seg: 1, crown: center, blend: 0.45, color, sway });
  });
  // unter dem Boden liegende Karten bringen nichts: anheben
  for (let i = 1; i < acc.p.length; i += 3) if (acc.p[i] < -0.12) acc.p[i] = -0.12;
  return acc.build();
}

// ───────────────────────── Laub für feste Objekte (Hecken, Obstbäume, Dorflinde) ─────────────────────────

export interface FoliageSpec {
  seed: number;
  /** Laubballen: x, y, z, Radius */
  clumps: readonly (readonly [number, number, number, number])[];
  palette?: 'oak' | 'birch' | 'bush';
  leaf?: 'broad' | 'small';
  /** Karten je Ballen und Kantenlänge (Anteil des Ballenradius) */
  cards?: number;
  size?: number;
  squash?: number;
  /** Holz mit Borke: Stamm, Äste, Wurzeln als verjüngte Röhren (Punkte und Radien) */
  limbs?: readonly { path: readonly (readonly [number, number, number])[]; radii: readonly number[]; radial?: number }[];
  bark?: { base: string; top: string; height: number };
}

/** Laubkörper aus Ballen, statisch (ohne Wind); Farben als Vertexfarben, UV im Laub-Atlas */
export function foliageGeometry(o: FoliageSpec): THREE.BufferGeometry {
  const pal = PALETTE[o.palette ?? 'bush'];
  const tones = pal.tones.map(col);
  const rnd = mulberry32(o.seed * 733 + 17);
  const squash = o.squash ?? 0.85;
  const lo = v3(Infinity, Infinity, Infinity), hi = v3(-Infinity, -Infinity, -Infinity);
  for (const [x, y, z, r] of o.clumps) {
    lo.min(v3(x - r, y - r * squash, z - r));
    hi.max(v3(x + r, y + r * squash, z + r));
  }
  const crown = lo.clone().add(hi).multiplyScalar(0.5);
  const color = leafColorFn(crown, Math.max(hi.x - lo.x, hi.z - lo.z) / 2, (hi.y - lo.y) / 2, pal);
  const acc = new GeoAcc();
  acc.hasUv = true;
  const still = () => 0;
  if (o.limbs) {
    const b = o.bark ?? { base: '#5a4836', top: '#76624c', height: 4 };
    const bark = barkColorFn(col(b.base), col(b.top), b.height, o.seed, col('#5c7a34'));
    for (const l of o.limbs) tube(acc, l.path.map((q) => v3(...q)), [...l.radii], { radial: l.radial ?? 8, color: bark, sway: still, cap: true, uv: LEAF_UV.rough });
  }
  o.clumps.forEach(([x, y, z, r], i) => {
    const b: Clump = { c: v3(x, y, z), r, squash, tone: tones[Math.floor(rnd() * tones.length)].clone().multiplyScalar(0.92 + rnd() * 0.16) };
    blob(acc, b.c, r * 0.66, { detail: 0, squash, seed: o.seed * 5 + i, rough: 0.12, crownCenter: crown, normalBlend: 0.6, color: (p, n) => color(p, n, b, 0.2).multiplyScalar(0.8), sway: still, tint: 1, uv: LEAF_UV.carpet });
    leafCards(acc, b, rnd, { uv: LEAF_UV[o.leaf ?? 'broad'], cards: o.cards ?? 10, size: o.size ?? 1.5, seg: 1, crown, blend: 0.4, color, sway: still });
  });
  return acc.build();
}

let foliageMat: THREE.MeshLambertMaterial | null = null;

/** Material zu `foliageGeometry` (gemeinsam für alle festen Laubkörper): Laub-Atlas, Alpha-Test, runde Normalen */
export function foliageMaterial(): THREE.MeshLambertMaterial {
  if (foliageMat) return foliageMat;
  const m = new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: LEAF_ALPHA, side: THREE.DoubleSide, vertexColors: true, name: 'nature.foliage' });
  // Normalen der Karten nicht umdrehen (runde Krone) und Gegenlicht durchscheinen lassen
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = leafFragment(sh.fragmentShader, true, 0.3);
  };
  m.customProgramCacheKey = () => 'nature-foliage';
  foliageMat = m;
  return m;
}
