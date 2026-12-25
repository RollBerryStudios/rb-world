import * as THREE from 'three';
import { G_MATTE, SURF, clamp, hash3, lerp, mix, scaleRGB, skin1, skin2, smoothstep, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { sectionAt, torsoStations, type Section } from './body_section';
import type { HeadShape } from './head_shape';

/**
 * Werkzeuge für Haar und Bart: geschwungene Locken mit gewölbtem Querschnitt und spitz auslaufenden Enden, die auf
 * einem Strömungsfeld über den Kopf wachsen und danach frei fallen (Schwerkraft, Anstoßen an Kopf, Hals, Schultern).
 *
 * UV der Locken in Metern (u quer, v entlang der Wuchsrichtung): Der Oberflächen-Shader legt daran die feinen
 * Strähnen und den Glanzring aus, statt sie wie bei anderen Oberflächen senkrecht durch den Raum zu projizieren.
 */

/** Weg einer Strähne: Punkte und Außenrichtung je Punkt; free = 0 liegt am Kopf an … 1 hängt frei */
export interface Strand {
  pts: THREE.Vector3[];
  ups: THREE.Vector3[];
  free: number[];
}

export interface LockOpts {
  /** halbe Breite und Wölbung in Metern (t: 0 Ansatz … 1 Spitze) */
  w: (t: number) => number;
  h: (t: number) => number;
  color: (t: number, edge: number, out: RGB) => void;
  skin: SkinW | ((p: THREE.Vector3, t: number) => SkinW);
  /** Felder quer (2 = Mittelgrat, 4 = weich gerundet) */
  cells: number;
  /** Krümmungsradius, dem die Ränder folgen (Kopfrundung); 0 = eben */
  wrap?: number;
  /** Rückseite: keine (liegt auf), flach dunkel oder gewölbt wie vorn */
  back?: 'none' | 'flat' | 'lens';
  /** Rundung der Normalen quer (0 flach … 1,2 rund) */
  round?: number;
  /** Zufallswert der Strähne (Versatz des Strähnenmusters) */
  key?: number;
}

const T = new THREE.Vector3();
const S = new THREE.Vector3();
const U = new THREE.Vector3();
const P = new THREE.Vector3();
const N = new THREE.Vector3();

/** Breitenverlauf einer Strähne: schmal aus dem Ansatz, voll bis über die Mitte, dann in einem Zug spitz zulaufend */
export function lockTaper(t: number): number {
  const root = 0.35 + 0.65 * smoothstep(0, 0.26, t);
  if (t <= 0.42) return root;
  const x = clamp((t - 0.42) / 0.58, 0, 1);
  return root * Math.pow(1 - x * x, 0.85);
}

/** Eine Strähne in den Baukasten zeichnen */
export function drawLock(mb: MeshBuilder, s: Strand, o: LockOpts): void {
  const n = s.pts.length - 1;
  if (n < 1) return;
  const C = o.cells + 1;
  const round = o.round ?? 0.95;
  const back = o.back ?? 'none';
  const key = o.key ?? 0;
  const u0 = key * 7.31;
  const base = mb.vcount;
  const col: RGB = [1, 1, 1];
  const backC = back === 'lens' ? C : 2;
  const stride = back === 'none' ? C : C + backC;
  let v = key * 3.17;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (i === 0) T.subVectors(s.pts[1], s.pts[0]);
    else if (i === n) T.subVectors(s.pts[n], s.pts[n - 1]);
    else T.subVectors(s.pts[i + 1], s.pts[i - 1]);
    if (T.lengthSq() < 1e-14) T.set(0, -1, 0);
    T.normalize();
    U.copy(s.ups[i]).addScaledVector(T, -s.ups[i].dot(T));
    if (U.lengthSq() < 1e-8) U.set(T.y, -T.x, 0.01).addScaledVector(T, -0.01 * T.z);
    U.normalize();
    S.crossVectors(T, U);
    if (i > 0) v += s.pts[i].distanceTo(s.pts[i - 1]);
    const w = Math.max(2e-5, o.w(t));
    const h = Math.max(1e-5, o.h(t));
    const c = s.pts[i];
    const sk = typeof o.skin === 'function' ? o.skin(c, t) : o.skin;
    for (let j = 0; j < C; j++) {
      const a = (j / (C - 1)) * 2 - 1;
      const arch = Math.pow(1 - a * a, 0.8);
      const sag = o.wrap ? (a * a * w * w) / (2 * o.wrap) : 0;
      P.copy(c).addScaledVector(S, a * w).addScaledVector(U, h * arch - sag);
      N.copy(U).addScaledVector(S, a * round).normalize();
      o.color(t, Math.abs(a), col);
      mb.vertex(P.x, P.y, P.z, N.x, N.y, N.z, col, u0 + a * w, v, sk);
    }
    if (back !== 'none') {
      for (let j = 0; j < backC; j++) {
        const a = (j / (backC - 1)) * 2 - 1;
        const arch = back === 'lens' ? Math.pow(1 - a * a, 0.8) : 0;
        const sag = o.wrap ? (a * a * w * w) / (2 * o.wrap) : 0;
        P.copy(c).addScaledVector(S, a * w).addScaledVector(U, -h * arch - sag);
        N.copy(U).multiplyScalar(-1).addScaledVector(S, a * (back === 'lens' ? round : 0.25)).normalize();
        o.color(t, back === 'lens' ? Math.abs(a) : 1, col);
        if (back === 'flat') {
          col[0] *= 0.62;
          col[1] *= 0.62;
          col[2] *= 0.62;
        }
        mb.vertex(P.x, P.y, P.z, N.x, N.y, N.z, col, u0 + a * w, v, sk);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    for (let j = 0; j < C - 1; j++) {
      const a = base + i * stride + j;
      const d = a + stride;
      mb.tri(G_MATTE, a, a + 1, d);
      if (!last || o.w(1) > 1e-4) mb.tri(G_MATTE, a + 1, d + 1, d);
    }
    if (back !== 'none') {
      for (let j = 0; j < backC - 1; j++) {
        const a = base + i * stride + C + j;
        const d = a + stride;
        mb.tri(G_MATTE, a, d, a + 1);
        if (!last || o.w(1) > 1e-4) mb.tri(G_MATTE, a + 1, d, d + 1);
      }
    }
  }
}

/** Strähne gleichmäßig auf n Abschnitte abtasten */
export function resampleStrand(s: Strand, n: number): Strand {
  const m = s.pts.length;
  if (m < 2) return s;
  const acc = [0];
  for (let q = 1; q < m; q++) acc.push(acc[q - 1] + s.pts[q].distanceTo(s.pts[q - 1]));
  const L = acc[m - 1] || 1;
  const out: Strand = { pts: [], ups: [], free: [] };
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * L;
    while (k < m - 2 && acc[k + 1] < x) k++;
    const t = clamp((x - acc[k]) / (acc[k + 1] - acc[k] || 1), 0, 1);
    out.pts.push(s.pts[k].clone().lerp(s.pts[k + 1], t));
    out.ups.push(s.ups[k].clone().lerp(s.ups[k + 1], t).normalize());
    out.free.push(lerp(s.free[k], s.free[k + 1], t));
  }
  return out;
}

/** Punkte entlang der Außenrichtung verschieben (Lage der Strähne über der Frisur) */
export function liftStrand(s: Strand, f: (t: number, free: number) => number): Strand {
  const n = s.pts.length - 1;
  for (let i = 0; i <= n; i++) s.pts[i].addScaledVector(s.ups[i], f(i / n, s.free[i]));
  return s;
}

/** Farbe einer Strähne: dunkler Ansatz, Glanz auf dem Grat, dunklere Ränder (Schatten zwischen den Strähnen) */
export function lockColor(hair: RGB, dark: RGB, light: RGB, vary: number, rootDark = 0.75): LockOpts['color'] {
  return (t, edge, out) => {
    const root = 1 - smoothstep(0, 0.32, t);
    let c = mix(hair, dark, rootDark * root);
    c = mix(c, light, 0.34 * Math.exp(-Math.pow((t - 0.5) / 0.28, 2)) * (1 - edge));
    const f = vary * (1 - 0.26 * edge * edge);
    out[0] = c[0] * f;
    out[1] = c[1] * f;
    out[2] = c[2] * f;
  };
}

/** Kollision von Haar mit Hals und Rumpf sowie Bindung an Kopf und Brust */
export class HairBody {
  private st: Section[];
  private sec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };
  readonly top: number;
  constructor(
    private bs: BodySpec,
    private hs: HeadShape,
    /** Abstand der Kleidung vom Körper */
    private pad = 0.017,
  ) {
    this.st = torsoStations(bs);
    this.top = bs.shoulderY + 0.055 * bs.s;
  }

  /** p aus Hals und Rumpf schieben; front: vor bzw. hinter die Schulter */
  push(p: THREE.Vector3, front: boolean, extra: number): void {
    const s = this.bs.s;
    const c = sectionAt(this.st, p.y, this.sec);
    const cloth = smoothstep(this.top + 0.01 * s, this.bs.shoulderY - 0.02 * s, p.y);
    const m = (0.004 + this.pad * cloth) * s + extra;
    const rx = c.rx + m;
    const bust = front && c.bust > 0 ? c.bust * Math.exp(-Math.pow((Math.abs(p.x) / Math.max(1e-3, c.rx) - 0.45) / 0.3, 2)) : 0;
    const zz = (front ? c.zf + bust : c.zb) + m;
    const ax = Math.min(0.995, Math.abs(p.x) / rx);
    if (Math.abs(p.x) > rx) return;
    const need = zz * Math.pow(1 - Math.pow(ax, c.n), 1 / c.n);
    if (front) {
      if (p.z < need) p.z = need;
    } else if (p.z > -need) p.z = -need;
  }

  /** Haut für frei fallendes Haar: oben Kopf, auf Höhe der Schultern Brust */
  skin(p: THREE.Vector3, free: number): SkinW {
    if (free <= 0) return SKIN_H;
    const w = smoothstep(this.hs.c.y - this.hs.hh * 0.75, this.bs.shoulderY - 0.03 * this.bs.s, p.y) * 0.9 * Math.min(1, free * 1.5);
    return skin2(B.HEAD, B.CHEST, w);
  }
}
const SKIN_H = skin1(B.HEAD);

/**
 * Bündel aus Strähnen um eine Achse (Pferdeschwanz, Zopfquaste, Kinnbart): Strähnen liegen rundum an der Hülle,
 * drehen sich leicht um die Achse und enden ungleich lang.
 */
export function lockBundle(
  mb: MeshBuilder,
  axis: THREE.Vector3[],
  radius: (t: number) => number,
  count: number,
  colors: { hair: RGB; dark: RGB; light: RGB },
  skinAt: (p: THREE.Vector3, t: number) => SkinW,
  o: { rings: number; cells: number; twist?: number; key?: number; flat?: number; side?: THREE.Vector3; ragged?: number },
): void {
  const key = o.key ?? 0;
  const flat = o.flat ?? 0.8;
  const n = axis.length - 1;
  let side = (o.side ?? new THREE.Vector3(1, 0, 0)).clone();
  const Sd: THREE.Vector3[] = [];
  const Dd: THREE.Vector3[] = [];
  for (let q = 0; q <= n; q++) {
    const t = (q === n ? axis[q].clone().sub(axis[q - 1]) : axis[q + 1].clone().sub(axis[q])).normalize();
    side = side.addScaledVector(t, -side.dot(t)).normalize();
    Sd.push(side.clone());
    Dd.push(new THREE.Vector3().crossVectors(t, side).normalize());
  }
  const at = (t: number, a: number, R: number, p: THREE.Vector3, up: THREE.Vector3) => {
    const x = clamp(t, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(x));
    const f = x - i;
    const s = Sd[i].clone().lerp(Sd[i + 1], f);
    const d = Dd[i].clone().lerp(Dd[i + 1], f);
    up.copy(s).multiplyScalar(Math.cos(a)).addScaledVector(d, Math.sin(a)).normalize();
    p.copy(axis[i]).lerp(axis[i + 1], f).addScaledVector(s, Math.cos(a) * R).addScaledVector(d, Math.sin(a) * R * flat);
  };
  // Kern füllt das Innere
  mb.sweep(axis, axis.map((_, q) => { const r = Math.max(0.0004, radius(q / n) * 0.78); return [r, r * flat] as [number, number]; }), Math.max(4, o.cells + 2), {
    skins: axis.map((p, q) => skinAt(p, q / n)),
    color: colors.dark,
    up: o.side ?? new THREE.Vector3(1, 0, 0),
    capEnd: true,
    uvTile: 1,
  });
  for (let m = 0; m < count; m++) {
    const r1 = hash3(m, 3 + key, 1), r2 = hash3(m, 7, 2 + key);
    const a0 = ((m + 0.5 * (r1 - 0.5)) / count) * Math.PI * 2;
    const len = 1 - (o.ragged ?? 0.18) * r2;
    const s: Strand = { pts: [], ups: [], free: [] };
    const layer = 0.9 + 0.12 * (m % 2);
    for (let i = 0; i <= o.rings; i++) {
      const t = i / o.rings;
      const tt = t * len;
      const p = new THREE.Vector3(), up = new THREE.Vector3();
      const a = a0 + tt * (o.twist ?? 0.9) * (r1 < 0.5 ? 1 : 0.6) + 0.12 * Math.sin(tt * 7 + m);
      at(tt, a, radius(tt) * layer, p, up);
      s.pts.push(p);
      s.ups.push(up);
      s.free.push(1);
    }
    const col = lockColor(colors.hair, colors.dark, colors.light, 0.92 + 0.16 * r2, 0.55);
    drawLock(mb, s, {
      w: (t) => (((Math.PI * radius(t * len) * 1.35) / count) * 1.15 + 0.0004) * (t < 0.6 ? 1 : Math.pow(1 - Math.pow((t - 0.6) / 0.4, 2), 0.8)),
      h: (t) => radius(t * len) * 0.26 * (1 - 0.5 * t),
      color: col,
      skin: skinAt,
      cells: o.cells,
      back: 'flat',
      key: r1 + m,
    });
  }
}

/** Haut-/Haarfarben einer Figur für Strähnen */
export function hairTones(hair: RGB): { hair: RGB; dark: RGB; light: RGB } {
  const l = Math.max(hair[0], hair[1], hair[2]);
  // dunkles Haar braucht einen deutlicheren Glanz, helles tiefere Schatten
  const k = smoothstep(0.02, 0.35, l);
  return {
    hair,
    dark: scaleRGB(hair, lerp(0.5, 0.52, k)),
    light: mix(scaleRGB(hair, lerp(1.45, 1.18, k)), [1, 0.93, 0.82], lerp(0.03, 0.08, k)),
  };
}

export function withSurface(mb: MeshBuilder, surf: number, f: () => void): void {
  const prev = mb.surface;
  mb.surface = surf;
  f();
  mb.surface = prev;
}
export { SURF };
