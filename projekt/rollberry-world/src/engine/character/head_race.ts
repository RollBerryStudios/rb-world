import * as THREE from 'three';
import { G_GLOW, G_METAL, G_SCALES, SURF, bezier, bezier3, hash3, lerp, mix, rgb, scaleRGB, skin2, smoothstep, v3, type MeshBuilder } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_BROW, SKIN_HEAD, SKIN_JAW, lod, mouthBone } from './head_shape';
import type { FaceAnchors } from './head';

/**
 * Volksmerkmale am Kopf: Hörner (Tiefling, Drachengeborene) mit Rillen und Spitzen, der Drachenkopf (Schnauze,
 * Kiefer, Schuppenplatten, Kämme, Zähne) und die Messingbrille der Gnome.
 */

// ───────────────────────────── Hörner ─────────────────────────────

export function buildHorns(mb: MeshBuilder, bs: BodySpec, hs: HeadShape): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.horn;
  const k = hs.k;
  const det = mb.detail;
  const dragon = hs.dragon;
  const style = bs.optS('hornStyle', dragon ? 'swept' : 'ram');
  const col = bs.horn;
  const colTip = mix(col, rgb('#f0e8d8'), dragon ? 0.35 : 0.22);
  const colRoot = scaleRGB(col, 0.78);
  const size = dragon ? 1.3 : 1;
  /** Horn entlang einer Kurve: Querrillen (Ringe), leicht abgeflachter Querschnitt, helle Spitze */
  const makeHorn = (path: THREE.Vector3[], r0: number, seg: number, ridges: number) => {
    const N = path.length - 1;
    mb.sweep(
      path,
      path.map((_, q) => {
        const t = q / N;
        let r = r0 * (1 - Math.pow(t, 0.9) * 0.93);
        if (det === 2) r *= 1 + 0.07 * Math.max(0, Math.sin(t * ridges * PI * 2)) * (1 - t * 0.8);
        return [r, r * 0.86] as [number, number];
      }),
      seg,
      {
        skin: SKIN_HEAD,
        cols: path.map((_, q) => {
          const t = q / N;
          const ring = det === 2 ? 0.9 + 0.1 * Math.cos(t * ridges * PI * 2) : 0.92 + 0.08 * Math.cos(q * 2.4);
          return scaleRGB(mix(mix(colRoot, col, smoothstep(0, 0.2, t)), colTip, Math.pow(t, 1.6)), ring);
        }),
        capEnd: true,
      },
    );
  };
  const nAlong = (n: number) => lod(mb, Math.max(2, Math.round(n * 0.4)), n, n * 2);
  const seg = lod(mb, 4, 7, 9);
  if (style === 'crown') {
    const count = dragon ? 6 : 5;
    for (let q = 0; q < count; q++) {
      const u = (q / (count - 1)) * 2 - 1;
      const th = dragon ? PI + u * 1.6 : u * 1.15;
      const ph = dragon ? 0.95 + Math.abs(u) * 0.15 : 0.62 + Math.abs(u) * 0.22;
      const base = hs.surf(th, ph, -0.004 * k, new THREE.Vector3());
      const nn = new THREE.Vector3().subVectors(base, hs.c).normalize();
      nn.y += 0.7;
      nn.normalize();
      const len = (0.042 + 0.022 * (1 - Math.abs(u))) * k * size;
      const tip = base.clone().addScaledVector(nn, len);
      makeHorn(bezier(base, base.clone().lerp(tip, 0.5).add(v3(0, 0.004 * k, -0.008 * k)), tip, nAlong(4)), 0.011 * k * size, lod(mb, 3, 6, 9), 3);
    }
    mb.surface = prevSurf;
    return;
  }
  for (const side of [1, -1]) {
    const th = dragon ? side * 2.35 : side * 0.5;
    const ph = dragon ? 0.95 : 0.74;
    const base = hs.surf(th, ph, -0.004 * k, new THREE.Vector3());
    const K = k * size;
    const P = (x: number, y: number, z: number) => base.clone().add(v3(side * x * K, y * K, z * K));
    let pts: THREE.Vector3[];
    let r0 = (dragon ? 0.017 : 0.0155) * K;
    let ridges = 5;
    if (style === 'ram') {
      const n1 = nAlong(6);
      pts = bezier3(base, P(0.025, 0.045, -0.015), P(0.07, 0.04, -0.075), P(0.08, -0.025, -0.075), n1);
      const more = bezier3(pts[n1], P(0.088, -0.07, -0.07), P(0.085, -0.085, -0.02), P(0.07, -0.06, 0.015), nAlong(4));
      pts = pts.concat(more.slice(1));
      r0 *= 1.3;
      ridges = 9;
    } else if (style === 'straight') {
      pts = bezier(base, P(0.02, 0.06, 0.0), P(0.04, 0.12, dragon ? -0.06 : -0.02), nAlong(5));
      ridges = 5;
    } else {
      // swept: nach hinten geschwungen
      pts = dragon
        ? bezier3(base, P(0.012, 0.04, -0.02), P(0.025, 0.06, -0.09), P(0.032, 0.09, -0.16), nAlong(7))
        : bezier3(base, P(0.012, 0.055, -0.01), P(0.03, 0.095, -0.06), P(0.045, 0.115, -0.13), nAlong(7));
      ridges = 6;
    }
    makeHorn(pts, r0, seg, ridges);
    if (det === 2 && !dragon) {
      // Hautwulst am Hornansatz
      mb.surface = SURF.skin;
      const n0 = hs.normal(th, ph, new THREE.Vector3());
      const dir = pts[1].clone().sub(pts[0]).normalize();
      mb.sweep([base.clone().addScaledVector(n0, -0.003 * k), base.clone().addScaledVector(dir, 0.003 * k)], [[r0 * 1.35, r0 * 1.25], [r0 * 1.05, r0 * 0.95]], seg, { skin: SKIN_HEAD, color: scaleRGB(bs.skin, 0.85), capEnd: false });
      mb.surface = SURF.horn;
    }
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Drachenkopf ─────────────────────────────

export function buildDragonHead(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, anchors: FaceAnchors, cover = ''): void {
  const prevSurf = mb.surface;
  mb.surface = SURF.scales;
  const k = hs.k;
  const det = mb.detail;
  const fine = det === 2;
  const skin = bs.skin;
  const belly = bs.belly;
  const dark = scaleRGB(skin, 0.72);
  const light = mix(skin, belly, 0.25);
  const opt = { group: G_SCALES, uvTile: 0.035 };
  const c = hs.c;
  const hw = hs.hw, hh = hs.hh, hd = hs.hd;
  // Schädel
  const rows = lod(mb, 7, 15, 22);
  const cols = lod(mb, 10, 20, 30);
  mb.grid(
    rows,
    cols,
    true,
    (i, j, out) => {
      const ph = (i / (rows - 1)) * PI;
      const th = (j / cols) * PI * 2 - PI;
      hs.point(th, ph, out);
    },
    {
      ...opt,
      skin: SKIN_HEAD,
      shadeBottom: 0.1,
      color: (_i, _j, x, y, z, out) => {
        // Oberseite dunkler gemustert, Seiten heller
        const dy = (y - c.y) / hh;
        const cc = fine ? mix(skin, dark, smoothstep(0.3, 0.9, dy) * 0.35 + 0.08 * Math.sin(x * 900) * Math.sin(z * 700)) : skin;
        out[0] = cc[0];
        out[1] = cc[1];
        out[2] = cc[2];
      },
    },
  );
  const sl = 0.115 * k * bs.opt('snoutLength', 1);
  const z0 = c.z + hd * 0.55;
  const jaw = 0.9 + 0.25 * (bs.face.jaw - 0.5);
  // Oberkiefer: z, y, halbe Breite, oben, unten
  const st: [number, number, number, number, number][] = [
    [c.z + 0.15 * hd, c.y - 0.42 * hh, 0.86 * hw * jaw, 0.5 * hh, 0.2 * hh],
    [c.z + 0.72 * hd, c.y - 0.45 * hh, 0.74 * hw * jaw, 0.43 * hh, 0.17 * hh],
    [z0 + sl * 0.45, c.y - 0.5 * hh, 0.58 * hw * jaw, 0.31 * hh, 0.15 * hh],
    [z0 + sl * 0.85, c.y - 0.53 * hh, 0.47 * hw * jaw, 0.25 * hh, 0.14 * hh],
    [z0 + sl * 1.0, c.y - 0.54 * hh, 0.38 * hw * jaw, 0.2 * hh, 0.12 * hh],
    [z0 + sl * 1.08, c.y - 0.55 * hh, 0.22 * hw * jaw, 0.11 * hh, 0.07 * hh],
    [z0 + sl * 1.11, c.y - 0.55 * hh, 0.0, 0.0, 0.0],
  ];
  const refine = <T extends number[]>(list: T[], sub: number): T[] => {
    if (sub <= 1) return list;
    const out: T[] = [];
    for (let q = 0; q < list.length - 1; q++) {
      for (let m = 0; m < sub; m++) {
        const t = m / sub;
        out.push(list[q].map((v, i) => lerp(v, list[q + 1][i], t)) as T);
      }
    }
    out.push(list[list.length - 1]);
    return out;
  };
  const stR = fine ? refine(st, 2) : st;
  const rings = stR.map(([z, y, w, up, dn]) => ({ c: v3(0, y, z), u: v3(1, 0, 0), v: v3(0, 1, 0), ru: w, rv: up, rvn: dn, n: 2.5 }));
  // Nasenrücken (Oberseite) etwas dunkler
  mb.tube(rings, lod(mb, 6, 14, 22), {
    ...opt,
    skin: SKIN_HEAD,
    shadeBottom: 0.1,
    color: (_i, _j, x, y, _z, out) => {
      const top = smoothstep(c.y - 0.45 * hh, c.y - 0.2 * hh, y) * (1 - smoothstep(0.1 * hw, 0.4 * hw, Math.abs(x)));
      const cc = mix(skin, dark, top * 0.3);
      out[0] = cc[0];
      out[1] = cc[1];
      out[2] = cc[2];
    },
  });
  // Unterkiefer
  const lj: [number, number, number, number, number][] = [
    [c.z - 0.35 * hd, c.y - 0.6 * hh, 0.8 * hw * jaw, 0.12 * hh, 0.32 * hh],
    [c.z + 0.5 * hd, c.y - 0.7 * hh, 0.68 * hw * jaw, 0.1 * hh, 0.22 * hh],
    [z0 + sl * 0.5, c.y - 0.69 * hh, 0.5 * hw * jaw, 0.08 * hh, 0.15 * hh],
    [z0 + sl * 0.92, c.y - 0.67 * hh, 0.33 * hw * jaw, 0.07 * hh, 0.1 * hh],
    [z0 + sl * 1.0, c.y - 0.67 * hh, 0.0, 0.0, 0.0],
  ];
  const ljR = fine ? refine(lj, 2) : lj;
  const lrings = ljR.map(([z, y, w, up, dn]) => ({ c: v3(0, y, z), u: v3(1, 0, 0), v: v3(0, 1, 0), ru: w, rv: up, rvn: dn, n: 2.3 }));
  mb.tube(lrings, lod(mb, 6, 12, 20), {
    ...opt,
    skin: SKIN_JAW,
    color: (_i, _j, _x, y, _z, out) => {
      const cc = y < c.y - 0.74 * hh ? belly : skin;
      out[0] = cc[0];
      out[1] = cc[1];
      out[2] = cc[2];
    },
  });
  const yM = c.y - 0.62 * hh;
  for (const side of [1, -1]) {
    // Mundlinie
    const pts = [v3(side * 0.66 * hw * jaw, yM + 0.01 * hh, c.z + 0.45 * hd), v3(side * 0.55 * hw * jaw, yM, z0 + sl * 0.45), v3(side * 0.36 * hw * jaw, yM - 0.01 * hh, z0 + sl * 0.95)];
    (side > 0 ? anchors.mouthL : anchors.mouthR).copy(pts[0]);
    anchors.hasLips = true;
    const mb0 = mouthBone(side);
    mb.surface = SURF.lip;
    mb.sweep(pts, [[0.0035 * k, 0.0035 * k], [0.003 * k, 0.003 * k], [0.0012 * k, 0.0012 * k]], lod(mb, 3, 4, 6), {
      color: rgb('#2a1410'),
      skins: [skin2(B.HEAD, mb0, 1), skin2(B.HEAD, mb0, 0.45), skin2(B.HEAD, mb0, 0)],
    });
    mb.surface = SURF.bone;
    // Fangzahn
    const fz = z0 + sl * 0.78;
    const fx = side * 0.42 * hw * jaw;
    if (det > 0) mb.sweep([v3(fx, yM + 0.06 * hh, fz), v3(fx, yM - 0.12 * hh, fz + 0.002 * k)], [[0.004 * k, 0.004 * k], [0.0005 * k, 0.0005 * k]], lod(mb, 3, 5, 7), { color: rgb('#ece4d0'), skin: SKIN_HEAD, capStart: true });
    if (fine) {
      // Zahnreihe entlang des Oberkiefers
      for (let q = 0; q < 6; q++) {
        const t = 0.2 + q * 0.13;
        if (Math.abs(t - 0.66) < 0.06) continue;
        const z = lerp(c.z + 0.6 * hd, z0 + sl * 0.98, t);
        const x = side * lerp(0.6, 0.34, t) * hw * jaw;
        const h = (0.045 + 0.02 * hash3(q, side, 1)) * hh;
        mb.sweep([v3(x, yM + 0.03 * hh, z), v3(x * 0.98, yM - h, z + 0.001 * k)], [[0.0022 * k, 0.0022 * k], [0.0003 * k, 0.0003 * k]], 4, { color: rgb('#e8dfc8'), skin: SKIN_HEAD, capStart: true });
      }
    }
    mb.surface = SURF.scales;
    // Nasenloch mit Wulst
    const NP = v3(side * 0.13 * hw, c.y - 0.38 * hh, z0 + sl * 1.04);
    if (fine) mb.ellipsoid(NP.clone().add(v3(side * 0.002 * k, 0.001 * k, -0.002 * k)), 0.0068 * k, 0.0048 * k, 0.008 * k, 3, 8, { ...opt, color: light, skin: SKIN_HEAD });
    mb.ellipsoid(NP, 0.0045 * k, 0.003 * k, 0.006 * k, lod(mb, 1, 2, 2), lod(mb, 4, 6, 8), { color: rgb('#1a0e0a'), skin: SKIN_HEAD });
    // Brauenwulst (unter Helm, Hut und Kappe liegt er verdeckt)
    const bTh = side * hs.eyeTh;
    const bp = [hs.surf(bTh - side * 0.4, hs.eyePh - 0.24, 0.003 * k, new THREE.Vector3()), hs.surf(bTh, hs.eyePh - 0.34, 0.008 * k, new THREE.Vector3()), hs.surf(bTh + side * 0.45, hs.eyePh - 0.28, 0.003 * k, new THREE.Vector3())];
    (side > 0 ? anchors.browL : anchors.browR).copy(bp[1]);
    anchors.hasBrows = true;
    const bpn = fine ? bezier(bp[0], bp[1].clone().multiplyScalar(2).sub(bp[0].clone().add(bp[2]).multiplyScalar(0.5)), bp[2], 6) : bp;
    const brR = (t: number): [number, number] => {
      const s = Math.sin(t * PI);
      return [(0.004 + 0.005 * s) * k, (0.008 + 0.008 * s) * k];
    };
    if (cover !== 'helm' && cover !== 'cap' && cover !== 'hat_feather') mb.sweep(bpn, fine ? bpn.map((_, q) => brR(q / (bpn.length - 1))) : [[0.006 * k, 0.012 * k], [0.009 * k, 0.016 * k], [0.004 * k, 0.008 * k]], lod(mb, 3, 6, 9), { ...opt, color: dark, skin: SKIN_BROW(side), capStart: true, capEnd: true });
    // Wangenkamm
    const cp = [hs.surf(side * 1.3, 1.95, 0.0, new THREE.Vector3()), hs.surf(side * 1.75, 1.8, 0.012 * k, new THREE.Vector3()), hs.surf(side * 2.2, 1.62, 0.0, new THREE.Vector3())];
    if (det > 0) mb.sweep(cp, [[0.006 * k, 0.01 * k], [0.008 * k, 0.012 * k], [0.002 * k, 0.004 * k]], lod(mb, 3, 5, 7), { ...opt, color: dark, skin: SKIN_HEAD, capStart: true, capEnd: true });
    if (fine) {
      // Wangenstacheln hinter dem Kamm
      for (let q = 0; q < 3; q++) {
        const th = side * (1.85 + q * 0.22);
        const ph = 1.75 - q * 0.05;
        const b0 = hs.surf(th, ph, -0.002 * k, new THREE.Vector3());
        const nn = hs.normal(th, ph, new THREE.Vector3());
        nn.z -= 0.9;
        nn.normalize();
        mb.sweep([b0, b0.clone().addScaledVector(nn, (0.03 - q * 0.006) * k)], [[0.004 * k, 0.006 * k], [0.0004 * k, 0.0006 * k]], 5, { ...opt, color: mix(dark, bs.horn, 0.5), skin: SKIN_HEAD, capStart: true });
      }
    }
    // Nasenkamm-Schuppen
    if (det > 0) mb.ellipsoid(v3(side * 0.18 * hw, c.y - 0.08 * hh, z0 + sl * 0.3), 0.012 * k, 0.006 * k, 0.03 * k, lod(mb, 2, 3, 4), lod(mb, 4, 6, 8), { ...opt, color: dark, skin: SKIN_HEAD });
  }
  if (fine) {
    // Schuppenplatten über dem Nasenrücken
    for (let q = 0; q < 6; q++) {
      const t = q / 5;
      const z = lerp(c.z + 0.65 * hd, z0 + sl * 0.95, t);
      const y = lerp(c.y - 0.06 * hh, c.y - 0.37 * hh, Math.pow(t, 0.9)) + 0.004 * k;
      const w = lerp(0.016, 0.009, t) * k;
      mb.ellipsoid(v3(0, y, z), w, 0.0035 * k, w * 0.9, 2, 7, { ...opt, color: mix(dark, skin, 0.3 + 0.2 * (q % 2)), skin: SKIN_HEAD });
    }
  }
  // Kehle in Bauchfarbe
  mb.ellipsoid(v3(0, c.y - 0.82 * hh, c.z + 0.2 * hd), 0.55 * hw, 0.2 * hh, 0.6 * hd, lod(mb, 1, 4, 5), lod(mb, 5, 10, 14), { ...opt, color: belly, skin: SKIN_JAW });
  if (fine) {
    // Kehlplatten (Querbänder)
    for (let q = 0; q < 4; q++) {
      const y = c.y - (0.86 + q * 0.06) * hh;
      const z = c.z + (0.42 - q * 0.08) * hd;
      mb.ellipsoid(v3(0, y, z), (0.36 - q * 0.04) * hw, 0.04 * hh, 0.12 * hd, 2, 8, { ...opt, color: scaleRGB(belly, 0.92 + 0.06 * (q % 2)), skin: SKIN_JAW });
    }
  }
  // Rückenkamm / Kopfkrause
  const crest = bs.optS('crest', 'spikes');
  if (crest === 'spikes') {
    for (let q = 0; q < 6; q += det === 0 ? 2 : 1) {
      const ph = 0.35 + q * 0.33;
      const base = hs.surf(PI, ph, -0.003 * k, new THREE.Vector3());
      const nn = new THREE.Vector3().subVectors(base, hs.c).normalize();
      const h = (0.03 - q * 0.002) * k;
      const tip = base.clone().addScaledVector(nn, h).add(v3(0, 0, -0.012 * k));
      const pts = fine ? bezier(base, base.clone().addScaledVector(nn, h * 0.55), tip, 3) : [base, tip];
      mb.sweep(pts, fine ? [[0.003 * k, 0.012 * k], [0.0022 * k, 0.008 * k], [0.0012 * k, 0.004 * k], [0.0004 * k, 0.0008 * k]] : [[0.003 * k, 0.012 * k], [0.0005 * k, 0.001 * k]], lod(mb, 3, 5, 6), {
        ...opt,
        cols: pts.map((_, i) => mix(mix(dark, bs.horn, 0.4), mix(bs.horn, rgb('#f0e8d8'), 0.3), i / (pts.length - 1))),
        skin: SKIN_HEAD,
        capStart: true,
        up: v3(1, 0, 0),
      });
    }
  } else if (crest === 'frill') {
    const N = lod(mb, 4, 7, 9);
    for (let q = 0; q < N; q++) {
      const a = ((q / (N - 1)) * 2 - 1) * 1.35;
      const base = hs.surf(PI + a * 0.6, 1.45 + Math.abs(a) * 0.2, -0.004 * k, new THREE.Vector3());
      const dir = v3(Math.sin(a) * 0.95, Math.cos(a) * 0.6 + 0.2, -0.7).normalize();
      const tip = base.clone().addScaledVector(dir, 0.075 * k);
      const pts = fine ? bezier(base, base.clone().lerp(tip, 0.5).add(v3(0, 0.004 * k, 0)), tip, 4) : [base, base.clone().lerp(tip, 0.5), tip];
      const rr: [number, number][] = fine
        ? [[0.004 * k, 0.03 * k], [0.0035 * k, 0.03 * k], [0.003 * k, 0.025 * k], [0.002 * k, 0.014 * k], [0.0005 * k, 0.002 * k]]
        : [[0.004 * k, 0.032 * k], [0.003 * k, 0.026 * k], [0.0005 * k, 0.002 * k]];
      mb.sweep(pts, rr, lod(mb, 3, 5, 6), {
        ...opt,
        cols: pts.map((_, i) => mix(mix(skin, belly, 0.4), mix(belly, bs.horn, 0.3), i / (pts.length - 1))),
        skin: SKIN_HEAD,
        up: v3(-dir.y, dir.x, 0),
        capStart: true,
      });
    }
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Gnom-Brille ─────────────────────────────

export function buildGoggles(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, hairOffset: number): void {
  const prevSurf = mb.surface;
  const k = hs.k;
  const det = mb.detail;
  const hairOff = hairOffset;
  const brass = rgb('#c09038');
  const strap = rgb('#4a3020');
  const ph = 1.05;
  // Band um den Kopf
  mb.surface = SURF.leather;
  const pts: THREE.Vector3[] = [];
  const n = lod(mb, 8, 20, 28);
  for (let q = 0; q <= n; q++) {
    const th = (q / n) * PI * 2 - PI;
    pts.push(hs.surf(th, ph, 0.004 * k + hairOff, new THREE.Vector3()));
  }
  mb.sweep(pts, [[0.009 * k, 0.003 * k]], det === 0 ? 3 : 4, { color: strap, skin: SKIN_HEAD, up: v3(0, 1, 0) });
  for (const side of [1, -1]) {
    const th = side * 0.36;
    const P = hs.surf(th, ph, 0.006 * k + hairOff, new THREE.Vector3());
    const nrm = hs.normal(th, ph, new THREE.Vector3());
    nrm.y += 0.5;
    nrm.normalize();
    const r = 0.021 * k;
    mb.surface = SURF.metal;
    const ring = det === 2
      ? [P.clone().addScaledVector(nrm, -0.002 * k), P.clone().addScaledVector(nrm, 0.006 * k), P.clone().addScaledVector(nrm, 0.012 * k), P.clone().addScaledVector(nrm, 0.014 * k), P.clone().addScaledVector(nrm, 0.0155 * k)]
      : [P.clone().addScaledVector(nrm, -0.002 * k), P.clone().addScaledVector(nrm, 0.012 * k), P.clone().addScaledVector(nrm, 0.014 * k)];
    const rr: [number, number][] = det === 2 ? [[r, r], [r * 0.97, r * 0.97], [r * 1.03, r * 1.03], [r * 1.05, r * 1.05], [r * 0.86, r * 0.86]] : [[r, r], [r * 1.02, r * 1.02], [r * 0.85, r * 0.85]];
    if (det > 0) mb.sweep(ring, rr, lod(mb, 4, 10, 16), { group: G_METAL, color: brass, skin: SKIN_HEAD });
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), nrm);
    mb.surface = SURF.eye;
    mb.ellipsoid(P.clone().addScaledVector(nrm, 0.012 * k), r * 0.85, r * 0.85, r * 0.25, lod(mb, 1, 3, 4), lod(mb, 5, 10, 14), { group: G_METAL, color: rgb('#8ab8c8'), skin: SKIN_HEAD }, q);
    if (det === 2) {
      // Glanzpunkt auf dem Glas
      const g = P.clone().addScaledVector(nrm, 0.0175 * k).add(v3(-side * r * 0.3, r * 0.35, 0));
      mb.ellipsoid(g, r * 0.16, r * 0.1, r * 0.03, 2, 6, { group: G_GLOW, color: [0.85, 0.9, 0.92], skin: SKIN_HEAD }, q);
    }
  }
  mb.surface = prevSurf;
}
