import * as THREE from 'three';
import { Field, type P3, type Shape, type SkinData } from '../animals/implicit';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, hash3, lerp, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { DetailTier } from './detail';
import { LoftSampler, loft, mergeFarGroups, setRGB, tuft, type Section } from './geom';
import type { CreatureRig } from './rig';
import { LimbSet, addSkin, furOnSkin, takeSculpt, type P4, type SculptPart, type SkinPoint } from './sculpt';

/**
 * Körper der Spinnen (Version 3.1 neu geformt): Kopfbruststück mit Hüftgliedern, Grube und Strahlenfurchen,
 * Hinterleib mit Zeichnung und dichtem Haar, gegliederte Beine (Schenkel, Knie, Schiene, Ferse, Fuß) mit
 * Einschnürung an den Gelenken und Borsten, Kieferklauen, Taster, acht dunkle Augen mit Glut.
 * Knochen und Bewegung bleiben in spider.ts.
 */

export const ROOT = 0, BODY = 1, ABD = 2, FANG_L = 3, FANG_R = 4, PALP_L = 5, PALP_R = 6, EYES = 7;
export const LEG0 = 8;
/** Beine: L1..L4, R1..R4 → je 4 Knochen [Hüfte/Oberschenkel, Knie, Fußgelenk, Fußspitze] */
export const legBone = (i: number, k: number): number => LEG0 + i * 4 + k;

export interface SpiderSpec {
  key: string;
  S: number;
  colors: { body: RGB; body2: RGB; abd: RGB; belly: RGB; mark: RGB; mark2: RGB; leg: RGB; band: RGB; fang: RGB; eye: RGB };
  /** Zeichnung des Hinterleibs */
  pattern: 'hourglass' | 'folium';
  hairy: number;
}

export const SPIDER_SPECS: Record<'spider' | 'spider_small', SpiderSpec> = {
  spider: {
    key: 'spider', S: 1,
    colors: { body: rgb('#3a2c26'), body2: rgb('#6b4a38'), abd: rgb('#2b2220'), belly: rgb('#4a3730'), mark: rgb('#b3200f'), mark2: rgb('#e0792c'), leg: rgb('#3b2c26'), band: rgb('#74371f'), fang: rgb('#120c0a'), eye: [1.35, 0.1, 0.03] },
    pattern: 'hourglass', hairy: 0.75,
  },
  spider_small: {
    key: 'spider_small', S: 0.5,
    colors: { body: rgb('#5a4531'), body2: rgb('#b89a70'), abd: rgb('#6a5038'), belly: rgb('#8f7858'), mark: rgb('#cdb182'), mark2: rgb('#3a291c'), leg: rgb('#6a5138'), band: rgb('#b39468'), fang: rgb('#171009'), eye: [1.2, 0.62, 0.2] },
    pattern: 'folium', hairy: 1,
  },
};

// ───────────────────────────── Formen (S = 1) ─────────────────────────────

const LEG_ANG = [0.42, 1.1, 1.95, 2.62];
const GROOVE = { y: 0.52, z: 0.075 };

function cephShape(S: number, minR: number, fine: boolean): Shape {
  const L = new LimbSet(S, undefined, minR / S);
  // Brustteil flach und breit, Kopfteil schmaler und höher
  L.chain([[0, 0.43, 0.0, 0.082], [0, 0.436, 0.1, 0.098]], BODY, 'ceph', { sx: 1.62, k: 0.05 });
  L.chain([[0, 0.452, 0.18, 0.083], [0, 0.45, 0.272, 0.068]], BODY, 'ceph', { sx: 1.28, k: 0.045 });
  L.chain([[0, 0.505, 0.262, 0.036]], BODY, 'ceph', { sx: 1.5, k: 0.03 });
  L.chain([[0, 0.375, 0.09, 0.055]], BODY, 'ceph', { sx: 1.5, k: 0.05 });
  // Hüftglieder zwischen Panzer und Bein
  for (const a of LEG_ANG) {
    const d = [Math.sin(a), Math.cos(a)];
    const at = (r: number, y: number, w: number): P4 => [d[0] * r, y, 0.12 + d[1] * r, w];
    L.pair([at(0.075, 0.395, 0.04), at(0.165, 0.412, 0.034)], BODY, BODY, 'coxa', { k: 0.014 });
  }
  return L.shape({
    ao: 0.05 * S,
    relief: fine
      ? (x, y, z) => {
          // Strahlenfurchen von der Rückengrube aus
          const X = x / S, Y = y / S, Z = z / S - GROOVE.z;
          if (Y < 0.45) return 0;
          const r = Math.hypot(X, Z), a = Math.atan2(X, Z);
          const ray = Math.pow(Math.abs(Math.cos(a * 4 + 0.4)), 26) * smoothstep(0.02, 0.05, r) * smoothstep(0.17, 0.1, r);
          return -(0.0055 * ray + 0.011 * Math.exp(-Math.pow(Math.hypot(X * 1.9, Z) / 0.02, 2))) * S * smoothstep(0.45, 0.48, Y);
        }
      : undefined,
  });
}

function abdShape(S: number, minR: number): Shape {
  const L = new LimbSet(S, undefined, minR / S);
  L.chain([[0, 0.445, -0.06, 0.032], [0, 0.468, -0.13, 0.036]], [BODY], 'waist', { k: 0.03 });
  L.chain([[0, 0.5, -0.27, 0.168], [0, 0.522, -0.42, 0.212], [0, 0.492, -0.6, 0.152], [0, 0.45, -0.715, 0.068]], ABD, 'abd', { sx: 1.14, k: 0.09 });
  L.pair([[0.02, 0.428, -0.76, 0.017], [0.026, 0.416, -0.805, 0.009]], ABD, ABD, 'wart', { k: 0.01 });
  L.chain([[0, 0.44, -0.765, 0.018], [0, 0.434, -0.8, 0.01]], ABD, 'wart', { k: 0.01 });
  return L.shape({
    ao: 0.06 * S,
    relief: (x, y, z) => {
      // Muskelgruben paarweise auf dem Rücken, leichte Falten an der Seite
      const X = Math.abs(x) / S, Y = y / S, Z = z / S;
      let d = 0;
      if (Y > 0.6) for (const [px, pz] of [[0.07, -0.3], [0.085, -0.42], [0.07, -0.53]]) d += Math.exp(-(Math.pow((X - px) / 0.016, 2) + Math.pow((Z - pz) / 0.02, 2)));
      return (-0.009 * d + 0.0022 * Math.sin(Z * 95 + X * 20) * smoothstep(0.52, 0.44, Y)) * S;
    },
  });
}

/** linkes Grundglied der Kieferklaue */
function chelShape(S: number, minR: number): Shape {
  const L = new LimbSet(S, undefined, minR / S);
  L.chain([[0.042, 0.418, 0.292, 0.031], [0.049, 0.385, 0.335, 0.04], [0.05, 0.325, 0.36, 0.034], [0.045, 0.282, 0.358, 0.022]], FANG_L, 'chel', { k: 0.02 });
  return L.shape({ ao: 0.03 * S });
}

const CELLS: Record<string, [number, number, number]> = { ceph: [0.062, 0.03, 0.0145], abd: [0.075, 0.036, 0.0175], chel: [0.05, 0.022, 0.0105] };

export function spiderParts(sp: SpiderSpec, tier: DetailTier): SculptPart[] {
  const S = sp.S;
  const mk = (name: string, shape: (r: number) => Shape): SculptPart => {
    const cell = CELLS[name][tier] * S;
    return { name, shape: shape(cell * 0.62), cell, soft: 0.02 * S };
  };
  return [mk('ceph', (r) => cephShape(S, r, tier === 2)), mk('abd', (r) => abdShape(S, r)), ...(tier ? [mk('chel', (r) => chelShape(S, r))] : [])];
}

// ───────────────────────────── Farbe ─────────────────────────────

/** weiche Kante: 1 innerhalb, 0 außerhalb */
const soft = (d: number, w: number): number => smoothstep(w, -w, d);

/** Zeichnung des Hinterleibs: q = Winkel ab Rückenmitte, z = Lage längs (S = 1) */
function abdPattern(sp: SpiderSpec, q: number, z: number, ny: number, out: RGB): void {
  const C = sp.colors;
  const a = Math.abs(q);
  const n = Math.sin(q * 9 + z * 31) * Math.sin(z * 57 - q * 5 + 1);
  let c = mix(C.abd, C.belly, 0.75 * smoothstep(1.1, 2.5, a) + 0.12 * n);
  if (sp.pattern === 'hourglass') {
    // Sanduhr: zwei Dreiecke, Spitze an Spitze; davor eine Raute, dahinter zwei Winkel
    const neck = -0.415;
    const u = z - neck;
    const w = 0.07 + (u > 0 ? Math.min(1, u / 0.17) * 0.58 : Math.min(1, -u / 0.15) * 0.5);
    const glass = soft(a - w, 0.03) * soft(u - 0.19 + 0.06 * (a / 0.6), 0.012) * soft(-u - 0.165 + 0.06 * (a / 0.5), 0.012);
    const rim = soft(a - w - 0.1, 0.05) * soft(u - 0.21, 0.02) * soft(-u - 0.185, 0.02);
    c = mix(c, scaleRGB(C.abd, 0.35), 0.8 * rim);
    c = mix(c, mix(C.mark, C.mark2, 0.75 * Math.exp(-Math.pow(a / (w * 0.42), 2))), glass);
    for (const [z0, k] of [[-0.62, 1], [-0.668, 0.85], [-0.71, 0.7]]) {
      const v = z - z0 + 0.055 * a;
      c = mix(c, scaleRGB(C.mark, 0.9), k * soft(Math.abs(v) - 0.009, 0.006) * soft(a - 0.5, 0.06));
    }
    // schräge Flankenstreifen
    const s = Math.sin(z * 52 + a * 5.5);
    c = mix(c, mix(C.band, C.mark, 0.35), 0.6 * smoothstep(0.62, 0.9, s) * smoothstep(0.72, 0.95, a) * smoothstep(1.9, 1.5, a) * smoothstep(-0.7, -0.6, z) * smoothstep(-0.2, -0.27, z));
  } else {
    // Blattzeichnung der Wolfsspinnen: helles Mittelband, gezackter dunkler Rand, helle Punktpaare
    const w = 0.42 - 0.35 * smoothstep(-0.4, -0.75, z) + 0.09 * Math.asin(Math.sin(z * 58)) / 1.57;
    c = mix(c, C.mark2, 0.85 * soft(a - w - 0.2, 0.07));
    c = mix(c, C.mark, 0.85 * soft(a - w, 0.045));
    // Herzstrich vorn, dann Winkel
    c = mix(c, C.mark2, 0.8 * soft(a - 0.1 * smoothstep(-0.46, -0.36, z), 0.04) * smoothstep(-0.48, -0.42, z));
    c = mix(c, C.mark2, 0.65 * smoothstep(0.55, 0.85, Math.sin((z + 0.05 * a) * 118)) * soft(a - w * 0.85, 0.05) * smoothstep(-0.44, -0.48, z));
    c = mix(c, C.mark, 0.6 * smoothstep(0.5, 0.8, Math.sin(z * 58 + 1.2)) * Math.exp(-Math.pow((a - w - 0.24) / 0.07, 2)));
  }
  setRGB(out, scaleRGB(c, 0.86 + 0.16 * smoothstep(-0.6, 0.6, ny)));
}

function cephColor(sp: SpiderSpec, p: SkinPoint, out: RGB): void {
  const C = sp.colors, S = sp.S;
  const x = p.x / S, y = p.y / S, z = p.z / S;
  const coxa = p.mats.get('coxa') ?? 0;
  const dz = z - GROOVE.z, r = Math.hypot(x, dz), a = Math.atan2(x, dz);
  const top = smoothstep(0.2, 0.7, p.ny);
  let c = mix(C.body, scaleRGB(C.body, 0.7), smoothstep(0.42, 0.37, y));
  if (sp.pattern === 'folium') {
    // helles Mittelband und helle Ränder
    c = mix(c, C.body2, top * 0.85 * soft(Math.abs(x) - 0.03 - 0.022 * smoothstep(0.1, 0.28, z), 0.012));
    c = mix(c, C.body2, 0.6 * smoothstep(0.12, 0.15, Math.abs(x)) * smoothstep(0.41, 0.44, y));
  } else c = mix(c, C.body2, 0.5 * top * (0.5 + 0.5 * Math.cos(a * 8 + 0.8)) * smoothstep(0.03, 0.1, r) + 0.35 * smoothstep(0.125, 0.155, Math.abs(x)));
  c = mix(c, scaleRGB(C.body, 0.4), top * Math.exp(-Math.pow(r / 0.024, 2)));
  if (coxa > 0.5) c = mix(C.leg, C.band, 0.25);
  setRGB(out, scaleRGB(c, 0.45 + 0.55 * p.ao));
}

// ───────────────────────────── Beine ─────────────────────────────

/** Gliedmaße: je Knochenabschnitt Stützstellen [t, Radius, heller Ring 0 … 1] (S = 1) */
const LEG_PROFILE: [number, number, number][][] = [
  // Schenkel: kräftig, am Knie eingeschnürt
  [[0, 0.022, 0], [0.05, 0.03, 0.2], [0.14, 0.0385, 0], [0.32, 0.0455, 0], [0.55, 0.041, 0], [0.76, 0.0325, 0.15], [0.88, 0.0285, 0.8], [0.945, 0.0265, 0.9], [1, 0.0195, 0.2]],
  // Knie, Schiene
  [[0.03, 0.027, 0.1], [0.075, 0.0335, 0], [0.13, 0.0325, 0.1], [0.172, 0.0235, 0.7], [0.192, 0.0192, 0.9], [0.23, 0.0265, 0.3], [0.33, 0.0312, 0], [0.5, 0.0285, 0.15], [0.58, 0.0272, 0.75], [0.66, 0.0262, 0.6], [0.76, 0.0245, 0], [0.92, 0.0205, 0.6], [0.965, 0.0182, 0.9], [1, 0.0142, 0.6]],
  // Ferse, Fuß
  [[0.06, 0.0172, 0.5], [0.18, 0.0186, 0], [0.4, 0.0162, 0.1], [0.56, 0.0135, 0.6], [0.6, 0.0104, 0.9], [0.66, 0.0132, 0.2], [0.88, 0.0112, 0], [1, 0.0085, 0.1]],
];

function buildLeg(mb: MeshBuilder, sp: SpiderSpec, rig: CreatureRig, i: number, tier: DetailTier): void {
  const S = sp.S, C = sp.colors;
  const fine = tier === 2, far = tier === 0;
  const p = [0, 1, 2, 3].map((k) => rig.rest[legBone(i, k)]);
  const secs: Section[] = [], ring: number[] = [];
  const puff = 1 + 0.12 * (sp.hairy - 0.75);
  for (let k = 0; k < 3; k++) {
    const list = far ? LEG_PROFILE[k].filter((_, q) => q === 1 || (k === 2 && q === LEG_PROFILE[k].length - 1) || q === 3 || (k === 1 && q === 6)) : LEG_PROFILE[k];
    for (const [t, r, b] of list) {
      const c = p[k].clone().lerp(p[k + 1], t);
      let sk: SkinW = skin1(legBone(i, k));
      if (t > 0.9 && k < 2) sk = skin2(legBone(i, k), legBone(i, k + 1), smoothstep(0.9, 1.0, t) * 0.5);
      if (t < 0.12 && k > 0) sk = skin2(legBone(i, k - 1), legBone(i, k), 0.5 + smoothstep(0, 0.12, t) * 0.5);
      const R = r * S * puff * (far ? 1.05 : 1);
      secs.push({ c, ru: R, up: R * 1.06, down: R * 1.06, skin: sk });
      ring.push(b);
    }
  }
  const last = secs[secs.length - 1];
  secs.push({ c: p[3].clone().addScaledVector(p[3].clone().sub(p[2]).normalize(), 0.01 * S), ru: 0.002 * S, up: 0.002 * S, down: 0.002 * S, skin: last.skin });
  ring.push(0);
  mb.surface = SURF.fur;
  loft(mb, secs, far ? 5 : fine ? 11 : 7, {
    color: (row, a, out) => {
      const under = smoothstep(0.3, -0.8, Math.sin(a));
      setRGB(out, scaleRGB(mix(C.leg, C.band, 0.8 * ring[row]), (1 - 0.3 * under) * (0.94 + 0.12 * hash3(row, i, 4))));
    },
  });
  if (far) return;
  const smp = new LoftSampler(secs, v3(0, 1, 0));
  const P = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), D = new THREE.Vector3();
  const n = secs.length;
  const strand = (t: number, a: number, len: number, w: number, out: number, col: RGB): void => {
    smp.sample(t, a, P, N, T, 0.98);
    D.copy(T).multiplyScalar(1 - out).addScaledVector(N, out).normalize();
    tuft(mb, P, D, N, len * S, w * S, { base: scaleRGB(col, 0.75), tip: scaleRGB(col, 1.35), skin: smp.skin(t), lift: 0.15, flat: !fine });
  };
  // dichter Pelz, kürzer zum Fuß hin
  const nf = Math.round((fine ? 84 : 16) * sp.hairy);
  for (let q = 0; q < nf; q++) {
    const t = 0.6 + (n - 2.2) * ((q + hash3(q, i, 2)) / nf);
    const row = Math.min(n - 1, Math.round(t));
    const a = hash3(q * 1.7, i * 3.1, 0.5) * Math.PI * 2;
    strand(t, a, (0.05 + 0.03 * hash3(q, i, 1.3)) * lerp(1.05, 0.55, t / n), fine ? 0.0055 : 0.016, 0.44, mix(C.leg, C.band, 0.85 * ring[row]));
  }
  if (!fine) return;
  // lange Stachelborsten an Schiene und Ferse
  mb.surface = SURF.horn;
  for (let q = 0; q < 15; q++) {
    const t = 8 + (n - 11) * ((q + 0.5) / 15);
    strand(t, (q % 3) * 2.09 + 0.5 + 0.4 * hash3(q, i, 8), 0.075 * lerp(1.1, 0.7, q / 15), 0.0048, 0.72, scaleRGB(C.leg, 0.55));
  }
  // Fußklauen
  const dir = p[3].clone().sub(p[2]).normalize();
  const tip = p[3].clone().addScaledVector(dir, 0.004 * S);
  const lat = v3(-dir.z, 0, dir.x).normalize();
  for (const s2 of [-1, 1]) {
    const b = tip.clone().addScaledVector(lat, s2 * 0.0055 * S);
    mb.sweep([b, b.clone().addScaledVector(dir, 0.012 * S).addScaledVector(lat, s2 * 0.004 * S), b.clone().addScaledVector(dir, 0.02 * S).add(v3(0, -0.01 * S, 0))], [[0.0036 * S, 0.0036 * S], [0.0026 * S, 0.0026 * S], [0.0004 * S, 0.0004 * S]], 5, { group: G_METAL, color: C.fang, skin: last.skin });
  }
}

// ───────────────────────────── Aufbau ─────────────────────────────

/** Augen: Blickrichtung aus der Kopfmitte (S = 1) und Radius; große vorn, Seitenpaar, kleine unten, hinteres Paar */
const EYE_SET: { d: P3; r: number }[] = [
  { d: [0.3, 0.34, 0.9], r: 0.0215 },
  { d: [0.62, 0.72, 0.62], r: 0.0165 },
  { d: [0.17, 0.02, 1], r: 0.0105 },
  { d: [0.62, 0.1, 0.92], r: 0.0095 },
];

export function buildSpider(sp: SpiderSpec, rig: CreatureRig, tier: DetailTier, key: string): THREE.BufferGeometry {
  const mb = new MeshBuilder();
  mb.detail = tier;
  const S = sp.S, C = sp.colors;
  const fine = tier === 2, far = tier === 0;
  const { skins } = takeSculpt(key, () => spiderParts(sp, tier));

  // ── Kopfbruststück: mattglänzender Panzer
  addSkin(mb, skins.get('ceph')!, { group: G_SCALES, surface: () => SURF.scales, uv: (p) => [p.x / (0.34 * S), p.z / (0.34 * S)], color: (p, o) => cephColor(sp, p, o) });
  // ── Hinterleib: samtiges Fell mit Zeichnung
  const abd = skins.get('abd')!;
  const abdColor = (p: SkinPoint, o: RGB): void => {
    if ((p.mats.get('abd') ?? 0) < 0.5) return setRGB(o, scaleRGB(C.body, 0.7 * p.ao));
    abdPattern(sp, Math.atan2(p.x / S, p.y / S - 0.5), p.z / S, p.ny, o);
    setRGB(o, scaleRGB(o, 0.6 + 0.4 * p.ao));
  };
  addSkin(mb, abd, { group: G_MATTE, surface: () => SURF.fur, uv: () => [0, 0], color: abdColor });
  if (!far) {
    const hair = { slim: 0.15, flow: (p: SkinPoint, o: THREE.Vector3): void => void o.set(p.nx * 0.35, 0.1 - 0.25 * Math.abs(p.nx), -1), lift: 0.3, style: { flat: !fine } };
    furOnSkin(mb, abd, {
      ...hair, count: Math.round((fine ? 520 : 90) * sp.hairy), seed: 3, shade: [0.85, 1.4],
      len: (p) => ((p.mats.get('abd') ?? 0) > 0.6 && p.z < -0.17 * S ? (fine ? 0.05 : 0.085) * S : 0), color: abdColor,
    });
    if (fine)
      furOnSkin(mb, skins.get('ceph')!, {
        ...hair, count: Math.round(210 * sp.hairy), seed: 5, shade: [0.9, 1.45], len: (p) => (p.ny > -0.1 && p.z < 0.24 * S ? 0.034 * S : 0), color: (p, o) => cephColor(sp, p, o),
      });
  }

  // ── Kieferklauen mit Giftklaue
  const field = new Field(cephShape(S, 0, false));
  if (!far) {
    const ch = skins.get('chel')!;
    for (const side of [1, -1]) {
      const b = side > 0 ? FANG_L : FANG_R;
      const chelColor = (p: SkinPoint, o: RGB): void => setRGB(o, scaleRGB(mix(C.body, sp.pattern === 'hourglass' ? C.band : C.body2, 0.7 * smoothstep(0.3, 0.38, p.y / S)), 0.5 + 0.5 * p.ao));
      addSkin(mb, ch, { group: G_SCALES, surface: () => SURF.scales, uv: (p) => [p.x / (0.12 * S), p.y / (0.12 * S)], color: chelColor, place: { o: v3(0, 0, 0), mirror: side < 0, bone: () => b } });
      mb.surface = SURF.horn;
      const q = (x: number, y: number, z: number): THREE.Vector3 => v3(side * x * S, y * S, z * S);
      mb.sweep([q(0.046, 0.285, 0.362), q(0.047, 0.258, 0.374), q(0.036, 0.226, 0.372), q(0.016, 0.205, 0.352)], [[0.0155 * S, 0.0145 * S], [0.013 * S, 0.012 * S], [0.0075 * S, 0.007 * S], [0.0006 * S, 0.0006 * S]], fine ? 9 : 5, {
        group: G_METAL, cols: [C.fang, C.fang, scaleRGB(C.fang, 1.6), rgb('#5a1a10')], skin: skin1(b), capStart: true,
      });
      if (!fine) continue;
      mb.surface = SURF.fur;
      for (let k = 0; k < 26; k++) {
        const t = (k + 0.5) / 26, a = hash3(k, side, 3) * 2.4 - 1.2;
        const p = q(lerp(0.044, 0.05, t) + Math.sin(a) * 0.036, lerp(0.4, 0.3, t), lerp(0.315, 0.36, t) + Math.cos(a) * 0.034);
        tuft(mb, p, v3(side * Math.sin(a) * 0.4, -0.8, 0.5).normalize(), v3(side * Math.sin(a), 0.1, Math.cos(a)).normalize(), 0.034 * S, 0.0055 * S, { base: C.body, tip: scaleRGB(C.band, 1.3), skin: skin1(b), lift: 0.5 });
      }
    }
  }

  // ── Augen: glänzend dunkle Kugeln mit Glut in der Tiefe, auf den Kopf gesetzt
  const o0: P3 = [0, 0.455 * S, 0.245 * S];
  for (const e of far ? EYE_SET.slice(0, 1) : EYE_SET)
    for (const side of [1, -1]) {
      const l = Math.hypot(...e.d);
      const d: P3 = [(side * e.d[0]) / l, e.d[1] / l, e.d[2] / l];
      const h = field.hit([o0[0] + d[0] * 0.3 * S, o0[1] + d[1] * 0.3 * S, o0[2] + d[2] * 0.3 * S], [-d[0], -d[1], -d[2]], 0.3 * S);
      const n = v3(...d), r = e.r * S * (far ? 1.3 : 1);
      const c = v3(...h).addScaledVector(n, r * 0.35);
      if (!far) {
        mb.surface = SURF.scales;
        mb.ellipsoid(c.clone().addScaledVector(n, -r * 0.35), r * 1.28, r * 1.28, r * 1.05, fine ? 5 : 3, fine ? 12 : 7, { group: G_SCALES, color: scaleRGB(C.body, 0.35), skin: skin1(BODY) });
      }
      mb.surface = SURF.eye;
      const f = n.clone().lerp(v3(0, -0.35, 1), 0.35).normalize();
      mb.ellipsoid(c, r, r, r, far ? 3 : fine ? 9 : 5, far ? 5 : fine ? 16 : 8, {
        group: G_GLOW, skin: skin1(EYES),
        color: far ? scaleRGB(C.eye, 0.8) : (_i, _j, x, y, z, o) => {
          const k = ((x - c.x) * f.x + (y - c.y) * f.y + (z - c.z) * f.z) / r;
          setRGB(o, mix([0.012, 0.008, 0.008], C.eye, 0.95 * Math.pow(smoothstep(0.3, 1, k), 2.8)));
        },
      });
      if (!far) mb.ellipsoid(c.clone().addScaledVector(n, r * 0.62).add(v3(side * r * 0.12, r * 0.5, 0)), r * 0.2, r * 0.2, r * 0.2, 3, 6, { group: G_GLOW, color: [1.5, 1.45, 1.4], skin: skin1(EYES) });
    }

  // ── Taster
  if (!far)
    for (const side of [1, -1]) {
      const b = side > 0 ? PALP_L : PALP_R;
      const r0 = rig.rest[b];
      const at = (x: number, y: number, z: number): THREE.Vector3 => r0.clone().add(v3(side * x * S, y * S, z * S));
      const pts = [at(-0.01, 0.01, -0.02), at(0.022, 0.03, 0.045), at(0.032, 0.026, 0.075), at(0.036, 0, 0.1), at(0.037, -0.055, 0.125), at(0.034, -0.07, 0.13), at(0.03, -0.11, 0.137), at(0.028, -0.142, 0.138), at(0.027, -0.152, 0.137)];
      const rr = [0.014, 0.0175, 0.0145, 0.0165, 0.0145, 0.0115, 0.0165, 0.0135, 0.003];
      mb.surface = SURF.fur;
      const secs: Section[] = pts.map((c, i) => ({ c, ru: rr[i] * S, up: rr[i] * S, down: rr[i] * S, skin: skin1(b) }));
      loft(mb, secs, fine ? 10 : 6, { color: (i, _a, out) => setRGB(out, i === 2 || i === 5 ? C.band : C.leg) });
      if (!fine) continue;
      const smp = new LoftSampler(secs, v3(0, 1, 0));
      const P = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3();
      for (let q = 0; q < 44; q++) {
        const t = 0.6 + 7 * ((q + 0.5) / 44);
        smp.sample(t, hash3(q, side, 6) * Math.PI * 2, P, N, T, 0.98);
        const D = T.clone().multiplyScalar(0.7).addScaledVector(N, 0.5).normalize();
        tuft(mb, P, D, N, (0.026 + 0.014 * hash3(q, 2, 2)) * S, 0.005 * S, { base: scaleRGB(C.leg, 0.8), tip: scaleRGB(C.band, 1.2), skin: skin1(b), lift: 0.2 });
      }
    }

  for (let i = 0; i < 8; i++) buildLeg(mb, sp, rig, i, tier);

  if (far) mergeFarGroups(mb);
  const geo = mb.build();
  const ext = 1.3 * S;
  geo.boundingSphere = new THREE.Sphere(v3(0, 0.3 * S, 0), ext + 0.4);
  geo.boundingBox = new THREE.Box3(v3(-ext, -0.3, -ext), v3(ext, 1.2 * S + 0.4, ext));
  return geo;
}
