import * as THREE from 'three';
import { G_GLOW, G_METAL, G_SCALES, MeshBuilder, SURF, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { MonsterModelKind } from '../../data/types';
import { CreatureRig, type BoneDef } from './rig';
import { LoftSampler, coarsenRows, dorsal, furPatch, loft, mergeFarGroups, refineRows, scaleInto, setRGB, shag, tuft, type Section } from './geom';
import { ProcCreature, bell, damp, smooth01, type ActionTiming } from './procBase';
import type { CreatureAction, CreatureUpdateInput } from './types';
import type { DetailTier } from './detail';

/**
 * Spinnen: Wolfsspinne (Spannweite 1,2 m) und Riesenspinne (2,4 m).
 * Skelett mit 8 Beinen à 3 Segmenten (IK), Kopfbruststück, Hinterleib (Spinnwarzen = Mündung für Netze),
 * Kieferklauen und Taster. Wechselnder Vierfüßergang, Drohgebärde, Biss, Netz, Tod mit eingerollten Beinen.
 */

const ROOT = 0, BODY = 1, ABD = 2, FANG_L = 3, FANG_R = 4, PALP_L = 5, PALP_R = 6, EYES = 7;
const LEG0 = 8;
/** Beine: L1..L4, R1..R4 → je 4 Knochen [Hüfte/Oberschenkel, Knie, Fußgelenk, Fußspitze] */
const legBone = (i: number, k: number) => LEG0 + i * 4 + k;

interface SpiderSpec {
  key: string;
  S: number;
  colors: { body: RGB; body2: RGB; abd: RGB; mark: RGB; leg: RGB; band: RGB; fang: RGB; eye: RGB };
  /** Muster des Hinterleibs */
  pattern: 'hourglass' | 'chevron';
  hairy: number;
}

const SPECS: Record<'spider' | 'spider_small', SpiderSpec> = {
  spider: {
    key: 'spider', S: 1,
    colors: { body: rgb('#1c1715'), body2: rgb('#2c2420'), abd: rgb('#1a1513'), mark: rgb('#8e1c12'), leg: rgb('#1e1917'), band: rgb('#5a2a1a'), fang: rgb('#0e0b0a'), eye: [1.0, 0.07, 0.03] },
    pattern: 'hourglass', hairy: 0.6,
  },
  spider_small: {
    key: 'spider_small', S: 0.5,
    colors: { body: rgb('#4a3c30'), body2: rgb('#a08868'), abd: rgb('#54443a'), mark: rgb('#b09474'), leg: rgb('#56463a'), band: rgb('#9a8466'), fang: rgb('#141010'), eye: [1.05, 0.55, 0.2] },
    pattern: 'chevron', hairy: 1,
  },
};

/** Ruhelage eines Beins (Riesenspinne, S = 1): Winkel ab vorn, Reichweite */
const LEG_LAYOUT: { ang: number; reach: number }[] = [
  { ang: 0.42, reach: 1.08 },
  { ang: 1.1, reach: 0.96 },
  { ang: 1.95, reach: 0.86 },
  { ang: 2.62, reach: 1.0 },
];
const BODY_Y = 0.42;
const BODY_C = new THREE.Vector3(0, BODY_Y, 0.12);

function legRest(i: number, S: number): THREE.Vector3[] {
  const side = i < 4 ? 1 : -1;
  const L = LEG_LAYOUT[i % 4];
  const d = v3(Math.sin(L.ang) * side, 0, Math.cos(L.ang));
  const base = BODY_C.clone().addScaledVector(d, 0.13).setY(BODY_Y - 0.01);
  const at = (h: number, y: number) => base.clone().addScaledVector(d, h * L.reach).setY(y);
  return [base, at(0.36, 0.74), at(0.78, 0.2), at(0.98, 0.0)].map((p) => p.multiplyScalar(S));
}

function buildRig(S: number): CreatureRig {
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x * S, y * S, z * S);
  const defs: BoneDef[] = [
    { name: 'root', parent: -1, pos: new THREE.Vector3() },
    { name: 'body', parent: ROOT, pos: P(0, BODY_Y, 0.12) },
    { name: 'abdomen', parent: BODY, pos: P(0, 0.47, -0.12) },
    { name: 'fang.L', parent: BODY, pos: P(0.045, 0.37, 0.32) },
    { name: 'fang.R', parent: BODY, pos: P(-0.045, 0.37, 0.32) },
    { name: 'palp.L', parent: BODY, pos: P(0.075, 0.37, 0.3) },
    { name: 'palp.R', parent: BODY, pos: P(-0.075, 0.37, 0.3) },
    { name: 'eyes', parent: BODY, pos: P(0, 0.49, 0.3) },
  ];
  for (let i = 0; i < 8; i++) {
    const pts = legRest(i, S);
    for (let k = 0; k < 4; k++) defs.push({ name: `leg${i}.${k}`, parent: k === 0 ? BODY : legBone(i, k - 1), pos: pts[k] });
  }
  return new CreatureRig(defs);
}

function buildGeometry(sp: SpiderSpec, rig: CreatureRig, tier: DetailTier): THREE.BufferGeometry {
  const mb = new MeshBuilder();
  mb.detail = tier;
  const fine = tier === 2, far = tier === 0;
  const S = sp.S;
  const C = sp.colors;
  const R = rig.rest;
  const rk = far ? 0.5 : fine ? 2 : 1;
  const sec = (z: number, y: number, w: number, up: number, down: number, sk: SkinW): Section => ({ c: v3(0, y * S, z * S), ru: w * S, up: up * S, down: down * S, skin: sk });
  const rows = <T extends number[]>(r: T[]): T[] => (rk < 1 ? coarsenRows(r) : refineRows(r, rk));
  mb.surface = SURF.scales;

  // ── Kopfbruststück (glänzendes Chitin mit Strahlenfurchen, Grube und dunklem Rand)
  const cephRows: [number, number, number, number, number][] = [
    [-0.09, 0.42, 0.02, 0.02, 0.02],
    [-0.05, 0.43, 0.11, 0.075, 0.07],
    [0.04, 0.445, 0.165, 0.105, 0.09],
    [0.16, 0.445, 0.16, 0.1, 0.085],
    [0.26, 0.43, 0.125, 0.085, 0.07],
    [0.32, 0.41, 0.08, 0.06, 0.05],
    [0.345, 0.4, 0.02, 0.02, 0.02],
    [0.349, 0.4, 0.001, 0.001, 0.001],
  ];
  const cr = rows(cephRows);
  const ceph = cr.map((r) => sec(r[0], r[1], r[2], r[3], r[4], skin1(BODY)));
  const fovea = 0.07;
  loft(mb, ceph, far ? 8 : fine ? 28 : 18, {
    group: G_SCALES,
    uvTile: 0.12 * S,
    jitter: far ? 0 : 0.04,
    color: (i, a, out) => {
      dorsal(a, C.body, C.body, scaleRGB(C.body, 0.7), out);
      const z = cr[i][0];
      const ca = Math.cos(a), sa = Math.sin(a);
      if (sa > 0.55) {
        if (sp.pattern === 'chevron' && Math.abs(ca) < 0.3) setRGB(out, C.body2);
        else if (!fine && Math.abs(Math.sin(a * 4 + i / rk)) > 0.92) setRGB(out, mix(C.body, C.body2, 0.45));
      }
      if (!fine) return;
      // Strahlenfurchen von der Grube aus, Grube dunkel, Rand dunkler
      const dz = z - fovea, dx = ca * cr[i][2];
      const ang = Math.atan2(dx, dz);
      const rad = Math.hypot(dx, dz);
      if (sa > 0.2 && rad > 0.025 && Math.abs(Math.sin(ang * 4)) > 0.9) scaleInto(out, sp.pattern === 'chevron' ? 0.7 : 1.6);
      if (sa > 0.8 && rad < 0.022) scaleInto(out, 0.45);
      if (sa < 0.3 && sa > -0.2) scaleInto(out, 0.75);
      if (sp.pattern === 'chevron' && sa > 0.4 && Math.abs(ca) > 0.55 && Math.abs(ca) < 0.75) setRGB(out, mix(C.body2, C.body, 0.3));
    },
  });
  // Taille
  loft(mb, [sec(-0.04, 0.43, 0.04, 0.035, 0.035, skin1(BODY)), sec(-0.1, 0.45, 0.045, 0.04, 0.04, skin2(BODY, ABD, 0.5)), sec(-0.16, 0.47, 0.05, 0.045, 0.045, skin1(ABD))], far ? 5 : 8, {
    color: (_i, _a, out) => setRGB(out, scaleRGB(C.body, 0.8)),
  });

  // ── Hinterleib (behaart, Muster)
  const abdRows0: [number, number, number, number, number][] = [
    [-0.12, 0.47, 0.03, 0.03, 0.03],
    [-0.15, 0.48, 0.15, 0.13, 0.11],
    [-0.26, 0.5, 0.26, 0.23, 0.19],
    [-0.42, 0.52, 0.3, 0.27, 0.22],
    [-0.58, 0.5, 0.26, 0.23, 0.19],
    [-0.7, 0.465, 0.15, 0.14, 0.11],
    [-0.77, 0.44, 0.05, 0.05, 0.04],
    [-0.785, 0.435, 0.01, 0.01, 0.01],
    [-0.787, 0.435, 0.001, 0.001, 0.001],
  ];
  const abdRows = rows(abdRows0);
  const abd = abdRows.map((r) => sec(r[0], r[1], r[2], r[3], r[4], skin1(ABD)));
  const na = abd.length;
  const abdRad = (i: number, a: number) => (i > 0 && i < na - 2 ? shag(0.03 * sp.hairy, i / rk, a, 4) : 1);
  const abdColor = (z: number, a: number, out: RGB) => {
    dorsal(a, C.abd, C.abd, scaleRGB(C.abd, 0.75), out);
    const ca = Math.cos(a), sa = Math.sin(a);
    if (sp.pattern === 'hourglass') {
      // rote Sanduhr oben, Flecken an der Seite
      const w = 0.18 + 0.5 * Math.abs((z + 0.42) / 0.3);
      if (sa > 0.4 && Math.abs(ca) < w * 0.5 && z < -0.2 && z > -0.66) setRGB(out, C.mark);
      if (sa > -0.2 && sa < 0.3 && z < -0.36 && z > -0.62 && Math.abs(ca) > 0.85) setRGB(out, scaleRGB(C.mark, 0.8));
      if (!far) {
        // Saum der Sanduhr dunkel-rot, kleine Punkte vorn
        if (sa > 0.4 && Math.abs(Math.abs(ca) - w * 0.5) < 0.05 && z < -0.2 && z > -0.66) setRGB(out, scaleRGB(C.mark, 0.55));
        if (sa > 0.75 && z > -0.2 && z < -0.14) setRGB(out, scaleRGB(C.mark, 0.85));
      }
    } else {
      // helle Winkelbinden (Chevrons) und Mittelstreifen
      if (sa > 0.5 && Math.abs(ca) < 0.2) setRGB(out, C.mark);
      const band = Math.sin((z + 0.2) * 34 - Math.abs(ca) * 6);
      if (sa > 0.3 && z < -0.25 && z > -0.7 && band > 0.55 && Math.abs(ca) < 0.6) setRGB(out, mix(C.abd, C.mark, 0.7));
      if (!far && sa > -0.1 && sa < 0.35) setRGB(out, mix(out, C.body2, 0.35));
    }
    // feine Haarstreifen
    if (!far) scaleInto(out, 1 + 0.07 * Math.sin(a * 29 + z * 60));
  };
  loft(mb, abd, far ? 10 : fine ? 30 : 20, {
    uvTile: 0.08 * S,
    jitter: far ? 0 : 0.04,
    radius: abdRad,
    color: (i, a, out) => abdColor(abdRows[i][0], a, out),
  });
  // Spinnwarzen
  if (!far) {
    for (const sx of [-1, 1]) {
      const p = v3(sx * 0.018 * S, 0.43 * S, -0.775 * S);
      mb.sweep([p, p.clone().add(v3(sx * 0.01 * S, -0.01 * S, -0.035 * S))], [[0.012 * S, 0.012 * S], [0.006 * S, 0.006 * S]], fine ? 7 : 5, { group: G_SCALES, color: scaleRGB(C.body, 1.2), skin: skin1(ABD), capEnd: true });
    }
  }

  // ── Augen (8, leuchtend; am Augenknochen), mit Glanzlicht und dunklem Rand
  const eyes: [number, number, number, number][] = [
    [0.03, 0.495, 0.315, 0.028],
    [-0.03, 0.495, 0.315, 0.028],
    [0.075, 0.485, 0.295, 0.017],
    [-0.075, 0.485, 0.295, 0.017],
    [0.02, 0.52, 0.29, 0.014],
    [-0.02, 0.52, 0.29, 0.014],
    [0.06, 0.505, 0.255, 0.012],
    [-0.06, 0.505, 0.255, 0.012],
  ];
  mb.surface = SURF.eye;
  for (let e = 0; e < (far ? 2 : 8); e++) {
    const [x, y, z, r] = eyes[e];
    const c = v3(x * S, y * S, z * S);
    if (fine) {
      // Augenhügel (dunkles Chitin) und Linse mit Tiefe
      mb.surface = SURF.scales;
      mb.ellipsoid(c.clone().add(v3(0, -r * 0.15 * S, -r * 0.3 * S)), r * 1.25 * S, r * 1.15 * S, r * 0.9 * S, 4, 10, { group: G_SCALES, color: scaleRGB(C.body, 0.55), skin: skin1(BODY) });
      mb.surface = SURF.eye;
      mb.ellipsoid(c, r * S, r * S, r * S * 0.8, 6, 12, {
        group: G_GLOW,
        color: (_i, _j, px, py, pz, o) => {
          const f = ((pz - c.z) / (r * S * 0.8)) * 0.8 + ((py - c.y) / (r * S)) * 0.2;
          setRGB(o, scaleRGB(C.eye, 0.35 + 0.75 * smoothstep(-0.2, 0.9, f)));
          void px;
        },
        skin: skin1(EYES),
      });
    } else mb.ellipsoid(c, r * S, r * S, r * S * 0.8, far ? 3 : 4, far ? 6 : 8, { group: G_GLOW, color: C.eye, skin: skin1(EYES) });
    if (!far) mb.ellipsoid(c.clone().add(v3(x * 0.15 * S, r * 0.35 * S, r * 0.5 * S)), r * 0.3 * S, r * 0.3 * S, r * 0.2 * S, 2, fine ? 6 : 5, { group: G_GLOW, color: [1.6, 1.55, 1.5], skin: skin1(EYES) });
  }
  mb.surface = SURF.scales;

  // ── Kieferklauen (Cheliceren) mit Giftklauen
  for (const sx of [-1, 1]) {
    const b = sx > 0 ? FANG_L : FANG_R;
    const r0 = R[b];
    const seg1 = [r0.clone(), r0.clone().add(v3(sx * 0.008 * S, -0.06 * S, 0.035 * S)), r0.clone().add(v3(sx * 0.004 * S, -0.1 * S, 0.045 * S))];
    mb.sweep(seg1, [[0.034 * S, 0.03 * S], [0.032 * S, 0.028 * S], [0.022 * S, 0.02 * S]], far ? 5 : fine ? 12 : 8, {
      group: G_SCALES, color: fine ? undefined : C.body, cols: fine ? [scaleRGB(C.body, 1.1), C.body, scaleRGB(C.body2, 0.7)] : undefined, skin: skin1(b), capStart: true, capEnd: true, uvTile: 0.05,
    });
    const tip = seg1[2];
    const f = [tip.clone(), tip.clone().add(v3(-sx * 0.02 * S, -0.03 * S, 0.012 * S)), tip.clone().add(v3(-sx * 0.045 * S, -0.035 * S, -0.004 * S))];
    mb.surface = SURF.horn;
    if (!far) mb.sweep(f, [[0.01 * S, 0.01 * S], [0.007 * S, 0.007 * S], [0.001 * S, 0.001 * S]], fine ? 7 : 5, { group: G_METAL, color: C.fang, skin: skin1(b) });
    mb.surface = SURF.scales;
    if (fine) {
      // Borsten auf den Cheliceren
      for (let q = 0; q < 6; q++) {
        const p = seg1[0].clone().lerp(seg1[1], 0.2 + q * 0.14).add(v3(sx * 0.02 * S * (q % 2 ? 1 : -0.3), 0, 0.028 * S));
        tuft(mb, p, v3(sx * 0.2, -0.5, 0.8).normalize(), v3(0, 0.3, 1).normalize(), 0.04 * S, 0.006 * S, { base: C.leg, tip: scaleRGB(C.band, 1.2), skin: skin1(b), lift: 0.6, uvTile: 0.05 });
      }
    }
  }
  // Taster (gegliedert)
  for (const sx of [-1, 1]) {
    const b = sx > 0 ? PALP_L : PALP_R;
    const r0 = R[b];
    const pts = [r0.clone(), r0.clone().add(v3(sx * 0.03 * S, 0.02 * S, 0.06 * S)), r0.clone().add(v3(sx * 0.04 * S, -0.06 * S, 0.12 * S)), r0.clone().add(v3(sx * 0.035 * S, -0.13 * S, 0.14 * S))];
    mb.surface = SURF.fur;
    mb.sweep(pts, [[0.017 * S, 0.017 * S], [0.015 * S, 0.015 * S], [0.014 * S, 0.014 * S], [0.012 * S, 0.012 * S]], far ? 4 : fine ? 9 : 6, {
      color: C.leg, cols: [C.leg, C.band, C.leg, C.band], skin: skin1(b), capEnd: true, uvTile: 0.05,
    });
    if (fine) {
      for (let q = 1; q < 3; q++) mb.ellipsoid(pts[q], 0.019 * S, 0.019 * S, 0.019 * S, 3, 7, { color: C.band, skin: skin1(b) });
      for (let q = 0; q < 8; q++) {
        const seg = Math.min(2, Math.floor(q / 3));
        const p = pts[seg].clone().lerp(pts[seg + 1], 0.25 + (q % 3) * 0.3);
        const out = v3(sx, q % 2 ? 0.6 : -0.4, 0.3).normalize();
        tuft(mb, p.addScaledVector(out, 0.012 * S), pts[seg + 1].clone().sub(pts[seg]).normalize().lerp(out, 0.6).normalize(), out, 0.035 * S, 0.005 * S, { base: C.leg, tip: scaleRGB(C.band, 1.2), skin: skin1(b), lift: 0.5, uvTile: 0.05 });
      }
    }
    mb.surface = SURF.scales;
  }

  // ── Beine (gegliedert: Hüfte, Schenkel, Schiene, Fuß; Gelenkknoten, Ringe, Borsten, Fußklauen)
  mb.surface = SURF.fur;
  const nSeg = far ? [1, 1, 1] : fine ? [6, 6, 4] : [4, 4, 3];
  for (let i = 0; i < 8; i++) {
    const p = [0, 1, 2, 3].map((k) => R[legBone(i, k)]);
    const radii = [0.036, 0.031, 0.026, 0.02, 0.012].map((r) => r * S * (0.9 + 0.1 * sp.hairy));
    const secs: Section[] = [];
    const segOf: number[] = [];
    const pushSeg = (a: THREE.Vector3, b: THREE.Vector3, k: number, r0: number, r1: number, n: number, first: boolean) => {
      for (let q = first ? 0 : 1; q <= n; q++) {
        const t = q / n;
        const c = a.clone().lerp(b, t);
        let sk: SkinW = skin1(legBone(i, k));
        if (t > 0.85 && k < 2) sk = skin2(legBone(i, k), legBone(i, k + 1), smoothstep(0.85, 1.0, t) * 0.5);
        if (t < 0.15 && k > 0) sk = skin2(legBone(i, k - 1), legBone(i, k), 0.5 + smoothstep(0, 0.15, t) * 0.5);
        // Gelenkknoten etwas dicker, Mitte leicht gewölbt
        const knob = 1 + 0.18 * Math.exp(-Math.pow((t - (q === n ? 1 : 0)) / 0.12, 2)) + (fine ? 0.06 * Math.sin(t * Math.PI) : 0);
        const r = (r0 + (r1 - r0) * t) * knob;
        secs.push({ c, ru: r, up: r, down: r, skin: sk });
        segOf.push(k + t);
      }
    };
    const start = p[0].clone().add(v3(0, 0.005 * S, 0));
    secs.push({ c: start.clone().lerp(p[1], -0.04), ru: radii[0] * 0.5, up: radii[0] * 0.5, down: radii[0] * 0.5, skin: skin1(legBone(i, 0)) });
    segOf.push(0);
    pushSeg(start, p[1], 0, radii[0], radii[1], nSeg[0], true);
    pushSeg(p[1], p[2], 1, radii[1], radii[2], nSeg[1], false);
    pushSeg(p[2], p[3], 2, radii[3], radii[4], nSeg[2], false);
    const last = secs[secs.length - 1];
    secs.push({ c: p[3].clone().add(p[3].clone().sub(p[2]).normalize().multiplyScalar(0.012 * S)), ru: 0.002 * S, up: 0.002 * S, down: 0.002 * S, skin: last.skin });
    segOf.push(3);
    const n = secs.length;
    const legRad = (row: number, a: number) => (row > 0 && row < n - 1 ? shag(0.12 * sp.hairy, (row * 13) / n, a, i) : 1);
    loft(mb, secs, far ? 5 : fine ? 9 : 7, {
      uvTile: 0.05 * S,
      up: v3(0, 1, 0),
      radius: far ? undefined : legRad,
      color: (row, a, out) => {
        // Ringe an den Gelenken, Oberseite dunkler
        const f = segOf[row];
        const fr = f - Math.floor(f);
        const band = (f > 0.85 && f < 1.15) || (f > 1.85 && f < 2.15) || f > 2.75 || (fine && fr > 0.4 && fr < 0.5 && f < 2);
        setRGB(out, band ? C.band : C.leg);
        if (fine) scaleInto(out, 0.88 + 0.16 * smoothstep(-0.6, 0.6, -Math.sin(a)));
      },
    });
    if (fine) {
      // Gelenkknoten (Knie, Ferse)
      for (const k of [1, 2]) mb.ellipsoid(p[k], radii[k] * 1.25, radii[k] * 1.25, radii[k] * 1.25, 3, 7, { color: scaleRGB(C.band, 0.85), skin: skin2(legBone(i, k - 1), legBone(i, k), 0.5) });
      // Borsten: abstehende Haare entlang der Glieder (dichter oben/außen)
      const smp = new LoftSampler(secs, v3(0, 1, 0), legRad);
      const P = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3();
      const nb = Math.round(30 * sp.hairy + 10);
      for (let q = 0; q < nb; q++) {
        const t = 1.2 + (n - 3.5) * ((q + 0.5) / nb);
        const a = (hash3(q * 1.7, i * 3.1, 0.5) * 2 - 1) * 2.2 + Math.PI / 2;
        smp.sample(t, a, P, N, T, 1);
        D.copy(T).multiplyScalar(0.75).addScaledVector(N, 0.65).normalize();
        const len = (0.05 + 0.035 * hash3(q, i, 1.3)) * S * (0.6 + 0.6 * sp.hairy);
        tuft(mb, P, D, N, len, 0.007 * S, { base: C.leg, tip: scaleRGB(mix(C.leg, C.band, 0.7), 1.3), skin: smp.skin(t), lift: 0.15, uvTile: 0.05 });
      }
      // Fußklauen
      mb.surface = SURF.horn;
      const dir = p[3].clone().sub(p[2]).normalize();
      const tip = p[3].clone().addScaledVector(dir, 0.012 * S);
      for (const s2 of [-1, 1]) {
        const side = v3(-dir.z, 0, dir.x).normalize().multiplyScalar(s2 * 0.006 * S);
        mb.sweep([tip.clone().add(side), tip.clone().add(side).addScaledVector(dir, 0.012 * S).add(v3(0, -0.008 * S, 0))], [[0.003 * S, 0.003 * S], [0.0005 * S, 0.0005 * S]], 4, { group: G_METAL, color: C.fang, skin: last.skin });
      }
      mb.surface = SURF.fur;
    }
  }

  // ── Behaarung von Hinterleib und Kopfbrust (Feinstufe)
  if (fine) {
    const asm = new LoftSampler(abd, undefined, abdRad);
    const abdHair = (tip: boolean) => (t: number, a: number): RGB => {
      const i = Math.min(abdRows.length - 2, Math.floor(t));
      const z = abdRows[i][0] + (abdRows[i + 1][0] - abdRows[i][0]) * (t - i);
      const o: RGB = [0, 0, 0];
      abdColor(z, a, o);
      return scaleRGB(o, tip ? 1.25 + 0.15 * sp.hairy : 0.96);
    };
    furPatch(mb, asm, { t0: 1, t1: na - 2.6, a0: -Math.PI, a1: Math.PI, count: Math.round(230 * sp.hairy + 50), len: (0.04 + 0.03 * sp.hairy) * S, w: 0.012 * S, flow: -1, droop: 0.2, lift: 0.35, uvTile: 0.06 * S, base: abdHair(false), tip: abdHair(true), salt: 31 });
    const csm = new LoftSampler(ceph);
    furPatch(mb, csm, { t0: 1.5, t1: ceph.length - 2, a0: 0.2, a1: Math.PI - 0.2, count: Math.round(50 * sp.hairy + 10), len: 0.03 * S, w: 0.009 * S, flow: -1, droop: 0.4, lift: 0.4, uvTile: 0.06 * S, base: scaleRGB(C.body, 1.1), tip: scaleRGB(C.body2, 1.1), salt: 37 });
  }

  if (far) mergeFarGroups(mb);
  const geo = mb.build();
  const ext = 1.3 * S;
  geo.boundingSphere = new THREE.Sphere(v3(0, 0.3 * S, 0), ext + 0.4);
  geo.boundingBox = new THREE.Box3(v3(-ext, -0.3, -ext), v3(ext, 1.2 * S + 0.4, ext));
  return geo;
}

/** Nur Geometrie bauen (Tests, Budgetprüfung) */
export function spiderGeometry(kind: 'spider' | 'spider_small', tier: DetailTier): THREE.BufferGeometry {
  const sp = SPECS[kind];
  return buildGeometry(sp, buildRig(sp.S), tier);
}

// ───────────────────────────── Kreatur ─────────────────────────────

interface Params {
  rear: number;
  low: number;
  curl: number;
  splay: number;
  tremble: number;
  struggle: number;
  eyes: number;
}

/** Laufgruppen des wechselnden Vierfüßergangs (L1 R2 L3 R4 / R1 L2 R3 L4) */
const GAIT_OFF = [0, 0.5, 0.04, 0.54, 0.5, 0.02, 0.52, 0.06];

const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _tars = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ankle = new THREE.Vector3();

export class Spider extends ProcCreature {
  readonly kind: MonsterModelKind;
  private sp: SpiderSpec;
  private phase = 0;
  private P: Params = { rear: 0, low: 0, curl: 0, splay: 0, tremble: 0, struggle: 0, eyes: 1 };
  private restDirs: THREE.Vector3[] = [];
  private tap = 0;
  private tapTimer = 3;
  private headOff = new THREE.Vector3();
  private muzzleOff = new THREE.Vector3();

  constructor(kind: 'spider' | 'spider_small', seed: number) {
    super(seed);
    this.kind = kind;
    const sp = SPECS[kind];
    this.sp = sp;
    const rig = buildRig(sp.S);
    const tint = new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 5.17) % 1));
    this.init('spider:' + kind, rig, (tier) => buildGeometry(sp, rig, tier), 'chitin', tint);
    const S = sp.S;
    this.dims = { height: 0.6 * S, radius: 0.9 * S, eyeHeight: 0.5 * S };
    for (let i = 0; i < rig.n; i++) {
      const p = rig.parent[i];
      this.restDirs.push(p >= 0 ? rig.rest[i].clone().sub(rig.rest[p]).normalize() : new THREE.Vector3(0, 1, 0));
    }
    this.headOff.set(0, 0.06 * S, 0.14 * S);
    this.muzzleOff.set(0, -0.04 * S, -0.68 * S);
    this.snapState();
    this.update(0, { speed: 0, running: false, combat: false });
  }

  protected timing(action: CreatureAction): ActionTiming {
    switch (action) {
      case 'attack':
        return { dur: 0.8, impact: 0.4 };
      case 'attack2':
        return { dur: 0.9, impact: 0.46 };
      case 'web':
      case 'shoot':
      case 'cast':
        return { dur: 1.1, impact: 0.6 };
      case 'hit':
        return { dur: 0.45, impact: 0.03 };
      case 'dodge':
        return { dur: 0.5, impact: 0.15 };
      case 'death':
        return { dur: 1.2, impact: 0.7 };
      case 'roar':
        return { dur: 1.3, impact: 0.4 };
    }
  }

  protected headBone() {
    return { bone: BODY, offset: this.headOff };
  }

  protected muzzleBone() {
    return { bone: ABD, offset: this.muzzleOff };
  }

  protected snapState(): void {
    Object.assign(this.P, this.targets());
  }

  private targets(): Params {
    const t: Params = { rear: 0.25 * this.combatW, low: 0, curl: 0, splay: 0, tremble: 0, struggle: 0, eyes: 1 };
    if (this.dead) return { ...t, rear: 0, curl: 1, low: 1, eyes: 0.15 };
    switch (this.status) {
      case 'asleep':
        return { ...t, rear: 0, low: 0.9, curl: 0.45, eyes: 0.3 };
      case 'prone':
        return { ...t, rear: 0, low: 1, splay: 1, struggle: 0.2 };
      case 'frightened':
        return { ...t, rear: 0, low: 0.5, curl: 0.3, tremble: 1 };
      case 'restrained':
        return { ...t, rear: 0, low: 0.4, struggle: 1 };
      default:
        return t;
    }
  }

  protected pose(dt: number, _input: CreatureUpdateInput): void {
    const rig = this.rig;
    const S = this.sp.S;
    const t = this.time;
    const P = this.P;
    const tg = this.targets();
    for (const k of Object.keys(P) as (keyof Params)[]) P[k] = damp(P[k], tg[k], 4.5, dt);
    // ── Aktionen
    const A = this.act;
    const u = A ? Math.min(1, A.t / A.dur) : 0;
    let rearA = 0, strike = 0, fangA = 0, webA = 0, flinch = 0, dodge = 0, threat = 0;
    let deathCurl = -1;
    if (A) {
      switch (A.kind) {
        case 'attack':
        case 'attack2': {
          const big = A.kind === 'attack2' ? 1.3 : 1;
          rearA = bell(u, 0, 0.32, 0.55) * big;
          strike = u < 0.5 ? smooth01((u - 0.3) / 0.2) : 1 - smooth01((u - 0.5) / 0.5);
          strike *= big;
          fangA = bell(u, 0.15, 0.4, 0.52);
          break;
        }
        case 'web':
        case 'shoot':
        case 'cast':
          webA = smooth01(u / 0.4) * (1 - smooth01((u - 0.72) / 0.28));
          break;
        case 'hit':
          flinch = bell(u, 0, 0.12, 1);
          break;
        case 'dodge':
          dodge = bell(u, 0, 0.35, 1);
          break;
        case 'death':
          flinch = bell(u, 0, 0.1, 0.3);
          deathCurl = smooth01((u - 0.15) / 0.55);
          break;
        case 'roar':
          threat = smooth01(u / 0.25) * (1 - smooth01((u - 0.78) / 0.22));
          fangA = threat * 0.8;
          break;
      }
    }
    const curl = deathCurl >= 0 ? Math.max(P.curl, deathCurl) : P.curl;
    const low = deathCurl >= 0 ? Math.max(P.low, deathCurl) : P.low;
    const eyes = deathCurl >= 0 ? 1 - deathCurl * 0.85 : P.eyes;
    const rear = Math.min(1.4, P.rear + rearA + threat * 0.9 + webA * 0.5);

    // ── Gang
    const v = this.speed;
    const moving = Math.min(1, v / 0.25) * (1 - low);
    const duty = 0.58;
    let f = v / (0.55 * S * (1 + 0.5 * this.runB));
    f = Math.min(Math.max(f, 1.2), 7);
    const stride = (v * duty) / f;
    if (moving > 0.01) this.phase = (this.phase + f * dt) % 1;
    const ph = this.phase;
    // Abtasten mit einem Vorderbein im Leerlauf
    this.tapTimer -= dt;
    if (this.tapTimer <= 0) {
      this.tapTimer = 2.5 + ((this.seed * 17 + t) % 3);
      this.tap = 1;
    }
    this.tap = Math.max(0, this.tap - dt * 1.6);

    // ── Körper
    const tremble = P.tremble * (Math.sin(t * 43) * 0.5 + Math.sin(t * 31) * 0.5);
    const strug = P.struggle * Math.sin(t * 13);
    const breath = Math.sin(t * 1.8) * (1 - curl);
    const bodyDrop = low * (BODY_Y - 0.09) * S;
    const by = -bodyDrop + moving * Math.abs(Math.sin(ph * Math.PI * 4)) * 0.015 * S + rear * 0.05 * S + breath * 0.004 * S - flinch * 0.05 * S + tremble * 0.005 * S;
    const bz = strike * 0.24 * S - rearA * 0.06 * S - flinch * 0.05 * S;
    const bx = dodge * 0.3 * S * (this.seed % 1 < 0.5 ? 1 : -1) + strug * 0.03 * S;
    rig.off[BODY].set(bx, by, bz);
    rig.rot(BODY, -rear * 0.32 + strike * 0.16 + flinch * 0.12, Math.sin(t * 0.7) * 0.03 * (1 - moving) + strug * 0.06, tremble * 0.02);
    // Hinterleib: Atmen, beim Netz nach unten/vorn eingeschlagen
    rig.rot(ABD, rear * 0.28 + breath * 0.03 - webA * 1.75 + curl * 0.1, Math.sin(t * 0.9) * 0.04 * (1 - webA), 0);
    // Kieferklauen und Taster
    const fangOpen = 0.12 * this.combatW + fangA * 0.55 + Math.max(0, Math.sin(t * 2.3)) * 0.05;
    rig.rot(FANG_L, -fangA * 0.35 + strike * 0.2, 0, -fangOpen);
    rig.rot(FANG_R, -fangA * 0.35 + strike * 0.2, 0, fangOpen);
    const palp = Math.sin(t * 3.1 + this.seed * 9) * 0.15;
    rig.rot(PALP_L, -0.2 * rear + palp - threat * 0.6, 0, -0.1 * threat);
    rig.rot(PALP_R, -0.2 * rear - palp - threat * 0.6, 0, 0.1 * threat);
    rig.scale[EYES].setScalar(Math.max(0.05, eyes));

    // ── Beine
    for (let i = 0; i < 8; i++) {
      const front = i % 4 === 0;
      const second = i % 4 === 1;
      const left = i < 4;
      const rest = rig.rest[legBone(i, 3)];
      _t.copy(rest);
      // Gangphase
      const u2 = (ph + GAIT_OFF[i]) % 1;
      if (moving > 0.01) {
        if (u2 < duty) _t.z += (stride / 2 - (stride * u2) / duty) * moving;
        else {
          const tt = (u2 - duty) / (1 - duty);
          _t.z += (-stride / 2 + stride * smooth01(tt)) * moving;
          _t.y += Math.sin(Math.PI * tt) * 0.12 * S * moving;
        }
      }
      // radial: Richtung vom Körper zum Fuß
      _a.set(rest.x, 0, rest.z - BODY_C.z * S).normalize();
      // Drohen / Aufbäumen: Vorderbeine hoch
      const lift = front ? rear * 0.45 + threat * 0.35 : second ? rear * 0.12 + threat * 0.15 : 0;
      if (lift > 0) {
        _t.y += lift * 0.75 * S + (front ? Math.sin(t * 5 + i) * 0.06 * S * (this.combatW + threat) : 0);
        _t.addScaledVector(_a, -lift * 0.25 * S);
        _t.z += lift * 0.1 * S;
      }
      if (front && left && this.tap > 0 && moving < 0.1) _t.y += Math.sin(this.tap * Math.PI) * 0.12 * S * (1 - this.combatW);
      // Netz: Beine weit, Körper tief vorn
      _t.addScaledVector(_a, webA * 0.08 * S);
      // Biss: Füße bleiben, Körper schießt vor
      if (strike > 0 && front) _t.z += strike * 0.12 * S;
      // Ausweichen
      _t.x += dodge * 0.22 * S * (this.seed % 1 < 0.5 ? 1 : -1);
      _t.y += dodge * Math.max(0, Math.sin(u * Math.PI * 3)) * 0.06 * S;
      // Zappeln
      _t.y += Math.max(0, Math.sin(t * 14 + i * 1.9)) * 0.1 * S * P.struggle;
      // Breitgelegt (liegend)
      if (P.splay > 0.001) _t.addScaledVector(_a, P.splay * 0.15 * S);
      // Einrollen (Tod/Schlaf): Fuß zum Körper und unter ihn
      if (curl > 0.001) {
        const bodyP = _pole.set(0, (BODY_Y - 0.33) * S, BODY_C.z * S);
        _t.lerp(bodyP.addScaledVector(_a, 0.28 * S), curl * 0.85);
        _t.y = Math.max(_t.y, 0.02 * S);
      }
      _t.y += tremble * 0.006 * S;
      this.solveLeg(i, _t, curl);
    }

    // Tote Spinne: leicht seitlich gekippt
    if (low > 0.001 && (this.dead || deathCurl >= 0)) rig.rot(ROOT, 0, 0, 0.12 * low * (this.seed % 1 < 0.5 ? 1 : -1));
  }

  private solveLeg(i: number, foot: THREE.Vector3, curl: number): void {
    const rig = this.rig;
    const b0 = legBone(i, 0), b1 = legBone(i, 1), b2 = legBone(i, 2), b3 = legBone(i, 3);
    // Fußgelenk über dem Fuß (Tarsus zeigt nach außen/unten); beim Einrollen nach innen
    const tars = _tars.copy(rig.rest[b3]).sub(rig.rest[b2]);
    const len = tars.length();
    _a.set(tars.x, 0, tars.z).normalize();
    const dir = _dir.set(_a.x * (0.45 - curl * 0.9), -0.9 + curl * 0.6, _a.z * (0.45 - curl * 0.9)).normalize();
    const ankle = _ankle.copy(foot).addScaledVector(dir, -len);
    _pole.set(_a.x * 0.35, 1, _a.z * 0.35);
    rig.ik2(b0, b1, b2, ankle, _pole);
    _q.setFromUnitVectors(this.restDirs[b3], dir);
    rig.setWorldRot(b2, _q);
  }
}
