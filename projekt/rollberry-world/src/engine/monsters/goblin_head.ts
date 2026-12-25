import * as THREE from 'three';
import { Field, type P3, type Shape, type SkinData } from '../animals/implicit';
import { G_GLOW, G_MATTE, G_METAL, SURF, clamp, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type MeshBuilder, type RGB, type SkinW } from '../character/meshBuilder';
import type { BodySpec } from '../character/proportions';
import { B } from '../character/rig';
import type { DetailTier } from './detail';
import { setRGB, tuft } from './geom';
import { onDir, stripe, world, type HeadSurface } from './head_tools';
import { LimbSet, sculptStep, skinOf, takeSculpt, type SculptPart } from './sculpt';

/**
 * Goblinkopf (Version 3.1): Schädel, Brauenwulst, Hakennase, Wangen, Lippen und Kiefer aus einem Guss
 * (weich verschmolzene Glieder, siehe sculpt.ts), mit offenem Maul, schiefen Zähnen, Augen mit Lidern und
 * gewölbten Ohrmuscheln. Bis 3.0.0 war der Kopf eine verformte Kugel mit aufgesetzter Rohrnase.
 *
 * Maße in Metern für einen Menschenkopf (0,235 m hoch), Ursprung Kopfmitte, +Z vorn; `k` skaliert auf die Figur.
 */

export type GoblinKind = 'goblin' | 'goblin_archer' | 'goblin_boss';

const PI = Math.PI;
const SH = skin1(B.HEAD);
const SJ = skin1(B.JAW);

/** Auge: Mitte, Radius und Blickrichtung (rechte Kopfhälfte aus Sicht der Figur: +X = links) */
const EYE = { x: 0.0365, y: 0.004, z: 0.0655, r: 0.0178 };
const LOOK = v3(0.2, -0.04, 1).normalize();

export interface GoblinHead extends HeadSurface {
  boss: boolean;
  /** Drehachse der Lider */
  eye: THREE.Vector3;
}

function headShape(boss: boolean): Shape {
  const L = new LimbSet(1);
  const b = boss ? 1 : 0;
  // ── Schädel: niedrig, breit, langer Hinterkopf, fliehende Stirn
  L.chain([[0, 0.026, -0.022, 0.071]], B.HEAD, 'skin', { sx: 1.08, k: 0.03 });
  L.chain([[0, 0.02, -0.058, 0.057]], B.HEAD, 'skin', { sx: 1.1, k: 0.035 });
  L.chain([[0, 0.034, 0.02, 0.05]], B.HEAD, 'skin', { sx: 1.16, k: 0.03 });
  // ── Gesicht
  L.chain([[0, -0.022, 0.026, 0.055]], B.HEAD, 'skin', { sx: 1.08, k: 0.025 });
  // Brauenwulst: innen tief, außen hoch – finsterer Blick
  L.pair([[0.007, 0.0205, 0.082, 0.0108], [0.03, 0.0285, 0.0815, 0.0118 + 0.002 * b], [0.054, 0.034, 0.061, 0.0115 + 0.001 * b], [0.07, 0.026, 0.032, 0.0095]], B.HEAD, B.HEAD, 'brow', { k: 0.013 });
  // Jochbein
  L.pair([[0.044, -0.026, 0.0585, 0.0165], [0.0655, -0.013, 0.03, 0.0165], [0.074, -0.004, -0.004, 0.0135]], B.HEAD, B.HEAD, 'cheek', { k: 0.02 });
  // Oberkiefer
  L.pair([[0.012, -0.05, 0.068, 0.0225], [0.036, -0.045, 0.047, 0.022]], B.HEAD, B.HEAD, 'skin', { k: 0.022 });
  // Tränensack
  L.pair([[0.0215, -0.0145, 0.0775, 0.0052], [0.038, -0.0185, 0.0785, 0.006], [0.054, -0.011, 0.066, 0.0052]], B.HEAD, B.HEAD, 'bag', { k: 0.0075 });
  // ── Hakennase mit Höcker, Kugelspitze und geblähten Flügeln
  const n = 1 + 0.12 * b;
  L.chain([[0, 0.016, 0.078, 0.0098 * n], [0, 0.004, 0.098, 0.0125 * n], [0, -0.012, 0.1165, 0.0135 * n], [0, -0.03, 0.1275, 0.0128 * n], [0, -0.0455, 0.1255, 0.0108 * n]], B.HEAD, 'nose', { sx: 0.92, k: 0.011 });
  L.chain([[0, -0.03, 0.094, 0.016]], B.HEAD, 'nose', { k: 0.016 });
  L.pair([[0.0145 * n, -0.0345, 0.1055, 0.0088 * n]], B.HEAD, B.HEAD, 'nose', { k: 0.0075 });
  // Nasenfalte zum Mundwinkel
  L.pair([[0.0215, -0.029, 0.0885, 0.007], [0.0365, -0.0435, 0.0765, 0.0082], [0.0505, -0.0605, 0.0525, 0.0078]], B.HEAD, B.HEAD, 'cheek', { k: 0.009 });
  // ── Lippen: breites, schiefes Maul mit Unterbiss
  L.pair([[0, -0.0575, 0.0925, 0.0062], [0.0225, -0.0565, 0.085, 0.0066], [0.044, -0.051, 0.0645, 0.0058]], B.HEAD, B.HEAD, 'lip', { k: 0.0075 });
  L.pair([[0, -0.0835, 0.0945, 0.0078], [0.0235, -0.0805, 0.086, 0.0076], [0.0435, -0.0685, 0.0625, 0.0062]], B.JAW, B.JAW, 'lip', { k: 0.0085 });
  // ── Unterkiefer: kantiger Winkel, vorgeschobenes spitzes Kinn
  L.pair([[0.0585, -0.045, -0.002, 0.0165 + 0.002 * b], [0.047 + 0.003 * b, -0.079, 0.031, 0.0175 + 0.002 * b], [0.02 + 0.004 * b, -0.1035, 0.07, 0.0165]], B.JAW, B.JAW, 'jaw', { k: 0.02 });
  L.chain([[0, -0.108, 0.0835, 0.0145 + 0.0015 * b], [0, -0.1155, 0.0925, 0.0092]], B.JAW, 'jaw', { sx: 1.2, k: 0.016 });
  L.chain([[0, -0.079, 0.036, 0.034]], B.JAW, 'jaw', { k: 0.02 });
  // Halsansatz
  L.chain([[0, -0.052, -0.022, 0.04], [0, -0.098, -0.026, 0.031]], [B.HEAD], 'neck', { k: 0.03 });
  // ── Aushöhlungen: Augenhöhlen, Maulspalte, Nasenlöcher, Schläfen, Mulde unter dem Jochbein
  L.cut([[EYE.x, EYE.y + 0.001, EYE.z + 0.012, 0.0185]], { k: 0.007, both: true });
  L.cut([[0.0475, -0.06, 0.0615, 0.0042], [0.024, -0.0685, 0.0835, 0.0062], [0, -0.0705, 0.092, 0.0068]], { k: 0.0035, both: true });
  L.cut([[0.03, -0.0645, 0.055, 0.0075], [0, -0.07, 0.062, 0.0115]], { k: 0.004, both: true });
  L.cut([[0.0095 * n, -0.0475, 0.1115, 0.0042], [0.0115 * n, -0.0365, 0.104, 0.0036]], { k: 0.0025, both: true });
  L.cut([[0.0665, -0.046, 0.052, 0.0125]], { k: 0.02, both: true });
  L.cut([[0.0855, 0.024, 0.036, 0.0155]], { k: 0.02, both: true });
  return L.shape({
    relief: (x, y, z, mat) => {
      let r = 0;
      const ax = Math.abs(x);
      // Stirnfalten über den Brauen, Runzeln auf dem Nasenrücken
      if (z > 0.03 && y > 0.036 && y < 0.082) r += 0.0012 * Math.sin((y - 0.1 * ax + 0.0035 * Math.sin(x * 60)) * 330) * smoothstep(0.036, 0.046, y) * smoothstep(0.082, 0.066, y) * smoothstep(0.075, 0.045, ax);
      if (mat === 'nose' && y > -0.004) r += 0.0007 * Math.sin(y * 420 + ax * 120) * smoothstep(0.03, 0.015, y);
      // unruhige, ledrige Haut
      r += 0.0007 * Math.sin(x * 97 + 1.3) * Math.sin(y * 113 + 0.6) * Math.sin(z * 89 + 2.1);
      return r;
    },
  });
}

/** Warzen (rechnen nicht in die Form: kleine Kuppen auf der Haut) */
const WARTS: { d: P3; r: number; boss?: boolean }[] = [
  { d: [0.55, -0.1, 0.8], r: 0.0042 },
  { d: [-0.7, -0.28, 0.62], r: 0.0052 },
  { d: [-0.62, -0.4, 0.66], r: 0.0032 },
  { d: [0.3, 0.75, 0.6], r: 0.0045 },
  { d: [-0.42, 0.62, 0.66], r: 0.0034 },
  { d: [0.38, -0.98, 0.72], r: 0.0044 },
  { d: [-0.85, 0.35, 0.1], r: 0.005 },
];

const shapes = new Map<boolean, Shape>();
const shapeOf = (boss: boolean): Shape => {
  let s = shapes.get(boss);
  if (!s) shapes.set(boss, (s = headShape(boss)));
  return s;
};

/** Kantenlänge des Kopfes je Stufe (Kopfmaß, m) */
const CELL = [0.024, 0.0125, 0.0064] as const;
/** geformte Hüllen in Kopfmaßen: je Stufe einmal, geteilt über alle Hautfarben */
const skins = new Map<string, SkinData>();
const partsOf = (boss: boolean, tier: DetailTier) => (): SculptPart[] => [{ name: 'head', shape: shapeOf(boss), cell: CELL[tier], soft: 0.007 }];
function headSkin(boss: boolean, tier: DetailTier): SkinData {
  const key = `goblin-head:${boss}:${tier}`;
  let d = skins.get(key);
  if (!d) skins.set(key, (d = takeSculpt(key, partsOf(boss, tier)).skins.get('head')!));
  return d;
}

/** Kopf dieser Stufe weiterformen (höchstens `ms`); true, sobald er bereitliegt */
export function prepGoblinHead(kind: GoblinKind, tier: DetailTier, ms: number): boolean {
  const boss = kind === 'goblin_boss';
  const key = `goblin-head:${boss}:${tier}`;
  return skins.has(key) || sculptStep(key, partsOf(boss, tier), ms);
}

export function goblinHead(bs: BodySpec, kind: GoblinKind): GoblinHead {
  const boss = kind === 'goblin_boss';
  const k = bs.headH / 0.235;
  const c = bs.head.c.clone();
  return { c, k, field: new Field(shapeOf(boss)), boss, eye: v3(0, c.y + EYE.y * k, c.z + EYE.z * k) };
}

const G = (dx: number, dy: number, dz: number, r: number): number => Math.exp(-(dx * dx + dy * dy + dz * dz) / (r * r));

interface Tones {
  skin: RGB;
  light: RGB;
  dark: RGB;
  deep: RGB;
  warm: RGB;
  lip: RGB;
}
function tones(skin: RGB): Tones {
  return {
    skin,
    light: mix(skin, rgb('#c9c27a'), 0.32),
    dark: mix(scaleRGB(skin, 0.6), rgb('#2c3a1e'), 0.35),
    deep: mix(scaleRGB(skin, 0.3), rgb('#1c140c'), 0.5),
    warm: mix(skin, rgb('#a8593a'), 0.5),
    lip: mix(scaleRGB(skin, 0.62), rgb('#5a2a22'), 0.5),
  };
}

/** Hautfarbe an einer Kopfstelle (Kopfmaß) */
function headColor(T: Tones, H: GoblinHead, tier: DetailTier, x: number, y: number, z: number, mats: Map<string, number>, out: RGB): void {
  const ax = Math.abs(x);
  const m = (s: string): number => mats.get(s) ?? 0;
  let c = T.skin;
  // Fleckige Haut: zwei Größen
  const n1 = Math.sin(x * 41 + 1.1) * Math.sin(y * 37 + 0.4) * Math.sin(z * 43 + 2.2);
  const n2 = Math.sin(x * 133 + y * 61) * Math.sin(y * 121 - z * 47) * Math.sin(z * 109 + x * 53);
  c = mix(c, T.dark, clamp(0.16 + 0.5 * n1, 0, 0.42));
  c = mix(c, T.light, clamp(0.55 * n2 - 0.1, 0, 0.3));
  // Scheitel und Nacken dunkler, Gesicht heller
  c = mix(c, T.dark, 0.5 * smoothstep(0.045, 0.1, y) + 0.35 * smoothstep(-0.02, -0.09, z));
  c = mix(c, T.light, 0.4 * G(ax - 0.05, y + 0.018, z - 0.06, 0.028));
  // Nase und Wangen durchblutet
  c = mix(c, T.warm, 0.62 * G(ax * 0.7, y + 0.036, z - 0.13, 0.024) + 0.3 * m('nose') * smoothstep(0.08, 0.115, z));
  c = mix(c, T.warm, 0.3 * G(ax - 0.055, y + 0.032, z - 0.05, 0.02));
  if (tier > 0) {
    // Augenhöhle, Brauenschatten, Falten
    c = mix(c, T.deep, 0.8 * G(ax - EYE.x, y - EYE.y - 0.001, z - EYE.z - 0.006, 0.021));
    c = mix(c, T.dark, 0.6 * m('bag'));
    c = mix(c, T.dark, 0.5 * G(ax - 0.028, y + 0.05, z - 0.094, 0.008));
    c = mix(c, T.dark, 0.45 * G(ax - 0.02, y + 0.024, z - 0.1, 0.0075));
    // Nasenlöcher
    c = mix(c, T.deep, 0.95 * smoothstep(0.0085, 0.0052, Math.hypot(ax - 0.0105 * (H.boss ? 1.12 : 1), (y + 0.0435) * 0.9, (z - 0.1085) * 0.8)));
  }
  // Lippen, Maulhöhle
  c = mix(c, T.lip, 0.8 * m('lip') * smoothstep(0.05, 0.062, z));
  const slit = -0.0705 + 0.0105 * Math.pow(ax / 0.0475, 2);
  const lipZ = 0.0885 - 0.011 * Math.pow(ax / 0.0475, 2) * 2.2;
  if (ax < 0.052 && Math.abs(y - slit) < 0.0165) c = mix(c, rgb('#2a0c0a'), smoothstep(0.0165, 0.0095, Math.abs(y - slit)) * smoothstep(lipZ + 0.004, lipZ - 0.003, z) * smoothstep(0.03, 0.04, z));
  // unter dem Kiefer
  c = mix(c, T.dark, 0.55 * smoothstep(-0.1, -0.118, y) * smoothstep(0.08, 0.05, z));
  setRGB(out, c);
}

/** Lidknochen und Gesichtsknochen auf den Goblinkopf setzen (vor dem Skelettbau) */
export function placeFaceBones(bs: BodySpec, H: GoblinHead): void {
  bs.bones[B.LIDS].copy(H.eye);
  for (const sx of [1, -1]) {
    bs.bones[sx > 0 ? B.EYE_L : B.EYE_R].copy(world(H, [sx * EYE.x, EYE.y, EYE.z]));
    bs.bones[sx > 0 ? B.BROW_L : B.BROW_R].copy(world(H, [sx * 0.036, 0.03, 0.08]));
    bs.bones[sx > 0 ? B.MOUTH_L : B.MOUTH_R].copy(world(H, [sx * 0.046, -0.06, 0.066]));
  }
  bs.bones[B.JAW].copy(world(H, [0, -0.032, -0.004]));
}

export const goblinLook = (side: number): THREE.Vector3 => v3(side * LOOK.x, LOOK.y, LOOK.z);

/** Haut samt Mimikknochen: Brauenwulst folgt den Brauen, Mundwinkel den Mundknochen */
function faceSkin(d: SkinData, i: number): SkinW {
  const x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2];
  const s = skinOf(d, i);
  const ax = Math.abs(x);
  const br = 0.75 * G(ax - 0.034, y - 0.0285, z - 0.084, 0.017);
  const mo = 0.7 * G(ax - 0.047, y + 0.06, z - 0.062, 0.013);
  const w = Math.max(br, mo);
  if (w < 0.03) return s;
  const bone = br > mo ? (x > 0 ? B.BROW_L : B.BROW_R) : x > 0 ? B.MOUTH_L : B.MOUTH_R;
  // die beiden stärksten vorhandenen Gewichte behalten
  return { b0: s.b0, b1: s.b1, w1: s.w1 * (1 - w), b2: bone, w2: w, b3: 0, w3: 0 };
}

export function buildGoblinHead(mb: MeshBuilder, bs: BodySpec, kind: GoblinKind, H: GoblinHead, tier: DetailTier): { mouth: THREE.Vector3 } {
  const { k, c } = H;
  const fine = tier === 2, far = tier === 0;
  const T = tones(bs.skin);
  const d = headSkin(H.boss, tier);
  // ── Haut
  {
    const base = mb.vcount;
    const n = d.pos.length / 3;
    const col: RGB = [1, 1, 1];
    for (let i = 0; i < n; i++) {
      const x = d.pos[i * 3], y = d.pos[i * 3 + 1], z = d.pos[i * 3 + 2];
      headColor(T, H, tier, x, y, z, d.mats[i], col);
      mb.surface = (d.mats[i].get('lip') ?? 0) > 0.6 && z > 0.055 ? SURF.lip : SURF.skin;
      // Texturkoordinaten: Zylinder um die Hochachse (Poren)
      mb.vertex(c.x + x * k, c.y + y * k, c.z + z * k, d.nor[i * 3], d.nor[i * 3 + 1], d.nor[i * 3 + 2], col, (Math.atan2(x, z) * 0.08) / 0.05, y / 0.05, faceSkin(d, i));
    }
    const I = mb.idx[G_MATTE];
    for (const q of d.idx) I.push(base + q);
  }
  eyes(mb, H, T, tier);
  if (!far) teeth(mb, H, tier);
  ears(mb, H, T, kind, tier);
  if (!far) {
    mb.surface = SURF.skin;
    if (fine)
      for (const w of WARTS) {
        const { p, n } = onDir(H, w.d, 0, [0, -0.01, 0.02]);
        const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), n);
        mb.ellipsoid(p, w.r * k, w.r * 0.8 * k, w.r * k, 4, 8, { color: mix(T.skin, rgb('#5a4a2c'), 0.45), skin: w.d[1] < -0.8 ? SJ : SH }, q);
      }
    brows(mb, H, tier);
    if (H.boss) warPaint(mb, H, tier);
  }
  return { mouth: world(H, [0, -0.0705, 0.095]) };
}

/** Lidfläche: Kugelschale um das Auge zwischen zwei Höhenwinkeln */
function eyes(mb: MeshBuilder, H: GoblinHead, T: Tones, tier: DetailTier): void {
  const fine = tier === 2, far = tier === 0;
  const r = EYE.r * H.k;
  for (const sx of [1, -1]) {
    const E = world(H, [sx * EYE.x, EYE.y, EYE.z]);
    const F = goblinLook(sx);
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), F);
    const X = v3(1, 0, 0).applyQuaternion(q), Y = v3(0, 1, 0).applyQuaternion(q);
    const SE = skin1(sx > 0 ? B.EYE_L : B.EYE_R);
    mb.surface = SURF.eye;
    if (far) {
      mb.ellipsoid(E, r, r, r, 3, 6, { group: G_GLOW, color: [0.5, 0.33, 0.05], skin: SH }, q);
      continue;
    }
    // Augapfel: gelbliche Lederhaut, Iris als Ring, Schlitzpupille; Farbe aus dem Winkel zur Blickrichtung
    const iris = 0.62;
    mb.ellipsoid(E, r, r, r, fine ? 12 : 7, fine ? 18 : 10, {
      group: G_GLOW,
      color: (_i, _j, x, y, z, o) => {
        const vx = (x - E.x) / r, vy = (y - E.y) / r, vz = (z - E.z) / r;
        const f = vx * F.x + vy * F.y + vz * F.z;
        const a = Math.acos(clamp(f, -1, 1));
        const ball = mix([0.42, 0.31, 0.12], [0.2, 0.06, 0.03], smoothstep(0.75, 1.5, a));
        const ring = mix([0.95, 0.62, 0.06], [0.42, 0.13, 0.01], smoothstep(0.2, iris, a));
        setRGB(o, mix(ring, ball, smoothstep(iris - 0.02, iris + 0.06, a)));
      },
      skin: SE,
    }, new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), F));
    mb.ellipsoid(E.clone().addScaledVector(F, r * 0.88), r * 0.13, r * 0.46, r * 0.16, 4, fine ? 12 : 8, { group: G_METAL, color: rgb('#050303'), skin: SE }, q);
    mb.surface = SURF.glint;
    mb.ellipsoid(E.clone().addScaledVector(F, r * 0.96).addScaledVector(X, -r * 0.3).addScaledVector(Y, r * 0.3), r * 0.15, r * 0.15, r * 0.07, 2, 6, { group: G_GLOW, color: [1.5, 1.45, 1.3], skin: SE }, q);
    // Lider: oben schwer und zur Nase hin abfallend, unten flach gewölbt; Kante mit Dicke
    mb.surface = SURF.skin;
    const rows = fine ? 6 : 4, cols = fine ? 13 : 9;
    const lid = (top: boolean): void => {
      mb.grid(rows, cols, false, (i, j, o) => {
        const u = (j / (cols - 1)) * 2 - 1; // −1 = rechts, +1 = links
        const az = u * 1.5;
        const inner = -u * sx; // +1 = Nasenseite
        const edge = top ? 0.4 - 0.3 * Math.max(0, inner) - 0.42 * u * u : -0.5 + 0.42 * u * u;
        // letzte Zeile schlägt nach innen um (Lidkante)
        const last = i === rows - 1;
        const t = last ? 1 : i / (rows - 2);
        const from = top ? 1.5 : -1.5;
        const el = from + (edge - from) * t;
        const R = r * (last ? 0.99 : 1.12 + 0.035 * Math.sin(t * PI * 0.9));
        const ce = Math.cos(el);
        o.copy(E).addScaledVector(X, Math.sin(az) * ce * R).addScaledVector(Y, Math.sin(el) * R).addScaledVector(F, Math.cos(az) * ce * R);
      }, {
        color: (i, _j, _x, _y, _z, o) => setRGB(o, i >= rows - 2 ? T.deep : mix(T.dark, T.skin, top ? 0.35 : 0.5)),
        skin: top ? skin1(B.LIDS) : SH,
        facing: F,
      });
    };
    lid(true);
    lid(false);
  }
}

/** ungleiche, schiefe Zähne: Hauer unten, Spitzzähne oben, dazwischen Lücken */
function teeth(mb: MeshBuilder, H: GoblinHead, tier: DetailTier): void {
  const fine = tier === 2;
  const { k } = H;
  const ivory = rgb('#d9caa0'), root = rgb('#8d6f3c');
  mb.surface = SURF.bone;
  /** Zahnbogen: x → Tiefe hinter den Lippen */
  const arch = (x: number): number => 0.0835 - 9.5 * x * x;
  const slit = (x: number): number => -0.0705 + 0.0105 * Math.pow(Math.abs(x) / 0.0475, 2);
  const tooth = (x: number, up: boolean, len: number, w: number, lean: number, out: number, c: RGB): void => {
    const s = up ? -1 : 1;
    const y0 = slit(x) - s * 0.0095, z = arch(x) + out;
    const p0 = world(H, [x, y0, z]), p1 = world(H, [x + lean * 0.35, y0 + s * len * 0.55, z + 0.0018]), p2 = world(H, [x + lean, y0 + s * len, z + 0.0006]);
    const seg = fine ? 7 : 5;
    mb.sweep([p0, p1, p2], [[w * k, w * 0.8 * k], [w * 0.8 * k, w * 0.66 * k], [w * 0.12 * k, w * 0.12 * k]], seg, { cols: [mix(c, root, 0.6), c, mix(c, [1, 1, 1], 0.12)], skin: up ? SH : SJ, capStart: true });
  };
  const big = H.boss ? 1.3 : 1;
  // Hauer außen vor der Oberlippe
  for (const sx of [1, -1]) tooth(sx * 0.0285, false, 0.0275 * big * (sx > 0 ? 1 : 0.86), 0.0048 * big, sx * 0.003, 0.0045, ivory);
  const up = fine ? [-0.036, -0.0265, -0.018, -0.0095, -0.001, 0.0165, 0.0255, 0.0355] : [-0.027, -0.012, 0.016, 0.028];
  up.forEach((x, q) => tooth(x, true, 0.0125 + 0.0055 * hash3(q, 1, 3), 0.0036 + 0.0008 * hash3(q, 2, 5), (hash3(q, 4, 7) - 0.5) * 0.004, 0.0005, H.boss && q === 3 ? rgb('#c8982c') : mix(ivory, root, 0.35 * hash3(q, 5, 2))));
  const lo = fine ? [-0.0185, -0.0105, -0.002, 0.0065, 0.0175] : [-0.014, 0.002, 0.016];
  lo.forEach((x, q) => tooth(x, false, 0.0105 + 0.004 * hash3(q, 7, 3), 0.0034, (hash3(q, 3, 9) - 0.5) * 0.003, 0, mix(ivory, root, 0.45 * hash3(q, 8, 2))));
  // Zunge
  mb.surface = SURF.lip;
  mb.ellipsoid(world(H, [0, -0.0815, 0.0605]), 0.017 * k, 0.0062 * k, 0.021 * k, 5, 10, { color: rgb('#7a2e2c'), skin: SJ });
}

/** Kriegsbemalung des Häuptlings: Fingerstriche auf Wangen und Stirn, helle Kinnstriche; drei Krallennarben */
function warPaint(mb: MeshBuilder, H: GoblinHead, tier: DetailTier): void {
  const n = tier === 2 ? 12 : 5;
  mb.surface = SURF.skin;
  const red = rgb('#7c170e'), chalk = rgb('#cfc5a8'), scar = rgb('#b98a72');
  for (const sx of [1, -1])
    for (let q = 0; q < 3; q++) stripe(mb, H, [[sx * (0.46 + 0.1 * q), -0.02 - 0.17 * q, 0.86 - 0.08 * q], [sx * (0.74 + 0.06 * q), 0.02 - 0.14 * q, 0.62 - 0.05 * q], [sx * (0.95 + 0.02 * q), 0.12 - 0.13 * q, 0.3]], 0.0046, red, SH, n, 0.0007);
  stripe(mb, H, [[0, 0.98, 0.5], [0, 0.62, 0.82], [0, 0.36, 0.95]], 0.0058, red, SH, n, 0.0007);
  for (const x of [-0.2, 0, 0.2]) stripe(mb, H, [[x * 0.92, -0.96, 0.86], [x, -1.12, 0.8], [x * 1.05, -1.3, 0.68]], 0.0042, chalk, SJ, n, 0.0008);
  for (let q = 0; q < 3; q++) stripe(mb, H, [[0.2 + 0.13 * q, 0.95 - 0.06 * q, 0.62], [0.3 + 0.14 * q, 0.62 - 0.05 * q, 0.78 - 0.06 * q], [0.4 + 0.14 * q, 0.34 - 0.04 * q, 0.84 - 0.1 * q]], 0.0024, scar, SH, n, 0.0004, 0.0012);
}

/** struppige Brauen: kurze Borsten auf dem Wulst */
function brows(mb: MeshBuilder, H: GoblinHead, tier: DetailTier): void {
  const fine = tier === 2;
  const n = fine ? 13 : 5;
  mb.surface = SURF.hair;
  for (const sx of [1, -1])
    for (let q = 0; q < n; q++) {
      const t = (q + 0.5) / n;
      const x = 0.011 + 0.05 * t;
      const y = 0.0275 + 0.0125 * t;
      const { p, n: nn } = onDir(H, [sx * x, y - 0.012 + 0.004 * (hash3(q, sx, 1) - 0.5), 0.075 - 0.028 * t], -0.0008, [0, 0.012, 0]);
      const dir = v3(sx * (0.55 + 0.5 * t), 0.85 - 0.75 * t, -0.2).normalize();
      const len = (0.0125 + 0.006 * hash3(q, sx, 4)) * (H.boss ? 1.25 : 1) * H.k * (fine ? 1 : 1.3);
      tuft(mb, p, dir, nn, len, (fine ? 0.0042 : 0.009) * H.k, { base: rgb('#17110b'), tip: rgb('#35291b'), skin: skin2(B.HEAD, sx > 0 ? B.BROW_L : B.BROW_R, 0.75), lift: 0.45, surface: SURF.hair, uvTile: 0.02 });
    }
}

/** große, spitze Ohrmuscheln: geschlossener Querschnitt mit eingerolltem Rand und Mulde, eingerissen */
function ears(mb: MeshBuilder, H: GoblinHead, T: Tones, kind: GoblinKind, tier: DetailTier): void {
  const fine = tier === 2, far = tier === 0;
  const { k } = H;
  const len = H.boss ? 0.185 : 0.172;
  const rows = far ? 4 : fine ? 17 : 9;
  const half = far ? 3 : fine ? 11 : 6; // Punkte je Seite
  const inner = mix(T.skin, rgb('#a4553f'), 0.62), vein = rgb('#6d2a22');
  for (const sx of [1, -1]) {
    // Achse: nach außen, leicht nach hinten, Spitze hängt etwas
    const axis = (t: number, o: THREE.Vector3): THREE.Vector3 => o.set(sx * (0.064 + len * t * (1 - 0.06 * t)), -0.006 + 0.052 * t - 0.03 * t * t * t, -0.012 - 0.052 * t - 0.022 * t * t);
    const A = new THREE.Vector3(), A2 = new THREE.Vector3(), D = new THREE.Vector3(), U = new THREE.Vector3(), F = new THREE.Vector3();
    const frame = (t: number): void => {
      axis(t, A);
      axis(Math.min(1, t + 0.02), A2);
      axis(Math.max(0, t - 0.02), D);
      D.subVectors(A2, D).normalize();
      U.set(0, 1, 0.12).addScaledVector(D, -(D.y + 0.12 * D.z)).normalize();
      F.crossVectors(D, U).multiplyScalar(sx).normalize(); // zeigt nach vorn
      if (F.z < 0) F.negate();
    };
    const torn = kind !== 'goblin_archer' && (sx > 0 || H.boss);
    const width = (t: number, v: number): number => {
      let w = 0.024 + 0.0205 * Math.sin(Math.min(1, t * 1.35 + 0.18) * PI) * (1 - t * 0.35);
      w = w * (1 - Math.pow(t, 3.2)) + 0.0008;
      if (v < 0) w *= 0.86 + 0.14 * t;
      // Risse am Rand
      if (torn && fine && v > 0) w *= 1 - 0.34 * Math.exp(-Math.pow((t - 0.56) / 0.028, 2));
      if (torn && fine && v < 0) w *= 1 - 0.26 * Math.exp(-Math.pow((t - 0.38) / 0.025, 2));
      return w;
    };
    const cols = half * 2;
    const at = (t: number, v: number, front: boolean, o: THREE.Vector3): THREE.Vector3 => {
      const w = width(t, v);
      const fade = 1 - 0.75 * t;
      // Rückseite gewölbt, Vorderseite: Mulde mit eingerolltem Rand und Gegenleiste
      const cup = 0.017 * fade * (1 - v * v);
      const th = 0.0052 * fade + 0.0008;
      let f = -cup;
      if (front) {
        const av = Math.abs(v);
        f += th + 0.0058 * fade * smoothstep(0.62, 0.9, av) * (v > 0 ? 1 : 0.75);
        f += 0.0052 * fade * Math.exp(-Math.pow((v - 0.34) / 0.13, 2)) * smoothstep(0.02, 0.2, t) * smoothstep(0.95, 0.5, t);
        f -= 0.007 * Math.exp(-Math.pow(v / 0.4, 2)) * Math.exp(-Math.pow((t - 0.16) / 0.12, 2));
        f += 0.0013 * Math.sin(v * 9 + t * 26) * smoothstep(0.25, 0.5, t) * fade;
      }
      return o.copy(A).addScaledVector(U, v * w).addScaledVector(F, f);
    };
    const pt = (i: number, j: number, o: THREE.Vector3): THREE.Vector3 => {
      const t = i / (rows - 1);
      frame(t);
      const front = j >= half;
      const u = front ? (j - half) / half : j / half;
      // Kosinusverteilung: dichter an den Rändern
      const v = front ? Math.cos(u * PI) : -Math.cos(u * PI);
      at(t, v, front, o);
      return o.multiplyScalar(k).add(H.c);
    };
    mb.surface = SURF.skin;
    mb.grid(rows, cols, true, pt, {
      uvTile: 0.05,
      skin: SH,
      color: (i, j, _x, _y, _z, o) => {
        const t = i / (rows - 1);
        const jj = j % cols;
        const front = jj >= half;
        const u = front ? (jj - half) / half : jj / half;
        const v = front ? Math.cos(u * PI) : -Math.cos(u * PI);
        let cc = mix(T.skin, T.dark, 0.25 + 0.35 * t);
        if (front && Math.abs(v) < 0.95) {
          const rim = smoothstep(0.62, 0.86, Math.abs(v));
          let q = mix(inner, T.dark, 0.25 + 0.3 * t);
          q = mix(q, T.deep, 0.75 * Math.exp(-Math.pow((t - 0.12) / 0.13, 2)) * Math.exp(-Math.pow(v / 0.5, 2)));
          if (fine) q = mix(q, vein, 0.35 * smoothstep(0.75, 1, Math.abs(Math.sin(v * 5 + t * 7 + Math.sin(t * 13)))));
          cc = mix(q, mix(T.skin, T.light, 0.2), rim);
        }
        if (torn && fine && Math.abs(v) > 0.8 && (Math.abs(t - 0.56) < 0.05 || Math.abs(t - 0.38) < 0.045)) cc = mix(cc, rgb('#8a4a3a'), 0.5);
        setRGB(o, cc);
      },
    });
    if (fine) {
      // Haare am Ohreingang
      for (let q = 0; q < 6; q++) {
        const t = 0.1 + 0.03 * q;
        frame(t);
        const p = at(t, -0.25 + 0.12 * q, true, new THREE.Vector3()).multiplyScalar(k).add(H.c);
        tuft(mb, p, v3(sx * 0.7, 0.25 - 0.12 * q, 0.65).normalize(), F.clone(), 0.026 * k, 0.005 * k, { base: rgb('#1a130c'), tip: rgb('#4a3d2a'), skin: SH, lift: 0.5, surface: SURF.hair, uvTile: 0.02 });
      }
    }
    // Ohrringe am unteren Rand
    const rings = kind === 'goblin_boss' ? (sx > 0 ? 3 : 1) : kind === 'goblin_archer' && sx > 0 ? 1 : 0;
    if (!far)
      for (let q = 0; q < rings; q++) {
        const t = 0.16 + q * 0.11;
        frame(t);
        const p = at(t, -0.93, true, new THREE.Vector3()).multiplyScalar(k).add(H.c);
        const rr = (0.0125 - q * 0.0022) * k;
        const ring: THREE.Vector3[] = [];
        const n = fine ? 16 : 8;
        for (let e = 0; e <= n; e++) {
          const a = (e / n) * PI * 2;
          ring.push(p.clone().add(v3(0, -rr * 0.8 + Math.sin(a) * rr, 0)).addScaledVector(F, Math.cos(a) * rr));
        }
        mb.surface = SURF.metal;
        mb.sweep(ring, [[0.0019 * k, 0.0019 * k]], fine ? 6 : 3, { group: G_METAL, color: kind === 'goblin_boss' ? rgb('#c8a040') : rgb('#9a8a6a'), skin: SH });
      }
  }
}
