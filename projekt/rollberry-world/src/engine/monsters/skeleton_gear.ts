import * as THREE from 'three';
import { buildCloak, buildSkirt, buildTorso, makeCtx, sectionAt, sectionPoint, skirtSkin, torsoSkin, torsoStations } from '../character/body';
import { clothPoint } from '../character/body_detail';
import { G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, hash3, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { VisualPart } from '../character/outfit';
import type { BodySpec } from '../character/proportions';
import { B } from '../character/rig';
import type { DetailTier } from './detail';
import { setRGB, tuft } from './geom';
import { appendTranslated } from './goblin';
import { buildCowl } from './goblin_gear';
import { world, type HeadSurface } from './head_tools';

/** Rüstungsreste der Skelette (Version 3.1): Spangenhelm, Kettenfetzen, Riemen, Lendentuch; Rüstung des Hauptmanns Varn */

const PI = Math.PI;
const SH = skin1(B.HEAD);
const RUST: RGB = rgb('#6b3d22');
const RUST2: RGB = rgb('#8f5a30');

/** Rost: zusammenhängende Flecken statt Punktrauschen */
function rusty(x: number, y: number, z: number, base: RGB, k: number): RGB {
  const n = Math.sin(x * 61 + 1) * Math.sin(y * 57 + 2.2) * Math.sin(z * 53) + 0.6 * Math.sin(x * 143 + y * 77) * Math.sin(z * 151 - y * 63);
  const c = mix(base, RUST, Math.min(1, Math.max(0, (0.35 + 0.8 * n) * k)));
  return mix(c, RUST2, Math.max(0, n - 0.5) * k);
}

// ───────────────────────────── Helme ─────────────────────────────

/** Punkt auf der Helmglocke (Kopfmaß): th um die Hochachse (0 = vorn), t 0 Spitze … 1 Rand */
function bowl(th: number, t: number, rim: (cos: number) => number, grow: number, peak: number): [number, number, number] {
  const cz = Math.cos(th), sx = Math.sin(th);
  const y1 = rim(cz);
  const top = 0.1235 + peak;
  const y = lerp(top, y1, 1 - Math.cos((t * PI) / 2));
  const u = Math.sin((t * PI) / 2);
  const rx = 0.0855 + grow, rz = (cz > 0 ? 0.1035 : 0.1115) + grow;
  return [sx * rx * u, y, cz * rz * u - 0.0155];
}

/**
 * Spangenhelm: genietete Spangen, Stirnreif, Nasenschutz. Einfaches Skelett: verrostet, verbeult und schief;
 * Hauptmann: dunkler Stahl mit Messing, Wangenklappen, Nackenschutz und Rosshaarkamm.
 */
export function buildHelm(mb: MeshBuilder, H: HeadSurface, tier: DetailTier, captain: boolean): void {
  const { k } = H;
  const fine = tier === 2, far = tier === 0;
  const steel = captain ? rgb('#54585e') : rgb('#5d5751');
  const trim = captain ? rgb('#a98a48') : rgb('#6f5236');
  const rk = captain ? 0.12 : 0.95;
  const rim = (cz: number): number => (captain ? lerp(-0.012, 0.03, smoothstep(-0.2, 0.75, cz)) : 0.033 - 0.006 * cz);
  const peak = captain ? 0.004 : 0.01;
  const Q = captain ? new THREE.Quaternion() : new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, 0, -0.1));
  const piv = v3(0, 0.05, -0.015);
  const at = (th: number, t: number, grow: number, o: THREE.Vector3): THREE.Vector3 => {
    const p = bowl(th, t, rim, grow, peak);
    o.set(p[0], p[1], p[2]);
    // Beulen
    if (!captain) o.multiplyScalar(1 - 0.045 * Math.exp(-Math.pow((th - 0.9) / 0.35, 2) - Math.pow((t - 0.62) / 0.2, 2)) - 0.03 * Math.exp(-Math.pow((th + 2.1) / 0.4, 2) - Math.pow((t - 0.5) / 0.2, 2)));
    o.sub(piv).applyQuaternion(Q).add(piv);
    return o.multiplyScalar(k).add(H.c);
  };
  mb.surface = SURF.metal;
  const rows = far ? 4 : fine ? 12 : 7, seg = far ? 9 : fine ? 36 : 18;
  mb.grid(rows, seg, true, (i, j, o) => at((j / seg) * PI * 2, i / (rows - 1), 0, o), {
    group: G_METAL, skin: SH,
    color: (i, j, x, y, z, o) => setRGB(o, scaleRGB(rusty(x, y, z, steel, rk), 0.85 + 0.25 * hash3(i, j, 1))),
  });
  if (far) return;
  // Innenseite am Rand
  mb.grid(3, seg, true, (i, j, o) => at((j / seg) * PI * 2, 0.7 + 0.15 * i, -0.004, o), { group: G_METAL, skin: SH, color: scaleRGB(steel, 0.28), orient: -1 });
  /** Band auf der Glocke: Punkte und Außenrichtung */
  const strap = (pts: [number, number][], w: number, h: number, c: RGB): void => {
    const P = pts.map(([th, t]) => at(th, t, h * 0.5, new THREE.Vector3()));
    const cen = at(0, 0.75, 0, new THREE.Vector3()).setX(H.c.x).setZ(H.c.z - 0.0155 * k);
    const n = P.length;
    mb.grid(n, 5, false, (i, j, o) => {
      const d = new THREE.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      const N = new THREE.Vector3().subVectors(P[i], cen).normalize();
      const S = new THREE.Vector3().crossVectors(d, N).normalize();
      const v = j / 2 - 1;
      return o.copy(P[i]).addScaledVector(S, v * w * k).addScaledVector(N, (Math.abs(v) > 0.9 ? -0.9 : 0.45) * h * k);
    }, { group: G_METAL, skin: SH, facing: new THREE.Vector3().subVectors(P[n >> 1], cen), color: (_i, j, x, y, z, o) => setRGB(o, scaleRGB(rusty(x, y, z, c, rk * 0.8), j === 0 || j === 4 ? 0.6 : 1.08)) });
  };
  const rivet = (th: number, t: number): void => {
    mb.ellipsoid(at(th, t, 0.0035, new THREE.Vector3()), 0.0036 * k, 0.0036 * k, 0.0036 * k, 3, 6, { group: G_METAL, color: captain ? scaleRGB(trim, 1.25) : scaleRGB(RUST2, 0.9), skin: SH });
  };
  const m = fine ? 14 : 7;
  const arc = (th: number): [number, number][] => Array.from({ length: m }, (_, i) => { const u = (i / (m - 1)) * 2 - 1; return [u < 0 ? th : th + PI, Math.max(0.02, Math.abs(u))]; });
  strap(arc(0), 0.0092, 0.004, trim);
  strap(arc(PI / 2), 0.0092, 0.0036, trim);
  const ringN = fine ? 40 : 20;
  strap(Array.from({ length: ringN + 1 }, (_, i) => [(i / ringN) * PI * 2, 0.9]), 0.0098, 0.0046, trim);
  if (fine) {
    for (let q = 0; q < 16; q++) rivet((q / 16) * PI * 2 + 0.2, 0.9);
    for (const th of [0, PI / 2, PI, -PI / 2]) for (const t of [0.28, 0.48, 0.68]) rivet(th, t);
    mb.ellipsoid(at(0, 0.01, 0.003, new THREE.Vector3()), 0.01 * k, 0.007 * k, 0.01 * k, 4, 10, { group: G_METAL, color: scaleRGB(trim, 1.1), skin: SH });
  }
  // Nasenschutz: gewölbte Leiste, unten breiter
  {
    const a = at(0, 0.88, 0.006, new THREE.Vector3());
    const L = captain ? 0.052 : 0.046, bend = captain ? 0 : 0.007;
    const rowsN = fine ? 7 : 4;
    mb.grid(rowsN, 5, false, (i, j, o) => {
      const t = i / (rowsN - 1), v = j / 2 - 1;
      const w = lerp(0.0068, 0.0105, smoothstep(0.3, 0.95, t)) * (t > 0.97 ? 0.7 : 1);
      return o.set(a.x + (v * w + bend * t * t) * k, a.y - L * t * k, a.z + (0.0025 * (1 - v * v) - 0.004 * t * t + 0.002) * k);
    }, { group: G_METAL, skin: SH, facing: v3(0, 0, 1), color: (_i, j, x, y, z, o) => setRGB(o, scaleRGB(rusty(x, y, z, captain ? trim : steel, rk), j === 0 || j === 4 ? 0.65 : 1.1)) });
  }
  if (!captain) return;
  // Wangenklappen: am Reif angelenkt, folgen dem Kiefer, vorn ausgeschnitten
  for (const sx of [1, -1]) {
    const cr = fine ? 9 : 5, cc = fine ? 7 : 4;
    const plate = (i: number, j: number, inset: number, o: THREE.Vector3): THREE.Vector3 => {
      const t = i / (cr - 1), u = j / (cc - 1);
      const w = lerp(0.62, 0.36, t) * (1 - 0.5 * Math.pow(t, 6));
      const th = sx * (0.98 + 0.12 * t + (u - 0.5) * w * 2 * 0.62 + 0.12 * Math.sin(t * PI) * (1 - u));
      const y = lerp(0.014, -0.082, t);
      const r = 1 - 0.2 * Math.pow(t, 1.4);
      return o.copy(world(H, [Math.sin(th) * (0.0865 - inset) * r, y, Math.cos(th) * (0.103 - inset) * r - 0.0155 + 0.006 * t]));
    };
    mb.grid(cr, cc, false, (i, j, o) => plate(i, j, 0, o), { group: G_METAL, skin: SH, facing: v3(sx, 0, 0.3), color: (i, j, x, y, z, o) => setRGB(o, i === cr - 1 || j === 0 || j === cc - 1 ? trim : rusty(x, y, z, steel, rk)) });
    mb.grid(cr, cc, false, (i, j, o) => plate(i, j, 0.0035, o), { group: G_METAL, skin: SH, facing: v3(-sx, 0, -0.3), color: scaleRGB(steel, 0.3) });
  }
  // Nackenschutz aus drei Lamellen
  for (let q = 0; q < 3; q++) {
    const y0 = -0.006 - 0.017 * q, nr = 3, nc = fine ? 15 : 8;
    mb.grid(nr, nc, false, (i, j, o) => {
      const th = PI + ((j / (nc - 1)) * 2 - 1) * 1.15;
      const g = 1 + 0.045 * q + 0.03 * (i / 2);
      return o.copy(world(H, [Math.sin(th) * 0.0865 * g, y0 - 0.0105 * i, Math.cos(th) * 0.113 * g - 0.0155]));
    }, { group: G_METAL, skin: q > 1 ? skin2(B.HEAD, B.NECK, 0.25) : SH, facing: v3(0, 0, -1), color: (i, _j, x, y, z, o) => setRGB(o, i === 2 ? trim : rusty(x, y, z, steel, rk)) });
  }
  // Rosshaarkamm: Leiste und dichte Büschel von der Stirn bis in den Nacken
  const crest = (u: number): THREE.Vector3 => at(u < 0.36 ? 0 : PI, u < 0.36 ? (0.36 - u) * 1.75 : (u - 0.36) * 1.35, 0.006, new THREE.Vector3());
  const cen = world(H, [0, 0.03, -0.02]);
  const cn = fine ? 130 : 30;
  const red = rgb('#7d1510');
  for (let q = 0; q < cn; q++) {
    const u = (q + 0.5) / cn;
    const p = crest(u);
    const up = p.clone().sub(cen).setX(0).normalize();
    const back = v3(0, -up.z, up.y).multiplyScalar(-1); // Tangente nach hinten
    if (back.z > 0) back.negate();
    const lean = (hash3(q, 1, 3) - 0.5) * 0.35;
    const d = up.clone().multiplyScalar(0.85 - 0.35 * u).addScaledVector(back, 0.35 + 0.55 * u).add(v3(lean * 0.5, 0, 0)).normalize();
    const len = (0.05 + 0.022 * Math.sin(u * PI) + 0.035 * smoothstep(0.75, 1, u)) * (0.85 + 0.3 * hash3(q, 5, 3)) * k;
    p.x += lean * 0.012 * k;
    const c = scaleRGB(red, 0.6 + 0.6 * hash3(q, 7, 2));
    tuft(mb, p, d, v3(lean > 0 ? 1 : -1, 0, 0), len, (fine ? 0.0085 : 0.02) * k, { group: G_SCALES, base: scaleRGB(c, 0.6), tip: scaleRGB(c, 1.2), skin: SH, lift: 0.1, surface: SURF.hair, uvTile: 0.02 });
  }
  mb.surface = SURF.metal;
  const rail = Array.from({ length: fine ? 16 : 8 }, (_, i) => crest(i / ((fine ? 16 : 8) - 1)));
  mb.sweep(rail, [[0.005 * k, 0.006 * k]], fine ? 6 : 4, { group: G_METAL, color: trim, skin: SH, up: v3(1, 0, 0), capStart: true, capEnd: true });
}

// ───────────────────────────── Kettenfetzen, Riemen, Tuch ─────────────────────────────

export function buildMailRags(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const chain = rgb('#6f6c67');
  buildCowl(mb, bs, tier, {
    group: G_METAL, surface: SURF.metal, uvTile: 0.012, neckR: 0.042 * s, wide: [0.97, 1.16], folds: 6, inner: rgb('#1d1510'), headBound: false,
    neckY: (cz) => bs.shoulderY + (0.058 - 0.022 * cz) * s,
    hemY: (cz) => bs.shoulderY - (0.07 + 0.05 * Math.max(0, cz)) * s,
    ragged: (j) => (hash3(j, 3, 1) - 0.62) * 0.09,
    color: (f, t, last, x, y, z) => scaleRGB(rusty(x, y, z, chain, 0.35 + 0.5 * t), (0.62 + 0.42 * f) * (last ? 0.75 : 1)),
  });
}

/** Lederriemen schräg über den Brustkorb, vorn und hinten anliegend */
export function buildBaldric(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  if (tier === 0) return;
  const s = bs.s;
  const st = torsoStations(bs);
  const n = tier === 2 ? 14 : 7;
  mb.surface = SURF.leather;
  for (const side of [1, -1]) {
    const pts: THREE.Vector3[] = [], skins: SkinW[] = [];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const y = lerp(bs.shoulderY + 0.012 * s, bs.hipY + 0.075 * s, t);
      const a = side > 0 ? 0.75 - t * 2.1 : PI - 0.75 + t * 2.1;
      // oben über dem Kettenkragen, unten an den Knochen
      const p = sectionPoint(sectionAt(st, y), a, (0.019 * smoothstep(0.42, 0.28, t) + 0.004 - 0.022 * smoothstep(0.55, 1, t)) * s, new THREE.Vector3());
      pts.push(p.lerp(v3(bs.shoulderX * 0.62, bs.shoulderY + 0.052 * s, -0.012 * s), smoothstep(0.14, 0, t)));
      skins.push(torsoSkin(bs, y));
    }
    // flaches Band, dem Körper zugewandt
    mb.grid(n + 1, 4, false, (i, j, o) => {
      const d = new THREE.Vector3().subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      const N = v3(pts[i].x, 0, pts[i].z * 1.4).normalize();
      const S = new THREE.Vector3().crossVectors(d, N).normalize();
      const v = (j / 3) * 2 - 1;
      return o.copy(pts[i]).addScaledVector(S, v * 0.0155 * s).addScaledVector(N, Math.abs(v) > 0.9 ? -0.002 * s : 0.0022 * s);
    }, { group: G_SCALES, uvTile: 0.03, facing: v3(0, 0, side), skin: (i) => skins[i], color: (i, j, _x, _y, _z, o) => setRGB(o, scaleRGB(rgb('#3d2b1c'), (j === 0 || j === 3 ? 0.65 : 1) * (0.85 + 0.3 * hash3(i, j, side)))) });
    if (side > 0) {
      const p = pts[Math.round(n * 0.4)];
      mb.surface = SURF.metal;
      const q = new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), 0.75);
      for (const [ox, oy, w, h] of [[0, 0.013, 0.034, 0.005], [0, -0.013, 0.034, 0.005], [0.0145, 0, 0.005, 0.03], [-0.0145, 0, 0.005, 0.03]]) mb.box(v3(ox * s, oy * s, 0.005 * s).applyQuaternion(q).add(p), w * s, h * s, 0.004 * s, { group: G_METAL, color: rusty(p.x, p.y, p.z, rgb('#8a7448'), 0.4), skin: skins[Math.round(n * 0.4)], q });
      mb.surface = SURF.leather;
    }
  }
}

/** Gürtel auf dem Beckenkamm mit zerschlissenem Lendentuch vorn und hinten */
export function buildLoincloth(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, cloth: RGB): void {
  const s = bs.s;
  const fine = tier === 2, far = tier === 0;
  const y0 = bs.hipY + 0.066 * s;
  const rx = 0.139 * s, rzF = 0.074 * s, rzB = 0.0965 * s;
  const ring = (a: number, dy: number, grow: number): THREE.Vector3 => {
    const cz = Math.cos(a);
    return v3(Math.sin(a) * (rx + grow), y0 + dy - 0.022 * s * (0.5 + 0.5 * cz), cz * ((cz > 0 ? rzF : rzB) + grow) - 0.006 * s);
  };
  const n = far ? 10 : fine ? 36 : 18;
  mb.surface = SURF.leather;
  mb.grid(far ? 2 : 4, n, true, (i, j, o) => {
    const v = (i / (far ? 1 : 3)) * 2 - 1;
    return o.copy(ring((j / n) * PI * 2, -v * 0.016 * s, (Math.abs(v) > 0.9 ? 0 : 0.0035) * s));
  }, { group: G_SCALES, uvTile: 0.03, skin: skin1(B.HIPS), color: (i, j, _x, _y, _z, o) => setRGB(o, scaleRGB(rgb('#47331f'), (i === 0 || i === 3 ? 0.65 : 1) * (0.85 + 0.3 * hash3(i, j, 4)))) });
  if (!far) {
    mb.surface = SURF.metal;
    const p = ring(0.05, 0, 0.006 * s);
    for (const [ox, oy, w, h] of [[0, 0.017, 0.044, 0.006], [0, -0.017, 0.044, 0.006], [0.019, 0, 0.006, 0.04], [-0.019, 0, 0.006, 0.04], [0.006, 0, 0.03, 0.004]]) mb.box(p.clone().add(v3(ox * s, oy * s, 0)), w * s, h * s, 0.005 * s, { group: G_METAL, color: rusty(ox * 50, oy * 50, 1, rgb('#8a7448'), 0.5), skin: skin1(B.HIPS) });
  }
  mb.surface = SURF.cloth;
  const lr = far ? 3 : fine ? 14 : 7, lc = far ? 4 : fine ? 19 : 9;
  for (const front of [1, -1]) {
    const len = (front > 0 ? 0.34 : 0.39) * s, half = (front > 0 ? 0.62 : 0.72);
    const pt = (i: number, j: number, inset: number, o: THREE.Vector3): THREE.Vector3 => {
      const t = i / (lr - 1), u = (j / (lc - 1)) * 2 - 1;
      const a = (front > 0 ? 0 : PI) + u * half * (1 - 0.12 * t);
      const top = ring(a, -0.012 * s, -0.002 * s - inset);
      const fold = Math.sin(u * 7.5 + front) * 0.011 * s * smoothstep(0, 0.5, t);
      // Saum: Risse und Fransen
      const tear = i === lr - 1 ? (hash3(j, front, 5) - 0.25) * 0.11 * s : i === lr - 2 ? (hash3(j, front, 5) - 0.25) * 0.05 * s : 0;
      return o.set(top.x * (1 + 0.1 * t), top.y - len * t * (1 - 0.1 * u * u) + tear, top.z + front * (0.018 * s * t + fold));
    };
    const skin = (_i: number, _j: number, x: number, y: number): SkinW => (y > bs.hipY - 0.02 * s ? skin1(B.HIPS) : { b0: B.HIPS, b1: B.L_THIGH, w1: 0.62 * smoothstep(-0.06 * s, 0.06 * s, x), b2: B.R_THIGH, w2: 0.62 * smoothstep(0.06 * s, -0.06 * s, x), b3: 0, w3: 0 });
    mb.grid(lr, lc, false, (i, j, o) => pt(i, j, 0, o), {
      group: G_SCALES, uvTile: 0.03, facing: v3(0, 0, front), skin,
      color: (i, j, x, y, _z, o) => {
        const t = i / (lr - 1), u = (j / (lc - 1)) * 2 - 1;
        const f = 0.5 + 0.5 * Math.sin(u * 7.5 + front + 1.2);
        const dirt = Math.max(0, Math.sin(x * 70 / s + 1) * Math.sin(y * 45 / s) + 0.3);
        setRGB(o, scaleRGB(mix(cloth, rgb('#241a10'), Math.min(0.75, 0.45 * t * t + 0.4 * dirt)), 0.7 + 0.42 * f));
      },
    });
    if (!far) mb.grid(lr, lc, false, (i, j, o) => pt(i, j, 0.004 * s, o), { group: G_SCALES, color: scaleRGB(cloth, 0.35), skin, facing: v3(0, 0, -front) });
  }
}

export interface SpaulderStyle {
  steel: RGB;
  rim: RGB;
  rust: number;
  /** Radius (m bei Körpergröße 1) und Anzahl der Schienen unter der Kappe */
  r: number;
  lames: number;
  /** Weite der Schienen im Verhältnis zur Kappe (über dem Umhangkragen weiter) */
  wide: number;
  torn: boolean;
}
export const SPAULDER_RUST: SpaulderStyle = { steel: rgb('#5a4c40'), rim: rgb('#7a5638'), rust: 1.1, r: 0.076, lames: 2, wide: 1, torn: true };
const SPAULDER_VARN: SpaulderStyle = { steel: rgb('#54585e'), rim: rgb('#a98a48'), rust: 0.12, r: 0.096, lames: 3, wide: 1.13, torn: false };

/** Schulterstück: nach außen geneigte Kappe auf dem Schultergelenk, darunter Schienen um den Oberarm */
export function buildSpaulder(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, side: number, S: SpaulderStyle): void {
  const s = bs.s, r = S.r * s;
  const fine = tier === 2, far = tier === 0;
  const UA = side > 0 ? B.L_UARM : B.R_UARM, SHO = side > 0 ? B.L_SHO : B.R_SHO;
  const c = v3(side * (bs.shoulderX + 0.004 * s), bs.shoulderY - 0.014 * s, -0.008 * s);
  const tilt = 0.5, ct = Math.cos(tilt), st = Math.sin(tilt);
  const cap = (ph: number, th: number, off: number, o: THREE.Vector3): THREE.Vector3 => {
    const q = r + off, a = Math.cos(ph) * q * 0.9, e = Math.sin(ph) * q;
    return o.set(c.x + side * (a * st + e * Math.cos(th) * ct), c.y + a * ct - e * Math.cos(th) * st, c.z + e * Math.sin(th) * 1.04);
  };
  const edge = (th: number): number => 1.27 + 0.2 * (1 - Math.cos(th));
  const tone = (x: number, y: number, z: number, k: number): RGB => scaleRGB(rusty(x, y, z, S.steel, S.rust), k);
  const capSkin = skin2(SHO, UA, 0.45);
  mb.surface = SURF.metal;
  // Schienen von unten nach oben, jede steckt unter der nächsten
  const span = 1.95, lr = fine ? 6 : 3, lc = far ? 5 : fine ? 22 : 11;
  for (let q = far ? 0 : S.lames; q >= 1; q--) {
    const y0 = c.y + (0.018 - 0.036 * q) * s, h = 0.049 * s;
    const lame = (i: number, j: number, off: number, o: THREE.Vector3): THREE.Vector3 => {
      const t = i / (lr - 1), th = ((j / (lc - 1)) * 2 - 1) * span;
      const rr = r * S.wide * (0.9 - 0.035 * (q - 1) + 0.075 * Math.pow(t, 1.6)) + off;
      const tear = S.torn && q === S.lames && i === lr - 1 ? (hash3(j, side, 6) - 0.35) * 0.028 * s : 0;
      return o.set(c.x + side * Math.cos(th) * rr, y0 - h * t + tear, c.z + Math.sin(th) * rr * 1.04);
    };
    const sk = q === 1 ? skin2(SHO, UA, 0.75) : skin1(UA);
    mb.grid(lr, lc, false, (i, j, o) => lame(i, j, 0, o), { group: G_METAL, skin: sk, facing: v3(side, 0, 0), color: (i, _j, x, y, z, o) => setRGB(o, tone(x, y, z, 0.72 + 0.34 * (i / (lr - 1)))) });
    mb.grid(2, lc, false, (i, j, o) => lame(i ? lr - 1 : 0, j, -0.003 * s, o), { group: G_METAL, skin: sk, facing: v3(-side, 0, 0), color: scaleRGB(S.steel, 0.3) });
    if (!fine && !(S.torn && q === S.lames)) continue;
    const rim = Array.from({ length: lc }, (_, j) => lame(lr - 1, j, 0.0004 * s, new THREE.Vector3()));
    mb.sweep(rim, [[0.0026 * s, 0.0026 * s]], fine ? 5 : 3, { group: G_METAL, color: S.torn ? scaleRGB(S.steel, 0.8) : S.rim, skin: sk, capStart: true, capEnd: true });
    if (fine) for (const j of [2, Math.floor(lc / 2), lc - 3]) mb.ellipsoid(lame(1.6, j, 0.001 * s, new THREE.Vector3()), 0.0042 * s, 0.0042 * s, 0.0042 * s, 3, 6, { group: G_METAL, color: S.rim, skin: sk });
  }
  const rows = far ? 3 : fine ? 9 : 5, cols = far ? 6 : fine ? 30 : 14;
  mb.grid(rows, cols, true, (i, j, o) => { const th = (j / cols) * PI * 2; return cap(edge(th) * (i / (rows - 1)), th, 0, o); }, {
    group: G_METAL, skin: capSkin, orient: 1, color: (i, _j, x, y, z, o) => setRGB(o, tone(x, y, z, 0.85 + 0.2 * (1 - i / (rows - 1)))),
  });
  if (far) return;
  mb.grid(2, cols, true, (i, j, o) => { const th = (j / cols) * PI * 2; return cap(edge(th) * (i ? 1 : 0.7), th, -0.003 * s, o); }, { group: G_METAL, skin: capSkin, orient: -1, color: scaleRGB(S.steel, 0.3) });
  const rim = Array.from({ length: cols + 1 }, (_, j) => { const th = (j / cols) * PI * 2; return cap(edge(th), th, 0, new THREE.Vector3()); });
  mb.sweep(rim, [[0.0042 * s, 0.0042 * s]], fine ? 6 : 4, { group: G_METAL, color: S.rim, skin: capSkin });
  if (!fine) return;
  // Grat vom Hals zum Arm, Nieten am Rand
  const ridge = Array.from({ length: 11 }, (_, i) => { const u = (i / 10) * 2 - 1; const th = u < 0 ? PI : 0; return cap(Math.abs(u) * edge(th) * 0.96, th, 0.001 * s, new THREE.Vector3()); });
  mb.sweep(ridge, ridge.map((_, i) => [0.0055 * s, 0.0034 * s * Math.sin(((i + 0.5) / 11) * PI)] as [number, number]), 6, { group: G_METAL, color: scaleRGB(S.steel, 1.15), skin: capSkin, up: v3(0, 0, 1) });
  for (let j = 0; j < 12; j++) {
    const th = ((j + 0.5) / 12) * PI * 2;
    mb.ellipsoid(cap(edge(th) - 0.13, th, 0.001 * s, new THREE.Vector3()), 0.0042 * s, 0.0042 * s, 0.0042 * s, 3, 6, { group: G_METAL, color: S.rim, skin: capSkin });
  }
}

// ───────────────────────────── Hauptmann Varn ─────────────────────────────

const vp = (kind: string, c1: string, c2: string, c3: string, length = 1): VisualPart => ({ id: 'varn_' + kind, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length });

/** Kettenhemd, Umhang und Gürtel aus dem Figurenaufbau; darüber Wappenrock und Schulterstücke */
export function buildCaptainGear(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const fine = tier === 2, far = tier === 0;
  const st = torsoStations(bs);
  const red = rgb('#651711'), gold = rgb('#a98a48');
  // ── Kettenhemd und Umhang (matte Gruppe → Stoffgruppe der Skelettmaterialien)
  const sub = new MeshBuilder();
  sub.detail = tier;
  const ctx = makeCtx(bs, {
    body: vp('chainmail', '#74787e', '#3a2a1c', '#2a1c12'), legs: null, feet: null, head: null,
    cloak: vp('cloak', '#5c1510', '#2e0b08', '#a98a48', 0.95), main: null, off: null, amulet: null,
  });
  // Rumpf und Schoß liegen größtenteils unter Wappenrock und Umhang: mittlere Stufe genügt
  if (fine) sub.detail = 1;
  buildTorso(sub, ctx);
  buildSkirt(sub, ctx);
  sub.detail = tier;
  buildCloak(sub, ctx);
  for (const i of sub.idx[G_MATTE]) sub.idx[G_SCALES].push(i);
  sub.idx[G_MATTE].length = 0;
  appendTranslated(mb, sub, v3(0, 0, 0));
  // dunkle Halsöffnung: man schaut nicht durch das leere Kettenhemd
  if (!far) mb.ellipsoid(v3(0, bs.shoulderY + 0.012 * s, -0.014 * s), 0.088 * s, 0.022 * s, 0.062 * s, 4, 14, { group: G_SCALES, color: rgb('#0d0806'), skin: skin1(B.CHEST) });
  // ── Kettenärmel bis zum Ellbogen
  const chain = rgb('#74787e');
  mb.surface = SURF.metal;
  for (const side of [1, -1]) {
    const UA = side > 0 ? B.L_UARM : B.R_UARM, SHO = side > 0 ? B.L_SHO : B.R_SHO;
    const x = side * bs.shoulderX, z = -0.012 * s;
    const r = bs.rUArm;
    const ys = [0.03, 0.012, -0.03, -0.09, -0.15, -0.2, -0.235, -0.24];
    const rs = [0.55, 0.95, 1.18, 1.1, 1.04, 1.08, 1.14, 0.7];
    mb.sweep(ys.map((y) => v3(x * (y > 0 ? 0.93 : 1), bs.shoulderY + y * s, z)), rs.map((k) => [r * k, r * k * 1.06] as [number, number]), far ? 5 : fine ? 14 : 8, {
      group: G_METAL, uvTile: 0.012, cols: rs.map((k, i) => scaleRGB(chain, i === rs.length - 1 ? 0.3 : 0.75 + 0.25 * k)), skins: ys.map((y) => (y > 0 ? skin2(B.CHEST, SHO, 0.5) : skin2(SHO, UA, y < -0.05 ? 1 : 0.7))),
    });
  }
  // ── Wappenrock: schmale Bahn vorn und hinten mit Falten, Borte und Turmwappen
  const tr = far ? 4 : fine ? 20 : 10, tc = far ? 3 : fine ? 15 : 8;
  const yTop = bs.shoulderY + 0.012 * s, yHem = bs.hipY - 0.36 * s;
  const skirtHem = ctx.g.skirt ? ctx.g.skirt.hem + 0.005 * s : bs.hipY;
  mb.surface = SURF.cloth;
  for (const front of [1, -1]) {
    const pt = (i: number, j: number, inset: number, o: THREE.Vector3): THREE.Vector3 => {
      const t = i / (tr - 1), u = (j / (tc - 1)) * 2 - 1;
      const y = lerp(yTop, yHem, t);
      const below = Math.max(0, (bs.hipY + 0.05 * s - y) / s);
      // Breite als Winkel: oben um die Brust gelegt, unten frei fallend
      const a = u * lerp(0.62, 0.74, t);
      const p = clothPoint(ctx, Math.max(y, skirtHem), front > 0 ? a : PI - a, 0.014 * s - inset + 0.012 * s * Math.min(1, below * 8), new THREE.Vector3());
      const cinch = 0.012 * s * Math.exp(-Math.pow((y - (bs.waistY - 0.005 * s)) / (0.03 * s), 2));
      const fold = (0.5 + 0.5 * Math.sin(u * 8 + front)) * (0.005 + 0.05 * below) * s;
      const tear = i === tr - 1 ? (hash3(j, front, 9) - 0.3) * 0.1 * s : 0;
      return o.set(p.x * (1 + 0.3 * below), y + tear, p.z + front * (fold - cinch));
    };
    // unter dem Gürtel wie der Kettenschoß gebunden, sonst stößt er im Ausfallschritt durch
    const skin = (_i: number, _j: number, x: number, y: number): SkinW => (ctx.g.skirt && y < ctx.g.skirt.top ? skirtSkin(ctx, x, y, ctx.g.skirt.hem) : torsoSkin(bs, y));
    mb.grid(tr, tc, false, (i, j, o) => pt(i, j, 0, o), {
      group: G_SCALES, uvTile: 0.03, facing: v3(0, 0, front), skin,
      color: (i, j, x, y, _z, o) => {
        const t = i / (tr - 1), u = (j / (tc - 1)) * 2 - 1;
        const f = 0.5 + 0.5 * Math.sin(u * 8 + front + 1.1);
        const dirt = 0.5 * t * t + 0.3 * Math.max(0, Math.sin(x * 60 / s) * Math.sin(y * 38 / s + 1));
        const c = j === 0 || j === tc - 1 ? mix(gold, red, 0.35) : red;
        setRGB(o, scaleRGB(mix(c, rgb('#1d100a'), Math.min(0.7, dirt)), 0.68 + 0.45 * f));
      },
    });
    if (!far) mb.grid(tr, tc, false, (i, j, o) => pt(i, j, 0.004 * s, o), { group: G_SCALES, color: scaleRGB(red, 0.3), skin, facing: v3(0, 0, -front) });
    if (front > 0 && !far) emblem(mb, bs, gold, (dx, dy, lift, o) => {
      // Lage auf der Bahn: Umkehrung der Parameterfläche über Winkel und Höhe
      const y = bs.chestY - 0.025 * s + dy * s, t = (yTop - y) / (yTop - yHem);
      const sc = sectionAt(st, y);
      const a = Math.asin(Math.max(-0.9, Math.min(0.9, (dx * s) / (sc.rx + 0.036 * s))));
      const half = lerp(0.62, 0.74, t);
      return pt(t * (tr - 1), ((a / half + 1) / 2) * (tc - 1), -lift * s, o);
    });
  }
  // ── Gürtel über dem Wappenrock
  {
    const y = bs.waistY - 0.005 * s, n = far ? 9 : fine ? 36 : 18;
    mb.surface = SURF.leather;
    mb.grid(far ? 2 : 4, n, true, (i, j, o) => {
      const v = (i / (far ? 1 : 3)) * 2 - 1;
      const a = (j / n) * PI * 2;
      return sectionPoint(sectionAt(st, y - v * 0.018 * s), a, (0.03 + 0.007 * Math.abs(Math.cos(a)) + (Math.abs(v) > 0.9 ? 0 : 0.004)) * s, o);
    }, { group: G_SCALES, uvTile: 0.03, skin: torsoSkin(bs, y), color: (i, _j, _x, _y, _z, o) => setRGB(o, scaleRGB(rgb('#2e1c12'), i === 0 || i === 3 ? 0.7 : 1.1)) });
    if (!far) {
      mb.surface = SURF.metal;
      const p = sectionPoint(sectionAt(st, y), 0, 0.044 * s, new THREE.Vector3());
      for (const [ox, oy, w, h] of [[0, 0.019, 0.05, 0.007], [0, -0.019, 0.05, 0.007], [0.0215, 0, 0.007, 0.045], [-0.0215, 0, 0.007, 0.045], [0.006, 0, 0.034, 0.005]]) mb.box(p.clone().add(v3(ox * s, oy * s, 0)), w * s, h * s, 0.006 * s, { group: G_METAL, color: gold, skin: torsoSkin(bs, y) });
    }
  }
  for (const side of [1, -1]) buildSpaulder(mb, bs, tier, side, SPAULDER_VARN);
}

/** Wappen der Alten Warte: Ring und Zinnenturm, als flache Auflage auf dem Stoff */
function emblem(mb: MeshBuilder, bs: BodySpec, gold: RGB, at: (dx: number, dy: number, lift: number, o: THREE.Vector3) => THREE.Vector3): void {
  mb.surface = SURF.cloth;
  const skin = (_i: number, _j: number, _x: number, y: number): SkinW => torsoSkin(bs, y);
  const c = scaleRGB(gold, 0.95);
  // Ring
  mb.grid(2, 28, true, (i, j, o) => {
    const a = (j / 28) * PI * 2, r = i ? 0.05 : 0.058;
    return at(Math.sin(a) * r, Math.cos(a) * r, 0.0028, o);
  }, { group: G_SCALES, color: c, skin, facing: v3(0, 0, 1), uvTile: 0.02 });
  // Turm: Rechtecke als kleine Gitter, damit sie der Wölbung folgen
  const rect = (x0: number, y0: number, x1: number, y1: number): void =>
    mb.grid(4, 4, false, (i, j, o) => at(lerp(x0, x1, j / 3), lerp(y1, y0, i / 3), 0.003, o), { group: G_SCALES, color: c, skin, facing: v3(0, 0, 1), uvTile: 0.02 });
  rect(-0.013, -0.036, 0.013, 0.014);
  rect(-0.02, 0.014, 0.02, 0.022);
  for (const x of [-0.02, -0.0045, 0.011]) rect(x, 0.022, x + 0.009, 0.032);
  rect(-0.019, -0.042, 0.019, -0.036);
}
