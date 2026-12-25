import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, SURF, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_HEAD, SKIN_JAW, faceSkin, lod, mouthBone, setRGB } from './head_shape';
import type { FaceAnchors } from './head';

/**
 * Gesichtsteile: Nase und Lippen als Flächenstücke auf der Kopfform (Ränder liegen knapp unter der Haut, dadurch ohne
 * sichtbare Naht), Mundinnenraum mit Zähnen, Ohren mit Muschel und Krempe, Hauer, Bemalung/Narben/Sommersprossen.
 */

/** Haut-Bindung am Flächenpunkt (fein: Gesichtsmimik; sonst starr am Kopf) */
function faceBind(mb: MeshBuilder, hs: HeadShape, th: number, ph: number): SkinW {
  return mb.detail === 2 ? hs.skinAtAngles(th, ph) : SKIN_HEAD;
}

// ───────────────────────────── Nase ─────────────────────────────

interface NoseParams {
  phTop: number;
  phTip: number;
  phBase: number;
  proj: number;
  wBridge: number;
  wTip: number;
  wBase: number;
  ala: number;
  /** Stupsnase (+) / Hakennase (−) */
  upturn: number;
  hump: number;
  /** Knollenradius (> 0: runde Nasenspitze als eigene Kugel, Gnome/Zwerge) */
  bulbR: number;
}

function noseParams(bs: BodySpec, hs: HeadShape): NoseParams {
  const f = bs.face;
  const race = bs.race.id;
  const k = hs.k;
  let size = lerp(0.85, 1.22, f.noseSize) * bs.style.nose;
  const len = lerp(0.88, 1.18, f.noseLength);
  let proj = 0.0155 * k * len;
  let wide = 1;
  let bulb = 1;
  let phTip = 1.84 + (len - 1) * 0.1;
  let upturn = 0;
  let hump = 0;
  if (race === 'gnome') {
    const g = bs.opt('noseSize', 1.1);
    size *= 1.15 * g;
    bulb = 1.75 * g;
    proj *= 1.45 * g;
    phTip += 0.03;
  } else if (race === 'dwarf') {
    bulb = 1.45;
    proj *= 1.2;
    phTip += 0.03;
    hump = 0.12;
  } else if (race === 'orc') {
    wide = 1.5;
    proj *= 0.68;
    bulb = 1.15;
    upturn = 0.35;
  } else if (race === 'halfling') {
    bulb = 1.25;
    proj *= 0.8;
    phTip -= 0.03;
    upturn = 0.25;
  } else if (race === 'high_elf' || race === 'wood_elf') {
    wide = 0.8;
    bulb = 0.85;
    proj *= 1.05;
    upturn = 0.12;
  } else if (race === 'tiefling') {
    wide = 0.9;
    hump = 0.06;
  } else if (race === 'human' && f.noseLength > 0.6) {
    hump = 0.08;
  }
  const kw = 1 / (hs.hw / k / 0.088);
  return {
    phTop: hs.eyePh - 0.05,
    phTip,
    phBase: phTip + 0.085 + 0.02 * (bulb - 1),
    proj,
    wBridge: 0.065 * size * Math.sqrt(wide) * kw,
    wTip: 0.14 * size * Math.max(wide, Math.min(1.25, bulb) * 0.92) * kw,
    wBase: 0.18 * size * wide * kw * (0.9 + 0.1 * Math.min(1.3, bulb)),
    ala: 0.34 * (race === 'orc' ? 1.3 : 1),
    upturn,
    hump,
    bulbR: bulb > 1.3 ? 0.0085 * k * size * bulb * 0.72 : 0,
  };
}

export function buildNose(mb: MeshBuilder, bs: BodySpec, hs: HeadShape): void {
  const k = hs.k;
  const P = noseParams(bs, hs);
  const race = bs.race.id;
  const rows = lod(mb, 4, 8, 13);
  const cols = lod(mb, 4, 7, 11);
  const noseCol = race === 'dwarf' || race === 'gnome' ? mix(bs.skin, rgb('#d26a5a'), 0.12) : mix(bs.skin, rgb('#c87060'), 0.04);
  const tipCol = mix(noseCol, rgb('#d0645a'), race === 'dwarf' || race === 'gnome' ? 0.14 : 0.07);
  const nostrilCol = mix(scaleRGB(bs.skin, 0.35), rgb('#4a1e1a'), 0.3);
  const edge = -0.0013 * k;
  // Längsprofil: t 0 Wurzel … 0.62 Spitze oben … 0.8 Spitze unten … 1 Ansatz an der Oberlippe
  const prof = (t: number) => {
    let ph: number, h: number, w: number;
    if (t < 0.62) {
      const u = t / 0.62;
      ph = lerp(P.phTop, P.phTip - 0.035, u);
      h = lerp(0.0022 * k, P.proj * 0.88, Math.pow(u, 1.35)) + P.hump * P.proj * Math.sin(u * PI) * 0.6;
      w = lerp(P.wBridge, P.wTip * 0.82, Math.pow(u, 2.2));
    } else if (t < 0.8) {
      const u = (t - 0.62) / 0.18;
      ph = lerp(P.phTip - 0.035, P.phTip + 0.03, u);
      h = P.proj * (0.88 + 0.12 * Math.sin(u * PI * 0.85)) * (1 + P.upturn * 0.06 * (1 - u));
      w = lerp(P.wTip * 0.82, P.wTip, Math.sin(u * PI * 0.5));
    } else {
      const u = (t - 0.8) / 0.2;
      ph = lerp(P.phTip + 0.03, P.phBase, u);
      h = P.proj * lerp(0.92, 0.1, Math.pow(u, 0.75 - P.upturn * 0.3));
      w = lerp(P.wTip, P.wBase, Math.pow(u, 0.6));
    }
    return { ph, h, w };
  };
  const height = (t: number, s: number, h: number) => {
    const as = Math.abs(s);
    // runder Querschnitt (Kuppel), der weich in die Wangen ausläuft
    let v = h * Math.pow(Math.max(0, 1 - as * as), 1.15);
    // Nasenflügel und Flügelfurche
    v += P.ala * P.proj * Math.exp(-Math.pow((as - 0.66) / 0.18, 2)) * Math.exp(-Math.pow((t - 0.87) / 0.09, 2)) * smoothstep(1, 0.86, as);
    if (mb.detail === 2) {
      v -= 0.12 * P.proj * Math.exp(-Math.pow((as - 0.45) / 0.08, 2)) * Math.exp(-Math.pow((t - 0.8) / 0.07, 2));
      // Nasenlöcher an der Unterseite
      v -= 0.22 * P.proj * Math.exp(-Math.pow((as - 0.33) / 0.12, 2)) * Math.exp(-Math.pow((t - 0.93) / 0.045, 2));
    }
    return lerp(v, edge, smoothstep(0.86, 1, as));
  };
  const prevSurf = mb.surface;
  mb.surface = SURF.skin;
  const T: number[] = [];
  for (let i = 0; i < rows; i++) T.push(i / (rows - 1));
  mb.grid(
    rows,
    cols,
    false,
    (i, j, out) => {
      const t = T[i];
      const s = (j / (cols - 1)) * 2 - 1;
      const p = prof(t);
      const flare = 1 + 0.12 * smoothstep(0.7, 1, t);
      hs.surf(s * p.w * flare, p.ph, height(t, s, p.h), out);
    },
    {
      group: bs.scaled ? G_SCALES : G_MATTE,
      skin: (i, j) => {
        const t = T[i];
        const s = (j / (cols - 1)) * 2 - 1;
        const p = prof(t);
        return faceBind(mb, hs, s * p.w, p.ph);
      },
      color: (i, j, _x, _y, _z, out) => {
        const t = T[i];
        const s = (j / (cols - 1)) * 2 - 1;
        const as = Math.abs(s);
        let c = mix(noseCol, tipCol, Math.exp(-Math.pow((t - 0.72) / 0.14, 2)) * (1 - as * 0.6));
        // Seiten dunkler, Rücken heller
        c = scaleRGB(c, 1.03 - 0.07 * smoothstep(0.35, 0.95, as) * (t < 0.7 ? 1 : 0.4));
        if (mb.detail === 2 && t > 0.86 && t < 0.99 && as > 0.14 && as < 0.55) c = mix(c, nostrilCol, 0.85 * Math.exp(-Math.pow((as - 0.33) / 0.14, 2)) * Math.exp(-Math.pow((t - 0.93) / 0.05, 2)));
        else if (mb.detail < 2 && t > 0.84 && as > 0.15 && as < 0.55) c = mix(c, nostrilCol, 0.7);
        setRGB(out, c);
      },
    },
  );
  if (P.bulbR > 0) {
    // Knollennase: runde Spitze, sitzt auf dem Nasenrücken
    const ph = P.phTip + 0.012;
    const base = hs.point(0, ph, new THREE.Vector3());
    const n = hs.normal(0, ph, new THREE.Vector3());
    const c = base.addScaledVector(n, P.proj * 0.92 - P.bulbR * 0.55);
    mb.ellipsoid(c, P.bulbR * 1.05, P.bulbR * 0.92, P.bulbR, lod(mb, 3, 5, 8), lod(mb, 5, 8, 12), {
      group: bs.scaled ? G_SCALES : G_MATTE,
      skin: faceBind(mb, hs, 0, ph),
      color: (_i, _j, _x, y, _z, out) => setRGB(out, mix(tipCol, scaleRGB(noseCol, 0.86), smoothstep(c.y, c.y - P.bulbR, y) * 0.6)),
    });
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Mund ─────────────────────────────

/** Lippenform (Winkel auf der Kopfform) – auch für Bart und Mundknoten verwendet */
export interface LipShape {
  line: (s: number) => number;
  upper: (s: number) => number;
  lower: (s: number) => number;
  w: number;
  full: number;
}

export function lipShape(bs: BodySpec, hs: HeadShape): LipShape {
  const f = bs.face;
  const race = bs.race.id;
  const smile = race === 'orc' ? 0.005 : 0.03 + 0.02 * f.cheek;
  const full = (bs.female ? 1.18 : 1) * (race === 'orc' ? 0.85 : race === 'dwarf' ? 0.85 : race === 'tiefling' ? 1.05 : 1);
  const bow = bs.female ? 1.3 : 0.9;
  const line = (s: number) => hs.mouthPh - Math.pow(Math.abs(s), 2.2) * smile * 0.8;
  const upper = (s: number) => {
    const as = Math.abs(s);
    let h = 0.05 * full * Math.pow(Math.max(0, 1 - as * as), 0.55);
    h -= 0.009 * bow * Math.exp(-(s * s) / 0.01);
    h += 0.005 * bow * Math.exp(-Math.pow(as - 0.24, 2) / 0.008);
    return line(s) - h;
  };
  const lower = (s: number) => line(s) + 0.064 * full * Math.pow(Math.max(0, 1 - s * s), 0.6);
  return { line, upper, lower, w: hs.mouthW, full };
}

/** Mundwinkel-Knoten (vom Animator verschoben) – unabhängig von der Detailstufe */
export function mouthAnchors(bs: BodySpec, hs: HeadShape, anchors: FaceAnchors): void {
  const L = lipShape(bs, hs);
  const k = hs.k;
  for (const side of [1, -1]) {
    const p = hs.surf(side * L.w, L.line(1) + 0.004, 0.0016 * k, new THREE.Vector3());
    (side > 0 ? anchors.mouthL : anchors.mouthR).copy(p);
  }
  anchors.hasLips = true;
}

/** Zeilen des Mundschlitzes (für das Loch in der Kopfhaut der feinen Stufe) */
export function mouthSlot(hs: HeadShape): { ph0: number; ph1: number; th: number } {
  return { ph0: hs.mouthPh - 0.03, ph1: hs.mouthPh + 0.034, th: hs.mouthW * 0.78 };
}

export function buildMouth(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, anchors: FaceAnchors): void {
  const k = hs.k;
  const L = lipShape(bs, hs);
  mouthAnchors(bs, hs, anchors);
  const prevSurf = mb.surface;
  const cornerW = (s: number) => Math.pow(Math.abs(s), 1.7);
  const lipBind = (s: number, th: number, ph: number, t: number, lower: boolean): SkinW => {
    const cw = cornerW(s);
    const side = s >= 0 ? 1 : -1;
    let wj = lower ? 1 - cw : 0;
    let wm = cw;
    if (mb.detail === 2) {
      const sk = hs.skinAtAngles(th, ph);
      const b = smoothstep(0.75, 1.12, t);
      wj = lerp(wj, sk.b1 === B.JAW ? sk.w1 : 0, b);
      wm = lerp(wm, sk.b2 === mouthBone(side) ? sk.w2 : 0, b);
    }
    return faceSkin(B.JAW, wj, mouthBone(side), wm, B.HEAD, 0);
  };
  const fine = mb.detail === 2;
  const tUp = fine ? [0, 0.12, 0.3, 0.5, 0.7, 0.86, 1.0, 1.14] : [0, 0.35, 0.8, 1.12];
  const offUp = fine ? [0.0008, 0.0018, 0.0026, 0.0027, 0.0022, 0.0013, 0.0006, -0.0009] : [0.0009, 0.0026, 0.0018, -0.0009];
  const tLo = tUp;
  const offLo = fine ? [0.0009, 0.0022, 0.0033, 0.0035, 0.0027, 0.0013, 0.0003, -0.0009] : [0.001, 0.0034, 0.0022, -0.0009];
  const cols = fine ? 13 : 9;
  const upCol = scaleRGB(bs.lips, 0.93);
  const loCol = scaleRGB(bs.lips, 1.04);
  const lineCol = mix(scaleRGB(bs.lips, 0.55), rgb('#3a1814'), 0.3);
  const lip = (lower: boolean) => {
    const ts = lower ? tLo : tUp;
    const offs = lower ? offLo : offUp;
    const taper = (s: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.5)), 0.5);
    const at = (i: number, j: number) => {
      const s = (j / (cols - 1)) * 2 - 1;
      const t = ts[i];
      const ph0 = L.line(s);
      const ph1 = lower ? L.lower(s) : L.upper(s);
      return { s, t, th: s * L.w, ph: lerp(ph0, ph1, t) };
    };
    mb.grid(
      ts.length,
      cols,
      false,
      (i, j, out) => {
        const a = at(i, j);
        const o = offs[i] * k * (offs[i] > 0 ? (0.25 + 0.75 * taper(a.s)) * (offs[i] > 0.002 ? L.full : 1) : 1);
        hs.surf(a.th, a.ph, o, out);
      },
      {
        skin: (i, j) => {
          const a = at(i, j);
          return lipBind(a.s, a.th, a.ph, a.t, lower);
        },
        color: (i, j, _x, _y, _z, out) => {
          const a = at(i, j);
          let c = lower ? loCol : upCol;
          if (i === 0) c = lineCol;
          else if (lower && fine && a.t > 0.25 && a.t < 0.6) c = scaleRGB(c, 1.07);
          // Lippenrand weich in die Haut
          if (a.t >= 0.99) c = mix(c, bs.skin, 0.65);
          setRGB(out, c);
        },
      },
    );
  };
  mb.surface = SURF.lip;
  lip(false);
  lip(true);
  // Mundinnenraum: dunkle Tasche, obere Hälfte am Kopf, untere am Kiefer
  mb.surface = SURF.skin;
  const mc = hs.surf(0, hs.mouthPh + 0.004, fine ? -0.0062 * k : -0.0035 * k, new THREE.Vector3());
  const halfW = Math.sin(L.w) * hs.hw * (fine ? 0.92 : 0.85);
  const depth = fine ? 0.0048 * k : 0.004 * k;
  mb.ellipsoid(mc, halfW, (fine ? 0.0072 : 0.0048) * k, depth, lod(mb, 2, 3, 3), lod(mb, 4, 6, 8), {
    color: rgb('#2e1210'),
    skin: (_i, _j, x, y) => {
      const d = (x - mc.x) / halfW;
      const side = d >= 0 ? 1 : -1;
      const cw = smoothstep(0.3, 1, Math.abs(d));
      const low = smoothstep(mc.y + 0.0015 * k, mc.y - 0.0015 * k, y);
      return faceSkin(B.JAW, low * (1 - cw * 0.5), mouthBone(side), cw * (1 - low * 0.5), B.HEAD, 0);
    },
  });
  if (fine) {
    // Zähne (nur sichtbar bei geöffnetem Mund) und Zunge
    mb.surface = SURF.bone;
    const teeth = (lower: boolean) => {
      const ph0 = hs.mouthPh + (lower ? 0.008 : -0.026);
      const ph1 = hs.mouthPh + (lower ? 0.03 : -0.003);
      const tw = L.w * 0.72;
      mb.grid(
        2,
        9,
        false,
        (i, j, out) => {
          const s = (j / 8) * 2 - 1;
          const t = i;
          const notch = mb.detail === 2 ? 0.003 * Math.abs(Math.sin(s * PI * 3.5)) : 0;
          const ph = lerp(ph0, ph1, t) + (lower ? -notch : notch) * (lower ? 1 - t : t);
          hs.surf(s * tw, ph, -0.0012 * k - Math.pow(Math.abs(s), 2) * 0.0035 * k, out);
        },
        {
          color: (i, j, _x, _y, _z, out) => setRGB(out, mix(rgb('#ece6d6'), rgb('#b8a890'), (lower ? i === 0 : i === 1) ? 0 : Math.abs((j / 8) * 2 - 1) * 0.5)),
          skin: lower ? SKIN_JAW : SKIN_HEAD,
        },
      );
    };
    teeth(false);
    teeth(true);
    mb.surface = SURF.lip;
    const tg = hs.surf(0, hs.mouthPh + 0.03, -0.0058 * k, new THREE.Vector3());
    mb.ellipsoid(tg, halfW * 0.62, 0.0022 * k, 0.0036 * k, 2, 6, { color: rgb('#a8504a'), skin: SKIN_JAW });
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Hauer ─────────────────────────────

export function buildTusks(mb: MeshBuilder, bs: BodySpec, hs: HeadShape): void {
  const k = hs.k;
  const len = 0.022 * k * bs.opt('tuskLength', 1);
  const ivory = rgb('#e8dcc0');
  const root = rgb('#b8a88a');
  const prevSurf = mb.surface;
  mb.surface = SURF.bone;
  const n = lod(mb, 2, 4, 7);
  const seg = lod(mb, 4, 6, 9);
  for (const side of [1, -1]) {
    const th = side * 0.21;
    const base = hs.surf(th, hs.mouthPh + 0.07, 0.002 * k, new THREE.Vector3());
    const up = v3(side * 0.2, 1, 0.25).normalize();
    const out = v3(side, 0, 0.35).normalize();
    const pts: THREE.Vector3[] = [base.clone().addScaledVector(up, -0.006 * k)];
    const radii: [number, number][] = [[0.0058 * k, 0.0058 * k]];
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      // leicht nach außen geschwungen
      pts.push(base.clone().addScaledVector(up, len * t).addScaledVector(out, len * 0.18 * t * t).add(v3(0, 0, -0.002 * k * t * t)));
      const r = 0.0058 * k * (1 - Math.pow(t, 1.25) * 0.9) * (1 + (mb.detail === 2 ? 0.05 * Math.sin(t * 14) * (1 - t) : 0));
      radii.push([r, r * 0.92]);
    }
    mb.sweep(pts, radii, seg, {
      cols: pts.map((_, q) => mix(root, ivory, smoothstep(0, 0.4, (q - 1) / n))),
      skin: SKIN_JAW,
      capStart: true,
      capEnd: true,
    });
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Ohren ─────────────────────────────

export function buildEars(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, cover: string): void {
  const shape = bs.race.ears;
  if (shape === 'none') return;
  if (cover === 'hood' && shape !== 'long' && shape !== 'pointed' && shape !== 'large') return;
  const k = hs.k;
  const race = bs.race.id;
  // Parameter: Länge, Breite, Neigung nach hinten, Abstehen, Spitzheit
  // rundes Ohr (Version 2.7): größer und breiter – zu den größeren Köpfen wirkten die Ohren wie kleine Zipfel
  let len = 0.066 * k, wid = 0.0215 * k, back = 0.2, flare = 0.34, sharp = 0;
  if (shape === 'pointed') {
    const el = bs.opt('earLength', 1);
    len = 0.068 * k * (0.6 + 0.4 * el) + 0.03 * k * (el - 0.7);
    back = 0.62;
    flare = 0.42;
    sharp = 1;
  } else if (shape === 'long') {
    const el = bs.opt('earLength', 1);
    len = 0.1 * k * el;
    back = 0.92;
    flare = 0.48;
    sharp = 1;
  } else if (shape === 'large') {
    const es = bs.opt('earSize', 1);
    len = 0.075 * k * es;
    wid = 0.03 * k * es;
    back = 0.55;
    flare = 0.85;
    sharp = 0.55;
  } else if (shape === 'small_pointed') {
    const el = race === 'half_elf' ? bs.opt('earLength', 1) : 1;
    len = 0.062 * k * (0.75 + 0.25 * el);
    back = race === 'orc' ? 0.6 : 0.5;
    flare = race === 'orc' ? 0.6 : 0.4;
    sharp = 0.85;
  }
  const inner = mix(scaleRGB(bs.skin, 0.74), rgb('#a04a40'), 0.2);
  const rim = mix(bs.skin, rgb('#d07a6a'), bs.scaled ? 0 : 0.2);
  const rowsN = lod(mb, 3, 5, 7);
  const seg = lod(mb, 3, 7, 10);
  const prevSurf = mb.surface;
  mb.surface = bs.scaled ? SURF.scales : SURF.skin;
  for (const side of [1, -1]) {
    const th = side * (PI / 2 + 0.06);
    const ph = PI / 2 + 0.13;
    const base = hs.surf(th, ph, -0.002 * k, new THREE.Vector3());
    const A = v3(0, Math.cos(back), -Math.sin(back));
    const Nout = v3(side * Math.cos(flare * 0.6), 0, -Math.sin(flare * 0.6));
    const W = new THREE.Vector3().crossVectors(A, Nout).normalize();
    if (W.z < 0) W.negate();
    const curl = v3(0, -0.25, -1).normalize();
    // Mittellinie und Querschnitt je Zeile
    const C: THREE.Vector3[] = [];
    const Wd: number[] = [];
    const Th: number[] = [];
    const Sh: number[] = [];
    for (let q = 0; q <= rowsN; q++) {
      const t = q / rowsN;
      const P = base.clone().addScaledVector(A, len * (t - 0.22)).addScaledVector(v3(0, 1, 0), -0.25 * len * Math.max(0, 0.22 - t));
      // spitze Ohren stehen zur Spitze hin ab; runde Ohren in der Mitte am weitesten, oben legen sie sich wieder an
      P.addScaledVector(Nout, 0.003 * k + (sharp > 0 ? Math.pow(t, 1.4) * len * flare * 0.45 : Math.pow(Math.sin(Math.min(1, t * 1.08) * PI), 0.7) * len * flare * 0.42));
      if (sharp > 0.9) P.addScaledVector(curl, len * 0.06 * t * t);
      C.push(P);
      let w: number;
      if (sharp > 0) {
        const peak = sharp > 0.7 ? 0.32 : 0.42;
        w = t < peak ? 0.7 + 0.3 * Math.sin((t / peak) * PI * 0.5) : Math.pow(Math.max(0, 1 - (t - peak) / (1 - peak)), 0.75 + sharp * 0.35);
        w *= wid * (sharp > 0.9 ? 1 : 1.15);
      } else {
        // rundes Ohr: oben halbkreisförmig, unten Ohrläppchen
        w = wid * Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.52) / 0.52, 2))) * (t < 0.3 ? 0.85 + 0.5 * t : 1);
      }
      Wd.push(Math.max(w, 0.0008 * k));
      Th.push(0.0032 * k * (1 - t * 0.35) * (t < 0.12 ? 1.25 : 1));
      // Muschel: in der Mitte vertieft, an Spitze und Ohrläppchen flach
      Sh.push(t < 0.1 || t > 0.9 ? 0 : smoothstep(0.1, 0.3, t) * (1 - smoothstep(0.7, 0.9, t)));
    }
    mb.grid(
      rowsN + 1,
      seg,
      true,
      (i, j, out) => {
        const ps = (j / seg) * PI * 2;
        const cx = Math.cos(ps), sy = Math.sin(ps);
        let depth = Th[i] * sy;
        if (sy > 0 && mb.detail > 0) depth = Th[i] * (sy - 0.85 * Sh[i] * Math.pow(Math.max(0, 1 - cx * cx), 1.5));
        // vordere Kante (zum Gesicht) liegt näher am Kopf
        const across = Wd[i] * cx;
        out.copy(C[i]).addScaledVector(W, across).addScaledVector(Nout, depth - (cx > 0 ? 0.25 * Wd[i] * cx * Sh[i] : 0));
      },
      {
        group: bs.scaled ? G_SCALES : G_MATTE,
        skin: SKIN_HEAD,
        color: (i, j, _x, _y, _z, out) => {
          const ps = (j / seg) * PI * 2;
          const cx = Math.cos(ps), sy = Math.sin(ps);
          let c = bs.skin;
          if (sy > 0.2 && Math.abs(cx) < 0.75 && i > 0 && i < rowsN) c = mix(bs.skin, inner, Sh[i] * 0.9 + 0.1);
          else if (sy > -0.2 && Math.abs(cx) > 0.8) c = rim;
          setRGB(out, c);
        },
      },
    );
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Bemalung, Narben, Sommersprossen ─────────────────────────────

export function decal(
  mb: MeshBuilder,
  hs: HeadShape,
  th: number,
  ph: number,
  w: number,
  h: number,
  rot: number,
  col: RGB,
  shape: 'rect' | 'leaf' | 'dot' = 'rect',
  group = G_MATTE,
  off = 0.0011,
): void {
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const step = mb.detail === 2 ? 0.05 : 0.07;
  const rows = shape === 'dot' ? 2 : Math.max(mb.detail === 0 ? 2 : 3, Math.ceil(h / step) + 1);
  const cols = shape === 'dot' ? (mb.detail === 2 ? 5 : 4) : Math.max(2, Math.ceil(w / step) + 1);
  const pos = (i: number, j: number) => {
    let u: number, v: number;
    if (shape === 'dot') {
      const rr = i / (rows - 1);
      const a = (j / cols) * PI * 2;
      u = Math.cos(a) * rr;
      v = Math.sin(a) * rr;
    } else {
      v = (i / (rows - 1)) * 2 - 1;
      u = (j / (cols - 1)) * 2 - 1;
      if (shape === 'leaf') u *= Math.pow(1 - Math.abs(v), 0.8);
    }
    const du = u * w, dv = v * h;
    return { th: th + (du * cr - dv * sr), ph: ph + (du * sr + dv * cr) };
  };
  mb.grid(
    rows,
    cols,
    shape === 'dot',
    (i, j, out) => {
      const p = pos(i, j);
      hs.surf(p.th, p.ph, off * hs.k, out);
    },
    {
      group,
      color: col,
      skin: mb.detail === 2 ? (i, j) => {
        const p = pos(i, j);
        return hs.skinAtAngles(p.th, p.ph);
      } : SKIN_HEAD,
    },
  );
}

export function buildMarkings(mb: MeshBuilder, bs: BodySpec, hs: HeadShape): void {
  const race = bs.race.id;
  let seed = bs.seed * 1000;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const prevSurf = mb.surface;
  mb.surface = SURF.skin;
  // Sommersprossen (fern: keine)
  const fr = race === 'human' || race === 'half_elf' ? bs.opt('freckles', 0) : 0;
  if (fr > 0.01 && mb.detail > 0) {
    const col = mix(bs.skin, rgb('#8a4a2a'), 0.45);
    const count = Math.round((8 + fr * 26) * (mb.detail === 2 ? 0.8 : 0.45));
    for (let q = 0; q < count; q++) {
      const side = q % 2 ? 1 : -1;
      rnd();
      const th = side * (0.08 + rnd() * 0.5);
      const ph = 1.68 + rnd() * 0.28 + (Math.abs(th) < 0.15 ? -0.08 : 0);
      const sz = mb.detail === 2 ? 0.009 + rnd() * 0.006 : 0.012;
      decal(mb, hs, th, ph, sz, sz, 0, mix(bs.skin, col, 0.45 + fr * 0.5 * (0.6 + 0.4 * hash3(q, 3, 1))), 'dot');
    }
  }
  // Narbe
  const scar = race === 'human' || race === 'orc' ? bs.optS('scar', 'none') : 'none';
  const scarCol = mix(scaleRGB(bs.skin, 0.8), rgb('#b0524a'), 0.45);
  const scarLight = mix(bs.skin, rgb('#f0d0c0'), 0.3);
  if (scar === 'cheek') {
    decal(mb, hs, -0.62, 1.85, 0.012, 0.16, 0.55, scarCol);
    if (mb.detail === 2) decal(mb, hs, -0.62, 1.85, 0.005, 0.15, 0.55, scarLight, 'rect', G_MATTE, 0.0016);
    if (mb.detail > 0) {
      decal(mb, hs, -0.62, 1.85, 0.03, 0.015, 0.55, scarCol);
      decal(mb, hs, -0.56, 1.8, 0.03, 0.012, 0.55, scarCol);
    }
  } else if (scar === 'brow') {
    decal(mb, hs, hs.eyeTh + 0.04, hs.eyePh - 0.28, 0.014, 0.14, 0.15, scarCol);
  }
  // Kriegsbemalung (Ork)
  if (race === 'orc') {
    const wp = bs.optS('warpaint', 'none');
    const col = rgb('#2a2224');
    if (wp === 'jaw') {
      for (const x of [-0.18, 0, 0.18]) decal(mb, hs, x, 2.42, 0.03, 0.13, 0, col);
      for (const side of [1, -1]) decal(mb, hs, side * 0.75, 2.05, 0.035, 0.22, side * 0.3, col);
    } else if (wp === 'eyes') {
      decal(mb, hs, 0, hs.eyePh, 1.05, 0.085, 0, scaleRGB(rgb('#7a1e1a'), 0.9));
    }
  }
  // Waldelfen-Bemalung
  if (race === 'wood_elf') {
    const fp = bs.optS('facepaint', 'none');
    const col = rgb(bs.optS('paintColor', '#2f5a2a'));
    if (fp === 'stripes') {
      for (const side of [1, -1]) {
        for (let q = 0; q < 3; q++) decal(mb, hs, side * (0.55 + q * 0.13), 1.82 + q * 0.04, 0.02, 0.16, side * 0.35, col);
      }
    } else if (fp === 'leaves') {
      for (const side of [1, -1]) {
        // Ranke von der Schläfe über den Wangenknochen
        const N = mb.detail === 0 ? 3 : 5;
        for (let q = 0; q < N; q++) {
          const t = q / (N - 1);
          const th = side * (0.95 - t * 0.42);
          const ph = 1.35 + t * 0.42;
          decal(mb, hs, th, ph, 0.03, 0.065, side * (0.8 + t * 0.6) + (q % 2 ? 0.7 : -0.7), col, 'leaf');
        }
        decal(mb, hs, side * 0.75, 1.55, 0.012, 0.25, side * 0.6, col);
      }
    }
  }
  // Hochelfen-Stirnzeichen
  if (race === 'high_elf') {
    const c = bs.optS('circlet', 'none');
    const silver = rgb('#dfe6f0');
    mb.surface = SURF.metal;
    if (c === 'dot') {
      decal(mb, hs, 0, 1.12, 0.03, 0.03, 0, rgb('#cfe2ff'), 'dot', G_GLOW, 0.0016);
      for (let q = 0; q < 4; q++) decal(mb, hs, 0, 1.12, 0.008, 0.075, (q * PI) / 4, silver, 'leaf', G_METAL, 0.0012);
    } else if (c === 'line') {
      decal(mb, hs, 0, 1.08, 0.012, 0.2, 0, silver, 'rect', G_METAL, 0.0013);
      decal(mb, hs, 0, 0.86, 0.02, 0.02, 0, rgb('#cfe2ff'), 'dot', G_GLOW, 0.0016);
    }
  }
  mb.surface = prevSurf;
}
