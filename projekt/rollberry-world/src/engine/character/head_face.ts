import * as THREE from 'three';
import { clamp, G_GLOW, G_MATTE, G_METAL, G_SCALES, SURF, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_HEAD, SKIN_JAW, faceSkin, lod, mouthBone, setRGB, warpedSamples } from './head_shape';
import type { FaceAnchors } from './head';

/**
 * Gesichtsteile: Lippen als Flächenstücke auf der Kopfform (Ränder liegen knapp unter der Haut, dadurch ohne
 * sichtbare Naht), Mundinnenraum mit Zähnen, Ohren mit Muschel und Krempe, Hauer, Bemalung/Narben/Sommersprossen.
 */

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
  const smile = race === 'orc' ? 0.0 : 0.012 + 0.014 * f.cheek;
  const full = (bs.female ? 1.12 : 0.86) * (race === 'orc' ? 0.85 : race === 'dwarf' ? 0.85 : race === 'tiefling' ? 1.05 : 1);
  const bow = bs.female ? 1.3 : 0.9;
  const line = (s: number) => hs.mouthPh - Math.pow(Math.abs(s), 2.2) * smile * 0.8;
  const upper = (s: number) => {
    const as = Math.abs(s);
    let h = 0.043 * full * Math.pow(Math.max(0, 1 - as * as), 0.55);
    h -= 0.009 * bow * Math.exp(-(s * s) / 0.01);
    h += 0.005 * bow * Math.exp(-Math.pow(as - 0.24, 2) / 0.008);
    return line(s) - h;
  };
  const lower = (s: number) => line(s) + 0.055 * full * Math.pow(Math.max(0, 1 - s * s), 0.6);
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
  return { ph0: hs.mouthPh - 0.03, ph1: hs.mouthPh + 0.034, th: hs.mouthW * 0.86 };
}

/**
 * Hautzeilen am Mund: Die Ränder des Schlitzes folgen dem Lippenumriss und laufen im Mundwinkel zusammen. So liegt die
 * Öffnung überall unter den Lippen (als Rechteck schaute sie unter dem schmalen Lippenende hervor).
 */
export function mouthRows(bs: BodySpec, hs: HeadShape): (th: number, ph: number) => number {
  const slot = mouthSlot(hs);
  const L = lipShape(bs, hs);
  const reach = 0.16;
  return (th, ph) => {
    const q = Math.abs(th) / L.w;
    if (q > 1.2 || ph < slot.ph0 - reach || ph > slot.ph1 + reach) return ph;
    const c = Math.min(q, 1);
    const up = L.upper(c), lo = L.lower(c), m = Math.min(0.012, 0.3 * Math.max(0, lo - up));
    const t0 = up + m, t1 = lo - m;
    const warped = ph < slot.ph0 ? lerp(slot.ph0 - reach, t0, (ph - slot.ph0 + reach) / reach)
      : ph > slot.ph1 ? lerp(t1, slot.ph1 + reach, (ph - slot.ph1) / reach)
      : lerp(t0, t1, (ph - slot.ph0) / (slot.ph1 - slot.ph0));
    return lerp(warped, ph, smoothstep(1, 1.2, q));
  };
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
  const offUp = fine ? [0.0002, 0.0009, 0.0014, 0.0015, 0.0012, 0.0008, 0.0003, -0.0006] : [0.0009, 0.0026, 0.0018, -0.0009];
  const tLo = tUp;
  const offLo = fine ? [0.0003, 0.0011, 0.0018, 0.002, 0.0016, 0.0009, 0.0002, -0.0006] : [0.001, 0.0034, 0.0022, -0.0009];
  const cols = fine ? 13 : 9;
  const upCol = scaleRGB(bs.lips, 0.93);
  const loCol = scaleRGB(bs.lips, 1.04);
  const lineCol = mix(scaleRGB(bs.lips, 0.5), rgb('#3a1814'), 0.35);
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
          if (a.t >= 0.8) c = mix(c, bs.skin, a.t >= 0.99 ? 0.8 : 0.35);
          c = mix(c, bs.skin, 0.5 * smoothstep(0.75, 1, Math.abs(a.s)));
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
  const halfW = Math.sin(L.w) * hs.hw * (fine ? 0.74 : 0.8);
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
  const inner = mix(scaleRGB(bs.skin, 0.62), rgb('#a04a40'), bs.scaled ? 0 : 0.22);
  const rim = mix(bs.skin, rgb('#d8705e'), bs.scaled ? 0 : 0.2);
  const rows = lod(mb, 4, 9, 17);
  const cols = lod(mb, 4, 8, 15);
  const prevSurf = mb.surface;
  mb.surface = bs.scaled ? SURF.scales : SURF.skin;
  /** halbe Breite der Muschel über die Höhe t (0 Läppchen … 1 Oberkante/Spitze) */
  const half = (t: number): number => {
    if (sharp > 0) {
      const peak = 0.36;
      if (t < peak) return wid * (0.42 + 0.58 * Math.sin((t / peak) * PI * 0.5));
      const u = (t - peak) / (1 - peak);
      return wid * Math.max(0.015, Math.pow(1 - u, 0.72 + 0.2 * sharp) * (1 + 0.12 * Math.sin(u * PI)));
    }
    const u = (t - 0.55) / (t > 0.55 ? 0.45 : 0.55);
    return wid * Math.max(0.03, Math.sqrt(Math.max(0, 1 - u * u)) * (t < 0.5 ? 0.62 + 0.76 * t : 1));
  };
  for (const side of [1, -1]) {
    const base = hs.surf(side * (PI / 2 + 0.16), PI / 2 + 0.16, -0.002 * k, new THREE.Vector3());
    // Achsen der Muschel: A nach oben (nach hinten geneigt), W nach vorn, N vom Kopf weg
    const A = v3(0, Math.cos(back), -Math.sin(back));
    const N = hs.normal(side * (PI / 2 + 0.16), PI / 2 + 0.16, new THREE.Vector3());
    N.addScaledVector(A, -N.dot(A)).normalize();
    // Hinterkante steht vom Kopf ab: Fläche um die Höhenachse nach vorn gedreht
    const tilt = 0.3 + flare * 0.6;
    N.applyAxisAngle(A, -side * tilt);
    // Drehachse ist die Vorderkante: sie bleibt am Kopf, nichts versinkt in der Schläfe
    const lift = Math.sin(tilt) * 0.92;
    const W = new THREE.Vector3().crossVectors(A, N).normalize();
    if (W.z < 0) W.negate();
    /** Punkt der Vorderseite: u −1 (Hinterkante) … +1 (zum Gesicht) */
    const front = (t: number, u: number, out: THREE.Vector3): THREE.Vector3 => {
      const w = half(t);
      const au = Math.abs(u);
      // Hinterkante steht ab, Vorderkante liegt am Kopf an; Spitze schwingt nach außen
      let n = 0.002 * k + w * (lift + 0.12 * (1 - u)) + (sharp > 0 ? len * flare * 0.3 * t * t : 0);
      const body = smoothstep(0.02, 0.14, t) * (1 - smoothstep(sharp > 0 ? 0.62 : 0.84, 1, t));
      // eingerollte Krempe (Helix), davor die Rinne, dann die Gegenleiste (Anthelix) und die tiefe Muschel
      const helix = Math.exp(-Math.pow((au - 0.93) / 0.12, 2)) * (u < 0.55 ? 1 : 0.55);
      const groove = Math.exp(-Math.pow((u + 0.62) / 0.16, 2));
      const anti = Math.exp(-Math.pow((u + 0.22 - 0.25 * (t - 0.4)) / 0.2, 2)) * smoothstep(0.2, 0.42, t);
      const concha = Math.exp(-Math.pow((u - 0.3) / 0.38, 2)) * Math.exp(-Math.pow((t - 0.36) / 0.2, 2));
      const tragus = Math.exp(-Math.pow((u - 0.86) / 0.16, 2) - Math.pow((t - 0.36) / 0.07, 2));
      n += wid * body * (0.2 * helix - 0.13 * groove + 0.1 * anti - 0.42 * concha) + wid * 0.24 * tragus;
      return out.copy(base).addScaledVector(A, len * (t - 0.3)).addScaledVector(W, w * u).addScaledVector(N, n);
    };
    const rowT = (i: number) => {
      const q = i / (rows - 1);
      return sharp > 0 ? q : 0.5 - 0.5 * Math.cos(q * PI);
    };
    const colU = (j: number) => {
      const q = (j / (cols - 1)) * 2 - 1;
      return mb.detail === 2 ? Math.sign(q) * Math.pow(Math.abs(q), 0.8) : q;
    };
    mb.grid(rows, cols, false, (i, j, out) => { front(rowT(i), colU(j), out); }, {
      skin: SKIN_HEAD,
      group: bs.scaled ? G_SCALES : G_MATTE,
      facing: N,
      color: (i, j, _x, _y, _z, out) => {
        const t = rowT(i), u = colU(j);
        const deep = Math.exp(-Math.pow((u - 0.28) / 0.42, 2)) * Math.exp(-Math.pow((t - 0.38) / 0.24, 2));
        const groove = 0.5 * Math.exp(-Math.pow((u + 0.6) / 0.18, 2)) * smoothstep(0.15, 0.35, t) * (1 - smoothstep(0.75, 0.95, t));
        let c = mix(bs.skin, inner, Math.min(0.95, deep + groove));
        c = mix(c, rim, 0.75 * smoothstep(0.72, 0.95, Math.abs(u)));
        setRGB(out, c);
      },
    });
    // Rückseite: an der Krempe dünn, zur Mitte hin mit dem Schädel verwachsen (Wurzel der Ohrmuschel)
    const bc = lod(mb, 3, 5, 9);
    const headP = new THREE.Vector3();
    mb.grid(rows, bc, false, (i, j, out) => {
      const t = rowT(i), u = (j / (bc - 1)) * 2 - 1;
      front(t, u, out);
      out.addScaledVector(N, -wid * 0.26 * Math.sqrt(Math.max(0, 1 - u * u)) * smoothstep(1, 0.8, t));
      const grown = smoothstep(-0.8, 0.0, u) * smoothstep(-0.1, 0.1, t) * (1 - smoothstep(sharp > 0 ? 0.42 : 0.6, sharp > 0 ? 0.75 : 0.92, t));
      if (grown > 0) {
        const dx = (out.x - hs.c.x) / hs.hw, dy = (out.y - hs.c.y) / hs.hh, dz = (out.z - hs.c.z) / hs.hd;
        hs.point(Math.atan2(dx, dz), Math.acos(clamp(dy / Math.hypot(dx, dy, dz), -1, 1)), headP);
        out.lerp(headP, grown);
      }
    }, {
      skin: SKIN_HEAD,
      group: bs.scaled ? G_SCALES : G_MATTE,
      facing: N.clone().negate(),
      color: mix(bs.skin, rim, 0.35),
    });
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Bemalung, Narben, Sommersprossen ─────────────────────────────

/** Abtastwinkel des Schädels je Stufe (Gesicht dichter) */
export function skullSamples(mb: MeshBuilder, hs: HeadShape): { ph: number[]; th: number[] } {
  const det = mb.detail;
  const nPh = det === 0 ? 9 : det === 1 ? 26 : 62;
  const nTh = det === 0 ? 12 : det === 1 ? 30 : 74;
  const aPh = det === 0 ? 0.6 : det === 1 ? 1.7 : 2.6;
  const aTh = det === 0 ? 0.6 : det === 1 ? 1.6 : 2.2;
  const nose = det === 0 ? 0 : det === 1 ? 2.2 : 5;
  const ph = warpedSamples(nPh, 0, PI, (a) => 1 + aPh * Math.exp(-Math.pow((a - 1.93) / 0.46, 2)));
  const thAll = warpedSamples(nTh, -PI, PI, (a) => 1 + aTh * Math.exp(-Math.pow(a / 0.75, 2)) + nose * Math.exp(-Math.pow(a / 0.24, 2)));
  if (det === 2) {
    // Zeilen genau an den Rändern des Mundschlitzes (Loch in der Haut hinter den Lippen)
    const slot = mouthSlot(hs);
    for (const target of [slot.ph0, slot.ph1]) {
      let best = 1;
      for (let i = 1; i < ph.length - 1; i++) if (Math.abs(ph[i] - target) < Math.abs(ph[best] - target)) best = i;
      ph[best] = target;
    }
    ph.sort((a, b) => a - b);
  }
  return { ph, th: thAll.slice(0, nTh) };
}

type SkullSkin = (th: number, ph: number, off: number, out: THREE.Vector3) => THREE.Vector3;
const skinCache = new WeakMap<HeadShape, (SkullSkin | undefined)[]>();
const sA = new THREE.Vector3(), sB = new THREE.Vector3(), sC = new THREE.Vector3(), sN = new THREE.Vector3();

/**
 * Punkt auf der gezeichneten Gesichtshaut, also auf den Dreiecken des Schädels statt auf der glatten Form. Bemalung auf
 * der glatten Form versinkt überall dort, wo ein Dreieck sie überspannt.
 */
export function skullSkin(mb: MeshBuilder, hs: HeadShape): SkullSkin {
  const byTier = skinCache.get(hs) ?? [];
  skinCache.set(hs, byTier);
  const have = byTier[mb.detail];
  if (have) return have;
  const { ph: PH, th: TH } = skullSamples(mb, hs);
  const find = (a: number[], v: number) => {
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (a[m] <= v) lo = m;
      else hi = m;
    }
    return lo;
  };
  const fn: SkullSkin = (th, ph, off, out) => {
    const j = find(TH, th), i = find(PH, ph);
    const u = clamp((th - TH[j]) / (TH[j + 1] - TH[j]), 0, 1), v = clamp((ph - PH[i]) / (PH[i + 1] - PH[i]), 0, 1);
    // Diagonale wie in MeshBuilder.grid
    hs.point(TH[j], PH[i], sA);
    hs.point(TH[j + 1], PH[i + 1], sC);
    if (u >= v) {
      hs.point(TH[j + 1], PH[i], sB);
      out.copy(sA).multiplyScalar(1 - u).addScaledVector(sB, u - v).addScaledVector(sC, v);
    } else {
      hs.point(TH[j], PH[i + 1], sB);
      out.copy(sA).multiplyScalar(1 - v).addScaledVector(sB, v - u).addScaledVector(sC, u);
    }
    hs.normal(th, ph, sN);
    return out.addScaledVector(sN, off);
  };
  byTier[mb.detail] = fn;
  return fn;
}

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
  off = mb.detail === 2 ? 0.0011 : 0.0019,
): void {
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const step = mb.detail === 2 ? 0.024 : mb.detail === 1 ? 0.045 : 0.07;
  const skin = skullSkin(mb, hs);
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
      skin(p.th, p.ph, off * hs.k, out);
    },
    {
      group,
      color: col,
      // flache Stücke haben keine erkennbare Außenseite: nach der Haut ausrichten
      facing: hs.normal(th, ph, new THREE.Vector3()),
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
    const col = mix(bs.skin, rgb('#8a4a2a'), 0.72);
    const count = Math.round((10 + fr * 50) * (mb.detail === 2 ? 1 : 0.4));
    for (let q = 0; q < count; q++) {
      const side = q % 2 ? 1 : -1;
      const a = 0.03 + rnd() * 0.62;
      // Nasenrücken und Wangen, unter dem Auge erst ab dem Lidrand
      const ph = hs.eyePh + (a < 0.17 ? 0.02 + rnd() * 0.32 : 0.17 + rnd() * 0.24);
      const sz = (mb.detail === 2 ? 0.0038 + rnd() * 0.0045 : 0.0085) * (a < 0.17 ? 1.15 : 1);
      decal(mb, hs, side * a, ph, sz / Math.sin(ph), sz, 0, mix(bs.skin, col, 0.45 + fr * 0.45 * (0.5 + 0.5 * hash3(q, 3, 1))), 'dot', G_MATTE, 0.0007);
    }
  }
  // Narbe
  const scar = race === 'human' || race === 'orc' ? bs.optS('scar', 'none') : 'none';
  const scarCol = mix(scaleRGB(bs.skin, 0.8), rgb('#b0524a'), 0.45);
  const scarLight = mix(bs.skin, rgb('#f0d0c0'), 0.3);
  if (scar === 'cheek') {
    decal(mb, hs, -0.6, 1.9, 0.012, 0.16, 0.55, scarCol);
    if (mb.detail === 2) decal(mb, hs, -0.6, 1.9, 0.005, 0.15, 0.55, scarLight, 'rect', G_MATTE, 0.0016);
    if (mb.detail > 0) {
      decal(mb, hs, -0.6, 1.9, 0.03, 0.015, 0.55, scarCol);
      decal(mb, hs, -0.55, 1.86, 0.03, 0.012, 0.55, scarCol);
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
    }
    // „Augenbalken“ färbt die Haut selbst (head.ts, faceColor): er läuft über Nase und Lider
  }
  // Waldelfen-Bemalung
  if (race === 'wood_elf') {
    const fp = bs.optS('facepaint', 'none');
    const col = rgb(bs.optS('paintColor', '#2f5a2a'));
    if (fp === 'stripes') {
      for (const side of [1, -1]) {
        for (let q = 0; q < 3; q++) decal(mb, hs, side * (0.58 + q * 0.13), 1.94 + q * 0.01, 0.02, 0.14, side * 0.35, col);
      }
    } else if (fp === 'leaves') {
      for (const side of [1, -1]) {
        // Ranke von der Schläfe um den äußeren Augenwinkel auf den Wangenknochen, Blätter wechselseitig
        const at = (t: number) => ({ th: hs.eyeTh + 0.68 - 0.62 * Math.pow(t, 1.6), ph: hs.eyePh - 0.3 + 0.62 * Math.pow(t, 0.85) });
        const S = mb.detail === 0 ? 2 : 6;
        for (let q = 0; q < S; q++) {
          const a = at(q / S), b = at((q + 1) / S);
          const dt = b.th - a.th, dp = b.ph - a.ph;
          decal(mb, hs, side * (a.th + b.th) / 2, (a.ph + b.ph) / 2, 0.009, Math.hypot(dt, dp) * 0.53, side * Math.atan2(-dt, dp), col);
        }
        const N = mb.detail === 0 ? 3 : 6;
        for (let q = 0; q < N; q++) {
          const t = (q + 0.6) / N, e = 0.04;
          const p = at(t), a = at(Math.max(0, t - e)), b = at(Math.min(1, t + e));
          const dir = Math.atan2(-(b.th - a.th), b.ph - a.ph), turn = q % 2 ? 0.85 : -0.85;
          const h = 0.075 - 0.02 * t, r = dir + turn;
          // Blattfuß an der Ranke: Mitte um eine halbe Länge entlang der Blattachse versetzt
          decal(mb, hs, side * (p.th - Math.sin(r) * h), p.ph + Math.cos(r) * h, 0.026, h, side * r, col, 'leaf');
        }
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
