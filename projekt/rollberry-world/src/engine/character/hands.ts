import * as THREE from 'three';
import { polyK } from './body_detail';
import { MeshBuilder, SURF, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, type RGB, type SkinW } from './meshBuilder';
import type { BodyBuildCtx } from './body';
import type { HandLayout } from './proportions';
import { B } from './rig';

/**
 * Hände je Detailstufe (mb.detail):
 *  0 Fern  – Fäustling (Handteller, Fingerblock, Daumen; starr am Handknochen), ≈ 80 Dreiecke je Hand
 *  1 Mittel – einfache Finger (vier Finger, Daumen) an den Fingerknochen, ≈ 300 Dreiecke je Hand
 *  2 Fein  – gegliederte Finger mit Knöcheln, Fingerkuppen und Nägeln (Drachenblütige: Krallen), Daumenballen,
 *            Handlinien und Knöchelfalten als Vertexfarbe, ≈ 1 k Dreiecke je Hand
 * Finger beugen sich über zwei Knochen (Grundgelenke, Mittelgelenke – Drehachse z quer zur Hand), der Daumen über
 * einen eigenen Knochen; die Ruhelage ist die gestreckte Hand (Posen: hands_pose.ts).
 * Handraum: Ursprung Handgelenk, x in die Handfläche, y nach oben (Finger hängen nach −y), z nach vorn (Daumenseite).
 */

/** Finger: z-Lage (Anteil der Handbreite), Radius-Faktor, Länge ab Grundgelenk (Anteil hl), Spreizung */
const FINGERS: { z: number; r: number; len: number; fan: number }[] = [
  { z: 0.35, r: 0.96, len: 0.44, fan: 0.06 }, // Zeigefinger
  { z: 0.12, r: 1.0, len: 0.48, fan: 0.015 }, // Mittelfinger
  { z: -0.12, r: 0.95, len: 0.45, fan: -0.03 }, // Ringfinger
  { z: -0.35, r: 0.84, len: 0.37, fan: -0.075 }, // kleiner Finger
];

export function buildHandsTiered(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs } = c;
  const d = mb.detail;
  const prevSurf = mb.surface;
  mb.surface = bs.scaled ? SURF.scales : SURF.skin;
  for (const side of [1, -1]) {
    if (d === 0) mitten(mb, c, side);
    else hand(mb, c, side, d === 2);
  }
  mb.surface = prevSurf;
}

/** Handraum → Figurenraum (Ruhelage) */
function makeHP(bs: BodyBuildCtx['bs'], side: number) {
  const W = bs.bones[side === 1 ? B.L_HAND : B.R_HAND];
  const z0 = bs.hand.z0;
  return (x: number, y: number, z: number, out = new THREE.Vector3()) => out.set(W.x - side * x, W.y + y, W.z + z0 + z);
}

// ───────────────────────────── Fern: Fäustling ─────────────────────────────

function mitten(mb: MeshBuilder, c: BodyBuildCtx, side: number): void {
  const { bs } = c;
  const H = bs.hand;
  const hl = H.hl, hw = H.hw, th = H.th;
  const sk = skin1(side === 1 ? B.L_HAND : B.R_HAND);
  const HP = makeHP(bs, side);
  const opt = { group: c.skinGroup, uvTile: c.skinTile, skin: sk, color: bs.skin };
  const X = new THREE.Vector3(1, 0, 0);
  // Handteller + Fingerblock in einem Zug (leicht zur Handfläche gekrümmt)
  const path = [HP(0, 0.01 * bs.s, 0), HP(0.002 * bs.s, -hl * 0.4, 0), HP(0.01 * bs.s, -hl * 0.72, 0), HP(0.03 * bs.s, -hl * 0.86, 0)];
  mb.sweep(path, [[hw * 0.36, th * 0.85], [hw * 0.5, th], [hw * 0.46, th * 0.75], [hw * 0.36, th * 0.6]], 6, { ...opt, up: v(0, 0, 1), capEnd: true, n: 2.6, shadeBottom: 0.1 });
  void X;
  // Daumen
  const t = H.thumb;
  mb.sweep([HP(t[0], t[1], t[2]), HP(t[0] + 0.012 * bs.s, -hl * 0.3, hw * 0.5), HP(t[0] + 0.022 * bs.s, -hl * 0.46, hw * 0.44)], [[th * 0.9, th * 0.8], [th * 0.75, th * 0.7], [th * 0.6, th * 0.55]], 4, { ...opt, capEnd: true });
}

function v(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

// ───────────────────────────── Mittel / Fein: Hand mit Fingern ─────────────────────────────

function hand(mb: MeshBuilder, c: BodyBuildCtx, side: number, fine: boolean): void {
  const { bs } = c;
  const H = bs.hand;
  const HB = side === 1 ? B.L_HAND : B.R_HAND;
  const FI = side === 1 ? B.L_FING : B.R_FING;
  const F2 = side === 1 ? B.L_FING2 : B.R_FING2;
  const TB = side === 1 ? B.L_THUMB : B.R_THUMB;
  const FA = side === 1 ? B.L_FARM : B.R_FARM;
  const HP = makeHP(bs, side);
  const dragon = bs.scaled;
  const skin = bs.skin;
  // Handfläche heller/rosiger, Handrücken etwas dunkler, Falten dunkler
  const palmCol: RGB = dragon ? mix(skin, bs.belly, 0.55) : mix(skin, rgb('#f2c6b4'), 0.18);
  const backCol: RGB = scaleRGB(skin, 0.96);
  const crease: RGB = scaleRGB(mix(skin, rgb('#8a4a3a'), 0.25), 0.82);
  const knuckle: RGB = dragon ? scaleRGB(skin, 0.9) : mix(skin, rgb('#c87a6a'), 0.16);
  const nailCol: RGB = dragon ? rgb('#2a2420') : mix(scaleRGB(skin, 1.02), rgb('#e8c4bc'), 0.3);
  const grp = { group: c.skinGroup, uvTile: c.skinTile };
  const hl = H.hl, hw = H.hw, th = H.th;

  // ── Handteller
  const m = H.mcp / hl;
  const rowsY = fine
    ? [0.0, -0.07, -0.16, -0.25, -0.34, -m + 0.07, -m + 0.025, -m - 0.005, -m - 0.035, -m - 0.055].map((k) => k * hl)
    : [0.0, -0.1, -0.28, -m + 0.03, -m - 0.03, -m - 0.05].map((k) => k * hl);
  // Die erste Reihe IST der Handgelenkring des Unterarms (gleiche Punkte, gleiche Teilung wie buildArms): die Hand
  // setzt nahtlos an, ohne Überlappung und Zacken. Teilung und Radien wie dort (Ring: x 0,95 · r, z 1,04 · r).
  const cols = fine ? 12 : 8;
  const kArm = polyK(cols) / polyK(8);
  const rw = Math.max(th * 0.82, bs.rWrist * kArm * 0.95);
  const rwz = Math.max(hw * 0.36, bs.rWrist * kArm * 1.04);
  const W = bs.bones[HB];
  const fz = FINGERS.map((f) => f.z * hw);
  mb.grid(
    rowsY.length,
    cols,
    true,
    (i, j, out) => {
      const y = rowsY[i];
      const t = -y / H.mcp; // 0 Handgelenk … 1 Knöchel
      const a = (j / cols) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Querschnitt: Breite entlang z, Dicke entlang x (Superellipse)
      const ex = 2 / 2.3;
      const pz = Math.sign(ca) * Math.pow(Math.abs(ca), ex);
      const px = Math.sign(sa) * Math.pow(Math.abs(sa), ex);
      // Handgelenk rund wie der Unterarm, Handteller flacher und breiter, an den Knöcheln gerundet, dahinter die
      // Schwimmhäute zwischen den Fingern (schmaler, flacher)
      // letzte Reihe schließt im Inneren der Finger (keine offene Kante)
      const web = smoothstep(0.98, 1.08, t);
      const close = i === rowsY.length - 1 ? 1 : 0;
      const hz = lerp(rwz, hw * (0.36 + 0.13 * smoothstep(0, 0.7, t)), smoothstep(0, 0.25, t)) * (1 - 0.1 * web - 0.25 * close);
      const hx = lerp(rw, th, smoothstep(0, 0.3, t)) * (1 - 0.1 * smoothstep(0.7, 1.0, t) - 0.25 * web - 0.45 * close);
      if (i === 0) {
        // Ring des Unterarms (Winkel dort: links a + π/2, rechts π/2 − a)
        const ta = side === 1 ? a + Math.PI / 2 : Math.PI / 2 - a;
        out.set(W.x + Math.cos(ta) * bs.rWrist * kArm * 0.95, W.y, W.z + Math.sin(ta) * bs.rWrist * kArm * 1.04);
        return;
      }
      let x = px * hx;
      let z = pz * hz;
      if (px > 0) {
        // Handfläche: Daumenballen und Kleinfingerballen
        const zz = z / hw;
        const thenar = Math.exp(-Math.pow((t - 0.42) / 0.3, 2) - Math.pow((zz - 0.3) / 0.2, 2));
        const hypo = Math.exp(-Math.pow((t - 0.55) / 0.35, 2) - Math.pow((zz + 0.34) / 0.16, 2));
        x += px * th * (0.45 * thenar + 0.18 * hypo);
      } else if (fine && t > 0.85) {
        // Knöchel auf dem Handrücken
        let k = 0;
        for (const f of fz) k = Math.max(k, Math.exp(-Math.pow((z - f) / (hw * 0.07), 2)));
        x -= th * 0.2 * k * smoothstep(0.85, 1, t) * -px;
      }
      HP(x, y, z, out);
    },
    {
      ...grp,
      skin: (i) => {
        const y = rowsY[i];
        if (i === 0) return skin1(FA);
        // Schwimmhäute zwischen den Fingern folgen zunehmend den Grundgliedern (falten sich beim Greifen mit ein)
        if (y >= -H.mcp + 0.02 * hl) return skin1(HB);
        return skin2(HB, FI, 0.75 * Math.min(1, (-y - H.mcp + 0.02 * hl) / (0.075 * hl)));
      },
      color: (i, j, x, _y, _z, out) => {
        const y = rowsY[i];
        const lx = (x - bs.bones[HB].x) * -side; // > 0 Handfläche
        let col = lx > 0.15 * th ? palmCol : backCol;
        if (fine && lx > 0.2 * th && (Math.abs(y + 0.5 * hl) < 0.012 * hl || Math.abs(y + 0.28 * hl) < 0.01 * hl)) col = crease;
        if (fine && lx < -0.3 * th && y < -0.48 * hl) col = knuckle;
        out[0] = col[0];
        out[1] = col[1];
        out[2] = col[2];
        void j;
      },
    },
  );

  // ── Finger
  FINGERS.forEach((f, k) => {
    const r = H.fr * f.r;
    const L = hl * f.len;
    const yM = -H.mcp, yP = -H.pip;
    const prox = H.pip - H.mcp;
    const dist = L - prox;
    const yD = yP - dist * 0.55;
    const yT = yP - dist;
    // Stationen: [y, Radiusfaktor, Rücken-Versatz (Knöchel), Farbe]
    type St = [number, number, number, RGB];
    const st: St[] = fine
      ? [
          [yM + 0.05 * hl, 0.96, 0.02, backCol],
          [yM, 1.08, 0.14, knuckle],
          [yM - prox * 0.5, 0.94, 0.02, backCol],
          [yP + 0.012 * hl, 0.98, 0.06, backCol],
          [yP, 1.04, 0.12, crease],
          [yD + 0.012 * hl, 0.92, 0.05, backCol],
          [yD, 0.92, 0.08, crease],
          [yD - (yD - yT) * 0.45, 0.88, 0, backCol],
          [yT + r * 0.7, 0.78, -0.02, backCol],
          [yT + r * 0.25, 0.5, -0.04, backCol],
          [yT, 0.0, -0.04, backCol],
        ]
      : [
          [yM + 0.05 * hl, 0.95, 0, backCol],
          [yM, 1.05, 0.08, backCol],
          [yP, 1.0, 0.05, backCol],
          [yD, 0.9, 0.02, backCol],
          [yT + r * 0.5, 0.72, 0, backCol],
          [yT, 0.0, 0, backCol],
        ];
    const path: THREE.Vector3[] = [];
    const radii: [number, number][] = [];
    const skins: SkinW[] = [];
    const colsR: RGB[] = [];
    // Endglied leicht zur Handfläche gebeugt (natürliche Ruhe)
    const bend = 0.12;
    for (const [y, rk, back, col] of st) {
      const below = Math.max(0, yD - y);
      const x = Math.sin(bend) * below - back * r;
      const z = f.z * hw + f.fan * Math.max(0, yM - y);
      path.push(HP(x, y, z));
      radii.push([r * rk * 1.04, r * rk * 0.96]);
      // Skin: Grundgelenk (Hand → Finger), Mittelgelenk (Finger → Endglieder)
      let sk: SkinW;
      if (y > yM + 0.025 * hl) sk = skin1(HB);
      else if (y > yM - 0.02 * hl) sk = skin2(HB, FI, smoothstep(yM + 0.025 * hl, yM - 0.02 * hl, y));
      else if (y > yP + 0.012 * hl) sk = skin1(FI);
      else if (y > yP - 0.014 * hl) sk = skin2(FI, F2, smoothstep(yP + 0.012 * hl, yP - 0.014 * hl, y));
      else sk = skin1(F2);
      skins.push(sk);
      colsR.push(col);
    }
    mb.sweep(path, radii, fine ? 6 : 5, { ...grp, up: v(0, 0, 1), skins, cols: colsR, n: 2.2 });
    if (fine) {
      // Nagel bzw. Kralle auf dem Endglied (Rückseite = −x im Handraum)
      const yn = yD - (yD - yT) * 0.56;
      const belowN = Math.max(0, yD - yn);
      const xn = Math.sin(bend) * belowN - r * 0.74;
      const zn = f.z * hw + f.fan * (yM - yn);
      const sk = skin1(F2);
      if (dragon) {
        const tip = HP(Math.sin(bend) * (yD - yT) + r * 0.25, yT - r * 0.9, zn);
        const base = HP(xn + r * 0.3, yn, zn);
        mb.surface = SURF.horn;
        mb.sweep([base, HP(xn + r * 0.1, yT - r * 0.2, zn), tip], [[r * 0.5, r * 0.32], [r * 0.32, r * 0.22], [r * 0.03, r * 0.03]], 5, { color: nailCol, skin: sk, up: v(0, 0, 1), capStart: true });
        mb.surface = SURF.scales;
      } else {
        // Nagel: flache Linse, zur Hälfte im Fingerrücken versenkt (keine abstehenden Kanten aus keinem Winkel)
        const ax = Math.sin(bend) * Math.max(0, yD - yn) - 0.62 * r;
        const along = HD(Math.sin(bend), -1, f.fan, side);
        nail(mb, HP(ax, yn, zn), along, HD(-1, 0, 0, side), r * 0.55, (yD - yT) * 0.3, r * 0.3, nailCol, sk);
      }
    }
  });

  // ── Daumen
  const t0 = H.thumb;
  const rt = H.fr * 1.1;
  const dir = v(0.14, -0.93, 0.3).normalize();
  const tl = hl * 0.45;
  const thumbBend = 0.16; // Endglied leicht zur Handfläche
  type TS = [number, number, RGB];
  const tst: TS[] = fine
    ? [[0.0, 1.15, backCol], [0.12, 1.22, backCol], [0.26, 1.12, knuckle], [0.4, 1.0, backCol], [0.6, 1.02, crease], [0.74, 0.96, backCol], [0.88, 0.84, backCol], [0.96, 0.58, backCol], [1.0, 0.0, backCol]]
    : [[0.0, 1.15, backCol], [0.3, 1.05, backCol], [0.62, 0.98, backCol], [0.9, 0.74, backCol], [1.0, 0.0, backCol]];
  const tp: THREE.Vector3[] = [];
  const tr: [number, number][] = [];
  const tsk: SkinW[] = [];
  const tcol: RGB[] = [];
  const side2 = v(0, 0, 1).addScaledVector(dir, -dir.z).normalize(); // grob Richtung Zeigefinger
  for (const [u, rk, col] of tst) {
    const s = u * tl;
    const after = Math.max(0, s - 0.6 * tl);
    const p = v(t0[0], t0[1], t0[2]).addScaledVector(dir, s);
    // Beugung im Endgelenk: zur Handfläche (+x) und leicht zum Zeigefinger
    p.x += Math.sin(thumbBend) * after;
    p.z -= side2.z * Math.sin(thumbBend) * after * 0.3;
    tp.push(HP(p.x, p.y, p.z));
    tr.push([rt * rk * 1.04, rt * rk * 0.92]);
    tsk.push(u < 0.1 ? skin2(HB, TB, 0.55) : skin1(TB));
    tcol.push(col);
  }
  mb.sweep(tp, tr, fine ? 6 : 5, { ...grp, up: v(0, 0, 1), skins: tsk, cols: tcol, n: 2.2 });
  if (fine) {
    // Daumennagel bzw. -kralle: Rückseite des Daumens (von der Handfläche weg, leicht nach vorn)
    const s = tl * 0.86;
    const nrm = v(-0.75, 0, 0.66).addScaledVector(dir, -v(-0.75, 0, 0.66).dot(dir)).normalize();
    const wn = HD(nrm.x, nrm.y, nrm.z, side);
    const c0 = v(t0[0], t0[1], t0[2]).addScaledVector(dir, s);
    c0.x += Math.sin(thumbBend) * (s - 0.6 * tl);
    if (dragon) {
      c0.addScaledVector(nrm, rt * 0.74);
      const wp = HP(c0.x, c0.y, c0.z);
      const wd = HD(dir.x, dir.y, dir.z, side);
      mb.surface = SURF.horn;
      const tipL = wp.clone().addScaledVector(wd, rt * 1.1).addScaledVector(wn, -rt * 0.3);
      mb.sweep([wp.clone().addScaledVector(wd, -rt * 0.4), tipL], [[rt * 0.45, rt * 0.3], [rt * 0.03, rt * 0.03]], 5, { color: nailCol, skin: skin1(TB), capStart: true });
      mb.surface = SURF.scales;
    } else {
      // Nagel als versenkte Linse (Mitte 0,62 · Radius unter der Oberfläche)
      c0.addScaledVector(nrm, rt * 0.62);
      const along = HD(dir.x + Math.sin(thumbBend), dir.y, dir.z - side2.z * Math.sin(thumbBend) * 0.3, side);
      nail(mb, HP(c0.x, c0.y, c0.z), along, wn, rt * 0.58, tl * 0.11, rt * 0.3, nailCol, skin1(TB));
    }
  }
}

/** Richtung im Handraum → Figurenraum (normiert) */
function HD(x: number, y: number, z: number, side: number): THREE.Vector3 {
  return new THREE.Vector3(-side * x, y, z).normalize();
}

const _nq = new THREE.Quaternion();
const _nm = new THREE.Matrix4();
const _nx = new THREE.Vector3();
const _ny = new THREE.Vector3();
const _nz = new THREE.Vector3();

/**
 * Finger-/Daumennagel als flache Linse: Mitte C (unter der Hautoberfläche), Längsrichtung `along` (zur Spitze),
 * Rückennormale `n`; Halbachsen w (quer), l (längs), t (Dicke). Nagelwurzel etwas dunkler, freier Rand heller.
 */
function nail(mb: MeshBuilder, C: THREE.Vector3, along: THREE.Vector3, n: THREE.Vector3, w: number, l: number, t: number, col: RGB, sk: SkinW): void {
  _ny.copy(along).normalize();
  _nz.copy(n).addScaledVector(_ny, -n.dot(_ny)).normalize();
  _nx.crossVectors(_ny, _nz);
  _nq.setFromRotationMatrix(_nm.makeBasis(_nx, _ny, _nz));
  const root = scaleRGB(col, 0.9);
  const tip = mix(col, rgb('#ffffff'), 0.3);
  const cx = C.x, cy = C.y, cz = C.z, ax = _ny.x, ay = _ny.y, az = _ny.z;
  const prev = mb.surface;
  mb.surface = SURF.horn;
  mb.ellipsoid(C, w, l, t, 3, 6, {
    skin: sk,
    color: (_i, _j, x, y, z, out) => {
      // Lage entlang des Nagels: −1 Wurzel … +1 freier Rand
      const u = ((x - cx) * ax + (y - cy) * ay + (z - cz) * az) / l;
      const c = u > 0.55 ? tip : u < -0.4 ? root : col;
      out[0] = c[0];
      out[1] = c[1];
      out[2] = c[2];
    },
  }, _nq);
  mb.surface = prev;
}

