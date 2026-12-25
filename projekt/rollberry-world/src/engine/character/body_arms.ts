import * as THREE from 'three';
import { G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, clamp, lerp, mix, scaleRGB, skin2, smoothstep, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import type { BodyBuildCtx } from './body';
import { shoulderArc, shoulderFollow } from './body_section';
import { polyK, skinSurf, tierOf, withSurf } from './body_detail';
import { foldShade, shaded, sleeveFold } from './cloth';

/**
 * Arme und Ärmel. Die Mittellinie läuft vom Rumpf waagrecht in die Schulter und biegt im Deltamuskel nach unten –
 * die Schulter ist dadurch rund und fällt vom Hals zum Arm ab (statt einer flachen Kappe auf dem Oberarm).
 * Die Strecke d zählt entlang der Mittellinie: d < 0 im Rumpf, 0 … dBend Schulterbogen, darunter gerader Arm
 * (d = Höhe unter dem Schultergelenk, Ellbogen bei uArm, Handgelenk bei uArm + fArm).
 */

export interface ArmGeom {
  side: number;
  x: number;
  z: number;
  /** Mittelpunkt und Radius des Schulterbogens */
  cy: number;
  rb: number;
  dBend: number;
  rD: number;
  top: number;
  bs: BodySpec;
}

export function armGeom(bs: BodySpec, side: number): ArmGeom {
  const { rD, rb, dBend, cy } = shoulderArc(bs);
  return { side, x: side * bs.shoulderX, z: -0.012 * bs.s, cy, rb, dBend, rD, top: bs.shoulderY, bs };
}

/** Radius des Arms (Haut) an der Strecke d */
export function armRadius(G: ArmGeom, d: number): number {
  const { bs, rD, dBend } = G;
  const P: [number, number][] = [
    [-0.9 * rD, rD * 0.62],
    [-0.35 * rD, rD * 0.9],
    [0, rD * 0.99],
    [dBend * 0.55, rD * 1.02],
    [dBend, rD * 0.985],
    [dBend + 0.2 * (bs.uArm - dBend), bs.rUArm * 1.13],
    [dBend + 0.5 * (bs.uArm - dBend), bs.rUArm * 1.02],
    [bs.uArm * 0.88, bs.rElbow * 1.14],
    [bs.uArm, bs.rElbow * 1.03],
    [bs.uArm + 0.1 * bs.fArm, bs.rElbow * 1.09],
    [bs.uArm + 0.3 * bs.fArm, bs.rFArm],
    [bs.uArm + 0.72 * bs.fArm, bs.rFArm * 0.74],
    [bs.uArm + bs.fArm, bs.rWrist],
    [bs.uArm + bs.fArm + 0.012 * bs.s, bs.rWrist * 0.6],
    [bs.uArm + bs.fArm + 0.02 * bs.s, 0],
  ];
  if (d <= P[0][0]) return P[0][1];
  for (let i = 0; i < P.length - 1; i++) {
    if (d <= P[i + 1][0]) {
      const t = (d - P[i][0]) / (P[i + 1][0] - P[i][0]);
      return lerp(P[i][1], P[i + 1][1], t * t * (3 - 2 * t) * 0.45 + t * 0.55);
    }
  }
  return 0;
}

/** Punkt auf dem Arm: Strecke d, Winkel ang (0 = außen/oben, π/2 = vorn, π = innen), Radius r */
export function armPoint(G: ArmGeom, d: number, ang: number, r: number, out: THREE.Vector3): THREE.Vector3 {
  const { side, x, z, cy, rb, dBend, bs } = G;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  // Bizeps vorn, Trizeps hinten etwas voller; Unterarm am Handgelenk flacher
  const up = d > 0 && d < bs.uArm ? Math.sin((d / bs.uArm) * Math.PI) : 0;
  const rz = r * (1.02 + (sa > 0 ? 0.05 : 0.03) * up);
  let phi = 0, cx = x, yy = G.top - d;
  if (d < dBend) {
    phi = Math.PI / 2 * clamp(1 - d / dBend, 0, 1);
    cx = x - side * rb + side * rb * Math.cos(phi);
    yy = cy + rb * Math.sin(phi);
    if (d < 0) {
      cx += side * d;
      yy += -d * 0.1;
    }
  }
  // Außenhälfte folgt dem Bogen; die Innenhälfte bleibt waagrecht zum Rumpf gerichtet (keine gekreuzten Ringe,
  // keine Delle hinten an der Achsel)
  if (phi > 0 && ca < 0) return out.set(cx + side * ca * r, yy, z + sa * rz);
  return out.set(cx + side * Math.cos(phi) * ca * r, yy + Math.sin(phi) * ca * r, z + sa * rz);
}

/** Skin-Gewichte am Arm: im Rumpf am Schulterknochen, über den Bogen auf den Oberarm, am Ellbogen auf den Unterarm */
export function armSkin(G: ArmGeom, d: number): SkinW {
  const L = G.side > 0;
  const UA = L ? B.L_UARM : B.R_UARM, FA = L ? B.L_FARM : B.R_FARM, SH = L ? B.L_SHO : B.R_SHO;
  const { bs, dBend, rD } = G;
  if (d < dBend) return skin2(SH, UA, shoulderFollow(rD, dBend, d));
  return skin2(UA, FA, smoothstep(bs.uArm - 0.14 * bs.uArm, bs.uArm + 0.12 * bs.fArm, d));
}

/**
 * Unter Umhangkragen oder Gugel liegt der Ärmel enger an, sonst drückt er sich durch. In den gröberen Stufen hat der
 * Kragen weniger Ecken und schneidet Rundungen ab: dort braucht er mehr Luft.
 */
function sleeveTuck(mb: MeshBuilder, c: BodyBuildCtx, d: number): number {
  if (!c.o.cloak && c.o.head?.kind !== 'hood') return 0;
  const s = c.bs.s;
  return (mb.detail === 2 ? 0.004 : mb.detail === 1 ? 0.012 : 0.026) * s * (1 - smoothstep(0.1 * s, 0.15 * s, d));
}

type Region = 'sleeve' | 'under' | 'skin';

export function buildArms(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs, g } = c;
  const s = bs.s;
  const dt = mb.detail;
  const len = bs.uArm + bs.fArm;
  const hard = g.metalTorso || g.scaleTorso;
  const seg = tierOf(mb, 6, 9, hard ? 18 : 24);
  const kp = polyK(seg) / polyK(9);
  const sleeveSurf = g.metalTorso ? SURF.metal : g.scaleTorso ? SURF.scales : SURF.cloth;
  const armorSleeve = g.metalTorso ? G_METAL : g.scaleTorso ? G_SCALES : -1;
  const end = g.sleeveEnd * len;
  const under = g.underEnd * len;
  const gather = g.cuffCol && !g.wideSleeve && !hard ? 1 : 0;
  for (const side of [1, -1]) {
    const G = armGeom(bs, side);
    // ── Zeilen
    const ds: number[] = [];
    const add = (a: number, b: number, n: number) => {
      for (let q = 0; q < n; q++) ds.push(lerp(a, b, q / n));
    };
    const stop = [-0.8 * G.rD, 0, G.dBend, bs.uArm - 0.05 * s, bs.uArm + 0.05 * s, bs.uArm + 0.3 * bs.fArm, len];
    const n = dt === 0 ? [1, 2, 1, 1, 0, 1] : dt === 1 ? [1, 3, 3, 2, 1, 2] : hard ? [2, 6, 5, 4, 2, 5] : [2, 7, 9, 9, 4, 10];
    for (let q = 0; q < n.length; q++) if (n[q]) add(stop[q], stop[q + 1], n[q]);
    ds.push(len, len + 0.012 * s, len + 0.02 * s);
    const cuts: number[] = [];
    if (g.sleeveEnd > 0 && g.sleeveEnd < 1) cuts.push(end);
    if (g.underEnd > g.sleeveEnd && g.underEnd < 1) cuts.push(under);
    for (const cd of cuts) ds.push(cd, cd + 1e-6);
    ds.sort((a, b) => a - b);
    const regionOf = (d: number): Region => (g.sleeveEnd > 0 && d <= end + 5e-7 ? 'sleeve' : d <= under + 5e-7 && g.underEnd > 0 ? 'under' : 'skin');
    const covered = !!c.o.cloak || c.o.head?.kind === 'hood';
    const under0 = (d: number) => (covered ? 1 - smoothstep(0.1 * s, 0.15 * s, d) : 0);
    // Trompetenärmel: der Arm darin ist schmaler Unterärmel
    const offOf = (d: number, reg: Region) => {
      if (reg === 'skin') return 0;
      if (reg === 'under') return 0.008 * s;
      let o = g.sleeveOff - sleeveTuck(mb, c, d) + (hard ? 0 : 0.0045 * s * smoothstep(G.dBend, bs.uArm, d));
      if (g.puff) {
        const t = clamp((d + 0.2 * G.rD) / (bs.uArm * 0.72), 0, 1);
        // unter Umhang oder Gugel liegt der Puffärmel an
        o += (covered ? 0.009 : 0.024) * s * Math.pow(Math.sin(t * Math.PI), 0.8);
      }
      // Stoff bauscht sich über der Manschette
      if (gather) {
        const tc = (end - d) / (0.075 * s);
        if (tc > 0) o += 0.008 * s * g.soft * smoothstep(0.1, 0.45, tc) * (1 - smoothstep(0.45, 1.6, tc));
      }
      return o;
    };
    let i0 = 0;
    for (let i = 1; i <= ds.length; i++) {
      const reg = regionOf(ds[i0]);
      if (i < ds.length && regionOf(ds[i]) === reg) continue;
      let run = ds.slice(i0, i);
      i0 = i;
      // nackter Unterarm endet offen am Handgelenk: die Hand setzt mit demselben Ring an (keine Kappe, glatte Normalen)
      if (dt > 0 && reg === 'skin') run = run.filter((d) => d <= len + 1e-9);
      if (g.wideSleeve && reg === 'sleeve') {
        wideSleeve(mb, c, G, seg, kp);
        // Unterärmel, sichtbar in der Öffnung
        const lo = run.filter((d) => d > bs.uArm + 0.2 * bs.fArm);
        withSurf(mb, SURF.cloth, () => mb.grid(lo.length, seg, true, (q, j, out) => armPoint(G, lo[q], (j / seg) * Math.PI * 2, armRadius(G, lo[q]) > 0 ? (armRadius(G, lo[q]) + 0.003 * s) * kp : 0, out), { skin: (q) => armSkin(G, lo[q]), color: scaleRGB(g.col2, 0.55), uvTile: 0.03 }));
        continue;
      }
      const soft = reg === 'sleeve' && dt === 2 && !hard && g.soft > 0;
      const col: RGB = reg === 'sleeve' ? g.sleeveCol : reg === 'under' ? g.underCol : bs.skin;
      // Kettenärmel: Rand nach innen umgeschlagen
      const roll = reg === 'sleeve' && hard && i < ds.length;
      const rows = run.length + (roll ? 1 : 0);
      const fAmp = 0.0092 * s;
      const pos = (q: number, j: number, out: THREE.Vector3) => {
        const d = run[Math.min(q, run.length - 1)];
        const a = (j / seg) * Math.PI * 2;
        const r0 = armRadius(G, d);
        let r = r0 > 0 ? r0 + offOf(d, reg) : 0;
        if (q >= run.length) r *= 0.72;
        if (soft && r0 > 0) {
          const f = sleeveFold(c, side, d, a, end, gather);
          r += fAmp * f.e * (f.h - 0.55) * (1 - 0.8 * under0(d));
          // Raffung am Ärmelansatz (Puffärmel)
          if (g.puff) r += 0.004 * s * (Math.abs(Math.sin(a * 6 + bs.seed * 5)) - 0.6) * (1 - smoothstep(0.1, 0.55, d / bs.uArm));
        }
        armPoint(G, d, a, r * kp, out);
      };
      const opts = {
        group: reg === 'sleeve' ? (armorSleeve >= 0 ? armorSleeve : G_MATTE) : reg === 'skin' ? c.skinGroup : G_MATTE,
        uvTile: reg === 'sleeve' ? (g.metalTorso ? 0.012 : g.scaleTorso ? 0.2 : 0.03) : reg === 'skin' ? c.skinTile : 0.03,
        skin: (q: number) => armSkin(G, run[Math.min(q, run.length - 1)]),
        color: soft
          ? (q: number, j: number, _x: number, _y: number, _z: number, out: RGB) => {
              const f = sleeveFold(c, side, run[q], (j / seg) * Math.PI * 2, end, gather);
              shaded(col, foldShade(f), out);
            }
          : col,
      };
      withSurf(mb, reg === 'skin' ? skinSurf(c) : reg === 'sleeve' ? sleeveSurf : SURF.cloth, () => mb.grid(rows, seg, true, pos, opts));
    }
    if (g.cuffCol && g.sleeveEnd > 0 && !g.wideSleeve && dt > 0) cuff(mb, c, G, end, offOf(end, 'sleeve'), kp);
  }
}

/** Manschette: Fein mit Umschlag, gerolltem Rand und Steppnaht; bei hochgekrempelten Ärmeln breiter */
function cuff(mb: MeshBuilder, c: BodyBuildCtx, G: ArmGeom, end: number, off: number, kp: number): void {
  const { bs, g } = c;
  const s = bs.s;
  const fine = mb.detail === 2;
  const seg = fine ? 20 : 9;
  const rolled = g.sleeveEnd < 0.7;
  const w = (rolled ? 0.045 : 0.034) * s;
  const th = (rolled ? 0.0062 : 0.0036) * s;
  // [Strecke vor dem Ende, zusätzlicher Abstand]
  const prof: [number, number][] = fine
    ? [[w, -0.002 * s], [w - 0.0015 * s, th * 0.8], [w - 0.006 * s, th * 1.15], [w * 0.55, th], [0.006 * s, th * 1.1], [0.001 * s, th * 0.9], [-0.001 * s, 0], [0.004 * s, -0.006 * s]]
    : [[w, 0], [w - 0.002 * s, th], [0.001 * s, th], [-0.001 * s, -0.004 * s]];
  const sd = bs.seed * 4;
  withSurf(mb, SURF.cloth, () => {
    const pos = (q: number, j: number, lift: number, out: THREE.Vector3) => {
      const a = (j / seg) * Math.PI * 2;
      const d = end - prof[q][0];
      const wob = fine && rolled ? 0.0012 * s * Math.sin(a * 3 + sd + q) : 0;
      return armPoint(G, d, a, (armRadius(G, end - w * 0.5) + off + prof[q][1] + lift + wob) * kp, out);
    };
    mb.grid(prof.length, seg, true, (q, j, out) => pos(q, j, 0, out), { color: g.cuffCol!, skin: () => armSkin(G, end - w * 0.5), uvTile: 0.03 });
    if (!fine) return;
    for (const f of rolled ? [0.5] : [0.8, 0.22]) {
      const pts: THREE.Vector3[] = [];
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        pts.push(armPoint(G, end - w * f, a, (armRadius(G, end - w * 0.5) + off + th * 1.12) * kp, new THREE.Vector3()));
      }
      mb.sweep(pts, [[0.0009 * s, 0.0009 * s]], 3, { color: scaleRGB(g.cuffCol!, 0.74), skin: armSkin(G, end - w * 0.5) });
    }
  });
}

/** Weiter Trompetenärmel (Roben) aus einem Stück: Schulter schmal, zum Handgelenk weit, Längsfalten, Borte, Futter */
function wideSleeve(mb: MeshBuilder, c: BodyBuildCtx, G: ArmGeom, seg0: number, kp: number): void {
  const { bs, g } = c;
  const s = bs.s;
  const fine = mb.detail === 2;
  const seg = fine ? 32 : seg0;
  const len = bs.uArm + bs.fArm;
  const dEnd = len + 0.035 * s;
  const trim = g.cuffCol ?? g.col;
  const trimW = 0.03 * s;
  const n = tierOf(mb, 5, 9, 22);
  const ds: number[] = [];
  for (let q = 0; q <= n; q++) ds.push(lerp(-0.8 * G.rD, dEnd, Math.pow(q / n, 0.92)));
  if (mb.detail > 0) ds.push(dEnd - trimW, dEnd - trimW + 1e-6);
  ds.sort((a, b) => a - b);
  const sd = bs.seed * 11 + G.side;
  const dE = bs.uArm;
  const rad = (d: number, a: number, inset: number) => {
    // bis zum Ellbogen anliegend, darunter glockig; hinten hängt der Stoff tiefer und weiter
    const base = Math.max(armRadius(G, Math.min(d, len)), bs.rWrist);
    const t = smoothstep(dE * 0.45, dEnd, d);
    const t2 = t * t * 0.6 + t * 0.4;
    const back = 0.5 - 0.5 * Math.sin(a);
    let r = lerp(base + g.sleeveOff + 0.006 * s - sleeveTuck(mb, c, d), bs.rWrist + 0.043 * s + 0.03 * s * back, t2);
    if (fine) r += (Math.abs(Math.sin(a * 4 + sd + 0.5 * Math.sin(d * 14 / s))) - 0.62) * 0.011 * s * t2;
    return Math.max(0.004 * s, r - inset);
  };
  const pt = (d: number, a: number, inset: number, out: THREE.Vector3) => {
    // Saum fällt hinten tiefer
    const t = smoothstep(dE, dEnd, d);
    const back = 0.5 - 0.5 * Math.sin(a);
    return armPoint(G, d + t * back * 0.045 * s, a, rad(d, a, inset) * kp, out);
  };
  const soft = { h: 0, e: 0 };
  const shadeAt = (d: number, a: number) => {
    soft.h = fine ? Math.abs(Math.sin(a * 4 + sd + 0.5 * Math.sin(d * 14 / s))) : 1;
    soft.e = fine ? smoothstep(dE * 0.45, dEnd, d) : 0;
    return foldShade(soft, 0.42);
  };
  const iCut = mb.detail > 0 ? ds.findIndex((d) => d > dEnd - trimW + 5e-7) : ds.length;
  if (iCut < ds.length) {
    const reps = Math.max(5, Math.round((2 * Math.PI * (bs.rWrist + 0.058 * s)) / (trimW * 1.25)));
    withSurf(mb, SURF.trim, () =>
      mb.grid(ds.length - iCut, seg, true, (q, j, out) => pt(ds[iCut + q], (j / seg) * Math.PI * 2, -0.0005 * s, out), {
        skin: (q) => armSkin(G, ds[iCut + q]),
        uv: (q, j) => [(j / seg) * reps * 1.25, (dEnd - ds[iCut + q]) / trimW],
        color: (q, j, _x, _y, _z, out) => shaded(trim, shadeAt(ds[iCut + q], (j / seg) * Math.PI * 2), out),
      }),
    );
  }
  withSurf(mb, SURF.cloth, () => {
    mb.grid(iCut, seg, true, (q, j, out) => pt(ds[q], (j / seg) * Math.PI * 2, 0, out), {
      skin: (q) => armSkin(G, ds[q]),
      uvTile: 0.03,
      color: (q, j, _x, _y, _z, out) => shaded(g.col, shadeAt(ds[q], (j / seg) * Math.PI * 2), out),
    });
    // Futter
    const li = tierOf(mb, 2, 3, 5);
    const ic = tierOf(mb, 6, 9, 20);
    mb.grid(li + 1, ic, true, (q, j, out) => pt(lerp(dEnd - 0.17 * s, dEnd, q / li), (j / ic) * Math.PI * 2, 0.0035 * s, out), {
      skin: (q) => armSkin(G, lerp(dEnd - 0.17 * s, dEnd, q / li)),
      orient: -1,
      color: (q, _j, _x, _y, _z, out) => shaded(g.col2, 0.34 + 0.3 * (q / li), out),
    });
    if (!fine) return;
    // gerollter Saum und Ziernaht über der Borte
    for (const [dd, r, col] of [[0, 0.0028, scaleRGB(trim, 0.85)], [trimW, 0.0017, mix(trim, [1, 0.92, 0.66], 0.35)]] as [number, number, RGB][]) {
      const ring: THREE.Vector3[] = [];
      for (let j = 0; j <= seg; j++) ring.push(pt(dEnd - dd, (j / seg) * Math.PI * 2, -0.0008 * s, new THREE.Vector3()));
      mb.sweep(ring, [[r * s, r * s]], 4, { color: col, skin: armSkin(G, dEnd - dd) });
    }
  });
}
