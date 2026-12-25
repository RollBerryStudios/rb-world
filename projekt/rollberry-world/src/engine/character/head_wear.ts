import * as THREE from 'three';
import { G_GLOW, G_METAL, SURF, bezier3, lerp, mix, scaleRGB, skin2, smoothstep, v3, type MeshBuilder, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_HEAD, lod } from './head_shape';
import { hairVolume } from './hair';

/**
 * Kopfbedeckungen (Helm, Kapuze, Federhut, Gugel, Kopftuch, Stirnreif). Sie sitzen auf dem Haarvolumen der Frisur
 * (`hairVolume`), die Frisur selbst ist unter der Bedeckung gekürzt und am Rand angedrückt (siehe hair.ts).
 */

export interface HeadwearSpec {
  kind: string;
  c1: RGB;
  c2: RGB;
  c3: RGB;
}

/** Querschnitt des Schädels auf Höhe y (Ellipse um die Kopfmitte) */
function craniumAt(hs: HeadShape, y: number): { rx: number; rz: number; cz: number } {
  const t = Math.min(0.999, Math.max(-0.98, (y - hs.c.y) / hs.hh));
  const f = Math.sqrt(1 - t * t);
  return { rx: hs.hw * f * 1.02, rz: hs.hd * f * 1.03, cz: hs.c.z - (hs.dragon ? 0.005 : 0) };
}

/** Polsterabstand der Kopfbedeckung über der Kopfhaut je Frisur */
export function headwearPad(bs: BodySpec, k: number, hairStyle: string): number {
  return Math.max(0.008 * k, 0.004 * k + hairVolume(hairStyle, bs, k) * 0.62);
}

export function buildHeadwear(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, hw: HeadwearSpec, hairStyle: string): void {
  const prevSurf = mb.surface;
  const k = hs.k;
  const c = hs.c;
  const det = mb.detail;
  const fine = det === 2;
  const pad = headwearPad(bs, k, hairStyle);
  const bulky = hairVolume(hairStyle, bs, k) > 0.023 * k ? 1 : 0;
  const H = SKIN_HEAD;
  switch (hw.kind) {
    case 'helm': {
      mb.surface = SURF.metal;
      const rings = [];
      const N = lod(mb, 3, 7, 9);
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const y = c.y + hs.hh * (1.02 - t * 1.0) + 0.012 * k;
        const cr = craniumAt(hs, Math.min(y, c.y + hs.hh * 0.999));
        const top = q === 0;
        rings.push({ c: v3(0, y, cr.cz), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: top ? 0 : cr.rx + pad + 0.004 * k, rv: top ? 0 : cr.rz + pad + 0.004 * k });
      }
      // Spitze leicht erhöht
      rings[0].c.y += 0.02 * k;
      rings[1].c.y += 0.008 * k * (7 / N);
      mb.tube(rings, lod(mb, 8, 18, 24), { group: G_METAL, color: hw.c1, skin: H, jitter: 0.03 });
      const last = rings[rings.length - 1];
      // Rand
      const rim = [];
      const nr = lod(mb, 8, 22, 28);
      for (let q = 0; q <= nr; q++) {
        const a = (q / nr) * PI * 2;
        rim.push(v3(Math.sin(a) * (last.ru + 0.002 * k), last.c.y, last.c.z + Math.cos(a) * (last.rv + 0.002 * k)));
      }
      mb.sweep(rim, [[0.008 * k, 0.004 * k]], lod(mb, 3, 4, 5), { group: G_METAL, color: hw.c2, skin: H, up: v3(0, 1, 0) });
      if (fine) {
        // Nieten entlang des Randes
        for (let q = 0; q < 10; q++) {
          const a = (q / 10) * PI * 2 + 0.11;
          const p = v3(Math.sin(a) * (last.ru + 0.0065 * k), last.c.y + 0.006 * k, last.c.z + Math.cos(a) * (last.rv + 0.0065 * k));
          mb.ellipsoid(p, 0.0022 * k, 0.0022 * k, 0.0022 * k, 2, 4, { group: G_METAL, color: mix(hw.c2, [1, 1, 1], 0.15), skin: H });
        }
      }
      // Nasenschutz
      if (!hs.dragon) {
        const top = v3(0, last.c.y + 0.012 * k, last.c.z + last.rv + 0.003 * k);
        const nb = hs.surf(0, 1.75, 0.012 * k, new THREE.Vector3());
        mb.sweep([top, top.clone().lerp(nb, 0.5).add(v3(0, 0, 0.004 * k)), nb], [[0.008 * k, 0.003 * k], [0.007 * k, 0.003 * k], [0.006 * k, 0.003 * k]], 4, { group: G_METAL, color: hw.c2, skin: H, up: v3(0, 0, 1), capEnd: true });
      }
      // Kamm
      const crest = [];
      const nc = lod(mb, 3, 8, 10);
      for (let q = 0; q <= nc; q++) {
        const a = -0.9 + (q / nc) * 2.2;
        crest.push(v3(0, c.y + Math.cos(a) * (hs.hh + pad + 0.01 * k) + 0.012 * k, c.z + Math.sin(a) * (hs.hd + pad + 0.004 * k)));
      }
      mb.sweep(crest, [[0.003 * k, 0.006 * k]], 4, { group: G_METAL, color: hw.c2, skin: H, up: v3(1, 0, 0) });
      break;
    }
    case 'hood': {
      mb.surface = SURF.cloth;
      const rows = lod(mb, 6, 12, 14);
      const cols = lod(mb, 10, 22, 28);
      const lining = hw.c2;
      // Kapuze: Ringe von oben bis Schulter, vorne offen
      const yTop = c.y + hs.hh + 0.03 * k;
      const yChin = c.y - hs.hh * 0.75;
      const yShoulder = bs.shoulderY + 0.02 * bs.s;
      const ringsY: number[] = [];
      for (let q = 0; q < rows; q++) ringsY.push(lerp(yTop, yShoulder, q / (rows - 1)));
      const sw = bs.shoulderW + 0.04 * bs.s;
      const extra = Math.max(0, pad - 0.012 * k);
      mb.grid(
        rows,
        cols + 1,
        false,
        (i, j, out) => {
          const y = ringsY[i];
          const t = i / (rows - 1);
          // Öffnungswinkel vorne
          const faceT = smoothstep(c.y + hs.hh * 0.75, c.y + hs.hh * 0.35, y) * (1 - smoothstep(yChin, yChin - 0.05 * k, y));
          const open = 0.02 + faceT * 1.05 + smoothstep(yChin, yShoulder, y) * 0.55;
          const a = open + (j / cols) * (PI * 2 - 2 * open);
          // Querschnitt
          let rx: number, rz: number, cz: number;
          if (y > c.y - hs.hh * 0.6) {
            const cr = craniumAt(hs, Math.min(y, c.y + hs.hh * 0.98));
            const bul = y > c.y + hs.hh ? smoothstep(yTop, c.y + hs.hh, y) : 1;
            rx = (cr.rx + 0.022 * k + extra) * (0.35 + 0.65 * bul) + 0.01 * k;
            rz = (cr.rz + 0.03 * k + extra) * (0.35 + 0.65 * bul) + 0.012 * k;
            cz = cr.cz - 0.008 * k;
          } else {
            const u = smoothstep(c.y - hs.hh * 0.6, yShoulder, y);
            rx = lerp(hs.hw * 0.9 + 0.03 * k + extra, sw, Math.pow(u, 1.4));
            rz = lerp(hs.hd * 0.85 + 0.03 * k + extra, bs.dChestB + 0.05 * bs.s, Math.pow(u, 1.2));
            cz = lerp(c.z - 0.015 * k, -0.01 * bs.s, u);
          }
          // Faltenwurf (fein): weiche Längsfalten im Schulterkragen
          if (fine) {
            const fold = 0.004 * k * Math.sin(a * 9) * smoothstep(c.y - hs.hh * 0.4, yShoulder, y);
            rx += fold;
            rz += fold;
          }
          // Zipfel hinten
          const tipZ = t < 0.25 ? -0.035 * k * (1 - t / 0.25) : 0;
          out.set(Math.sin(a) * rx, y, cz + Math.cos(a) * rz + (Math.cos(a) < 0 ? tipZ * -Math.cos(a) : 0));
        },
        {
          color: hw.c1,
          jitter: 0.04,
          uvTile: 0.03,
          skin: (i) => {
            const y = ringsY[i];
            const w = smoothstep(c.y - hs.hh * 0.4, yShoulder, y);
            return skin2(B.HEAD, B.CHEST, w);
          },
        },
      );
      // Futterkante entlang der Öffnung
      const edgeL: THREE.Vector3[] = [];
      for (let i = 0; i < rows; i++) {
        const y = ringsY[i];
        const faceT = smoothstep(c.y + hs.hh * 0.75, c.y + hs.hh * 0.35, y) * (1 - smoothstep(yChin, yChin - 0.05 * k, y));
        const open = 0.02 + faceT * 1.05 + smoothstep(yChin, yShoulder, y) * 0.55;
        if (y < c.y - hs.hh * 0.6) break;
        const cr = craniumAt(hs, Math.min(y, c.y + hs.hh * 0.98));
        const bul = y > c.y + hs.hh ? smoothstep(yTop, c.y + hs.hh, y) : 1;
        const rx = (cr.rx + 0.022 * k + extra) * (0.35 + 0.65 * bul) + 0.01 * k;
        const rz = (cr.rz + 0.03 * k + extra) * (0.35 + 0.65 * bul) + 0.012 * k;
        edgeL.push(v3(Math.sin(open) * rx, y, cr.cz - 0.008 * k + Math.cos(open) * rz));
      }
      if (edgeL.length > 2) {
        for (const side of [1, -1]) {
          const pts = edgeL.map((p) => v3(p.x * side, p.y, p.z));
          mb.sweep(pts, [[0.006 * k, 0.006 * k]], lod(mb, 3, 5, 6), { color: lining, skin: H, capEnd: true });
        }
      }
      break;
    }
    case 'hat_feather': {
      mb.surface = SURF.cloth;
      const yb = c.y + hs.hh * 0.42;
      const cr = craniumAt(hs, yb);
      const rx = cr.rx + pad, rz = cr.rz + pad;
      const crownH = 0.11 * k;
      const ringsC = [
        { c: v3(0, yb - 0.004 * k, cr.cz), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx, rv: rz },
        { c: v3(0, yb + crownH * 0.5, cr.cz - 0.004 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx * 0.98, rv: rz * 0.96 },
        { c: v3(0, yb + crownH * 0.92, cr.cz - 0.008 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx * 0.86, rv: rz * 0.84 },
        { c: v3(0, yb + crownH, cr.cz - 0.01 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx * 0.55, rv: rz * 0.52 },
        { c: v3(0, yb + crownH * 0.97, cr.cz - 0.01 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0, rv: 0 },
      ];
      const seg = lod(mb, 7, 18, 22);
      mb.tube(ringsC, seg, { color: hw.c1, skin: H, jitter: 0.03, uvTile: 0.03 });
      // Hutband
      mb.surface = SURF.leather;
      mb.tube(
        [
          { c: v3(0, yb + 0.004 * k, cr.cz), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx + 0.002 * k, rv: rz + 0.002 * k },
          { c: v3(0, yb + 0.022 * k, cr.cz - 0.001 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: rx + 0.0015 * k, rv: rz + 0.0015 * k },
        ],
        seg,
        { color: hw.c3, skin: H },
      );
      if (fine) {
        // Schnalle vorn am Band
        mb.surface = SURF.metal;
        const bp = v3(0, yb + 0.013 * k, cr.cz + rz + 0.0028 * k);
        mb.box(bp, 0.016 * k, 0.014 * k, 0.003 * k, { group: G_METAL, color: [0.85, 0.7, 0.35], skin: H });
        mb.box(bp.clone().add(v3(0, 0, 0.0012 * k)), 0.009 * k, 0.007 * k, 0.0035 * k, { color: hw.c3, skin: H });
      }
      mb.surface = SURF.cloth;
      // Krempe (oben/unten)
      const brimW = 0.07 * k;
      const bc = lod(mb, 8, 24, 28);
      for (const side of [1, -1]) {
        mb.grid(
          lod(mb, 2, 3, 3),
          bc,
          true,
          (i, j, out) => {
            const a = (j / bc) * PI * 2;
            const t = i / (lod(mb, 2, 3, 3) - 1);
            const r = t * brimW;
            const up = Math.pow(Math.abs(Math.sin(a)), 2) * t * t * 0.03 * k + t * t * 0.006 * k;
            out.set(Math.sin(a) * (rx + r), yb + up + (side > 0 ? 0.002 * k : -0.002 * k), cr.cz + Math.cos(a) * (rz + r * 0.95));
          },
          { color: side > 0 ? hw.c1 : scaleRGB(hw.c1, 0.8), skin: H, orient: side > 0 ? 1 : -1 },
        );
      }
      if (fine) {
        // Krempenrand (Wulst)
        const edge: THREE.Vector3[] = [];
        for (let q = 0; q <= bc; q++) {
          const a = (q / bc) * PI * 2;
          const up = Math.pow(Math.abs(Math.sin(a)), 2) * 0.03 * k + 0.006 * k;
          edge.push(v3(Math.sin(a) * (rx + brimW), yb + up, cr.cz + Math.cos(a) * (rz + brimW * 0.95)));
        }
        mb.sweep(edge, [[0.0025 * k, 0.0025 * k]], 3, { color: scaleRGB(hw.c1, 0.9), skin: H });
      }
      // Feder
      mb.surface = SURF.fur;
      const fb = v3(rx * 0.85, yb + 0.02 * k, cr.cz - rz * 0.5);
      const nf = lod(mb, 3, 7, 8);
      const pts = bezier3(fb, fb.clone().add(v3(0.03 * k, 0.07 * k, -0.02 * k)), fb.clone().add(v3(0.04 * k, 0.12 * k, -0.1 * k)), fb.clone().add(v3(0.035 * k, 0.1 * k, -0.18 * k)), nf);
      mb.sweep(pts, pts.map((_, q) => { const t = q / nf; return [0.0025 * k, 0.018 * k * Math.sin(Math.min(1, 0.15 + t) * PI) * (fine ? 0.92 + 0.08 * Math.sin(q * 2.7) : 1) + 0.001 * k] as [number, number]; }), lod(mb, 3, 5, 5), {
        color: hw.c2,
        skin: H,
        up: v3(1, 0, 0.3),
        jitter: 0.06,
      });
      if (det > 0) mb.sweep(pts, [[0.0018 * k, 0.0018 * k]], 3, { color: scaleRGB(hw.c2, 0.6), skin: H });
      break;
    }
    case 'cap': {
      mb.surface = SURF.cloth;
      const N = lod(mb, 3, 6, 9);
      const rings = [];
      const yRim = c.y + hs.hh * 0.32;
      for (let q = 0; q <= N; q++) {
        const t = q / N;
        const y = lerp(c.y + hs.hh * 1.02 + 0.012 * k, yRim, t);
        const cr = craniumAt(hs, Math.min(y, c.y + hs.hh * 0.999));
        rings.push({ c: v3(0, y + (q === 0 ? 0.004 * k : 0), cr.cz - 0.006 * k), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: q === 0 ? 0 : cr.rx + pad + 0.003 * k, rv: q === 0 ? 0 : cr.rz + pad + 0.005 * k });
      }
      mb.tube(rings, lod(mb, 9, 16, 26), { color: hw.c1, skin: H, jitter: 0.05, uvTile: 0.03 });
      const last = rings[rings.length - 1];
      const rim = [];
      const nr = lod(mb, 8, 20, 30);
      for (let q = 0; q <= nr; q++) {
        const a = (q / nr) * PI * 2;
        rim.push(v3(Math.sin(a) * (last.ru + 0.004 * k), yRim + 0.004 * k, last.c.z + Math.cos(a) * (last.rv + 0.004 * k)));
      }
      mb.sweep(rim, [[0.01 * k, 0.008 * k]], lod(mb, 3, 6, 8), { color: scaleRGB(hw.c1, 0.85), skin: H, up: v3(0, 1, 0), jitter: 0.04 });
      // Zipfel
      const tb = v3(0.005 * k, c.y + hs.hh + 0.005 * k + pad * 0.5, c.z - hs.hd * 0.25);
      const nz = lod(mb, 3, 6, 9);
      const tp = bezier3(tb, tb.clone().add(v3(0.01 * k, 0.03 * k, -0.04 * k)), tb.clone().add(v3(0.03 * k, 0.0, -0.09 * k)), tb.clone().add(v3(0.04 * k, -0.07 * k, -0.1 * k)), nz);
      mb.sweep(tp, tp.map((_, q) => { const t = q / nz; const r = 0.035 * k * (1 - t * 0.85); return [r, r * 0.8] as [number, number]; }), lod(mb, 4, 7, 10), { color: hw.c1, skin: H, jitter: 0.05, capEnd: true });
      break;
    }
    case 'kerchief': {
      mb.surface = SURF.cloth;
      const rows = lod(mb, 5, 8, 11);
      const cols = lod(mb, 9, 17, 25);
      mb.grid(
        rows,
        cols,
        false,
        (i, j, out) => {
          const t = i / (rows - 1);
          const u = (j / (cols - 1)) * 2 - 1;
          const th = PI + u * 2.35;
          const front = Math.abs(u) > 0.85 ? 1 : 0;
          const ph = lerp(0.0001, 2.05 - Math.abs(u) * 0.45 - front * 0.1, t);
          // Stoff liegt auf dem Haar, am Rand leicht aufgerollt
          const roll = fine ? 0.0025 * k * smoothstep(0.85, 1, t) : 0;
          hs.surf(th, Math.max(ph, 0.001), pad * 0.9 + 0.004 * k + roll, out);
        },
        { color: hw.c1, skin: H, jitter: 0.04, uvTile: 0.03 },
      );
      // Knoten hinten
      const kn = hs.surf(PI, 1.95, pad + 0.012 * k, new THREE.Vector3());
      mb.ellipsoid(kn, 0.018 * k, 0.014 * k, 0.014 * k, lod(mb, 3, 4, 5), lod(mb, 5, 7, 9), { color: scaleRGB(hw.c1, 0.9), skin: H });
      for (const side of [1, -1]) {
        const tp = [kn.clone(), kn.clone().add(v3(side * 0.018 * k, -0.03 * k, -0.012 * k)), kn.clone().add(v3(side * 0.024 * k, -0.06 * k, -0.008 * k))];
        mb.sweep(tp, [[0.012 * k, 0.003 * k], [0.014 * k, 0.003 * k], [0.008 * k, 0.002 * k]], 4, { color: hw.c1, skin: skin2(B.HEAD, B.NECK, 0.4), up: v3(1, 0, 0) });
      }
      break;
    }
    case 'circlet': {
      mb.surface = SURF.metal;
      const pts: THREE.Vector3[] = [];
      const n = lod(mb, 8, 18, 20);
      const hv = hairVolume(hairStyle, bs, k);
      for (let q = 0; q <= n; q++) {
        const th = (q / n) * PI * 2 - PI;
        const ph = 0.98 + 0.25 * (1 - Math.cos(th)) * 0.5;
        const side = smoothstep(0.6, 1.5, Math.abs(th));
        pts.push(hs.surf(th, ph, 0.004 * k + (bulky ? Math.max(0.012 * k, hv * 0.75) : Math.max(0.006 * k, hv * 0.8)) * side, new THREE.Vector3()));
      }
      mb.sweep(pts, [[0.0035 * k, 0.0022 * k]], lod(mb, 3, 4, 5), { group: G_METAL, color: hw.c1, skin: H, up: v3(0, 1, 0) });
      const g = hs.surf(0, 0.98, 0.008 * k, new THREE.Vector3());
      mb.surface = SURF.eye;
      mb.ellipsoid(g, 0.0075 * k, 0.0095 * k, 0.005 * k, lod(mb, 2, 4, 5), lod(mb, 5, 8, 10), { group: G_GLOW, color: mix(hw.c2, [1, 1, 1], 0.15), skin: H });
      mb.surface = SURF.metal;
      if (det > 0) mb.ellipsoid(g, 0.0105 * k, 0.013 * k, 0.0035 * k, lod(mb, 2, 3, 4), lod(mb, 5, 8, 10), { group: G_METAL, color: hw.c1, skin: H });
      break;
    }
  }
  mb.surface = prevSurf;
}
