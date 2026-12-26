import * as THREE from 'three';
import { G_GLOW, G_METAL, SURF, bezier, bezier3, lerp, mix, scaleRGB, skin2, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from './meshBuilder';
import type { BodySpec } from './proportions';
import { B } from './rig';
import { HeadShape, PI, SKIN_HEAD, lod } from './head_shape';
import { drapeSkin, shoulderDrape, torsoStations } from './body_section';
import { KERCHIEF_EDGE, hairVolume, hairline } from './hair';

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
      // Gugel: Kapuze um den Kopf, unter dem Kinn geschlossen, der Kragen liegt auf den Schultern (Hülle wie beim Umhang)
      mb.surface = SURF.cloth;
      const sB = bs.s;
      const cols = lod(mb, 12, 24, 44);
      const yTop = c.y + hs.hh + (bs.race.id === 'tiefling' ? 0.042 : 0.03) * k;
      const yChin = c.y - hs.hh * 0.8;
      const yNeck = Math.min(yChin - 0.012 * k, bs.shoulderY + 0.045 * sB);
      const yHem = bs.shoulderY - 0.105 * sB;
      const drape = shoulderDrape(bs, torsoStations(bs), 0.032 * sB);
      const nH = lod(mb, 6, 11, 18), nC = lod(mb, 2, 5, 9);
      const ringsY: number[] = [];
      for (let q = 0; q < nH; q++) ringsY.push(lerp(yTop, yNeck, Math.pow(q / nH, 1.3)));
      for (let q = 0; q <= nC; q++) ringsY.push(lerp(yNeck, yHem, Math.pow(q / nC, 1.1)));
      const rows = ringsY.length;
      const extra = Math.max(0, pad - 0.012 * k);
      const seed = bs.seed * 11;
      const openAt = (y: number) => smoothstep(c.y + hs.hh * 0.8, c.y + hs.hh * 0.38, y) * (1 - smoothstep(yChin + 0.03 * k, yChin - 0.01 * k, y)) * 1.05;
      // unter der Kapuze liegende Hörner brauchen Platz
      const horns = bs.race.id === 'tiefling' && bs.optS('hornStyle', 'curved') !== 'none' ? 0.02 * k : 0;
      // Kinn von der Seite: Der Stoff liegt davor und zieht sich darunter zum Hals zurück
      const chin = hs.dragon ? [] : Array.from({ length: 25 }, (_, q) => hs.surf(0, 1.75 + q * 0.045, 0, new THREE.Vector3()));
      const chinAt = (y: number): number => {
        let z = -9;
        for (const p of chin) z = Math.max(z, p.z - Math.max(0, Math.abs(p.y - y) - 0.004 * k) * (p.y > y ? 0.8 : 3));
        return z;
      };
      const wrap = (y: number, u: number, inset: number, out: THREE.Vector3) => {
        const open = openAt(y);
        const a = open + u * (PI * 2 - 2 * open);
        const sa = Math.sin(a), ca = Math.cos(a);
        const back = Math.max(0, -ca);
        const yh = c.y - hs.hh * 0.6;
        // Kopfteil (Ellipse um den Schädel)
        const cr = craniumAt(hs, Math.max(yh, Math.min(y, c.y + hs.hh * 0.98)));
        // oben schließt sich die Kapuze als Kuppel
        const y0 = c.y + hs.hh * 0.35, dome = y > y0 ? Math.sqrt(Math.max(0, 1 - Math.pow((y - y0) / (yTop - y0), 2))) : 1;
        const wide = y > y0 ? craniumAt(hs, y0) : cr;
        const hx = (wide.rx + 0.032 * k + extra + horns) * dome;
        const hz = (wide.rz + 0.042 * k + extra + horns * 0.4) * dome;
        const t = (yTop - y) / (yTop - yh);
        const tip = t < 0.32 ? 0.04 * k * (1 - t / 0.32) * back : 0;
        let x = sa * (hx - inset), z = cr.cz - 0.008 * k + ca * (hz - inset) - tip;
        if (y < yh) {
          // Hals: Stoff staut sich in Querfalten und läuft in den Kragen aus
          const w = smoothstep(yh, yNeck, y);
          const r = drape(Math.min(y, yNeck), a) + 0.016 * sB * (1 - smoothstep(yNeck, yNeck - 0.06 * sB, y)) - inset;
          const e = smoothstep(yNeck, yHem, y);
          const fold = det === 0 ? 0 : (0.5 + 0.5 * Math.sin(a * 9 + seed)) * (fine ? 0.011 : 0.007) * sB * e * e;
          const bunch = fine ? 0.0035 * k * Math.sin((yh - y) / k * 95 + 1.2 * Math.sin(a * 2 + seed)) * w * (1 - e) : 0;
          x = lerp(x, sa * (r + fold), w) + sa * bunch;
          z = lerp(z, ca * (r + fold) - 0.004 * sB, w) + ca * bunch;
        } else if (fine) {
          // weiche Falten am Hinterkopf, von der Spitze zum Nacken
          const f = 0.0028 * k * Math.sin(a * 7 + 1.5 * Math.sin(t * 3 + seed)) * back * smoothstep(0.1, 0.5, t);
          x += sa * f;
          z += ca * f;
        }
        if (ca > 0.2 && chin.length && y < yChin + 0.05 * k && y > yHem) {
          const q = 1 - Math.pow(x / (0.075 * k), 2);
          if (q > 0) z = Math.max(z, c.z + (chinAt(y) + 0.013 * k - c.z) * Math.sqrt(q) - inset);
        }
        return out.set(x, y, z);
      };
      const skinAt = (y: number, x: number): SkinW => {
        if (y > yNeck) return skin2(B.HEAD, B.CHEST, smoothstep(c.y - hs.hh * 0.45, yNeck, y));
        return drapeSkin(bs, x, y);
      };
      mb.grid(rows, cols + 1, false, (i, j, out) => wrap(ringsY[i], j / cols, 0, out), {
        color: (i, j, _x, _y, _z, out) => {
          const e = smoothstep(yNeck, yHem, ringsY[i]);
          const a = (j / cols) * PI * 2;
          const f = det === 0 ? 1 : (1 + 0.1 * Math.sin(a * 9 + seed) * e * e) * lerp(1, 0.86, Math.exp(-Math.pow((ringsY[i] - yNeck) / (0.02 * k), 2)));
          out[0] = hw.c1[0] * f;
          out[1] = hw.c1[1] * f;
          out[2] = hw.c1[2] * f;
        },
        uvTile: 0.03,
        skin: (i, _j, x) => skinAt(ringsY[i], x),
      });
      // Futter (im Gesichtsausschnitt und am Saum sichtbar)
      if (det > 0) {
        const ic = lod(mb, 8, 16, 26);
        mb.grid(rows, ic + 1, false, (i, j, out) => wrap(ringsY[i], j / ic, 0.005 * k, out), { color: scaleRGB(hw.c2, 0.6), orient: -1, skin: (i, _j, x) => skinAt(ringsY[i], x) });
      }
      // gerollte Kante am Gesichtsausschnitt und Saum des Kragens
      const face: THREE.Vector3[] = [];
      const nf = lod(mb, 5, 10, 20);
      for (let q = 0; q <= nf; q++) face.push(wrap(lerp(c.y + hs.hh * 0.86, yChin - 0.012 * k, q / nf), 0, 0.002 * k, new THREE.Vector3()));
      const loop = [...face.map((p) => v3(-p.x, p.y, p.z)).reverse(), ...face];
      mb.sweep(loop, [[0.0055 * k, 0.0055 * k]], lod(mb, 3, 5, 7), { color: hw.c2, skins: loop.map((p) => skinAt(p.y, p.x)) });
      if (det > 0) {
        const hem: THREE.Vector3[] = [];
        for (let j = 0; j <= cols; j++) hem.push(wrap(yHem, j / cols, 0.001 * k, new THREE.Vector3()));
        mb.sweep(hem, [[0.0034 * sB, 0.0034 * sB]], lod(mb, 3, 3, 5), { color: scaleRGB(hw.c2, 0.9), skins: hem.map((p) => skinAt(yHem, p.x)) });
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
      // Tuch um den ganzen Kopf: vorn hinter dem Haaransatz, über die Ohren zum Knoten im Nacken, Falten laufen dorthin
      const rows = lod(mb, 4, 9, 14);
      const cols = lod(mb, 9, 22, 44);
      const over = pad * 0.95 + 0.003 * k;
      const edge = (th: number) => hairline(KERCHIEF_EDGE, th);
      mb.grid(
        rows + 1,
        cols,
        true,
        (i, j, out) => {
          const th = (j / cols) * PI * 2 - PI;
          const t = Math.min(1, i / (rows - 1));
          const e = edge(th);
          const ph = Math.max(0.001, e * Math.pow(t, 0.9));
          const back = smoothstep(1.1, 2.6, Math.abs(th));
          // Falten ziehen vom Scheitel zum Knoten, vorn liegt das Tuch glatt
          const folds = det > 0 ? (0.0016 * Math.sin(th * 13) + 0.0011 * Math.sin(th * 23 + 1.1)) * k * back * smoothstep(0.35, 0.9, t) : 0;
          const droop = 0.006 * k * Math.exp(-Math.pow((ph - 1.5) / 0.35, 2)) * back;
          // Saum: letzte Zeile schlägt nach innen um (kein offener Rand)
          const hem = i === rows ? -over * 0.8 : 0.0014 * k * smoothstep(0.9, 1, t);
          hs.surf(th, ph + (i === rows ? -0.02 : 0), over * lerp(1.12, 1, smoothstep(0.2, 0.7, ph)) + folds + droop + hem, out);
        },
        {
          skin: H,
          uvTile: 0.03,
          color: (i, j, _x, _y, _z, out) => {
            const th = (j / cols) * PI * 2 - PI;
            const t = Math.min(1, i / (rows - 1));
            const shade = 1 - 0.1 * smoothstep(1.1, 2.6, Math.abs(th)) * (0.5 + 0.5 * Math.sin(th * 13 + PI));
            const hem = t > 0.93 ? 0.88 : 1;
            out[0] = hw.c1[0] * shade * hem;
            out[1] = hw.c1[1] * shade * hem;
            out[2] = hw.c1[2] * shade * hem;
          },
        },
      );
      // Knoten im Nacken, Zipfel und dreieckiges Tuchende
      const kn = hs.surf(PI, 1.93, over + 0.006 * k, new THREE.Vector3());
      mb.ellipsoid(kn, 0.0165 * k, 0.0125 * k, 0.0125 * k, lod(mb, 3, 5, 7), lod(mb, 5, 8, 12), { color: scaleRGB(hw.c1, 0.92), skin: H });
      for (const side of det === 0 ? [] : [1, -1]) {
        const tp = bezier(kn.clone(), kn.clone().add(v3(side * 0.024 * k, -0.022 * k, -0.016 * k)), kn.clone().add(v3(side * 0.026 * k, -0.068 * k, -0.012 * k)), lod(mb, 2, 4, 7));
        const n = tp.length - 1;
        mb.sweep(tp, tp.map((_, q) => { const t = q / n; return [(0.005 + 0.012 * Math.sin(Math.min(1, 0.2 + t) * PI * 0.62)) * k, 0.0026 * k] as [number, number]; }), lod(mb, 4, 5, 6), {
          color: scaleRGB(hw.c1, 0.95), skins: tp.map((_, q) => skin2(B.HEAD, B.NECK, 0.5 * (q / n))), up: v3(1, 0, 0), capEnd: true, uvTile: 0.03,
        });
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
