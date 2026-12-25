import * as THREE from 'three';
import { G_METAL, SURF, bezier, bezier3, clamp, hash3, lerp, mix, rgb, scaleRGB, skin2, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_HEAD, lod, setRGB } from './head_shape';

/**
 * Frisuren: eine Grundkappe (Volumen, sauberer Haaransatz) und darauf Strähnenbüschel, die einem Strömungsfeld
 * über den Kopf folgen (Wirbel, Scheitel, zum Zopf gekämmt …). Lange Haare fallen als Vorhang mit Strähnenbändern.
 * Zöpfe sind echte Dreistrang-Flechten, Knoten gewickelte Stränge. Fern: nur Kappe/Vorhang (gleiche Silhouette).
 */

export interface HairlineDef {
  front: number;
  temple: number;
  side: number;
  back: number;
}

export function hairline(def: HairlineDef, th: number): number {
  const a = Math.abs(th);
  let p = def.front + (def.temple - def.front) * smoothstep(0, 0.75, a);
  p += (def.side - def.temple) * smoothstep(0.75, 1.55, a);
  p += (def.back - def.side) * smoothstep(1.75, PI, a);
  return p;
}

/** Polarwinkel, bis zu dem die Kopfbedeckung das Haar verdeckt */
export function coverLimit(cover: string): number {
  switch (cover) {
    case 'helm':
      return 1.5;
    case 'cap':
      return 1.38;
    case 'hat_feather':
      return 1.22;
    case 'kerchief':
      return 1.3;
    case 'hood':
      return 9;
    default:
      return 0;
  }
}

interface StyleParams {
  thick: number;
  hl: HairlineDef;
  bump: number;
  drape: number;
  fringe: number;
}

export function hairStyleParams(style: string, bs: BodySpec, k: number): StyleParams {
  const race = bs.race.id;
  let thick = 0.014 * k;
  let hl: HairlineDef = { front: 0.8, temple: 1.12, side: 1.5, back: 2.25 };
  let bump = 0.22;
  let drape = 0;
  let fringe = 0;
  switch (style) {
    case 'cropped':
      thick = 0.006 * k;
      hl = { front: 0.78, temple: 1.08, side: 1.45, back: 2.15 };
      bump = 0.1;
      break;
    case 'short':
      thick = 0.017 * k;
      fringe = 0.12;
      break;
    case 'long':
      thick = 0.02 * k;
      hl = { front: 0.74, temple: 1.18, side: 1.62, back: 2.3 };
      drape = (bs.female ? 0.32 : 0.24) * k * (race === 'high_elf' ? 1.2 : 1);
      fringe = bs.female ? 0.02 : 0.08;
      break;
    case 'ponytail':
    case 'bun':
    case 'braid':
      thick = 0.013 * k;
      hl = { front: 0.76, temple: 1.12, side: 1.55, back: 2.2 };
      bump = 0.14;
      break;
    case 'curly':
      thick = 0.024 * k;
      hl = { front: 0.74, temple: 1.12, side: 1.55, back: 2.25 };
      bump = 0.5;
      fringe = 0.08;
      break;
    case 'wild':
      thick = 0.026 * k;
      hl = { front: 0.76, temple: 1.1, side: 1.58, back: 2.3 };
      bump = 0.55;
      fringe = 0.1;
      break;
    case 'mohawk':
      thick = 0.004 * k;
      break;
    case 'topknot':
      thick = 0.005 * k;
      hl = { front: 0.72, temple: 1.0, side: 1.4, back: 2.0 };
      break;
  }
  if (bs.female && (style === 'short' || style === 'cropped')) hl.side += 0.1;
  return { thick, hl, bump, drape, fringe };
}

/** Größter Haarabstand über der Kopfhaut (für Kopfbedeckungen) */
export function hairVolume(style: string, bs: BodySpec, k: number): number {
  if (style === 'none' || style === 'bald') return 0;
  const p = hairStyleParams(style, bs, k);
  return p.thick * (1 + p.bump * 0.6) + 0.002 * k;
}

// ───────────────────────────── Strähnen-Werkzeuge ─────────────────────────────

const _d = new THREE.Vector3();
const _f = new THREE.Vector3();
const _n = new THREE.Vector3();
const AXY = new THREE.Vector3(0, 1, 0);

/** Einheitsrichtung → Winkel */
function angOf(d: THREE.Vector3): { th: number; ph: number } {
  return { th: Math.atan2(d.x, d.z), ph: Math.acos(clamp(d.y, -1, 1)) };
}

export function dirOf(th: number, ph: number, out = new THREE.Vector3()): THREE.Vector3 {
  return HeadShape.dir(th, ph, out);
}

/** Tangentiale Komponente von v an der Kugelstelle d (normiert) */
function tangent(d: THREE.Vector3, v: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.copy(v).addScaledVector(d, -v.dot(d));
  const l = out.length();
  if (l < 1e-6) out.set(1, 0, 0).addScaledVector(d, -d.x);
  return out.normalize();
}

type Flow = (d: THREE.Vector3, out: THREE.Vector3) => void;

/** Weg über die Einheitskugel entlang eines Strömungsfeldes */
function walk(d0: THREE.Vector3, flow: Flow, steps: number, stepLen: number, stop?: (d: THREE.Vector3) => boolean): THREE.Vector3[] {
  const out = [d0.clone().normalize()];
  const d = d0.clone().normalize();
  for (let q = 0; q < steps; q++) {
    flow(d, _f);
    tangent(d, _f, _f);
    d.addScaledVector(_f, stepLen).normalize();
    out.push(d.clone());
    if (stop && stop(d)) break;
  }
  return out;
}

/** Punktliste gleichmäßig neu abtasten (n+1 Punkte) */
function resample(pts: THREE.Vector3[], n: number): THREE.Vector3[] {
  if (pts.length < 2) return pts;
  const acc = [0];
  for (let q = 1; q < pts.length; q++) acc.push(acc[q - 1] + pts[q].distanceTo(pts[q - 1]));
  const L = acc[acc.length - 1] || 1;
  const out: THREE.Vector3[] = [];
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    while (m < pts.length - 2 && acc[m + 1] < s) m++;
    const t = (s - acc[m]) / (acc[m + 1] - acc[m] || 1);
    out.push(pts[m].clone().lerp(pts[m + 1], clamp(t, 0, 1)));
  }
  return out;
}

/** Fibonacci-Verteilung auf der Kugel; filter wählt den Bereich, daraus n gleichmäßig verteilte Wurzelpunkte */
function fibRoots(n: number, filter: (th: number, ph: number) => boolean, seed: number): THREE.Vector3[] {
  const all: THREE.Vector3[] = [];
  const ga = PI * (3 - Math.sqrt(5));
  const N = Math.max(64, n * 12);
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * ga + seed;
    const d = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    const { th, ph } = angOf(d);
    if (filter(th, ph)) all.push(d);
  }
  if (all.length <= n) return all;
  const out: THREE.Vector3[] = [];
  const stride = all.length / n;
  for (let q = 0; q < n; q++) out.push(all[Math.floor(q * stride + stride * 0.5)]);
  return out;
}

interface Clump {
  pts: THREE.Vector3[];
  /** Breite, Dicke je Ring */
  w: number[];
  h: number[];
  cols: RGB[];
  skins: SkinW[];
  up: THREE.Vector3;
  seg: number;
}

function drawClump(mb: MeshBuilder, c: Clump): void {
  if (c.pts.length < 2) return;
  mb.sweep(
    c.pts,
    c.pts.map((_, q) => [Math.max(1e-5, c.h[q]), Math.max(1e-5, c.w[q])] as [number, number]),
    c.seg,
    { cols: c.cols, skins: c.skins, up: c.up, capStart: true },
  );
}

/** Breitenverlauf einer Strähne (0 = Ansatz … 1 = Spitze): voll bis über die Mitte, dann rund auslaufend */
export function lockWidth(t: number): number {
  if (t < 0.15) return 0.75 + t * 1.6;
  if (t < 0.6) return 0.99 - 0.11 * ((t - 0.15) / 0.45);
  return 0.88 * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.6) / 0.4, 2)));
}

/** Farbverlauf einer Strähne: Ansatz dunkler, Mitte Glanz, Spitze etwas heller */
function strandColors(n: number, hair: RGB, dark: RGB, light: RGB, vary: number): RGB[] {
  const out: RGB[] = [];
  for (let q = 0; q <= n; q++) {
    const t = q / n;
    let c = mix(mix(dark, hair, 0.45), hair, smoothstep(0, 0.35, t));
    c = mix(c, light, 0.2 * Math.exp(-Math.pow((t - 0.5) / 0.25, 2)));
    out.push(scaleRGB(c, vary));
  }
  return out;
}

// ───────────────────────────── Frisur ─────────────────────────────

export function buildHair(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string, cover: string): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.hair;
  buildHairInner(mb, bs, hs, style, cover);
  mb.surface = prevSurf;
}

function buildHairInner(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, style: string, cover: string): void {
  const k = hs.k;
  const s = bs.s;
  const hair = bs.hair;
  const hairDark = scaleRGB(hair, 0.66);
  const hairLight = mix(hair, [1, 0.96, 0.88], 0.12);
  const limit = coverLimit(cover);
  const race = bs.race.id;
  const det = mb.detail;
  const fine = det === 2;
  const toChest = (t: number) => skin2(B.HEAD, B.CHEST, clamp(t, 0, 0.9));
  // Dreiecksbudget: bei großem Bart etwas weniger Strähnen auf dem Kopf
  const heavyBeard = ['full', 'long', 'braided', 'forked'].includes(bs.app.beardStyle) && race !== 'dragonborn';
  const nScale = heavyBeard ? 0.75 : 1;

  if (limit > 5) {
    // Kapuze: nur Strähnen vorne bei langem Haar
    if (style === 'long' || style === 'braid' || style === 'wild') {
      const nStr = fine ? 3 : 1;
      for (const side of [1, -1]) {
        for (let q = 0; q < nStr; q++) {
          const o = nStr > 1 ? (q / (nStr - 1) - 0.5) : 0;
          const a = hs.surf(side * (0.95 + o * 0.12), 1.55 + o * 0.05, 0.004 * k, new THREE.Vector3());
          const b = a.clone().add(v3(side * 0.012 * k, -0.1 * k, 0.025 * k));
          const c = b.clone().add(v3(side * (0.008 + o * 0.006) * k, -(0.08 - Math.abs(o) * 0.03) * k, 0.015 * k));
          const n = fine ? 7 : 5;
          const pts = bezier(a, b, c, n);
          const wk = nStr > 1 ? 0.8 : 1;
          mb.sweep(pts, pts.map((_, i) => { const t = i / n; return [0.006 * k * (1 - t * 0.7), 0.016 * k * wk * (1 - t * 0.85) + 0.0005 * k] as [number, number]; }), fine ? 5 : 4, {
            cols: strandColors(n, hair, hairDark, hairLight, 0.95 + 0.1 * q),
            skins: pts.map((_, i) => toChest((i / n) * 0.8)),
            up: v3(side, 0, 0),
          });
        }
      }
    }
    return;
  }

  const P = hairStyleParams(style, bs, k);
  const { thick, hl, drape, fringe } = P;
  // Kappe mit weniger Wellen in der feinen Stufe (Büschel liefern die Struktur)
  const bump = P.bump * (fine ? 0.3 : 1);
  const capRows = lod(mb, 3, 7, 9);
  const dr = drape > 0 ? lod(mb, 2, 5, 7) : 0;
  const cols = lod(mb, 10, 18, 30);
  const shoulderTop = bs.shoulderY + 0.035 * s;
  const edgeOf = (th: number) => {
    let e = hairline(hl, th);
    if (fringe > 0 && Math.abs(th) < 0.9) e += fringe * (1 - Math.abs(th) / 0.9) * (0.7 + 0.3 * Math.sin(th * 13));
    return e;
  };
  const strandOf = (th: number, t: number) => 1 + bump * (0.55 * Math.sin(th * 11 + t * 2.5) + 0.3 * Math.sin(th * 23 + 1.7) + (style === 'curly' ? 0.6 * Math.sin(t * 17 + th * 6) : 0)) * t;
  const drapeW = (th: number) => smoothstep(0.95, 1.5, Math.abs(th));
  const backW = (th: number) => smoothstep(1.85, 2.4, Math.abs(th));
  /** Abstand der Kappenoberfläche über der Haut (ohne Wellen) */
  const capOff = (th: number, ph: number) => {
    const edge = edgeOf(th);
    const t = clamp(ph / Math.max(0.2, edge), 0, 1);
    const dw = drape > 0 ? drapeW(th) : 0;
    const taper = 1 - smoothstep(0.84, 1, t) * (1 - dw);
    const brim = limit > 0 ? lerp(0.55, 1, smoothstep(limit, limit + 0.3, ph)) : 1;
    return 0.0018 * k + thick * taper * (1 + 0.25 * dw * t) * brim;
  };
  const capPoint = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const th = (j / cols) * PI * 2 - PI;
    const edge = edgeOf(th);
    const phMin = Math.max(0, Math.min(limit - 0.02, edge - 0.15));
    if (i < capRows) {
      const t = i / (capRows - 1);
      const ph = phMin + (edge - phMin) * t;
      const dw = drape > 0 ? drapeW(th) : 0;
      const taper = 1 - smoothstep(0.84, 1, t) * (1 - dw);
      const brim = limit > 0 ? lerp(0.55, 1, smoothstep(limit, limit + 0.3, ph)) : 1;
      const off = 0.0018 * k + thick * taper * strandOf(th, t) * (1 + 0.25 * dw * t) * brim - inset;
      return hs.surf(th, ph, off, out);
    }
    // Haarvorhang (langes Haar): vom Haaransatz senkrecht nach unten
    const u = (i - capRows + 1) / dr;
    return drapePoint(th, u, inset, out);
  };
  const drapePoint = (th: number, u: number, inset: number, out: THREE.Vector3) => {
    const edge = edgeOf(th);
    const dw = drapeW(th);
    const bw = backW(th);
    hs.surf(th, edge, 0.0018 * k + thick * dw * strandOf(th, 1) * (1 + 0.25 * dw) - inset * dw, out);
    const sideLen = Math.max(0, out.y - shoulderTop);
    const L = dw * lerp(sideLen, drape * (1 + 0.1 * Math.sin(th * 9)), bw);
    const dirX = Math.sin(th), dirZ = Math.cos(th);
    out.y -= L * u;
    const flare = (0.008 * k + 0.02 * k * bw) * Math.sin(u * PI * 0.5);
    out.x += dirX * flare;
    out.z += dirZ * flare - bw * 0.012 * k * u;
    // Strähnen-Spitzen
    out.y += Math.max(0, Math.sin(th * 15)) * 0.012 * k * u * u * dw;
    return out;
  };
  const hairColor = (i: number, j: number, out: RGB) => {
    const t = Math.min(1, i / (capRows - 1));
    const th = (j / cols) * PI * 2 - PI;
    const stripe = (fine ? 0.1 : 0.07) * Math.sin(th * (fine ? 41 : 26) + i * 0.7) + (fine ? 0.05 * Math.sin(th * 97 + i * 1.3) : 0);
    let c = mix(hairLight, hairDark, t * 0.35 + (i >= capRows ? 0.25 : 0) - stripe);
    if (i >= capRows) c = mix(c, hairLight, 0.12 * Math.sin(th * 9) + 0.06);
    setRGB(out, c);
  };
  if (style !== 'mohawk') {
    // fein: Kappe und Vorhang getrennt (der Vorhang bekommt eigene, dichtere Spalten mit Strähnenrillen)
    const sepCurtain = fine && dr > 0;
    const rows = sepCurtain ? capRows : capRows + dr;
    const skinFn = (i: number): SkinW => (i < capRows ? SKIN_HEAD : toChest(((i - capRows + 1) / dr) * 0.85));
    mb.grid(rows, cols, true, (i, j, out) => {
      capPoint(i, j, 0, out);
    }, { skin: (i) => skinFn(i), color: (i, j, _x, _y, _z, out) => hairColor(i, j, out) });
    if (sepCurtain) {
      // Vorhang über Seiten und Rücken: abwechselnd erhabene und vertiefte Spalten (Strähnen), Spitzen ungleich lang
      const cc = 46;
      const th0 = 0.86, th1 = PI * 2 - 0.86;
      const thOf = (j: number) => {
        const t = th0 + ((th1 - th0) * j) / (cc - 1);
        return t > PI ? t - PI * 2 : t;
      };
      const lenOf = (j: number) => 0.9 + 0.13 * hash3(j, 7, 3) + (j % 2 ? 0.04 : 0);
      const curtain = (i: number, j: number, inset: number, out: THREE.Vector3) => {
        const th = thOf(j);
        const u = (i / dr) * (i === 0 ? 1 : lenOf(j));
        drapePoint(th, u, inset, out);
        const rid = inset > 0 ? 0 : (j % 2 ? 1 : -1) * 0.0022 * k * drapeW(th) * (0.35 + 0.65 * u);
        out.x += Math.sin(th) * rid;
        out.z += Math.cos(th) * rid;
        // Welle
        const wv = 0.0025 * k * Math.sin(u * 6 + j * 0.9) * u;
        out.x += Math.cos(th) * wv;
        out.z -= Math.sin(th) * wv;
        return out;
      };
      mb.grid(dr + 1, cc, false, (i, j, out) => {
        curtain(i, j, 0, out);
      }, {
        skin: (i) => (i === 0 ? SKIN_HEAD : toChest((i / dr) * 0.85)),
        color: (i, j, _x, _y, _z, out) => {
          const u = i / dr;
          let c = mix(hair, hairDark, 0.18 + 0.12 * u);
          c = j % 2 ? mix(c, hairLight, 0.22 * (1 - Math.abs(u - 0.45))) : scaleRGB(c, 0.88);
          setRGB(out, scaleRGB(c, 0.94 + 0.12 * hash3(j, 2, 5)));
        },
      });
      mb.grid(dr + 1, 14, false, (i, j, out) => {
        curtain(i, (j * (cc - 1)) / 13, 0.006 * k, out);
      }, { skin: (i) => (i === 0 ? SKIN_HEAD : toChest((i / dr) * 0.85)), color: hairDark, orient: -1 });
    } else if (dr > 0) {
      // Innenseite des Vorhangs
      const ic = lod(mb, 8, 10, 16);
      mb.grid(dr + 1, ic, true, (i, j, out) => {
        capPoint(i + capRows - 1, (j * cols) / ic, 0.006 * k, out);
      }, { skin: (i) => (i === 0 ? SKIN_HEAD : toChest((i / dr) * 0.85)), color: hairDark, orient: -1 });
    }
  }

  // ── Strähnenbüschel auf der Kappe (mittel: wenige am Ansatz, fein: über die ganze Frisur)
  const clumps: Clump[] = [];
  const visible = (ph: number) => limit === 0 || ph > limit + 0.04;
  /** Büschel aus einem Kugelweg: liegt auf der Kappe, Spitze darf über den Ansatz hinausragen */
  const clumpFrom = (path: THREE.Vector3[], n: number, width: number, h: number, vary: number, lift = 0.0025 * k, sink = 0.55): Clump | null => {
    const rs = resample(path, n);
    const pts: THREE.Vector3[] = [];
    const ws: number[] = [];
    const hsz: number[] = [];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const { th, ph } = angOf(rs[q]);
      if (!visible(ph)) return null;
      const edge = edgeOf(th);
      const past = smoothstep(edge - 0.05, edge + 0.12, ph);
      const off = lerp(capOff(th, ph) - h * sink, 0.0012 * k + h * 0.3, past) + lift * Math.sin(t * PI) * (1 - past * 0.7);
      pts.push(hs.surf(th, ph, off, new THREE.Vector3()));
      // Breite der Strähne (Version 2.9): bis über die Mitte fast voll, dann rund auslaufend. Vorher lief sie ab dem
      // Ansatz geradlinig spitz zu – die Büschel lagen wie Zacken übereinander.
      ws.push(width * lockWidth(t) + 0.0006 * k);
      hsz.push(h * (1 - t * 0.6));
    }
    const a0 = angOf(rs[0]);
    return {
      pts,
      w: ws,
      h: hsz,
      cols: strandColors(n, hair, hairDark, hairLight, vary),
      skins: pts.map(() => SKIN_HEAD),
      up: hs.normal(a0.th, a0.ph, new THREE.Vector3()),
      seg: fine ? 5 : 3,
    };
  };
  const nRing = fine ? 5 : 3;
  const insideCap = (th: number, ph: number) => ph < edgeOf(th) - 0.08 && visible(ph);

  if (det > 0) {
    if (style === 'short' || style === 'wild' || style === 'cropped' || style === 'curly' || style === 'long') {
      // Wirbel am Hinterkopf, vorn Pony mit leichtem Seitenschwung
      const whorl = dirOf(PI + 0.25, 0.42);
      const sideSweep = (bs.seed > 0.5 ? 1 : -1) * (style === 'long' ? 0 : 0.35);
      const part = style === 'long';
      const flow: Flow = (d, out) => {
        if (part) {
          // Scheitel in der Mitte: zur Seite und nach unten
          const sx = d.x >= 0 ? 1 : -1;
          out.set(sx * 0.9, -0.35 - 0.9 * smoothstep(0.3, 0.9, Math.abs(d.x)), d.z * 0.15);
          if (d.z < -0.2) out.set(sx * 0.25, -1, -0.4);
          return;
        }
        out.copy(d).multiplyScalar(d.dot(whorl)).sub(whorl);
        if (d.z > 0.2) {
          out.normalize();
          out.x += sideSweep * smoothstep(0.2, 0.8, d.z);
          out.y -= 0.35 * smoothstep(0.3, 0.9, d.z);
        }
      };
      const w0 = (style === 'cropped' ? 0.011 : style === 'wild' ? 0.018 : style === 'long' ? 0.02 : 0.017) * k;
      // flachere Strähnen (Version 2.8): die Stufen zwischen den Lagen sind niedriger, das Haar wirkt weniger geschuppt
      const h0 = (style === 'cropped' ? 0.0018 : style === 'wild' ? 0.0046 : style === 'long' ? 0.0034 : 0.0037) * k;
      const stopAt = style === 'long' ? -0.02 : style === 'cropped' ? 0.02 : 0.08;
      const stop = (d: THREE.Vector3) => {
        const a = angOf(d);
        return a.ph > edgeOf(a.th) + stopAt;
      };
      // Wurzeln mit Ebene (innere Strähnen liegen oben auf, wie Schindeln)
      const roots: { d: THREE.Vector3; layer: number }[] = [];
      if (fine && style !== 'curly') {
        if (part) {
          // Mittelscheitel: Strähnen beidseits vom Scheitel zur Seite, hinten vom Wirbel nach unten
          for (const sx of [1, -1]) {
            const np = Math.round(8 * nScale);
            for (let q = 0; q < np; q++) roots.push({ d: dirOf(sx * 0.05, 0.12 + q * (0.75 / np)), layer: 2 });
          }
          const nbk = Math.round(6 * nScale);
          for (let q = 0; q < nbk; q++) roots.push({ d: dirOf(PI + (q - (nbk - 1) / 2) * 0.36, 0.32 + (q % 2) * 0.15), layer: 1 });
        } else {
          // Ringe um den Wirbel
          const e1 = tangent(whorl, AXY.clone().set(1, 0, 0), new THREE.Vector3());
          const e2 = new THREE.Vector3().crossVectors(whorl, e1).normalize();
          const ringsR = style === 'cropped' ? [0.3, 0.75] : [0.12, 0.5, 0.9];
          const ringsN = (style === 'cropped' ? [9, 15] : style === 'wild' ? [5, 10, 13] : [6, 12, 16]).map((x) => Math.round(x * nScale));
          ringsR.forEach((rho, ri) => {
            for (let q = 0; q < ringsN[ri]; q++) {
              const psi = ((q + 0.5 * ri) / ringsN[ri]) * PI * 2 + hash3(q, ri, 4) * 0.2;
              const d = whorl.clone().multiplyScalar(Math.cos(rho)).addScaledVector(e1, Math.cos(psi) * Math.sin(rho)).addScaledVector(e2, Math.sin(psi) * Math.sin(rho)).normalize();
              const a = angOf(d);
              if (a.ph < edgeOf(a.th) - 0.06 && visible(a.ph)) roots.push({ d, layer: ringsR.length - ri });
            }
          });
        }
      } else if (!fine && style !== 'curly') {
        // mittel: nur Büschel am Haaransatz vorn (Pony)
        for (const d of fibRoots(10, (th, ph) => ph < edgeOf(th) - 0.08 && ph > edgeOf(th) - 0.55 && Math.abs(th) < 1.3 && visible(ph), bs.seed * 7)) roots.push({ d, layer: 1 });
      }
      const lenR = style === 'cropped' ? 0.45 : style === 'wild' ? 0.7 : style === 'long' ? 1.1 : 0.85;
      roots.forEach((r0, q) => {
        const steps = 14;
        const path = walk(r0.d, flow, steps, (lenR * (0.85 + 0.3 * hash3(q, 3, 5))) / steps, stop);
        const lift = (style === 'wild' ? 0.005 : style === 'cropped' ? 0.0005 : 0.0018) * k + r0.layer * 0.0012 * k;
        const c = clumpFrom(path, nRing, w0 * (0.85 + 0.35 * hash3(q, 1, 2)), h0, 0.94 + 0.12 * hash3(q, 7, 1), lift);
        if (c) {
          if (part) c.seg = 4;
          clumps.push(c);
        }
      });
    }
    if (style === 'ponytail' || style === 'braid' || style === 'bun' || style === 'topknot') {
      // Zurückgekämmt: Strähnen laufen zum Bindepunkt
      const over = style === 'braid' && bs.female;
      const tie = style === 'topknot' ? dirOf(PI, 0.42) : style === 'bun' ? dirOf(PI, 1.0) : over ? dirOf(-1.75, 1.75) : dirOf(PI, style === 'braid' ? 1.7 : 1.6);
      const crown = dirOf(0, 0.01);
      const flow: Flow = (d, out) => {
        out.copy(tie).addScaledVector(d, -tie.dot(d)).normalize();
        // vorn erst nach oben über den Kopf, nicht quer über die Stirn
        const a = angOf(d);
        const nearEdge = smoothstep(edgeOf(a.th) - 0.35, edgeOf(a.th) - 0.05, a.ph) * smoothstep(-0.2, 0.5, d.z);
        out.addScaledVector(tangent(d, crown, _n), 1.4 * nearEdge);
      };
      const count = fine ? Math.round(22 * nScale) : 8;
      const pick = fibRoots(count, (th, ph) => {
        const e = edgeOf(th);
        return ph > e - 0.32 && ph < e - 0.02 && visible(ph) && dirOf(th, ph, _d).dot(tie) < 0.75;
      }, bs.seed * 5);
      pick.forEach((d0, q) => {
        const steps = 14;
        const path = walk(d0, flow, steps, 0.09, (d) => d.dot(tie) > 0.93);
        const c = clumpFrom(path, fine ? 5 : 3, 0.018 * k * (0.85 + 0.3 * hash3(q, 2, 9)), (fine ? 0.0042 : 0.0026) * k, 0.93 + 0.14 * hash3(q, 4, 4), 0.0012 * k, 0.6);
        if (c) {
          c.seg = fine ? 4 : 3;
          clumps.push(c);
        }
      });
    }
  }
  for (const c of clumps) drawClump(mb, c);

  // ── Pony/Fransen (mittel und fern wie bisher; fein übernehmen die Büschel)
  if (!fine && (style === 'short' || style === 'wild' || (style === 'long' && !bs.female)) && limit === 0) {
    const nF = det === 0 ? 3 : 5;
    for (let q = 0; q < nF; q++) {
      const th = (q - (nF - 1) / 2) * (det === 0 ? 0.36 : 0.22) + 0.06;
      const a = hs.surf(th, 0.62, thick * 0.9, new THREE.Vector3());
      const b = hs.surf(th + 0.12, 0.9, thick * 1.1 + 0.004 * k, new THREE.Vector3());
      const c = hs.surf(th + 0.2, 1.06 + Math.abs(q - 2) * 0.02, 0.003 * k, new THREE.Vector3());
      const n = det === 0 ? 2 : 4;
      const pts = bezier(a, b, c, n);
      mb.sweep(pts, pts.map((_, i) => { const t = i / n; return [0.007 * k * (1 - t * 0.6) + 0.001 * k, 0.016 * k * (1 - t * 0.75) + 0.001 * k] as [number, number]; }), det === 0 ? 3 : 5, {
        color: q % 2 ? hair : hairLight,
        skin: SKIN_HEAD,
        up: hs.normal(th, 0.9, new THREE.Vector3()),
      });
    }
  }
  if (fine && (style === 'short' || style === 'wild' || (style === 'long' && !bs.female)) && limit === 0) {
    // Pony: einzelne Strähnen, die auf die Stirn fallen
    for (let q = 0; q < 5; q++) {
      const th0 = (q - 2) * 0.2 + 0.04 * (bs.seed - 0.5);
      const sw = (bs.seed > 0.5 ? 1 : -1) * 0.1;
      const a = hs.surf(th0, 0.58, thick * 0.85, new THREE.Vector3());
      const b = hs.surf(th0 + sw, 0.88, thick * 1.05 + 0.003 * k, new THREE.Vector3());
      const c = hs.surf(th0 + sw * 1.7, 1.04 + Math.abs(q - 2) * 0.03 + 0.03 * hash3(q, 1, 1), 0.0028 * k, new THREE.Vector3());
      const pts = bezier(a, b, c, 5);
      mb.sweep(pts, pts.map((_, i) => { const t = i / 5; return [0.0045 * k * (1 - t * 0.6) + 0.0006 * k, 0.016 * k * Math.pow(1 - t, 0.7) + 0.0006 * k] as [number, number]; }), 4, {
        cols: strandColors(5, hair, hairDark, hairLight, 0.95 + 0.1 * (q % 2)),
        skin: SKIN_HEAD,
        up: hs.normal(th0, 0.85, new THREE.Vector3()),
        capStart: true,
      });
    }
  }

  // ── Lose Strähnen über dem Vorhang (langes Haar, fein): rund, verjüngt, ungleich lang
  if (dr > 0 && fine) {
    const nb = heavyBeard ? 4 : 6;
    for (let q = 0; q < nb; q++) {
      const th = PI + ((q + 0.5) / nb) * 2 * PI * 0.7 - PI * 0.7 + (hash3(q, 9, 1) - 0.5) * 0.1;
      const thw = Math.atan2(Math.sin(th), Math.cos(th));
      if (drapeW(thw) < 0.4) continue;
      const n = 6;
      const extra = 0.8 + 0.25 * hash3(q, 2, 2);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const u = (i / n) * extra;
        drapePoint(thw, u, -0.004 * k, _n);
        const wv = 0.004 * k * Math.sin(u * 6 + q * 1.7);
        _n.x += Math.cos(thw) * wv;
        _n.z -= Math.sin(thw) * wv;
        pts.push(_n.clone());
      }
      const width = (0.009 + 0.004 * hash3(q, 5, 5)) * k;
      mb.sweep(pts, pts.map((_, i) => { const t = i / n; const w = width * (t < 0.55 ? 1 : Math.max(0.1, 1 - (t - 0.55) / 0.45)); return [w * 0.55, w] as [number, number]; }), 5, {
        cols: strandColors(n, hair, scaleRGB(hair, 0.85), hairLight, 0.92 + 0.14 * hash3(q, 3, 3)),
        skins: pts.map((_, i) => (i === 0 ? SKIN_HEAD : toChest((i / n) * 0.85))),
        up: v3(Math.sin(thw), 0, Math.cos(thw)),
        capEnd: true,
      });
    }
  }

  if (style === 'long' && bs.female && limit < 1.3) {
    // Strähnen vorn über die Schultern
    const nS = fine ? 2 : 1;
    for (const side of [1, -1]) {
      for (let m = 0; m < nS; m++) {
        const o = nS > 1 ? m / (nS - 1) - 0.5 : 0;
        const a = hs.surf(side * (1.15 + o * 0.16), 1.35 + o * 0.08, thick * 0.9, new THREE.Vector3());
        const b = a.clone().add(v3(side * 0.012 * k, -0.09 * k, 0.012 * k));
        const c = a.clone().add(v3(side * (0.03 + o * 0.01) * k, -(0.2 - Math.abs(o) * 0.04) * k, (0.045 - o * 0.01) * k));
        const n = lod(mb, 2, 6, 6);
        const pts = bezier(a, b, c, n);
        const wk = nS > 1 ? 0.65 : 1;
        mb.sweep(pts, pts.map((_, q) => { const t = q / n; const w = 0.022 * k * wk * (t < 0.5 ? 1 : Math.max(0.12, 1 - (t - 0.5) / 0.5)); return [fine ? w * 0.5 : 0.008 * k * (1 - t / 1.5), w] as [number, number]; }), lod(mb, 3, 5, 5), {
          cols: strandColors(n, hair, hairDark, hairLight, 0.92 + 0.08 * m),
          skins: pts.map((_, q) => toChest((q / n) * 0.8)),
          up: v3(side, 0, 0.3),
          capEnd: true,
        });
      }
    }
  }

  if (style === 'curly' && limit === 0) {
    // Locken: Ringellocken, die flach auf der Kappe liegen (fein) bzw. Kugeln (mittel/fern). Bis 2.6 standen sie als
    // offene Haken von der Kappe ab.
    if (fine) {
      const roots = fibRoots(heavyBeard ? 28 : 34, (th, ph) => ph < edgeOf(th) + 0.04 && visible(ph), bs.seed * 3);
      roots.forEach((d0, q) => {
        const { th, ph } = angOf(d0);
        const base = capOff(th, ph) * 0.92;
        const nn = hs.normal(th, ph, new THREE.Vector3());
        const tA = tangent(d0, AXY, new THREE.Vector3()).negate();
        const tB = new THREE.Vector3().crossVectors(nn, tA).normalize();
        const rr = (0.0125 + 0.0045 * hash3(q, 2, 3)) * k;
        const a0 = hash3(q, 5, 7) * PI * 2;
        const center = hs.surf(th, ph, base + rr * 0.18, new THREE.Vector3());
        const pts: THREE.Vector3[] = [];
        const n = 8;
        for (let i = 0; i <= n; i++) {
          const a = a0 + (i / n) * PI * 1.85;
          // Ring in der Tangentialebene, leicht ansteigend (Spirale)
          pts.push(center.clone().addScaledVector(tA, Math.cos(a) * rr).addScaledVector(tB, Math.sin(a) * rr).addScaledVector(nn, (i / n - 0.5) * rr * 0.55));
        }
        const tube = (0.0066 + 0.0016 * hash3(q, 8, 8)) * k;
        const vary = 0.85 + 0.25 * hash3(q, 1, 9);
        mb.sweep(pts, pts.map((_, i) => { const t = i / n; const r = tube * (0.75 + 0.35 * Math.sin(t * PI)); return [r, r * 1.15] as [number, number]; }), 4, {
          cols: pts.map((_, i) => scaleRGB(mix(mix(hairDark, hair, 0.5), hairLight, 0.15 + 0.6 * Math.sin((i / n) * PI)), vary)),
          skin: SKIN_HEAD,
          up: nn,
          capStart: true,
          capEnd: true,
        });
      });
    } else {
      let q = 0;
      const count = det === 0 ? 8 : 16;
      for (let m = 0; m < count; m++) {
        const th = (m / count) * PI * 2 + 0.1;
        if (Math.abs(th - PI) < 0.3) continue;
        const ph = edgeOf(Math.atan2(Math.sin(th), Math.cos(th))) - 0.06;
        const Pp = hs.surf(th, ph, thick * 0.75, new THREE.Vector3());
        const rr = (0.0095 + 0.003 * hash3(q, 2, 3)) * k * (det === 0 ? 1.2 : 1);
        mb.ellipsoid(Pp, rr, rr * 0.8, rr, det === 0 ? 2 : 3, det === 0 ? 4 : 6, { color: mix(hair, hairDark, 0.15 + hash3(q, 1, 2) * 0.25), skin: SKIN_HEAD });
        q++;
      }
    }
  }
  if (style === 'wild' && limit === 0) {
    const nW = lod(mb, 6, 12, 16);
    for (let q = 0; q < nW; q++) {
      const th = (q / nW) * PI * 2 + 0.3 + (fine ? (hash3(q, 4, 4) - 0.5) * 0.3 : 0);
      const ph = 0.45 + (q % 3) * 0.4 + (fine ? (hash3(q, 6, 1) - 0.5) * 0.2 : 0);
      const base = hs.surf(th, ph, thick * 0.6, new THREE.Vector3());
      const n2 = hs.normal(th, ph, new THREE.Vector3());
      n2.y += 0.25;
      n2.normalize();
      const len = (0.035 + 0.02 * hash3(q, 2, 7)) * k;
      const tip = base.clone().addScaledVector(n2, len).add(v3(0, -0.008 * k, -0.01 * k));
      const mid = base.clone().lerp(tip, 0.5).addScaledVector(n2, 0.003 * k);
      if (fine) {
        const pts = bezier(base, mid.clone().add(v3((hash3(q, 1, 1) - 0.5) * 0.008 * k, 0.004 * k, 0)), tip, 5);
        mb.sweep(pts, pts.map((_, i) => { const t = i / 5; return [0.011 * k * Math.pow(1 - t, 0.8) + 0.0008 * k, 0.015 * k * Math.pow(1 - t, 0.7) + 0.0008 * k] as [number, number]; }), 3, {
          cols: strandColors(5, hair, hairDark, hairLight, 0.9 + 0.2 * hash3(q, 9, 9)),
          skin: SKIN_HEAD,
          up: n2,
        });
      } else {
        mb.sweep([base, mid, tip], [[0.016 * k, 0.011 * k], [0.01 * k, 0.007 * k], [0.001 * k, 0.001 * k]], det === 0 ? 3 : 5, {
          color: q % 2 ? hair : hairLight,
          skin: SKIN_HEAD,
        });
      }
    }
  }
  if (style === 'mohawk' && limit < 0.5) {
    const N = lod(mb, 4, 7, 13);
    for (let q = 0; q < N; q++) {
      const t = q / (N - 1);
      const phm = 0.95 - t * 2.75; // von vorn über den Scheitel nach hinten
      const Pp = phm >= 0 ? hs.surf(0, phm, 0.002 * k, new THREE.Vector3()) : hs.surf(PI, -phm, 0.002 * k, new THREE.Vector3());
      const nn = new THREE.Vector3().subVectors(Pp, hs.c).normalize();
      const h = (0.04 + 0.035 * Math.sin(t * PI)) * k * (fine ? 0.95 + 0.12 * hash3(q, 2, 2) : 1);
      const tip = Pp.clone().addScaledVector(nn, h).add(v3(0, 0, -0.015 * k));
      if (fine) {
        // jede Finne aus drei Büscheln mit leicht versetzten Spitzen
        for (let m = -1; m <= 1; m++) {
          const tp = tip.clone().add(v3(m * 0.004 * k, -Math.abs(m) * 0.006 * k, m * 0.004 * k - Math.abs(m) * 0.004 * k));
          const pts = bezier(Pp.clone().addScaledVector(nn, -0.004 * k).add(v3(m * 0.002 * k, 0, 0)), Pp.clone().addScaledVector(nn, h * 0.5).add(v3(m * 0.003 * k, 0, 0)), tp, 4);
          mb.sweep(pts, pts.map((_, i) => { const tt = i / 4; return [0.0035 * k * (1 - tt * 0.8) + 0.0005 * k, 0.012 * k * Math.pow(1 - tt, 0.8) + 0.0006 * k] as [number, number]; }), 3, {
            cols: strandColors(4, hair, hairDark, hairLight, 0.92 + 0.08 * m),
            skin: SKIN_HEAD,
            up: v3(1, 0, 0),
          });
        }
      } else {
        mb.sweep([Pp.clone().addScaledVector(nn, -0.004 * k), Pp.clone().addScaledVector(nn, h * 0.5), tip], [[0.006 * k, 0.03 * k], [0.005 * k, 0.026 * k], [0.001 * k, 0.004 * k]], det === 0 ? 3 : 5, {
          color: q % 2 ? hair : hairLight,
          skin: SKIN_HEAD,
          up: v3(1, 0, 0),
        });
      }
    }
  }
  if (style === 'topknot' && limit < 0.4) {
    const Pp = hs.surf(PI, 0.42, 0.014 * k, new THREE.Vector3());
    if (fine) {
      wrappedKnot(mb, Pp, 0.027 * k, 0.024 * k, hair, hairDark, hairLight, SKIN_HEAD, k);
    } else {
      mb.ellipsoid(Pp, 0.028 * k, 0.025 * k, 0.028 * k, det === 0 ? 3 : 4, det === 0 ? 5 : 8, { color: hair, skin: SKIN_HEAD, jitter: 0.06 });
    }
    mb.ellipsoid(Pp.clone().add(v3(0, -0.012 * k, -0.006 * k)), 0.017 * k, 0.008 * k, 0.017 * k, 2, lod(mb, 5, 8, 10), { color: rgb('#4a2e1c'), skin: SKIN_HEAD });
    const a = Pp.clone().add(v3(0, 0.01 * k, -0.02 * k));
    const n = lod(mb, 3, 5, 7);
    const pts = bezier(a, a.clone().add(v3(0, 0.02 * k, -0.06 * k)), a.clone().add(v3(0, -0.07 * k, -0.08 * k)), n);
    tailBundle(mb, pts, (t) => 0.016 * k * (1 - t * 0.6) + 0.001 * k, fine ? 5 : 1, hair, hairDark, hairLight, () => SKIN_HEAD, k, det);
  }
  if (style === 'bun' && (limit === 0 || cover === 'kerchief')) {
    const Pp = hs.surf(PI, 1.0, 0.028 * k, new THREE.Vector3());
    if (fine) {
      wrappedKnot(mb, Pp, 0.038 * k, 0.033 * k, hair, hairDark, hairLight, SKIN_HEAD, k);
    } else {
      mb.ellipsoid(Pp, 0.038 * k, 0.033 * k, 0.032 * k, det === 0 ? 3 : 5, det === 0 ? 5 : 9, { color: hair, skin: SKIN_HEAD, jitter: 0.06 });
    }
    const band = hs.surf(PI, 1.18, 0.018 * k, new THREE.Vector3());
    mb.ellipsoid(band, 0.025 * k, 0.011 * k, 0.02 * k, 2, lod(mb, 5, 8, 10), { color: scaleRGB(hair, 0.55), skin: SKIN_HEAD });
  }
  if (style === 'ponytail') {
    const tieP = hs.surf(PI, 1.6, 0.012 * k, new THREE.Vector3());
    mb.ellipsoid(tieP, 0.018 * k, 0.014 * k, 0.012 * k, lod(mb, 2, 3, 4), lod(mb, 5, 8, 10), { color: rgb('#5a3a22'), skin: SKIN_HEAD });
    const a = tieP.clone().add(v3(0, 0.005 * k, -0.012 * k));
    const len = 0.24 * k * (bs.female ? 1.2 : 1);
    const n = lod(mb, 4, 7, 9);
    const pts = bezier3(a, a.clone().add(v3(0, 0.02 * k, -0.06 * k)), a.clone().add(v3(0, -len * 0.5, -0.07 * k)), a.clone().add(v3(0, -len, -0.035 * k)), n);
    const rad = (t: number) => (0.02 + 0.012 * Math.sin(Math.min(1, t * 1.6) * PI * 0.8)) * k * (1 - Math.pow(t, 2.5) * 0.92);
    tailBundle(mb, pts, rad, fine ? 7 : 1, hair, hairDark, hairLight, (t) => toChest(t * 0.85), k, det);
  }
  if (style === 'braid') {
    const over = bs.female;
    const a = over ? hs.surf(-1.75, 1.75, 0.01 * k, new THREE.Vector3()) : hs.surf(PI, 1.7, 0.01 * k, new THREE.Vector3());
    const len = 0.3 * k * (bs.female ? 1.15 : 1);
    const n = lod(mb, 4, 14, 20);
    const pts = over
      ? bezier3(a, a.clone().add(v3(-0.03 * k, -0.06 * k, 0.0)), a.clone().add(v3(-0.03 * k, -len * 0.55, 0.08 * k)), a.clone().add(v3(-0.01 * k, -len, 0.1 * k)), n)
      : bezier3(a, a.clone().add(v3(0, -0.05 * k, -0.04 * k)), a.clone().add(v3(0, -len * 0.5, -0.06 * k)), a.clone().add(v3(0, -len, -0.04 * k)), n);
    const skinAt = (t: number) => toChest(t * 0.85);
    const radius = (t: number) => 0.017 * k * (1 - t * 0.35);
    if (fine) {
      plait(mb, pts, radius, hair, hairDark, hairLight, skinAt, v3(1, 0, 0), k, 4.5, 4);
    } else {
      mb.sweep(pts, pts.map((_, q) => {
        const t = q / n;
        const r = radius(t) * (0.82 + 0.25 * Math.abs(Math.sin(q * 1.4 * (14 / n))));
        return [r, r * 0.85] as [number, number];
      }), det === 0 ? 4 : 6, { skins: pts.map((_, q) => skinAt(q / n)), color: hair, jitter: 0.08 });
    }
    const end = pts[pts.length - 1];
    const dirEnd = end.clone().sub(pts[pts.length - 2]).normalize();
    mb.ellipsoid(end, 0.012 * k, 0.008 * k, 0.012 * k, lod(mb, 1, 3, 4), lod(mb, 4, 7, 9), { color: rgb('#5a3a22'), skin: toChest(0.85) });
    // Quaste
    const tuft = [end, end.clone().addScaledVector(dirEnd, 0.016 * k), end.clone().addScaledVector(dirEnd, 0.034 * k)];
    tailBundle(mb, tuft, (t) => 0.011 * k * (1 - t * 0.5) + 0.001 * k, fine ? 5 : 1, hair, hairDark, hairLight, () => toChest(0.85), k, det);
    if (bs.race.id === 'dwarf' && bs.optS('beardRings', 'iron') !== 'none' && bs.app.beardStyle === 'none') {
      const ringCol = rgb(bs.optS('beardRings', 'iron') === 'gold' ? '#d8b04a' : '#8a8e96');
      const pr = pts[Math.round(n * 0.7)];
      const dir = pts[Math.round(n * 0.7) + 1].clone().sub(pr).normalize();
      metalRing(mb, pr, dir, 0.019 * k, 0.012 * k, ringCol, toChest(0.6), det);
    }
  }
}

// ───────────────────────────── Zöpfe, Knoten, Ringe ─────────────────────────────

/**
 * Dreistrang-Flechte entlang einer Achse: jeder Strang läuft in einer liegenden Acht um die Achse
 * (seitlich sin(ωt), in der Tiefe sin(2ωt)/2) – die typische Zopfstruktur.
 */
export function plait(
  mb: MeshBuilder,
  axis: THREE.Vector3[],
  radius: (t: number) => number,
  hair: RGB,
  dark: RGB,
  light: RGB,
  skinAt: (t: number) => SkinW,
  upHint: THREE.Vector3,
  k: number,
  turns: number,
  seg = 5,
): void {
  const n = axis.length - 1;
  // Rahmen entlang der Achse
  const T: THREE.Vector3[] = [];
  const S: THREE.Vector3[] = [];
  const D: THREE.Vector3[] = [];
  let side = upHint.clone();
  for (let q = 0; q <= n; q++) {
    const t = (q === n ? axis[q].clone().sub(axis[q - 1]) : axis[q + 1].clone().sub(axis[q])).normalize();
    side = side.addScaledVector(t, -side.dot(t)).normalize();
    T.push(t);
    S.push(side.clone());
    D.push(new THREE.Vector3().crossVectors(t, side).normalize());
  }
  for (let m = 0; m < 3; m++) {
    const ph0 = (m * 2 * PI) / 3;
    const pts: THREE.Vector3[] = [];
    const radii: [number, number][] = [];
    const cols: RGB[] = [];
    const skins: SkinW[] = [];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const a = t * turns * PI * 2 + ph0;
      const R = radius(t);
      pts.push(axis[q].clone().addScaledVector(S[q], Math.sin(a) * R * 0.62).addScaledVector(D[q], Math.sin(2 * a) * R * 0.3));
      // Strang oben (vorn) heller, hinten dunkler
      const front = 0.5 + 0.5 * Math.sin(2 * a);
      const rr = R * 0.52;
      radii.push([rr, rr * 1.15]);
      cols.push(mix(mix(dark, hair, 0.5 + 0.5 * front), light, 0.25 * front));
      skins.push(skinAt(t));
    }
    mb.sweep(pts, radii, seg, { cols, skins, up: D[0], capStart: true, capEnd: true });
  }
}

/** Strähnenbündel (Pferdeschwanz, Quaste): mehrere verdrehte Stränge um eine Achse */
export function tailBundle(
  mb: MeshBuilder,
  axis: THREE.Vector3[],
  radius: (t: number) => number,
  strands: number,
  hair: RGB,
  dark: RGB,
  light: RGB,
  skinAt: (t: number) => SkinW,
  k: number,
  det: number,
): void {
  const n = axis.length - 1;
  if (strands <= 1) {
    mb.sweep(axis, axis.map((_, q) => { const r = radius(q / n); return [r, r * 0.75] as [number, number]; }), det === 0 ? 4 : det === 2 ? 6 : 5, {
      skins: axis.map((_, q) => skinAt(q / n)),
      color: hair,
      jitter: 0.06,
      capEnd: true,
    });
    return;
  }
  const up = new THREE.Vector3(1, 0, 0);
  let side = up.clone();
  const S: THREE.Vector3[] = [];
  const D: THREE.Vector3[] = [];
  for (let q = 0; q <= n; q++) {
    const t = (q === n ? axis[q].clone().sub(axis[q - 1]) : axis[q + 1].clone().sub(axis[q])).normalize();
    side = side.addScaledVector(t, -side.dot(t)).normalize();
    S.push(side.clone());
    D.push(new THREE.Vector3().crossVectors(t, side).normalize());
  }
  // Kernstrang füllt das Innere
  mb.sweep(axis, axis.map((_, q) => { const r = radius(q / n) * 0.62; return [r, r * 0.8] as [number, number]; }), 5, {
    skins: axis.map((_, q) => skinAt(q / n)),
    color: dark,
    capEnd: true,
  });
  for (let m = 0; m < strands; m++) {
    const a0 = (m / strands) * PI * 2;
    const len = 0.88 + 0.2 * hash3(m, 3, 1);
    const pts: THREE.Vector3[] = [];
    const radii: [number, number][] = [];
    const skins: SkinW[] = [];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const tt = Math.min(1, t * len);
      const idx = Math.min(n, Math.round(tt * n));
      const R = radius(tt);
      const a = a0 + tt * 1.6;
      pts.push(axis[idx].clone().addScaledVector(S[idx], Math.cos(a) * R * 0.55).addScaledVector(D[idx], Math.sin(a) * R * 0.5));
      const w = R * 0.62 * (tt > 0.85 ? Math.max(0.15, 1 - (tt - 0.85) / 0.15) : 1);
      radii.push([w * 0.7, w]);
      skins.push(skinAt(tt));
    }
    mb.sweep(pts, radii, 4, {
      cols: strandColors(n, hair, dark, light, 0.9 + 0.2 * hash3(m, 7, 2)),
      skins,
      up: S[0],
      capEnd: true,
    });
  }
}

/** Gewickelter Haarknoten (Dutt/Knoten): Spirale aus einem dicken Strang über einer Kuppel */
export function wrappedKnot(mb: MeshBuilder, c: THREE.Vector3, rx: number, ry: number, hair: RGB, dark: RGB, light: RGB, skin: SkinW, k: number): void {
  mb.ellipsoid(c, rx * 0.8, ry * 0.8, rx * 0.78, 4, 9, { color: dark, skin });
  const pts: THREE.Vector3[] = [];
  const N = 22;
  const out = c.clone().sub(new THREE.Vector3(0, c.y, 0)).setY(0);
  const back = out.lengthSq() > 1e-8 ? out.normalize() : new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(back, -0.4).normalize();
  const ax1 = new THREE.Vector3().crossVectors(up, back).normalize();
  const ax2 = new THREE.Vector3().crossVectors(ax1, up).normalize();
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    const a = t * PI * 2 * 1.75;
    const rr = lerp(1, 0.35, t);
    pts.push(c.clone().addScaledVector(ax1, Math.cos(a) * rx * 0.72 * rr).addScaledVector(ax2, Math.sin(a) * rx * 0.72 * rr).addScaledVector(up, lerp(-0.25, 0.55, t) * ry));
  }
  const tube = rx * 0.42;
  mb.sweep(pts, pts.map((_, q) => { const t = q / N; const r = tube * (1 - t * 0.45); return [r, r * 1.1] as [number, number]; }), 6, {
    cols: pts.map((_, q) => mix(hair, light, 0.3 * Math.sin((q / N) * PI * 7) * 0.5 + 0.1)),
    skin,
    capStart: true,
    capEnd: true,
  });
}

/** Metallring um einen Strang (Bartringe, Zopfringe) */
export function metalRing(mb: MeshBuilder, p: THREE.Vector3, dir: THREE.Vector3, r: number, h: number, col: RGB, skin: SkinW, det: number): void {
  const prev = mb.surface;
  mb.surface = SURF.metal;
  const a = p.clone().addScaledVector(dir, -h * 0.5);
  const b = p.clone().addScaledVector(dir, h * 0.5);
  const seg = det === 0 ? 5 : det === 2 ? 8 : 6;
  if (det === 2) {
    // Ring mit Wulsträndern
    const pts = [a, a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75), b];
    const rr = [r * 0.9, r * 1.04, r * 1.04, r * 0.9];
    mb.sweep(pts, rr.map((x) => [x, x] as [number, number]), seg, { group: G_METAL, color: col, skin, capStart: true, capEnd: true });
  } else {
    mb.sweep([a, b], [[r, r], [r, r]], seg, { group: G_METAL, color: col, skin, capStart: true, capEnd: true });
  }
  mb.surface = prev;
}
