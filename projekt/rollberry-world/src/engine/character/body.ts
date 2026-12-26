import * as THREE from 'three';
import {
  G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, clamp, lerp, mix, scaleRGB, skin1, skin2, smoothstep, v3,
  type RGB, type Ring, type SkinW,
} from './meshBuilder';
import type { BodySpec } from './proportions';
import type { Outfit } from './outfit';
import { B } from './rig';
import { buildHandsTiered } from './hands';
import { garmentSurf, polyK, skinSurf, tierOf, withSurf } from './body_detail';

import { torsoStations, torsoSkin, sectionAt, sectionPoint, shoulderDrape, skirtSection, skirtSkin, legEnvelope, drapeSkin, type Section } from './body_section';
import { deriveGarment, deriveLegs, type Garment, type LegWear } from './body_garment';
import { bootShaftR, bootTopY, buildFeet } from './body_feet';
import { buildGarmentExtras } from './garment_extras';
import { swingRow, swingSkin } from './swing';
import { swingBody } from './swing_body';
import { foldShade, legFold, shaded, skirtFold, topOff, torsoFold } from './cloth';

export { torsoStations, sectionAt, sectionPoint, torsoSkin, legEnvelope, skirtSection, skirtSkin, type Section } from './body_section';
export { deriveGarment, deriveLegs, type Garment, type LegWear } from './body_garment';
export { buildFeet } from './body_feet';
export { buildArms } from './body_arms';
export { buildGarmentExtras } from './garment_extras';

const PI = Math.PI;

// ───────────────────────────── Körperaufbau ─────────────────────────────

export interface BodyBuildCtx {
  bs: BodySpec;
  o: Outfit;
  g: Garment;
  legs: LegWear;
  st: Section[];
  skinGroup: number;
  skinTile: number;
  barefoot: boolean;
}

export function makeCtx(bs: BodySpec, o: Outfit): BodyBuildCtx {
  const barefoot = bs.barefootOpt || !o.feet;
  return {
    bs,
    o,
    g: deriveGarment(bs, o),
    legs: deriveLegs(bs, o),
    st: torsoStations(bs),
    skinGroup: bs.scaled ? G_SCALES : G_MATTE,
    skinTile: bs.scaled ? 0.05 : 0,
    barefoot,
  };
}


export function buildTorso(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, g, legs, st } = c;
  const s = bs.s;
  const d = mb.detail;
  // Zeilenliste mit Schnittkanten: Fern nur die Stationen, Mittel mit Zwischenzeilen, Fein dreifach unterteilt
  const ys: number[] = [];
  for (let i = 0; i < st.length; i++) {
    ys.push(st[i].y);
    if (i === 0 || i === st.length - 1) continue;
    const gap = st[i + 1].y - st[i].y;
    if (d === 1 && gap > 0.05 * s) ys.push((st[i].y + st[i + 1].y) / 2);
    if (d === 2) {
      const n = Math.max(1, Math.round(gap / (0.0165 * s)));
      for (let q = 1; q < n; q++) ys.push(lerp(st[i].y, st[i + 1].y, q / n));
    }
  }
  const cuts = [g.hemY, g.neckY];
  const quiltLines: number[] = [];
  if (g.quilted && d > 0) for (let q = 1; q < 6; q++) quiltLines.push(lerp(g.hemY, g.neckY, q / 6));
  ys.push(...quiltLines);
  if (g.quilted && d === 2) for (let q = 0; q < 6; q++) ys.push(lerp(g.hemY, g.neckY, (q + 0.5) / 6));
  ys.sort((a, b) => a - b);
  type Row = { y: number; region: 'leg' | 'top' | 'skin'; sec: Section };
  const rows: Row[] = [];
  const regionOf = (y: number, above: boolean): Row['region'] => {
    const eps = above ? 1e-5 : -1e-5;
    const yy = y + eps;
    if (yy > g.neckY) return 'skin';
    if (yy >= g.hemY) return 'top';
    return 'leg';
  };
  const all = [...ys];
  for (const cy of cuts) if (cy > ys[1] && cy < ys[ys.length - 1]) all.push(cy, cy);
  all.sort((a, b) => a - b);
  const seen = new Map<number, number>();
  for (const y of all) {
    const count = seen.get(y) ?? 0;
    seen.set(y, count + 1);
    const isCut = cuts.includes(y);
    rows.push({ y, region: isCut ? regionOf(y, count > 0) : regionOf(y, true), sec: sectionAt(st, y, { y, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 }) });
  }
  rows[0].sec.rx = 0;
  rows[0].sec.zf = 0;
  rows[0].sec.zb = 0;
  const softFold = d === 2 && g.soft > 0 && !g.metalTorso && !g.scaleTorso;
  const cols = tierOf(mb, 10, 18, softFold ? 64 : 32);
  // Querschnitt so weiten, dass die Fläche (Silhouette) der von Mittel entspricht
  const kPoly = polyK(cols) / polyK(18);
  const skinCol = bs.skin;
  const legOff = g.skirt ? Math.min(legs.off, g.off * 0.3) : legs.off;
  const off = (r: Row) => (r.region === 'top' ? topOff(c, r.y) : r.region === 'leg' ? legOff * (r.y < bs.crotchY ? 0.5 : 1) : 0);
  const armorGroup = g.metalTorso ? G_METAL : g.scaleTorso ? G_SCALES : -1;
  // Schuppen ≈ 2,5 cm breit (8 Schuppen je Texturkachel)
  const armorTile = g.metalTorso ? 0.012 : 0.2;
  const legCol = legs.col;
  // Fein: Falten (Raffung am Gürtel, Zugfalten von der Achsel), Täler liegen auf der Grundfläche
  const amp = 0.0115 * s;
  const fold = (r: Row, a: number) => {
    if (!softFold || r.region !== 'top') return 0;
    const f = torsoFold(c, r.y, a);
    return amp * f.e * (f.h - 0.45);
  };
  // V-Ausschnitt als Einsatz ab Mittel (Fern: Vertexfarbe)
  const fineV = d > 0 && g.vNeck > 0 && !g.colorFn && !g.metalTorso && !g.scaleTorso;
  // Vertexfarbe nur noch, wo kein Einsatz entsteht; Fern ohne (die Farbfläche wäre bei 10 Spalten viel zu groß)
  const vertexV = g.vNeck > 0 && !fineV && (d > 0 || !!g.colorFn);
  const buildPart = (sel: Row[], group: number, tile: number, surf: number, fineCols = cols) => {
    if (sel.length < 2) return;
    const cc = Math.min(cols, fineCols);
    const kP = polyK(cc) / polyK(18);
    withSurf(mb, surf, () =>
      mb.grid(
        sel.length,
        cc,
        true,
        (i, j, out) => {
          const r = sel[i];
          const a = (j / cc) * PI * 2;
          sectionPoint(r.sec, a, off(r) + fold(r, a), out);
          out.x *= kP;
          out.z = out.z * kP - 0.004 * s;
        },
        {
          group,
          uvTile: tile,
          skin: (i) => torsoSkin(bs, sel[i].y),
          jitter: 0.02,
          color: (i, j, x, y, z, out) => {
            const r = sel[i];
            const a = (j / cc) * PI * 2;
            let col: RGB;
            if (r.region === 'skin') {
              col = bs.scaled && Math.cos(a) > 0.3 ? mix(skinCol, bs.belly, 0.8) : skinCol;
            } else if (r.region === 'leg') col = legCol;
            else {
              col = g.col;
              // V-Ausschnitt (Mittel/Fein: als eigener Einsatz mit Paspel, siehe vNeckInsert)
              if (vertexV && Math.cos(a) > 0) {
                const vb = g.neckY - g.vNeck;
                if (y > vb && Math.abs(x) < ((y - vb) / g.vNeck) * 0.035 * s) col = bs.scaled ? bs.belly : skinCol;
              }
              if (g.tank && y > bs.chestY - 0.02 * s && Math.abs(x) > r.sec.rx * 0.72) col = skinCol;
              if (g.tank && y > bs.shoulderY - 0.02 * s && Math.cos(a) > 0.55) col = skinCol;
              const fc = g.colorFn ? g.colorFn(x, y, z, a) : null;
              if (fc) col = fc;
              if (quiltLines.length) {
                for (const ql of quiltLines) if (Math.abs(y - ql) < 0.002 * s) col = scaleRGB(g.col2, 0.9);
              }
              if (softFold) {
                shaded(col, foldShade(torsoFold(c, r.y, a)), out);
                return;
              }
            }
            out[0] = col[0];
            out[1] = col[1];
            out[2] = col[2];
          },
        },
      ),
    );
  };
  // Zusammenhängende Bereiche (Beinkleid, Oberteil, Haut) je eigenes Gitter mit eigener Gruppe und Oberfläche
  const legSurf = c.o.legs ? garmentSurf(c.o.legs) : SURF.cloth;
  const topSurf = c.o.body ? garmentSurf(c.o.body) : SURF.cloth;
  let i0 = 0;
  for (let i = 1; i <= rows.length; i++) {
    if (i < rows.length && rows[i].region === rows[i0].region) continue;
    const run = rows.slice(i0, i);
    // Anschluss an die vorige Zeile (gleiche Höhe an Schnitten, sonst die Zeile darunter)
    if (i0 > 0 && rows[i0 - 1].y !== rows[i0].y) run.unshift(rows[i0 - 1]);
    const reg = rows[i0].region;
    if (reg === 'skin') buildPart(run, c.skinGroup, c.skinTile, skinSurf(c), 32);
    else if (reg === 'top') buildPart(run, armorGroup >= 0 ? armorGroup : G_MATTE, armorGroup >= 0 ? armorTile : 0.03, topSurf);
    else buildPart(g.skirt ? run.filter((_, q) => q % 3 === 0 || q === run.length - 1) : run, G_MATTE, 0.03, legSurf, 24);
    i0 = i;
  }
  if (fineV) vNeckInsert(mb, c, kPoly);
}

/**
 * Mittel/Fein: V-Ausschnitt als Hauteinsatz knapp über dem Stoff mit sauberer Paspel an beiden Kanten (statt weicher
 * Vertexfarbe, die bei 28 Spalten verwaschen wirkt). Breite wie in Mittel: |x| < (y − vb) / vNeck · 0,035 · s.
 */
function vNeckInsert(mb: MeshBuilder, c: BodyBuildCtx, kPoly: number): void {
  const { bs, g, st } = c;
  const s = bs.s;
  const vb = g.neckY - g.vNeck;
  const lift = g.off + 0.0022 * s;
  const sec: Section = { y: 0, rx: 0, zf: 0, zb: 0, n: 2, bust: 0 };
  const P = new THREE.Vector3();
  // Winkel auf dem Querschnitt, an dem die Fläche die Breite x erreicht (Bisektion)
  const angleFor = (y: number, x: number) => {
    sectionAt(st, y, sec);
    let lo = 0, hi = PI / 2;
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2;
      if (sectionPoint(sec, m, lift, P).x * kPoly < x) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const halfW = (y: number) => ((y - vb) / g.vNeck) * 0.035 * s;
  const rows = mb.detail === 2 ? 6 : 4, cols = mb.detail === 2 ? 5 : 3;
  const yTop = g.neckY + 0.002 * s;
  const col: RGB = bs.scaled ? bs.belly : bs.skin;
  const pos = (i: number, j: number, out: THREE.Vector3) => {
    const y = lerp(vb, yTop, i / (rows - 1));
    const aE = angleFor(y, Math.max(1e-4, halfW(y)));
    sectionPoint(sectionAt(st, y, sec), lerp(-aE, aE, j / (cols - 1)), lift, out);
    out.x *= kPoly;
    out.z = out.z * kPoly - 0.004 * s;
    return out;
  };
  withSurf(mb, skinSurf(c), () =>
    mb.grid(rows, cols, false, pos, { group: c.skinGroup, uvTile: c.skinTile, color: col, skin: (i) => torsoSkin(bs, lerp(vb, yTop, i / (rows - 1))) }),
  );
  // Paspel entlang beider Kanten (dunkler Stoff), unten spitz zusammenlaufend
  const pip = scaleRGB(g.col, 0.8);
  withSurf(mb, c.o.body ? garmentSurf(c.o.body) : SURF.cloth, () => {
    for (const sd of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const n = mb.detail === 2 ? 6 : 3;
      for (let q = 0; q <= n; q++) {
        const y = lerp(vb - 0.002 * s, g.neckY, q / n);
        const a = sd * angleFor(y, Math.max(1e-4, halfW(y)));
        const p = sectionPoint(sectionAt(st, y, sec), a, lift + 0.0004 * s, new THREE.Vector3());
        p.x *= kPoly;
        p.z = p.z * kPoly - 0.004 * s;
        pts.push(p);
      }
      mb.sweep(pts, [[0.0024 * s, 0.0016 * s]], mb.detail === 2 ? 4 : 3, { color: pip, skins: pts.map((p) => torsoSkin(bs, p.y)), capStart: true });
    }
  });
}

export function buildNeck(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs } = c;
  const s = bs.s;
  const y0 = bs.shoulderY + 0.02 * s;
  const y1 = bs.chinY + 0.45 * bs.headH;
  const r = bs.rNeck;
  const N = tierOf(mb, 3, 6, 8);
  const seg = tierOf(mb, 6, 10, 16);
  const kp = polyK(seg) / polyK(10);
  const rings: Ring[] = [];
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    const y = lerp(y0, y1, t);
    const flare = 1 + 0.25 * (1 - smoothstep(0, 0.3, t));
    const zc = lerp(-0.012 * s, bs.head.c.z - bs.head.hd * 0.25, smoothstep(0.4, 1, t));
    let sk: SkinW;
    if (t < 0.25) sk = skin2(B.CHEST, B.NECK, t / 0.25);
    else if (t < 0.7) sk = skin1(B.NECK);
    else sk = skin2(B.NECK, B.HEAD, smoothstep(0.7, 1, t));
    // Fein: Kehlkopf/Halsmuskeln als leichte Ausformung vorn
    const fr = mb.detail === 2 && !bs.scaled ? 1 + 0.035 * Math.sin(t * PI) : 1;
    rings.push({ c: v3(0, y, zc), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * flare * kp, rv: r * 0.95 * flare * kp * fr, rvn: r * 1.05 * flare * kp, skin: sk });
  }
  withSurf(mb, skinSurf(c), () =>
    mb.tube(rings, seg, {
      group: c.skinGroup,
      uvTile: c.skinTile,
      color: (_i, _j, _x, _y, z, out) => {
        const col = bs.scaled && z > r * 0.3 ? mix(bs.skin, bs.belly, smoothstep(r * 0.3, r * 0.75, z)) : bs.skin;
        out[0] = col[0];
        out[1] = col[1];
        out[2] = col[2];
      },
      shadeBottom: 0.05,
    }),
  );
}

/** Hände je Detailstufe (Fäustling / einfache Finger / gegliederte Finger mit Nägeln) – siehe hands.ts */
export function buildHands(mb: MeshBuilder, c: BodyBuildCtx): void {
  buildHandsTiered(mb, c);
}

export function buildLegs(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, legs, g } = c;
  const s = bs.s;
  const dt = mb.detail;
  const legLen = bs.hipY - bs.ankleY;
  const trousers = legs.kind === 'trousers';
  // unter bodenlangen Gewändern genügt ein schlichtes Bein
  const hidden = !!g.skirt && g.skirt.hem < bs.kneeY - 0.1 * s;
  const seg = tierOf(mb, 6, 9, hidden ? 12 : 22);
  const kp = polyK(seg) / polyK(9);
  const legSurf = c.o.legs ? garmentSurf(c.o.legs) : SURF.cloth;
  const total = bs.thigh + bs.shin;
  // Stiefel: das Beinkleid steckt im Schaft (bleibt darin, kein Durchstechen)
  const bootTop = c.barefoot ? -Infinity : bootTopY(bs, c.o.feet?.kind);
  const inBoot = bootTop > -1e9;
  // Strecke bis zum sichtbaren Ende der Hose (Schaft bzw. Knöchel)
  const visEnd = inBoot ? bs.hipY - bootTop : total - 0.02 * s;
  // Profil: [Strecke unter der Hüfte, Radius, Faktor hinten (Gesäß, Wade), Faktor vorn]
  const rT = bs.rThigh;
  const P: [number, number, number, number][] = [
    [-0.72 * rT, rT * 0.72, 1, 1],
    [-0.36 * rT, rT * 0.94, 1, 1],
    [0, rT * 1.01, 1.02, 1],
    [0.14 * bs.thigh, rT * 1.02, 1.04, 1.02],
    [0.45 * bs.thigh, rT * 0.91, 1.03, 1.05],
    [0.86 * bs.thigh, bs.rKnee * 1.16, 1, 1.02],
    [bs.thigh, bs.rKnee * 1.02, 0.96, 1.05],
    [bs.thigh + 0.12 * bs.shin, bs.rKnee * 0.98, 1.1, 0.98],
    [bs.thigh + 0.32 * bs.shin, bs.rCalf, 1.24, 0.94],
    [bs.thigh + 0.7 * bs.shin, bs.rCalf * 0.7, 1.08, 0.98],
    [total, bs.rAnkle, 1, 1],
    [total + 0.02 * s, bs.rAnkle * 0.85, 1, 1],
    [total + 0.035 * s, 0, 1, 1],
  ];
  const at = (d: number): [number, number, number] => {
    if (d <= P[0][0]) return [P[0][1], 1, 1];
    for (let i = 0; i < P.length - 1; i++) {
      if (d > P[i + 1][0]) continue;
      const t = (d - P[i][0]) / (P[i + 1][0] - P[i][0]);
      const tt = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
      return [lerp(P[i][1], P[i + 1][1], tt), lerp(P[i][2], P[i + 1][2], tt), lerp(P[i][3], P[i + 1][3], tt)];
    }
    return [0, 1, 1];
  };
  const endD = legs.end * legLen;
  // ── Zeilen
  const ds: number[] = [];
  const add = (a: number, b: number, n: number) => {
    for (let q = 0; q < n; q++) ds.push(lerp(a, b, q / n));
  };
  const stop = [-0.72 * rT, 0, bs.thigh - 0.09 * s, bs.thigh + 0.08 * s, bs.thigh + 0.32 * bs.shin, total];
  const n = dt === 0 ? [1, 1, 1, 1, 2] : dt === 1 || hidden ? [1, 3, 3, 2, 3] : [2, 10, 12, 5, 13];
  for (let q = 0; q < n.length; q++) add(stop[q], stop[q + 1], n[q]);
  ds.push(total, total + 0.02 * s, total + 0.035 * s);
  if (inBoot && dt > 0) ds.push(visEnd - 0.012 * s, visEnd, visEnd + 0.006 * s);
  if (legs.end < 1) ds.push(endD, endD + 1e-6);
  ds.sort((a, b) => a - b);
  const split = legs.end < 1 ? ds.findIndex((d) => d > endD + 5e-7) : ds.length;
  const soft = trousers && dt === 2 && !hidden;
  const amp = 0.0115 * s;
  for (const side of [1, -1]) {
    const L = side === 1;
    const TH = L ? B.L_THIGH : B.R_THIGH;
    const SH = L ? B.L_SHIN : B.R_SHIN;
    const x = side * bs.hipX;
    const skinAt = (d: number): SkinW => skin2(TH, SH, smoothstep(bs.thigh * 0.85, bs.thigh + 0.12 * bs.shin, d));
    const point = (d: number, a: number, covered: boolean, lift: number, out: THREE.Vector3): THREE.Vector3 => {
      const [r0, kb, kf] = at(d);
      const ca = Math.cos(a), sa = Math.sin(a);
      let r = r0, back = kb, front = kf;
      if (covered && r0 > 0) {
        if (trousers) {
          // Hosenbein fällt unter dem Knie gerade
          const w = smoothstep(bs.thigh * 0.5, bs.thigh, d);
          r = lerp(r, Math.max(r, bs.rCalf * 0.98), w);
          back = lerp(back, 1.05, w);
          front = lerp(front, 1.02, w);
        }
        r += legs.off;
        if (trousers && dt > 0) {
          // Stoff staut sich über Schaft bzw. Knöchel
          const tc = (visEnd - d) / (0.09 * s);
          if (tc > 0) r += 0.011 * s * smoothstep(0, 0.3, tc) * (1 - smoothstep(0.3, 1.5, tc));
        }
        if (soft) {
          const f = legFold(c, side, d, a, visEnd);
          r += amp * f.e * (f.h - 0.5);
        }
        if (inBoot && d > visEnd - 0.002 * s) r = Math.min(r, bootShaftR(bs, legs.off, bs.hipY - d) * 0.88);
      }
      r = (r + (r > 0 ? lift : 0)) * kp;
      return out.set(x + side * ca * r, bs.hipY - d, sa * r * (sa > 0 ? front : back));
    };
    const part = (i0: number, i1: number, covered: boolean) => {
      const run = ds.slice(i0, i1);
      if (run.length < 2) return;
      const col = covered ? legs.col : bs.skin;
      withSurf(mb, covered ? legSurf : skinSurf(c), () =>
        mb.grid(run.length, seg, true, (q, j, out) => point(run[q], (j / seg) * PI * 2, covered, 0, out), {
          group: covered ? G_MATTE : c.skinGroup,
          uvTile: covered ? 0.03 : c.skinTile,
          skin: (q) => skinAt(run[q]),
          color: covered && soft ? (q, j, _x, _y, _z, out) => shaded(col, foldShade(legFold(c, side, run[q], (j / seg) * PI * 2, visEnd), 0.4), out) : col,
        }),
      );
    };
    part(0, split, true);
    if (split < ds.length) part(split, ds.length, false);
    const ring = (y: number, ru: number, rv: number): Ring => ({ c: v3(x, y, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: ru * kp, rv: rv * kp });
    if (trousers && dt === 2 && !hidden) {
      // Außennaht
      const pts: THREE.Vector3[] = [];
      const seamD: number[] = [];
      for (let q = 0; q <= 22; q++) seamD.push(lerp(0.02 * bs.thigh, visEnd - 0.01 * s, q / 22));
      for (const d of seamD) pts.push(point(d, 0, true, 0.0004 * s, new THREE.Vector3()));
      withSurf(mb, legSurf, () => mb.sweep(pts, [[0.0016 * s, 0.0011 * s]], 3, { color: scaleRGB(legs.col, 0.7), skins: seamD.map(skinAt) }));
    }
    if (trousers && dt > 0 && !inBoot) {
      const yH = bs.ankleY + 0.02 * s;
      const r = bs.rAnkle + legs.off + 0.01 * s;
      withSurf(mb, legSurf, () =>
        mb.tube([ring(yH + 0.03 * s, r * 0.96, r * 1.02), ring(yH + 0.026 * s, r * 1.04, r * 1.12), ring(yH + 0.002 * s, r * 1.04, r * 1.12), ring(yH, r, r * 1.08), ring(yH - 0.001 * s, r * 0.8, r * 0.85)], seg, { color: scaleRGB(legs.col, 0.9), skin: skin1(SH) }),
      );
    } else if (legs.kind === 'underpants' && !g.skirt && dt > 0) {
      const yH = bs.hipY - endD;
      const r = at(endD)[0] + legs.off + 0.003 * s;
      withSurf(mb, SURF.cloth, () =>
        mb.tube([ring(yH + 0.012 * s, r, r * 1.04), ring(yH, r, r * 1.04), ring(yH - 0.002 * s, r * 0.9, r * 0.94)], seg, { color: scaleRGB(legs.col, 0.9), skin: skin1(TH) }),
      );
    }
  }
}

export function buildSkirt(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, g } = c;
  const sk = g.skirt;
  if (!sk) return;
  const s = bs.s;
  const d = mb.detail;
  const top = sk.top;
  const hem = sk.hem;
  const long = top - hem > 0.45 * s;
  const hard = sk.metal || !!sk.scales;
  const cloth = !hard && !sk.strips;
  const N = tierOf(mb, 3, 6, long ? 16 : 10);
  // Borte am Saum (doppelte Zeile als scharfe Farbkante)
  const trimW = (long ? 0.042 : 0.026) * s;
  const ys: number[] = [];
  for (let q = 0; q <= N; q++) ys.push(lerp(top, hem, Math.pow(q / N, 0.9)));
  if (sk.trim && d > 0) {
    ys.push(hem + trimW + 1e-6, hem + trimW);
    ys.sort((a, b) => b - a);
  }
  const cols = tierOf(mb, 10, 20, cloth ? (long ? 84 : 64) : sk.strips ? 40 : 36);
  const kp = polyK(cols) / polyK(20);
  const skinFn = (_i: number, _j: number, x: number, y: number, _z: number): SkinW => skirtSkin(c, x, y, hem);
  const seed = bs.seed * 17;
  // Falten: lange Röcke tief und breit, Schöße eng und flach
  const pleats = Math.round((long ? 15 : 17) * clamp(bs.ws, 0.8, 1.25));
  const depthMax = (long ? 0.042 : 0.02) * s * Math.max(0.55, g.soft);
  const span = top - hem;
  // Lederstreifen (Fein): 10 Streifen mit Schlitzen, leicht unterschiedlich lang
  const strips = 10;
  const stripOf = (a: number) => {
    const u = ((a / (PI * 2)) * strips) % 1;
    return Math.min(u, 1 - u) * 2; // 0 an der Kante … 1 Mitte
  };
  const angleOf = (j: number, cc = cols) => (sk.split ? 0.08 + (j / cc) * (PI * 2 - 0.16) : (j / cc) * PI * 2); // vorne leicht geöffnet
  // unter Vorderborte und Stola liegt der Rock glatt
  const flat = long ? g.flat * 0.8 : 0;
  const foldAt = (y: number, a: number) => {
    const f = skirtFold(bs.seed, a, (top - y) / span, pleats);
    if (flat > 0) f.e *= smoothstep(flat * 0.35, flat, Math.min(a, PI * 2 - a));
    return f;
  };
  const point = (i: number, j: number, inset: number, out: THREE.Vector3, cc = cols, lining = false) => {
    let y = ys[i];
    const r = skirtSection(c, y);
    const a = angleOf(j, cc);
    const sa = Math.sin(a), ca = Math.cos(a);
    const ex = 2 / 2.3;
    const px = Math.sign(sa) * Math.pow(Math.abs(sa), ex);
    const pz = Math.sign(ca) * Math.pow(Math.abs(ca), ex);
    const t = (top - y) / span;
    let push = 0;
    if (lining && cloth) push = -depthMax * 0.42 * t;
    else if (cloth && d === 2) {
      const f = foldAt(y, a);
      push = depthMax * f.e * (f.h - 0.5) * lerp(0.35, 1, t);
      // Saum schwingt leicht
      if (i === ys.length - 1) y += 0.006 * s * (f.h - 0.5) * f.e;
    } else if (cloth && d === 1) push = depthMax * 0.55 * t * Math.sin(a * 7 + seed);
    else if (d === 2 && sk.strips) push = -0.5 * (1 - stripOf(a)) * (1 - stripOf(a)) * 0.014 * s * t;
    else if (d > 0) push = 0.006 * s * t * Math.sin(a * 9 + seed);
    const o = push - inset;
    // Fein: Saum gezackt (Kettenhemd) bzw. Streifen unterschiedlich lang
    if (d === 2 && i === ys.length - 1) {
      if (sk.metal) y -= 0.01 * s * Math.abs(((a / (PI * 2)) * 28) % 1 - 0.5) * 2;
      else if (sk.strips) y += 0.008 * s * Math.sin(Math.floor((a / (PI * 2)) * strips) * 2.3 + seed);
    }
    out.set(px * (r.rx + o) * kp, y, (pz >= 0 ? pz * (r.zf + o) : pz * (r.zb + o)) * kp - 0.004 * s);
    return out;
  };
  const surf = c.o.body ? garmentSurf(c.o.body) : SURF.cloth;
  // bestickte Borte (Stoff): eigene Zeilen unter der Schnittkante
  const band = cloth && !!sk.trim && d > 0;
  const iCut = band ? ys.findIndex((y) => y <= hem + trimW + 1e-7) : ys.length;
  const inTrim = (i: number) => !!sk.trim && d > 0 && ys[i] < hem + trimW + 5e-7;
  if (band) {
    const n = ys.length - iCut;
    // u in Bortenbreiten, auf ganze Rapporte gerundet (Rapport = 1,25 Breiten)
    const r = skirtSection(c, hem);
    const reps = Math.max(8, Math.round((PI * (r.rx + (r.zf + r.zb) / 2)) / (trimW * 1.25)));
    withSurf(mb, SURF.trim, () =>
      mb.grid(n, sk.split ? cols + 1 : cols, !sk.split, (i, j, out) => point(iCut + i, j, -0.0006 * s, out), {
        skin: skinFn,
        uv: (i, j) => [(j / cols) * reps * 1.25, (ys[iCut + i] - hem) / trimW],
        color: (i, j, _x, _y, _z, out) => shaded(sk.trim!, d === 2 ? foldShade(foldAt(ys[iCut + i], angleOf(j)), 0.46) : 1, out),
      }),
    );
  }
  withSurf(mb, surf, () => {
    mb.grid(band ? iCut : ys.length, sk.split ? cols + 1 : cols, !sk.split, (i, j, out) => point(i, j, 0, out), {
      group: sk.metal ? G_METAL : sk.scales ? G_SCALES : G_MATTE,
      uvTile: sk.metal ? 0.012 : sk.scales ? 0.2 : 0.03,
      skin: skinFn,
      jitter: cloth && d === 2 ? 0 : 0.03,
      color: (i, j, _x, _y, _z, out) => {
        let col = inTrim(i) ? sk.trim! : sk.col;
        const a = angleOf(j);
        let k = 1;
        if (sk.strips && i > 1) {
          if (d === 2) {
            const e = stripOf(a);
            if (e < 0.25) k = 0.62 + 0.38 * (e / 0.25);
          } else if (j % 4 === 0) k = 0.6;
        }
        if (cloth && d === 2) k = foldShade(foldAt(ys[i], a), 0.46);
        else if (cloth && d === 1) k = 1 + 0.09 * Math.sin(a * 7 + seed) * ((top - ys[i]) / span);
        col = scaleRGB(col, k);
        out[0] = col[0];
        out[1] = col[1];
        out[2] = col[2];
      },
    });
    // Innenseite (gröber – liegt innen; Fern ohne)
    if (d > 0) {
      const ic = d === 2 ? 28 : 10;
      const irows = d === 2 ? [0, Math.floor(ys.length * 0.4), Math.floor(ys.length * 0.75), ys.length - 1] : ys.map((_, i) => i);
      mb.grid(irows.length, sk.split ? ic + 1 : ic, !sk.split, (i, j, out) => point(irows[i], Math.round(((j * cols) / ic) * 1000) / 1000, (cloth ? 0.008 : 0.006) * s, out, cols, true), {
        group: sk.metal ? G_METAL : G_MATTE,
        skin: skinFn,
        orient: -1,
        color: scaleRGB(hard ? sk.col : g.col2, 0.4),
      });
    }
    // Fein: gerollter Saum und Ziernaht über der Borte
    if (d === 2 && cloth) {
      const n = cols;
      const ringAt = (i: number, lift: number, dy: number) => {
        const ring: THREE.Vector3[] = [];
        for (let j = 0; j <= n; j++) ring.push(point(i, sk.split ? j : j % cols, -lift, new THREE.Vector3()).add(v3(0, dy, 0)));
        return ring;
      };
      const h0 = ringAt(ys.length - 1, 0.0012 * s, 0.002 * s);
      mb.sweep(h0, [[0.0028 * s, 0.0028 * s]], 4, { color: scaleRGB(sk.trim ?? sk.col, 0.86), skins: h0.map((p) => skirtSkin(c, p.x, p.y, hem)) });
      if (sk.trim) {
        const i = ys.findIndex((y) => y <= hem + trimW + 1e-7);
        const h1 = ringAt(i, 0.0008 * s, 0);
        mb.sweep(h1, [[0.0017 * s, 0.0017 * s]], 3, { color: mix(sk.trim, [1, 0.92, 0.7], 0.25), skins: h1.map((p) => skirtSkin(c, p.x, p.y, hem)) });
      }
    }
  });
}

// ───────────────────────────── Umhang ─────────────────────────────

/**
 * Halbe Breite der Rückenbahn des Umhangs auf Höhe y: an den Schultern knapp schulterbreit (die Arme bleiben frei),
 * zum Saum hin weiter; über einem Rock (`skirtFlare`) zusätzlich ausgestellt.
 */
export function cloakPanelHalfWidth(bs: BodySpec, y: number, skirtFlare = 0): number {
  const yy = Math.min(y, bs.shoulderY - 0.012 * bs.s);
  return bs.shoulderX + 0.012 * bs.s + (bs.shoulderY - yy) * 0.085 + (yy < bs.hipY ? skirtFlare * (bs.hipY - yy) * 0.3 : 0);
}

const _cap = new THREE.Vector3();

export function buildCloak(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, o, g, st } = c;
  const cl = o.cloak;
  if (!cl) return;
  const s = bs.s;
  const T = bs.shoulderY - bs.hipY;
  const dt = mb.detail;
  const seed = bs.seed * 13;
  const tail = bs.race.features.tail ? 0.05 * s : 0;
  const skirtOut = g.skirt ? g.skirt.flare : 0;
  const shR = bs.shoulderX + bs.rUArm * 1.3 + g.sleeveOff + 0.02 * s;
  // Aufbau: ein Schulterkragen liegt auf Nacken und Schultern (Hülle aus Rumpf und Schulterkugeln), darunter fällt
  // eine Rückenbahn in tiefen Falten bis zum Saum. Die Arme bleiben frei.
  const yTop = bs.shoulderY + 0.05 * s;
  const yCap = bs.shoulderY - 0.125 * s; // Saum des Schulterkragens
  const yBack = yCap + 0.05 * s; // Ansatz der Rückenbahn (unter dem Kragen)
  const yHem = bs.shoulderY - cl.length * (bs.shoulderY - 0.1 * bs.H);
  const cols = tierOf(mb, 8, 16, 40);

  /** Faltenwurf quer über die Bahn (u = −1 … 1): wenige breite Falten, fein dazu schmale, unregelmäßige */
  const wave = (u: number) => (dt === 2 ? 0.62 * Math.sin(u * 8.5 + seed) + 0.38 * Math.sin(u * 17 + seed * 1.9) : Math.sin(u * 8.5 + seed));

  // ── Schulterkragen: vom Hals über die Schulterkugel, vorn offen
  const capOff = Math.max(g.off, g.sleeveOff + (g.puff ? 0.014 * s : 0.004 * s)) + 0.008 * s;
  const drape = shoulderDrape(bs, st, capOff);
  const RC = tierOf(mb, 4, 6, 12);
  const capYs: number[] = [];
  // oben dicht: dort läuft der Stoff fast waagrecht nach außen
  for (let q = 0; q < RC; q++) capYs.push(lerp(yTop, yCap, Math.pow(q / (RC - 1), 1.15)));
  const capPoint = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const y = capYs[i];
    const t = i / (RC - 1);
    const u = (j / cols) * 2 - 1;
    // vorn vom Schlüsselbein schräg zur Seite geschnitten
    const a = PI + u * lerp(2.62, 2.0, smoothstep(0, 1, t));
    const f = dt === 0 ? 0 : (0.5 + 0.5 * Math.sin(u * 15 + seed * 0.7)) * (dt === 2 ? 0.011 : 0.007) * s * t * t;
    const r = drape(y, a) - inset + f + 0.006 * s * smoothstep(0.6, 1, t);
    return out.set(Math.sin(a) * r, y, Math.cos(a) * r - 0.004 * s);
  };
  const capSkin = (i: number, j: number): SkinW => {
    const p = capPoint(i, j, 0, _cap);
    return drapeSkin(bs, p.x, p.y);
  };

  // ── Rückenbahn: liegt auf einer Hüllkurve um Rücken, Arme und Rock; ihre Breite bestimmt der Bogen
  const N = tierOf(mb, 4, 7, 12);
  const ys: number[] = [];
  for (let q = 0; q <= N; q++) ys.push(lerp(yBack, yHem, Math.pow(q / N, 1.1)));
  const prof = (y: number) => {
    const yy = Math.min(y, bs.shoulderY - 0.012 * s);
    const sec = sectionAt(st, Math.max(yy, bs.crotchY));
    const d = bs.shoulderY - yy;
    const rx = Math.max(bs.shoulderW + 0.05 * s + d * 0.08, shR + 0.005 * s + d * 0.08, sec.rx + g.off + 0.05 * s, yy < bs.hipY ? legEnvelope(bs, yy) + 0.06 * s + skirtOut * (bs.hipY - yy) * 0.5 : 0);
    const zb = Math.max(bs.dChestB + 0.04 * s + d * 0.12, sec.zb + g.off + 0.05 * s + tail * smoothstep(bs.hipY + 0.2 * T, bs.hipY, yy), yy < bs.hipY ? bs.dHipB + 0.06 * s + (bs.hipY - yy) * (0.12 + skirtOut * 0.5) + tail : 0);
    // halbe Breite der Bahn: an den Schultern knapp schulterbreit, zum Saum hin weiter
    const w = cloakPanelHalfWidth(bs, yy, skirtOut);
    // oben dichter am Rücken, damit der Ansatz unter dem Kragen verschwindet
    return { rx, zb: zb * lerp(0.9, 1, smoothstep(0, 0.12 * s, yBack - y)), arc: Math.asin(Math.min(0.96, w / rx)) };
  };
  const depthAt = (y: number) => Math.pow(smoothstep(yBack, yHem, y), 0.75);
  // Stoffnetz (swing.ts): am Kragensaum befestigt, darunter frei
  const patch = bs.swing.patch('cloak', () => {
    const yA = yCap - 0.012 * s, rows = clamp(Math.round((yA - yHem) / (0.27 * s)), 2, 4), C = 5;
    const rest: THREE.Vector3[] = [];
    for (let r = 0; r <= rows; r++) {
      const y = lerp(yA, yHem, r / rows), p = prof(y);
      for (let q = 0; q < C; q++) {
        const a = PI + ((q / (C - 1)) * 2 - 1) * p.arc;
        rest.push(v3(Math.sin(a) * p.rx, y, Math.cos(a) * p.zb - 0.01 * s));
      }
    }
    return { kind: 'cloak', cols: C, rows, rest, follow: () => skin1(B.CHEST), hang: 1, stiff: 1, air: 1, damp: 1.4, pad: 0.022 * s, reach: 1.3 };
  });
  if (patch) bs.swing.body ??= swingBody(bs, o);
  const chestSkin = skin1(B.CHEST);
  const skinFn = (i: number, j: number): SkinW => (patch ? swingSkin(patch, (j / cols) * (patch.cols - 1), swingRow(patch, ys[i]), chestSkin) : chestSkin);
  const point = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const y = ys[i];
    const p = prof(y);
    const u = (j / cols) * 2 - 1;
    const a = PI + u * p.arc;
    const depth = depthAt(y);
    const w = dt === 0 ? 0 : wave(u);
    // Falten: zum Saum hin tiefer; Faltenrücken hängen dort etwas tiefer als die Täler (kein Lineal-Saum)
    const fold = 1 + (dt === 2 ? 0.12 : 0.105) * depth * w;
    const hang = 0.014 * s * w * depth * depth;
    out.set(Math.sin(a) * (p.rx - inset) * fold, y - hang, Math.cos(a) * (p.zb - inset) * fold - 0.01 * s);
    // Ansatz steckt unter dem Kragen
    if (y > yCap - 0.03 * s) {
      const lim = drape(y, Math.atan2(out.x, out.z)) - 0.005 * s - inset;
      const r = Math.hypot(out.x, out.z);
      const k = lerp(1, Math.min(1, lim / r), smoothstep(yCap - 0.03 * s, yCap, y));
      out.x *= k;
      out.z *= k;
    }
    return out;
  };
  /** Stofffarbe mit Faltenschatten: Rücken heller, Täler dunkler; unter dem Kragen und am Saum etwas dunkler */
  const shade = (i: number, j: number, out: number[]) => {
    const y = ys[i];
    const depth = depthAt(y);
    const k = (1 + 0.23 * wave((j / cols) * 2 - 1) * depth) * lerp(0.84, 1, smoothstep(0, 0.1 * s, yCap - y)) * lerp(1, 0.93, depth * depth);
    out[0] = cl.c1[0] * k;
    out[1] = cl.c1[1] * k;
    out[2] = cl.c1[2] * k;
  };
  const edgeCol = scaleRGB(cl.c1, 0.8);
  withSurf(mb, SURF.cloth, () => {
    // Rückenbahn außen und Futter (gleiche Falten, knapp dahinter)
    mb.grid(ys.length, cols + 1, false, (i, j, out) => point(i, j, 0, out), {
      color: dt > 0 ? (i, j, _x, _y, _z, out) => shade(i, j, out) : scaleRGB(cl.c1, 0.96),
      skin: skinFn,
      jitter: 0.04,
      uvTile: 0.03,
    });
    mb.grid(ys.length, cols + 1, false, (i, j, out) => point(i, j, 0.005 * s, out), { color: cl.c2, skin: skinFn, orient: -1 });
    // Schulterkragen
    mb.grid(RC, cols + 1, false, (i, j, out) => capPoint(i, j, 0, out), {
      color: (i, j, _x, _y, _z, out) => shaded(cl.c1, dt === 0 ? 1 : 1 + (0.5 * Math.sin(((j / cols) * 2 - 1) * 15 + seed * 0.7) - 0.3) * 0.22 * Math.pow(i / (RC - 1), 2), out),
      skin: capSkin,
      uvTile: 0.03,
    });
    if (dt > 0) {
      // Kanten: Kragensaum, Seitenkanten der Bahn (schließen den Spalt zum Futter), Saum
      const capHem: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) capHem.push(capPoint(RC - 1, j, 0.001 * s, new THREE.Vector3()));
      if (dt === 2) {
        // bestickte Borte am Kragensaum
        const reps = 26;
        const n = 2;
        withSurf(mb, SURF.trim, () =>
          mb.grid(n + 1, cols + 1, false, (i, j, out) => {
            const a = capPoint(RC - 2, j, -0.0012 * s, new THREE.Vector3()), b = capPoint(RC - 1, j, -0.0012 * s, new THREE.Vector3());
            return out.copy(a).lerp(b, lerp(0.05, 1, i / n));
          }, { skin: (_i, j) => capSkin(RC - 1, j), color: cl.c1, uv: (i, j) => [(j / cols) * reps * 1.25, 1 - i / n] }),
        );
      }
      mb.sweep(capHem, [[0.0036 * s, 0.0036 * s]], dt === 2 ? 5 : 3, { color: edgeCol, skins: capHem.map((_, j) => capSkin(RC - 1, j)) });
      // Seitenkanten nur in der feinen Stufe (der Spalt zum Futter ist aus der Ferne nicht zu sehen)
      for (const j of dt === 2 ? [0, cols] : []) {
        const edge = ys.map((_, i) => point(i, j, 0.0025 * s, new THREE.Vector3()));
        mb.sweep(edge, [[0.0035 * s, 0.0035 * s]], 3, { color: edgeCol, skins: ys.map((_, i) => skinFn(i, j)) });
      }
      // Saum (Fein: breite Borte mit Ziernaht)
      const hem: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) hem.push(point(ys.length - 1, j, 0.0025 * s, new THREE.Vector3()));
      mb.sweep(hem, [[0.004 * s, dt === 2 ? 0.006 * s : 0.004 * s]], 4, { color: edgeCol, skins: hem.map((_, j) => skinFn(ys.length - 1, j)) });
      if (dt === 2) {
        const yS = ys[ys.length - 1] + 0.035 * s;
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= cols; j++) {
          // Ziernaht oberhalb des Saums: Punkt auf dem Umhang zwischen den beiden letzten Reihen
          const a0 = point(ys.length - 2, j, -0.0012 * s, new THREE.Vector3());
          const a1 = point(ys.length - 1, j, -0.0012 * s, new THREE.Vector3());
          pts.push(a0.lerp(a1, clamp((ys[ys.length - 2] - yS) / Math.max(1e-6, ys[ys.length - 2] - ys[ys.length - 1]), 0, 1)));
        }
        mb.sweep(pts, [[0.0014 * s, 0.0014 * s]], 3, { color: mix(cl.c3, cl.c1, 0.35), skins: pts.map((_, j) => skinFn(ys.length - 1, j)) });
      }
    }
    // Kragenwulst
    const col: THREE.Vector3[] = [];
    for (let j = 0; j <= cols; j++) col.push(capPoint(0, j, -0.004 * s, new THREE.Vector3()).add(v3(0, -0.004 * s, 0)));
    mb.sweep(col, [[0.0105 * s, 0.009 * s]], tierOf(mb, 3, 5, 8), { color: scaleRGB(cl.c1, 0.92), skin: skin2(B.CHEST, B.NECK, 0.15), capStart: true, capEnd: true });
    // Fibel (Fern ohne) und Schnur zur Gegenseite
    if (dt > 0) {
      const P = v3(0.05 * s, bs.shoulderY + 0.015 * s, sectionAt(st, bs.shoulderY).zf * 0.85 + 0.01 * s);
      mb.sweep([P, v3(-0.05 * s, bs.shoulderY + 0.02 * s, P.z - 0.004 * s), col[0].clone()], [[0.003 * s, 0.003 * s]], 4, { color: scaleRGB(cl.c3, 0.7), skin: skin1(B.CHEST) });
      withSurf(mb, SURF.metal, () => {
        if (dt === 2) {
          // Ringfibel mit Nadel und Steinbesatz
          const ring: THREE.Vector3[] = [];
          for (let q = 0; q <= 16; q++) {
            const a = (q / 16) * PI * 2;
            ring.push(v3(P.x + Math.cos(a) * 0.016 * s, P.y + Math.sin(a) * 0.016 * s, P.z + 0.002 * s));
          }
          mb.sweep(ring, [[0.0035 * s, 0.0035 * s]], 5, { group: G_METAL, color: cl.c3, skin: skin1(B.CHEST) });
          mb.sweep([v3(P.x - 0.024 * s, P.y - 0.006 * s, P.z + 0.003 * s), v3(P.x + 0.026 * s, P.y + 0.009 * s, P.z + 0.003 * s)], [[0.0016 * s, 0.0016 * s], [0.0006 * s, 0.0006 * s]], 4, { group: G_METAL, color: scaleRGB(cl.c3, 0.85), skin: skin1(B.CHEST) });
          mb.ellipsoid(v3(P.x, P.y + 0.016 * s, P.z + 0.004 * s), 0.004 * s, 0.004 * s, 0.003 * s, 3, 6, { group: G_METAL, color: mix(cl.c3, [1, 1, 1], 0.25), skin: skin1(B.CHEST) });
        } else mb.ellipsoid(P, 0.016 * s, 0.016 * s, 0.006 * s, 3, 10, { group: G_METAL, color: cl.c3, skin: skin1(B.CHEST) });
      });
    }
  });
}

// ───────────────────────────── Amulett ─────────────────────────────

export function buildAmulet(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, o, st, g } = c;
  const am = o.amulet;
  // Fern: Anhänger ist nur wenige Pixel groß
  if (!am || mb.detail === 0) return;
  const prevSurf = mb.surface;
  mb.surface = am.id === 'amulet_bone' ? SURF.bone : SURF.metal;
  const s = bs.s;
  const pts: THREE.Vector3[] = [];
  const yP = bs.chestY + 0.035 * s;
  for (let q = 0; q <= 14; q++) {
    const u = (q / 14) * 2 - 1;
    const a = u * 2.2;
    const y = lerp(yP, bs.shoulderY + 0.035 * s, Math.pow(Math.abs(u), 0.7));
    const p = sectionPoint(sectionAt(st, y), a, topOff(c, y) + 0.004 * s, new THREE.Vector3());
    p.z -= 0.004 * s;
    pts.push(p);
  }
  if (mb.detail === 2) {
    // Kette aus Gliedern (abwechselnd hell/dunkel)
    mb.sweep(pts, [[0.0024 * s, 0.0024 * s]], 5, { group: am.id === 'amulet_bone' ? G_MATTE : G_METAL, color: am.c2, cols: pts.map((_, q) => (q % 2 ? scaleRGB(am.c2, 0.75) : am.c2)), skin: skin1(B.CHEST) });
  } else mb.sweep(pts, [[0.0022 * s, 0.0022 * s]], 4, { color: am.c2, skin: skin1(B.CHEST) });
  const P = pts[7].clone().add(v3(0, -0.018 * s, 0.006 * s + bs.bust * 0.6));
  const star = am.id.startsWith('amulet_star');
  if (star) {
    mb.ellipsoid(P, 0.016 * s, 0.016 * s, 0.006 * s, 3, 10, { group: G_METAL, color: am.c2, skin: skin1(B.CHEST) });
    mb.ellipsoid(P.clone().add(v3(0, 0, 0.004 * s)), 0.009 * s, 0.009 * s, 0.006 * s, 3, 8, { group: G_GLOW, color: am.c1, skin: skin1(B.CHEST) });
  } else if (am.id === 'holy_symbol' || am.id === 'amulet_dawn' || am.id === 'amulet_protection') {
    // Medaillon: Sonnenscheibe mit Strahlen (heiliges Symbol) bzw. Scheibe mit Edelstein (magische Amulette)
    const sk = skin1(B.CHEST);
    mb.ellipsoid(P, 0.018 * s, 0.018 * s, 0.005 * s, 3, 12, { group: G_METAL, color: am.c1, skin: sk });
    if (am.id === 'holy_symbol') {
      for (let r = 0; r < 10; r++) {
        const a = (r / 10) * PI * 2;
        const d = v3(Math.cos(a), Math.sin(a), 0);
        mb.sweep([P.clone().addScaledVector(d, 0.016 * s), P.clone().addScaledVector(d, (r % 2 ? 0.026 : 0.031) * s)], [[0.004 * s, 0.002 * s], [0.0008 * s, 0.0008 * s]], 3, { group: G_METAL, color: am.c1, skin: sk });
      }
      mb.ellipsoid(P.clone().add(v3(0, 0, 0.004 * s)), 0.008 * s, 0.008 * s, 0.003 * s, 2, 8, { group: G_METAL, color: mix(am.c1, [1, 1, 1], 0.3), skin: sk });
    } else {
      const gem: RGB = am.id === 'amulet_dawn' ? [1.2, 0.42, 0.16] : [0.35, 0.6, 1.25];
      mb.ellipsoid(P.clone().add(v3(0, 0, 0.004 * s)), 0.009 * s, 0.009 * s, 0.005 * s, 3, 8, { group: G_GLOW, color: gem, skin: sk });
    }
  } else if (am.id === 'pendant_oak') {
    mb.sweep([P.clone().add(v3(0, 0.014 * s, 0)), P, P.clone().add(v3(0, -0.018 * s, 0))], [[0.003 * s, 0.008 * s], [0.003 * s, 0.013 * s], [0.002 * s, 0.001 * s]], 6, { group: G_METAL, color: am.c1, skin: skin1(B.CHEST), up: v3(0, 0, 1) });
  } else {
    // Knochen / Zahn
    mb.surface = SURF.bone;
    mb.sweep([P.clone().add(v3(0, 0.012 * s, 0)), P, P.clone().add(v3(0.006 * s, -0.022 * s, 0.002 * s))], [[0.006 * s, 0.005 * s], [0.0065 * s, 0.0055 * s], [0.001 * s, 0.001 * s]], 6, { color: am.c1, skin: skin1(B.CHEST) });
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Schwanz ─────────────────────────────

export function tailPath(bs: BodySpec): THREE.Vector3[] | null {
  if (!bs.race.features.tail) return null;
  const s = bs.s;
  const dragon = bs.race.id === 'dragonborn';
  const len = (dragon ? 0.95 : 0.85) * s * bs.opt('tailLength', 1);
  const base = v3(0, bs.hipY + 0.02 * s, -bs.dHipB * 0.55);
  const pts: THREE.Vector3[] = [];
  const N = 12;
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    let p: THREE.Vector3;
    if (dragon) {
      const drop = Math.min(bs.hipY - 0.06 * s, len * 0.72);
      p = v3(Math.sin(t * 2.2) * 0.04 * s, base.y - drop * Math.pow(t, 0.9), base.z - len * (0.25 + 0.75 * t) * t * 0.95);
    } else {
      p = v3(Math.sin(t * 3.2) * 0.07 * s * t, base.y - Math.min(bs.hipY - 0.15 * s, len * 0.6) * Math.sin(Math.min(1, t * 1.25) * PI * 0.5) + Math.max(0, t - 0.75) * 0.6 * len, base.z - len * 0.55 * t - 0.05 * s * Math.sin(t * PI));
    }
    pts.push(p);
  }
  return pts;
}

export function buildTail(mb: MeshBuilder, c: BodyBuildCtx, pathIn: THREE.Vector3[] | null): void {
  const { bs } = c;
  if (!pathIn) return;
  let path = pathIn;
  const s = bs.s;
  const dragon = bs.race.id === 'dragonborn';
  const d = mb.detail;
  // Fern: jeder zweite Pfadpunkt
  if (d === 0) path = path.filter((_, q) => q % 2 === 0 || q === pathIn.length - 1);
  const N = path.length - 1;
  const r0 = dragon ? 0.075 * s : 0.017 * s;
  const radii: [number, number][] = path.map((_, q) => {
    const t = q / N;
    const r = r0 * (dragon ? 1 - t * 0.85 : 1 - t * 0.45);
    return [r, r];
  });
  const skins: SkinW[] = path.map((_, q) => {
    const t = q / N;
    if (t < 0.15) return skin2(B.HIPS, B.TAIL1, t / 0.15);
    if (t < 0.45) return skin2(B.TAIL1, B.TAIL2, smoothstep(0.15, 0.45, t));
    if (t < 0.8) return skin2(B.TAIL2, B.TAIL3, smoothstep(0.45, 0.8, t));
    return skin1(B.TAIL3);
  });
  const prevSurf = mb.surface;
  mb.surface = skinSurf(c);
  mb.sweep(path, radii, dragon ? tierOf(mb, 6, 10, 16) : tierOf(mb, 4, 6, 9), {
    group: c.skinGroup,
    uvTile: c.skinTile,
    skins,
    capEnd: !dragon ? false : true,
    color: (_i, _j, _x, y, _z, out) => {
      void y;
      out[0] = bs.skin[0];
      out[1] = bs.skin[1];
      out[2] = bs.skin[2];
    },
  });
  if (dragon && bs.optS('crest', 'spikes') !== 'none' && d > 0) {
    for (let q = 1; q < N - 1; q += 2) {
      const p = path[q];
      const r = radii[q][0];
      const d = path[q + 1].clone().sub(path[q - 1]).normalize();
      const up = v3(0, 1, 0).addScaledVector(d, -d.y).normalize();
      const base = p.clone().addScaledVector(up, r * 0.85);
      mb.sweep([base, base.clone().addScaledVector(up, r * 0.6 + 0.01 * s).addScaledVector(d, 0.01 * s)], [[0.004 * s, r * 0.35], [0.0005 * s, 0.002 * s]], 4, {
        color: mix(scaleRGB(bs.skin, 0.75), bs.horn, 0.4),
        skin: skins[q],
        up: d,
        capStart: true,
      });
    }
  }
  if (!dragon) {
    // Spitze (Pik)
    const end = path[N];
    const dir = end.clone().sub(path[N - 1]).normalize();
    const side = v3(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    const pts = [end.clone().addScaledVector(dir, -0.01 * s), end.clone().addScaledVector(dir, 0.025 * s), end.clone().addScaledVector(dir, 0.06 * s)];
    mb.sweep(pts, [[0.012 * s, 0.006 * s], [0.03 * s, 0.006 * s], [0.0005 * s, 0.001 * s]], tierOf(mb, 4, 6, 8), { group: c.skinGroup, color: scaleRGB(bs.skin, 0.85), skin: skin1(B.TAIL3), up: side, capStart: true });
  }
  mb.surface = prevSurf;
}

