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

import { torsoStations, torsoSkin, sectionAt, sectionPoint, skirtSection, skirtSkin, legEnvelope, type Section } from './body_section';
import { deriveGarment, deriveLegs, type Garment, type LegWear } from './body_garment';
import { bootShaftR, bootTopY, buildFeet } from './body_feet';
import { buildGarmentExtras } from './garment_extras';

export { torsoStations, sectionAt, sectionPoint, torsoSkin, legEnvelope, skirtSection, skirtSkin, type Section } from './body_section';
export { deriveGarment, deriveLegs, type Garment, type LegWear } from './body_garment';
export { buildFeet } from './body_feet';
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
    if (d === 1 && gap > 0.09 * s) ys.push((st[i].y + st[i + 1].y) / 2);
    if (d === 2) {
      const n = gap > 0.09 * s ? 3 : gap > 0.03 * s ? 2 : 1;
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
  const cols = tierOf(mb, 10, 16, 28);
  // Querschnitt so weiten, dass die Fläche (Silhouette) der von Mittel entspricht
  const kPoly = polyK(cols) / polyK(16);
  const skinCol = bs.skin;
  const legOff = g.skirt ? Math.min(legs.off, g.off * 0.3) : legs.off;
  const off = (r: Row) => (r.region === 'top' ? g.off : r.region === 'leg' ? legOff * (r.y < bs.crotchY ? 0.5 : 1) : 0);
  const armorGroup = g.metalTorso ? G_METAL : g.scaleTorso ? G_SCALES : -1;
  // Schuppen ≈ 2,5 cm breit (8 Schuppen je Texturkachel)
  const armorTile = g.metalTorso ? 0.012 : 0.2;
  const legCol = legs.col;
  // Fein: Stoff staut sich über dem Gürtel (Taille) in weichen Falten
  const foldY = bs.hipY + 0.2 * (bs.shoulderY - bs.hipY);
  const softFold = d === 2 && !g.metalTorso && !g.scaleTorso;
  const fold = (r: Row, a: number) => {
    if (!softFold || r.region !== 'top') return 0;
    const w = Math.exp(-Math.pow((r.y - foldY - 0.03 * s) / (0.035 * s), 2));
    return w * 0.0045 * s * (0.6 + 0.4 * Math.sin(a * 7 + 1.3)) * Math.max(0, Math.sin(a * 11 + bs.seed * 6));
  };
  // V-Ausschnitt als Einsatz ab Mittel (Fern: Vertexfarbe)
  const fineV = d > 0 && g.vNeck > 0 && !g.colorFn && !g.metalTorso && !g.scaleTorso;
  // Vertexfarbe nur noch, wo kein Einsatz entsteht; Fern ohne (die Farbfläche wäre bei 10 Spalten viel zu groß)
  const vertexV = g.vNeck > 0 && !fineV && (d > 0 || !!g.colorFn);
  const buildPart = (sel: Row[], group: number, tile: number, surf: number) => {
    if (sel.length < 2) return;
    withSurf(mb, surf, () =>
      mb.grid(
        sel.length,
        cols,
        true,
        (i, j, out) => {
          const r = sel[i];
          const a = (j / cols) * PI * 2;
          sectionPoint(r.sec, a, off(r) + fold(r, a), out);
          out.x *= kPoly;
          out.z = out.z * kPoly - 0.004 * s;
        },
        {
          group,
          uvTile: tile,
          skin: (i) => torsoSkin(bs, sel[i].y),
          jitter: 0.02,
          color: (i, j, x, y, z, out) => {
            const r = sel[i];
            const a = (j / cols) * PI * 2;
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
              // Faltentiefe etwas dunkler
              const f = fold(r, a);
              if (f > 0) col = scaleRGB(col, 1 - 0.1 * (1 - f / (0.0045 * s)));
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
    if (reg === 'skin') buildPart(run, c.skinGroup, c.skinTile, skinSurf(c));
    else if (reg === 'top') buildPart(run, armorGroup >= 0 ? armorGroup : G_MATTE, armorGroup >= 0 ? armorTile : 0.03, topSurf);
    else buildPart(run, G_MATTE, 0.03, legSurf);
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
  const lift = g.off + 0.0012 * s;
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

export function buildArms(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const len = bs.uArm + bs.fArm;
  const seg = tierOf(mb, 6, 8, 12);
  const kp = polyK(seg) / polyK(8);
  const sleeveSurf = g.metalTorso ? SURF.metal : g.scaleTorso ? SURF.scales : SURF.cloth;
  for (const side of [1, -1]) {
    const L = side === 1;
    const UA = L ? B.L_UARM : B.R_UARM;
    const FA = L ? B.L_FARM : B.R_FARM;
    const x = side * bs.shoulderX;
    const z0 = -0.012 * s;
    const top = bs.shoulderY;
    const rD = bs.rUArm * 1.22;
    // Profil: [dy, r] (Schulterkappe → Oberarm → Ellbogen → Unterarm → Handgelenk → Abschluss in der Hand).
    // Die Kappe liegt flach und nach innen versetzt auf der Schulter (Deltamuskel geht in den Trapez über) und ragt
    // kaum über die Schulterlinie des Rumpfes (kein „Schulterpolster“).
    let prof: [number, number][] = [
      [rD * 0.32, 0],
      [rD * 0.27, rD * 0.6],
      [rD * 0.15, rD * 0.88],
      [0, rD],
      [-0.2 * bs.uArm, bs.rUArm * 1.1],
      [-0.45 * bs.uArm, bs.rUArm],
      [-0.86 * bs.uArm, bs.rElbow * 1.18],
      [-bs.uArm, bs.rElbow * 1.02],
      [-bs.uArm - 0.1 * bs.fArm, bs.rElbow * 1.08],
      [-bs.uArm - 0.3 * bs.fArm, bs.rFArm],
      [-bs.uArm - 0.75 * bs.fArm, bs.rFArm * 0.72],
      [-bs.uArm - bs.fArm, bs.rWrist],
      // Abschluss rasch verjüngt: liegt ganz in der Hand (keine Zacken am Handgelenk)
      [-bs.uArm - bs.fArm - 0.012 * s, bs.rWrist * 0.6],
      [-bs.uArm - bs.fArm - 0.02 * s, 0],
    ];
    if (d === 0) prof = [0, 2, 3, 5, 7, 9, 11, 13].map((i) => prof[i]);
    else if (d === 2) {
      // Zwischenringe (weich interpoliert) im Ober- und Unterarm
      const out: [number, number][] = [];
      for (let q = 0; q < prof.length; q++) {
        out.push(prof[q]);
        const nx = prof[q + 1];
        if (!nx || q < 3 || q >= prof.length - 3) continue;
        const gap = prof[q][0] - nx[0];
        const n = gap > 0.1 * s ? 3 : gap > 0.04 * s ? 2 : 1;
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const tt = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
          out.push([lerp(prof[q][0], nx[0], t), lerp(prof[q][1], nx[1], tt)]);
        }
      }
      prof = out;
    }
    // Ärmel-Schnitt einfügen
    type R = { dy: number; r: number; region: 'sleeve' | 'under' | 'skin' };
    const rows: R[] = [];
    const fracOf = (dy: number) => -dy / len;
    const sleeveEnd = g.sleeveEnd;
    const underEnd = g.underEnd;
    const regionOf = (f: number): R['region'] => (f < sleeveEnd || (sleeveEnd > 0 && f < 0)) ? 'sleeve' : f < underEnd ? 'under' : 'skin';
    const cutsF: number[] = [];
    if (sleeveEnd > 0 && sleeveEnd < 1) cutsF.push(sleeveEnd);
    if (underEnd > sleeveEnd && underEnd < 1) cutsF.push(underEnd);
    const radiusAt = (dy: number) => {
      for (let q = 0; q < prof.length - 1; q++) {
        if (dy <= prof[q][0] && dy >= prof[q + 1][0]) return lerp(prof[q][1], prof[q + 1][1], (dy - prof[q][0]) / (prof[q + 1][0] - prof[q][0]));
      }
      return 0;
    };
    const pts: [number, number][] = [...prof];
    for (const cf of cutsF) {
      const dy = -cf * len;
      const r = radiusAt(dy);
      pts.push([dy, r], [dy - 1e-6, r]);
    }
    // Fein: Stoff staut sich in der Ellenbeuge und über dem Ärmelende (kleine Wülste)
    const wr: number[] = [];
    if (d === 2 && sleeveEnd > 0.6 && !g.metalTorso && !g.scaleTorso) {
      for (const k of [-0.06, -0.02, 0.02, 0.06]) wr.push(-bs.uArm + k * s * 1.4);
      if (!g.wideSleeve) for (const k of [0.035, 0.06]) wr.push(-sleeveEnd * len + k * s);
      for (const dy of wr) if (dy > -sleeveEnd * len) pts.push([dy, radiusAt(dy)]);
    }
    pts.sort((a, b) => b[0] - a[0]);
    for (const [dy, r] of pts) {
      let region: R['region'] = regionOf(fracOf(dy));
      if (sleeveEnd === 0 && dy > 0) region = 'skin';
      rows.push({ dy, r, region });
    }
    const offOf = (row: R) => {
      if (row.r === 0) return 0;
      if (row.region === 'sleeve') {
        let o = g.sleeveOff + (g.wideSleeve ? 0.004 * s : 0);
        if (g.puff && -row.dy < bs.uArm * 0.55) o += 0.018 * s * Math.sin(clamp(-row.dy / (bs.uArm * 0.55), 0, 1) * PI) + 0.004 * s;
        // Wülste
        for (let k = 0; k < wr.length; k++) if (Math.abs(row.dy - wr[k]) < 1e-7) o += (k % 2 ? 0.0028 : 0.0042) * s;
        return o;
      }
      if (row.region === 'under') return 0.008 * s;
      return 0;
    };
    const armorSleeve = g.metalTorso ? G_METAL : g.scaleTorso ? G_SCALES : -1;
    const ringsAll: (Ring & { region: R['region'] })[] = rows.map((row) => {
      const y = top + row.dy;
      // Kappe nach innen (zum Hals) versetzt
      const capIn = row.dy > 0 ? rD * 0.55 * smoothstep(0, rD * 0.32, row.dy) : 0;
      let sk: SkinW;
      const elbow = -bs.uArm;
      if (row.dy > elbow + 0.14 * bs.uArm) sk = skin1(UA);
      else if (row.dy > elbow - 0.12 * bs.fArm) sk = skin2(UA, FA, smoothstep(elbow + 0.14 * bs.uArm, elbow - 0.12 * bs.fArm, row.dy));
      else sk = skin1(FA);
      const rr = (row.r + offOf(row)) * kp;
      let col: RGB;
      if (row.region === 'sleeve') col = g.sleeveCol;
      else if (row.region === 'under') col = g.underCol;
      else col = bs.skin;
      // Bizeps vorn, Trizeps hinten etwas voller (nur am Oberarm)
      const ua = clamp(-row.dy / bs.uArm, 0, 1);
      const mus = row.dy < 0 && row.dy > elbow ? Math.sin(ua * PI) : 0;
      return { c: v3(x - side * capIn, y, z0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rr * 0.95, rv: rr * (1.04 + 0.05 * mus), rvn: rr * (1.04 + 0.03 * mus), skin: sk, col, region: row.region };
    });
    // Zusammenhängende Bereiche (Ärmel, Unterärmel, Haut) je eigenes Rohr mit eigener Gruppe und Oberfläche
    let i0 = 0;
    for (let i = 1; i <= ringsAll.length; i++) {
      if (i < ringsAll.length && ringsAll[i].region === ringsAll[i0].region) continue;
      const run = ringsAll.slice(i0, i);
      const reg = ringsAll[i0].region;
      if (reg === 'sleeve' && armorSleeve >= 0) {
        // Kettenärmel: Rand nach innen umgeschlagen
        const e = run[run.length - 1];
        if (e.ru > 0 && i < ringsAll.length) run.push({ ...e, ru: e.ru * 0.7, rv: e.rv * 0.7, rvn: (e.rvn ?? e.rv) * 0.7 });
        withSurf(mb, sleeveSurf, () => mb.tube(run, seg, { group: armorSleeve, uvTile: g.metalTorso ? 0.012 : 0.2 }));
      } else if (reg === 'sleeve') withSurf(mb, sleeveSurf, () => mb.tube(run, seg, { group: G_MATTE, uvTile: 0.03 }));
      else if (reg === 'under') withSurf(mb, SURF.cloth, () => mb.tube(run, seg, { group: G_MATTE, uvTile: 0.03 }));
      else withSurf(mb, skinSurf(c), () => mb.tube(run, seg, { group: c.skinGroup, uvTile: c.skinTile }));
      i0 = i;
    }
    // Manschette (Fern ohne)
    if (g.cuffCol && g.sleeveEnd > 0 && !g.wideSleeve && d > 0) {
      const dy = -g.sleeveEnd * len;
      const y = top + dy;
      const r = (radiusAt(dy) + g.sleeveOff + 0.004 * s) * kp;
      const sk = -dy > bs.uArm ? skin1(FA) : skin1(UA);
      const ring = (yy: number, k: number, k2: number): Ring => ({ c: v3(x, yy, z0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r * k, rv: r * k2 });
      withSurf(mb, SURF.cloth, () => {
        if (d === 2) {
          // Manschette mit gerolltem Rand und Naht
          mb.tube([ring(y + 0.024 * s, 0.95, 1.02), ring(y + 0.022 * s, 1.01, 1.08), ring(y + 0.012 * s, 1.0, 1.07), ring(y + 0.004 * s, 1.02, 1.09), ring(y + 0.0015 * s, 1.0, 1.06), ring(y - 0.001 * s, 0.9, 0.96)], seg, { color: g.cuffCol!, skin: sk, uvTile: 0.03 });
          mb.tube([ring(y + 0.0135 * s, 1.0, 1.07), ring(y + 0.0125 * s, 1.025, 1.095), ring(y + 0.0115 * s, 1.0, 1.07)], seg, { color: scaleRGB(g.cuffCol!, 0.78), skin: sk });
        } else {
          mb.tube([ring(y + 0.02 * s, 0.96, 1.04), ring(y + 0.018 * s, 1.0, 1.08), ring(y + 0.002 * s, 1.0, 1.08), ring(y, 0.9, 0.96)], 8, { color: g.cuffCol!, skin: sk });
        }
      });
    }
    // Trompetenärmel
    if (g.wideSleeve) buildWideSleeve(mb, c, side, x, z0, FA, UA);
  }
}

/** Weiter Trompetenärmel (Roben): Außenseite mit Falten (Fein), Innenfutter, Borte an der Öffnung */
function buildWideSleeve(mb: MeshBuilder, c: BodyBuildCtx, side: number, x: number, z0: number, FA: number, UA: number): void {
  const { bs, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const top = bs.shoulderY;
  const yE = top - bs.uArm;
  const yW = yE - bs.fArm;
  const rE = bs.rElbow + 0.012 * s;
  // Stationen: [y, ru, rv, zVersatz, Borte?]
  const stn: [number, number, number, number, boolean][] = [
    [yE + 0.02 * s, rE, rE, 0, false],
    [yE - 0.3 * bs.fArm, rE + 0.012 * s, rE + 0.02 * s, -0.004 * s, false],
    [yW + 0.01 * s, bs.rWrist + 0.04 * s, bs.rWrist + 0.055 * s, -0.012 * s, false],
    [yW - 0.03 * s, bs.rWrist + 0.05 * s, bs.rWrist + 0.07 * s, -0.02 * s, true],
    [yW - 0.045 * s, bs.rWrist + 0.05 * s, bs.rWrist + 0.07 * s, -0.022 * s, true],
  ];
  const sk = skin2(FA, UA, 0);
  const cols = tierOf(mb, 7, 10, 16);
  const trim = g.cuffCol ?? g.col;
  // Fein: Zwischenreihen für die Falten
  const rowsN = d === 2 ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4] : [0, 1, 2, 3, 4];
  const at = (f: number) => {
    const i = Math.min(3, Math.floor(f));
    const t = f - i;
    const a = stn[i], b = stn[Math.min(4, i + 1)];
    return { y: lerp(a[0], b[0], t), ru: lerp(a[1], b[1], t), rv: lerp(a[2], b[2], t), z: lerp(a[3], b[3], t), trim: t < 0.5 ? a[4] : b[4] };
  };
  const pos = (f: number, j: number, inset: number, out: THREE.Vector3) => {
    const p = at(f);
    const a = (j / cols) * PI * 2;
    // Falten nehmen zur Öffnung hin zu
    const fold = d === 2 ? 1 + 0.07 * Math.sin(a * 6 + side) * smoothstep(0.5, 3, f) : 1;
    return out.set(x + Math.cos(a) * (p.ru * fold - inset), p.y, z0 + p.z + Math.sin(a) * (p.rv * fold - inset));
  };
  withSurf(mb, SURF.cloth, () => {
    mb.grid(rowsN.length, cols, true, (i, j, out) => pos(rowsN[i], j, 0, out), {
      skin: sk,
      uvTile: 0.03,
      color: (i, _j, _x, _y, _z, out) => {
        const col = at(rowsN[i]).trim ? trim : g.col;
        out[0] = col[0];
        out[1] = col[1];
        out[2] = col[2];
      },
    });
    // Innenfutter (gröber)
    if (d > 0) mb.grid(rowsN.length, cols, true, (i, j, out) => pos(rowsN[i], j, 0.003 * s, out), { skin: sk, orient: -1, color: scaleRGB(g.col2, 0.6) });
    if (d === 2) {
      // Borte: gerollter Rand und Ziernaht
      const ring: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) ring.push(pos(4, j, -0.001 * s, new THREE.Vector3()));
      mb.sweep(ring, [[0.0035 * s, 0.0035 * s]], 4, { color: scaleRGB(trim, 0.85), skin: sk });
      const ring2: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) ring2.push(pos(2.75, j, -0.0012 * s, new THREE.Vector3()));
      mb.sweep(ring2, [[0.0016 * s, 0.0016 * s]], 3, { color: mix(trim, [1, 0.9, 0.6], 0.3), skin: sk });
    }
  });
}

/** Hände je Detailstufe (Fäustling / einfache Finger / gegliederte Finger mit Nägeln) – siehe hands.ts */
export function buildHands(mb: MeshBuilder, c: BodyBuildCtx): void {
  buildHandsTiered(mb, c);
}

export function buildLegs(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, legs, g } = c;
  const s = bs.s;
  const d = mb.detail;
  const legLen = bs.hipY - bs.ankleY;
  const seg = tierOf(mb, 6, 8, 12);
  const kp = polyK(seg) / polyK(8);
  const legSurf = c.o.legs ? garmentSurf(c.o.legs) : SURF.cloth;
  const trousers = legs.kind === 'trousers';
  for (const side of [1, -1]) {
    const L = side === 1;
    const TH = L ? B.L_THIGH : B.R_THIGH;
    const SH = L ? B.L_SHIN : B.R_SHIN;
    const x = side * bs.hipX;
    const top = bs.hipY;
    const rT = bs.rThigh;
    let prof: [number, number, number][] = [
      // dy, r, rückseitiger Faktor (Wade)
      [rT, 0, 1],
      [rT * 0.72, rT * 0.7, 1],
      [rT * 0.38, rT * 0.93, 1],
      [0, rT, 1],
      [-0.12 * bs.thigh, rT * 1.02, 1],
      [-0.42 * bs.thigh, rT * 0.92, 1],
      [-0.86 * bs.thigh, bs.rKnee * 1.18, 1],
      [-bs.thigh, bs.rKnee, 1],
      [-bs.thigh - 0.12 * bs.shin, bs.rKnee * 0.98, 1.12],
      [-bs.thigh - 0.32 * bs.shin, bs.rCalf, 1.22],
      [-bs.thigh - 0.7 * bs.shin, bs.rCalf * 0.7, 1.05],
      [-bs.thigh - bs.shin, bs.rAnkle, 1],
      [-bs.thigh - bs.shin - 0.02 * s, bs.rAnkle * 0.85, 1],
      [-bs.thigh - bs.shin - 0.035 * s, 0, 1],
    ];
    if (d === 0) prof = [0, 2, 3, 5, 7, 9, 11, 13].map((i) => prof[i]);
    else if (d === 2) {
      const out: [number, number, number][] = [];
      for (let q = 0; q < prof.length; q++) {
        out.push(prof[q]);
        const nx = prof[q + 1];
        if (!nx || q < 3 || q >= prof.length - 3) continue;
        const gap = prof[q][0] - nx[0];
        const n = gap > 0.12 * s ? 3 : gap > 0.05 * s ? 2 : 1;
        for (let k = 1; k < n; k++) {
          const t = k / n;
          const tt = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
          out.push([lerp(prof[q][0], nx[0], t), lerp(prof[q][1], nx[1], tt), lerp(prof[q][2], nx[2], tt)]);
        }
      }
      prof = out;
    }
    const endDy = -legs.end * legLen;
    // Stiefel: das Beinkleid steckt im Schaft (bleibt darin, kein Durchstechen)
    const bootTop = c.barefoot ? -Infinity : bootTopY(bs, c.o.feet?.kind);
    const rows: { dy: number; r: number; back: number; covered: boolean; bump: number }[] = [];
    for (const p of prof) rows.push({ dy: p[0], r: p[1], back: p[2], covered: p[0] >= endDy, bump: 0 });
    const interp = (dy: number) => {
      for (let q = 0; q < prof.length - 1; q++) {
        if (dy <= prof[q][0] && dy >= prof[q + 1][0]) {
          const t = (dy - prof[q][0]) / (prof[q + 1][0] - prof[q][0]);
          return { r: lerp(prof[q][1], prof[q + 1][1], t), back: lerp(prof[q][2], prof[q + 1][2], t) };
        }
      }
      return { r: 0, back: 1 };
    };
    if (legs.end < 1) {
      const { r, back } = interp(endDy);
      rows.push({ dy: endDy, r, back, covered: true, bump: 0 }, { dy: endDy - 1e-6, r, back, covered: false, bump: 0 });
    }
    // Fein: Hose staut sich über dem Knöchel (in Stiefeln: über dem Stiefelschaft) und hinter dem Knie
    if (d === 2 && trousers) {
      const ank = -bs.thigh - bs.shin;
      const base = bootTop > -1e9 ? bootTop - top + 0.004 * s : ank + 0.072 * s;
      for (const [k, b] of [[0, 0.004], [0.03, 0.003], [0.06, 0.0035]] as [number, number][]) {
        const dy = base + k * s;
        if (dy > -bs.thigh - 0.05 * s) continue;
        rows.push({ dy, ...interp(dy), covered: true, bump: b * s });
      }
      for (const [k, b] of [[-0.03, 0.002], [0.0, 0.003], [0.03, 0.002]] as [number, number][]) {
        const dy = -bs.thigh + k * s;
        rows.push({ dy, ...interp(dy), covered: true, bump: b * s });
      }
    }
    rows.sort((a, b) => b.dy - a.dy);
    const rings: (Ring & { cov: boolean })[] = rows.map((row) => {
      let sk: SkinW;
      const knee = -bs.thigh;
      if (row.dy > knee + 0.15 * bs.thigh) sk = skin1(TH);
      else if (row.dy > knee - 0.12 * bs.shin) sk = skin2(TH, SH, smoothstep(knee + 0.15 * bs.thigh, knee - 0.12 * bs.shin, row.dy));
      else sk = skin1(SH);
      let r = row.r;
      let back = row.back;
      if (row.covered && r > 0) {
        if (trousers && row.dy < -bs.thigh * 0.5) {
          r = Math.max(r, bs.rCalf * 0.95);
          back = 1.05;
        }
        r += legs.off + row.bump;
        const y = top + row.dy;
        if (y < bootTop - 0.004 * s) r = Math.min(r, bootShaftR(bs, legs.off, y) * 0.88);
      }
      r *= kp;
      return { c: v3(x, top + row.dy, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: r, rv: r, rvn: r * back, skin: sk, col: row.covered ? legs.col : bs.skin, cov: row.covered };
    });
    const firstSkin = rings.findIndex((r) => !r.cov && r.ru > 0);
    if (firstSkin < 0) withSurf(mb, legSurf, () => mb.tube(rings, seg, { uvTile: 0.03 }));
    else {
      withSurf(mb, legSurf, () => mb.tube(rings.slice(0, firstSkin), seg, { uvTile: 0.03 }));
      withSurf(mb, skinSurf(c), () => mb.tube(rings.slice(firstSkin), seg, { group: c.skinGroup, uvTile: c.skinTile }));
    }
    const ring = (y: number, ru: number, rv: number): Ring => ({ c: v3(x, y, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: ru * kp, rv: rv * kp });
    // Hosensaum (Fern ohne)
    if (trousers && d > 0 && bootTop > -1e9) {
      // in Stiefeln: Saum unsichtbar; Fein: Außennaht bis zum Schaft
      if (d === 2) {
        const pts: THREE.Vector3[] = [];
        const dyEnd = bootTop - top + 0.03 * s;
        for (let q = 0; q <= 6; q++) {
          const dy = lerp(-0.02 * bs.thigh, dyEnd, q / 6);
          const rr = interp(dy).r;
          const w = dy < -bs.thigh * 0.5 ? Math.max(rr, bs.rCalf * 0.95) : rr;
          pts.push(v3(x + side * (w + legs.off) * kp, top + dy, 0));
        }
        withSurf(mb, legSurf, () =>
          mb.sweep(pts, [[0.0018 * s, 0.0012 * s]], 3, {
            color: scaleRGB(legs.col, 0.72),
            skins: pts.map((p) => (p.y > bs.kneeY + 0.04 * s ? skin1(TH) : p.y > bs.kneeY - 0.04 * s ? skin2(TH, SH, 0.5) : skin1(SH))),
          }),
        );
      }
    } else if (trousers && d > 0) {
      const yH = bs.ankleY + 0.02 * s;
      const r = bs.rAnkle + legs.off + 0.008 * s;
      withSurf(mb, legSurf, () => {
        mb.tube([ring(yH + 0.03 * s, bs.rAnkle * 1.2 + legs.off, bs.rAnkle * 1.2 + legs.off), ring(yH + 0.01 * s, r, r * 1.08), ring(yH, r, r * 1.08), ring(yH - 0.002 * s, r * 0.8, r * 0.85)], seg, {
          color: scaleRGB(legs.col, 0.9),
          skin: skin1(SH),
        });
        if (d === 2) {
          // Außennaht entlang des Beins
          const pts: THREE.Vector3[] = [];
          for (let q = 0; q <= 8; q++) {
            const dy = lerp(-0.02 * bs.thigh, -bs.thigh - bs.shin + 0.04 * s, q / 8);
            const rr = interp(dy).r;
            const w = trousers && dy < -bs.thigh * 0.5 ? Math.max(rr, bs.rCalf * 0.95) : rr;
            pts.push(v3(x + side * (w + legs.off) * kp * 1.0, top + dy, 0));
          }
          mb.sweep(pts, [[0.0018 * s, 0.0012 * s]], 3, {
            color: scaleRGB(legs.col, 0.72),
            skins: pts.map((p) => (p.y > bs.kneeY + 0.04 * s ? skin1(TH) : p.y > bs.kneeY - 0.04 * s ? skin2(TH, SH, 0.5) : skin1(SH))),
          });
        }
      });
    } else if (legs.kind === 'underpants' && !g.skirt && d > 0) {
      const yH = top + endDy;
      const r = bs.rThigh * 0.95 + legs.off + 0.003 * s;
      withSurf(mb, SURF.cloth, () =>
        mb.tube([ring(yH + 0.012 * s, r, r), ring(yH, r, r), ring(yH - 0.002 * s, r * 0.9, r * 0.9)], seg, { color: scaleRGB(legs.col, 0.9), skin: skin1(TH) }),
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
  const N = tierOf(mb, 3, 6, 9);
  const ys: number[] = [];
  for (let q = 0; q <= N; q++) ys.push(lerp(top, hem, Math.pow(q / N, 0.9)));
  if (sk.trim && d > 0) {
    const hy = hem + 0.025 * s;
    ys.splice(ys.length - 1, 0, hy, hy);
  }
  const rowSec = (y: number) => skirtSection(c, y);
  const cols = tierOf(mb, 10, 16, sk.strips ? 30 : 32);
  const kp = polyK(cols) / polyK(16);
  const skinFn = (_i: number, _j: number, x: number, y: number, _z: number): SkinW => skirtSkin(c, x, y, hem);
  const trimStart = sk.trim && d > 0 ? ys.length - 2 : 99;
  const hard = sk.metal || sk.scales;
  const seed = bs.seed * 17;
  // Lederstreifen (Fein): 10 Streifen mit Schlitzen, leicht unterschiedlich lang
  const strips = 10;
  const stripOf = (a: number) => {
    const u = ((a / (PI * 2)) * strips) % 1;
    return Math.min(u, 1 - u) * 2; // 0 an der Kante … 1 Mitte
  };
  const point = (i: number, j: number, inset: number, out: THREE.Vector3, cc = cols) => {
    let y = ys[i];
    const r = rowSec(y);
    let a = (j / cc) * PI * 2;
    if (sk.split) a = 0.08 + (j / cc) * (PI * 2 - 0.16); // vorne leicht geöffnet
    const sa = Math.sin(a), ca = Math.cos(a);
    const ex = 2 / 2.3;
    const px = Math.sign(sa) * Math.pow(Math.abs(sa), ex);
    const pz = Math.sign(ca) * Math.pow(Math.abs(ca), ex);
    // Faltenwurf: Mittel ein Sinus, Fein unregelmäßige tiefe Falten, Fern glatt
    const depth = smoothstep(top, hem, y);
    let famp = 0.035 * depth * (hard ? 0.3 : 1);
    let wave = Math.sin(a * 9);
    if (d === 2) {
      famp = (hard ? 0.012 : 0.05) * depth;
      wave = 0.62 * Math.sin(a * 9 + seed) + 0.38 * Math.sin(a * 17 + seed * 1.7);
      if (sk.strips) wave = -0.5 * (1 - stripOf(a)) * (1 - stripOf(a));
    }
    if (d === 0) famp = 0;
    const fold = inset > 0 ? 1 - famp : 1 + famp * wave;
    // Fein: Saum gezackt (Kettenhemd) bzw. Streifen unterschiedlich lang
    if (d === 2 && i === ys.length - 1) {
      if (sk.metal) y -= 0.01 * s * Math.abs(((a / (PI * 2)) * 28) % 1 - 0.5) * 2;
      else if (sk.strips) y += 0.008 * s * Math.sin(Math.floor((a / (PI * 2)) * strips) * 2.3 + seed);
    }
    out.set(px * (r.rx - inset) * fold * kp, y, ((pz >= 0 ? pz * (r.zf - inset) : pz * (r.zb - inset)) * fold) * kp - 0.004 * s);
    return out;
  };
  const surf = c.o.body ? garmentSurf(c.o.body) : SURF.cloth;
  withSurf(mb, surf, () => {
    mb.grid(ys.length, sk.split ? cols + 1 : cols, !sk.split, (i, j, out) => point(i, j, 0, out), {
      group: sk.metal ? G_METAL : sk.scales ? G_SCALES : G_MATTE,
      uvTile: sk.metal ? 0.012 : sk.scales ? 0.2 : 0.03,
      skin: skinFn,
      jitter: 0.03,
      color: (i, j, _x, _y, _z, out) => {
        let col = i >= trimStart ? sk.trim! : sk.col;
        if (sk.strips && i > 1) {
          if (d === 2) {
            const e = stripOf(((j / cols) * PI * 2));
            if (e < 0.25) col = scaleRGB(col, 0.62 + 0.38 * (e / 0.25));
          } else if (j % 4 === 0) col = scaleRGB(col, 0.6);
        }
        // Fein: Faltentiefe dunkler
        if (d === 2 && !hard && !sk.strips) {
          const a = (j / cols) * PI * 2;
          const w = 0.62 * Math.sin(a * 9 + seed) + 0.38 * Math.sin(a * 17 + seed * 1.7);
          col = scaleRGB(col, 1 + 0.07 * w * smoothstep(top, hem, ys[i]));
        }
        out[0] = col[0];
        out[1] = col[1];
        out[2] = col[2];
      },
    });
    // Innenseite (gröber – liegt innen; Fern ohne)
    if (d > 0) {
      const ic = d === 2 ? 16 : 10;
      mb.grid(ys.length, sk.split ? ic + 1 : ic, !sk.split, (i, j, out) => point(i, Math.round(((j * cols) / ic) * 1000) / 1000, 0.006 * s, out), {
        group: sk.metal ? G_METAL : G_MATTE,
        skin: skinFn,
        orient: -1,
        color: scaleRGB(hard ? sk.col : g.col2, 0.45),
      });
    }
    // Fein: gerollter Saum (Stoff) bzw. Saumkante
    if (d === 2 && !sk.metal && !sk.scales && !sk.strips) {
      const ring: THREE.Vector3[] = [];
      const n = sk.split ? cols : cols;
      for (let j = 0; j <= n; j++) ring.push(point(ys.length - 1, sk.split ? j : j % cols, -0.0015 * s, new THREE.Vector3()).add(v3(0, 0.003 * s, 0)));
      mb.sweep(ring, [[0.0032 * s, 0.0032 * s]], 4, { color: scaleRGB(sk.trim ?? sk.col, 0.86), skins: ring.map((p) => skirtSkin(c, p.x, p.y, hem)) });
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
  // Aufbau (Version 2.5): ein Schulterkragen liegt über Nacken und Schultern, darunter fällt eine Rückenbahn in
  // tiefen Falten bis zum Saum. Die Arme bleiben frei – von hinten ist die Figur zu sehen statt einer Glocke.
  const yTop = bs.shoulderY + 0.06 * s;
  const yCap = bs.shoulderY - 0.078 * s; // Saum des Schulterkragens
  const yBack = bs.shoulderY - 0.02 * s; // Ansatz der Rückenbahn (unter dem Kragen)
  const yHem = bs.shoulderY - cl.length * (bs.shoulderY - 0.1 * bs.H);
  const capW = Math.max(bs.shoulderW + 0.035 * s, shR);
  const cols = tierOf(mb, 8, 14, 22);

  /** Faltenwurf quer über die Bahn (u = −1 … 1): wenige breite Falten, fein dazu schmale, unregelmäßige */
  const wave = (u: number) => (dt === 2 ? 0.62 * Math.sin(u * 8.5 + seed) + 0.38 * Math.sin(u * 17 + seed * 1.9) : Math.sin(u * 8.5 + seed));

  // ── Schulterkragen: vom Hals schräg über die Schultern, vorn bis an die Schulterkugel
  const RC = tierOf(mb, 3, 4, 6);
  const capYs: number[] = [];
  for (let q = 0; q < RC; q++) capYs.push(lerp(yTop, yCap, q / (RC - 1)));
  const capProf = (y: number) => {
    const t = clamp((yTop - y) / (yTop - yCap), 0, 1);
    // abfallende Schulterlinie statt Kleiderbügel: erst schräg nach außen, dann über die Schulterkugel nach unten
    const f = Math.pow(Math.sin((Math.min(1, t / 0.7) * PI) / 2), 0.85);
    const lip = smoothstep(0.7, 1, t);
    return {
      rx: lerp(bs.rNeck * 1.45 + 0.01 * s, capW, f) + 0.014 * s * lip,
      zb: lerp(bs.rNeck * 1.4, bs.dChestB + 0.048 * s, smoothstep(0, 0.62, t)) + 0.01 * s * lip,
      zf: lerp(bs.rNeck * 1.2, bs.dChestF * 0.62, t),
      arc: lerp(2.45, 1.9, t),
    };
  };
  const capPoint = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const y = capYs[i];
    const p = capProf(y);
    const u = (j / cols) * 2 - 1;
    const a = PI + u * p.arc;
    const sa = Math.sin(a), ca = Math.cos(a);
    const t = i / (RC - 1);
    const fold = 1 + (dt === 0 ? 0 : 0.035 * t * t) * Math.sin(u * 15 + seed * 0.7);
    const z = ca < 0 ? ca * (p.zb - inset) : ca * (p.zf - inset);
    return out.set(sa * (p.rx - inset) * fold, y, z * fold - 0.01 * s);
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
    return { rx, zb: zb * lerp(0.86, 1, smoothstep(0, 0.12 * s, yBack - y)), arc: Math.asin(Math.min(0.96, w / rx)) };
  };
  const depthAt = (y: number) => Math.pow(smoothstep(yBack, yHem, y), 0.75);
  const skinFn = (i: number): SkinW => {
    const t = (yTop - ys[i]) / (yTop - yHem);
    if (t < 0.12) return skin1(B.CHEST);
    if (t < 0.32) return skin2(B.CHEST, B.CLOAK1, smoothstep(0.12, 0.32, t));
    if (t < 0.55) return skin1(B.CLOAK1);
    return skin2(B.CLOAK1, B.CLOAK2, smoothstep(0.55, 0.95, t));
  };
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
    return out.set(Math.sin(a) * (p.rx - inset) * fold, y - hang, Math.cos(a) * (p.zb - inset) * fold - 0.01 * s);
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
    mb.grid(RC, cols + 1, false, (i, j, out) => capPoint(i, j, 0, out), { color: cl.c1, skin: skin1(B.CHEST), jitter: 0.04, uvTile: 0.03 });
    if (dt > 0) {
      // Kanten: Kragensaum, Seitenkanten der Bahn (schließen den Spalt zum Futter), Saum
      const capHem: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) capHem.push(capPoint(RC - 1, j, 0.001 * s, new THREE.Vector3()));
      mb.sweep(capHem, [[0.0045 * s, 0.0045 * s]], 3, { color: edgeCol, skin: skin1(B.CHEST) });
      // Seitenkanten nur in der feinen Stufe (der Spalt zum Futter ist aus der Ferne nicht zu sehen)
      for (const j of dt === 2 ? [0, cols] : []) {
        const edge = ys.map((_, i) => point(i, j, 0.0025 * s, new THREE.Vector3()));
        mb.sweep(edge, [[0.0035 * s, 0.0035 * s]], 3, { color: edgeCol, skins: ys.map((_, i) => skinFn(i)) });
      }
      // Saum (Fein: breite Borte mit Ziernaht)
      const hem: THREE.Vector3[] = [];
      for (let j = 0; j <= cols; j++) hem.push(point(ys.length - 1, j, 0.0025 * s, new THREE.Vector3()));
      mb.sweep(hem, [[0.004 * s, dt === 2 ? 0.006 * s : 0.004 * s]], 4, { color: edgeCol, skin: skinFn(ys.length - 1) });
      if (dt === 2) {
        const yS = ys[ys.length - 1] + 0.035 * s;
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= cols; j++) {
          // Ziernaht oberhalb des Saums: Punkt auf dem Umhang zwischen den beiden letzten Reihen
          const a0 = point(ys.length - 2, j, -0.0012 * s, new THREE.Vector3());
          const a1 = point(ys.length - 1, j, -0.0012 * s, new THREE.Vector3());
          pts.push(a0.lerp(a1, clamp((ys[ys.length - 2] - yS) / Math.max(1e-6, ys[ys.length - 2] - ys[ys.length - 1]), 0, 1)));
        }
        mb.sweep(pts, [[0.0014 * s, 0.0014 * s]], 3, { color: mix(cl.c3, cl.c1, 0.35), skin: skinFn(ys.length - 1) });
      }
    }
    // Kragenwulst
    const col: THREE.Vector3[] = [];
    for (let j = 0; j <= cols; j++) col.push(capPoint(0, j, -0.004 * s, new THREE.Vector3()).add(v3(0, -0.004 * s, 0)));
    mb.sweep(col, [[0.012 * s, 0.01 * s]], tierOf(mb, 3, 5, 6), { color: scaleRGB(cl.c1, 0.92), skin: skin2(B.CHEST, B.NECK, 0.15), capStart: true, capEnd: true, jitter: 0.05 });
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
    const p = sectionPoint(sectionAt(st, y), a, g.off + 0.004 * s, new THREE.Vector3());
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

