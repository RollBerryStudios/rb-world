import * as THREE from 'three';
import type { Appearance, BodyPresetDef, FacePresetDef, RaceDef, RaceId } from '../../data/types';
import { BODY_PRESETS, RACE_MAP, sanitizeAppearance } from '../../data/races';
import type { CharacterDims } from '../types';
import { DIP_AT, FINGER_SHAPE, THUMB_DIR, THUMB_JOINT, THUMB_LEN, type FingerSpec } from './hand_shape';
import { B, BONE_COUNT, fingerBone } from './rig';
import { SwingRig } from './swing';
import { clamp, lerp, mix, rgb, scaleRGB, type RGB } from './meshBuilder';

/**
 * Stilisierung der Figuren (FIGUREN 1, Version 2.4): etwas größerer Kopf (≈ 6,7 statt 7,6 Kopflängen), schmalere
 * Schultern und ein schlankerer Hals. Vorher wirkten die Köpfe auf den breiten, gerüsteten Schultern klein und die
 * Figuren wie Zinnsoldaten; so tragen Gesicht und Mimik mehr vom Bild. Körpergröße, Beinlänge und der
 * Kollisionsradius bleiben unverändert.
 */
export const FIGURE_STYLE = { head: 1.13, shoulders: 0.93, neck: 0.9, /** Augen: etwas größer als am Menschen – Ausdruck im Gespräch (3.0: 1,16 statt 1,32, kein Puppenblick) */ eyes: 1.16 };

/** Rassenspezifische Stilparameter (Ergänzung zu RaceDef.body) */
interface RaceStyle {
  neck: number;
  neckThick: number;
  headW: number;
  headD: number;
  jaw: number;
  eye: number;
  nose: number;
  brow: number;
  chin: number;
}

const STYLE: Record<RaceId, RaceStyle> = {
  human: { neck: 1, neckThick: 1, headW: 1, headD: 1, jaw: 0.8, eye: 1, nose: 1, brow: 1, chin: 1 },
  high_elf: { neck: 1.18, neckThick: 0.88, headW: 0.92, headD: 0.98, jaw: 0.7, eye: 1.04, nose: 0.82, brow: 0.8, chin: 1.05 },
  wood_elf: { neck: 1.1, neckThick: 0.9, headW: 0.94, headD: 0.98, jaw: 0.72, eye: 1.08, nose: 0.85, brow: 0.85, chin: 1 },
  dwarf: { neck: 0.5, neckThick: 1.3, headW: 1.08, headD: 1.03, jaw: 0.92, eye: 0.92, nose: 1.45, brow: 1.35, chin: 1 },
  halfling: { neck: 0.7, neckThick: 0.95, headW: 1.05, headD: 1.0, jaw: 0.8, eye: 1.12, nose: 0.95, brow: 0.9, chin: 0.85 },
  gnome: { neck: 0.55, neckThick: 0.95, headW: 1.07, headD: 1.02, jaw: 0.76, eye: 1.25, nose: 1.0, brow: 1.0, chin: 0.8 },
  half_elf: { neck: 1.05, neckThick: 0.95, headW: 0.97, headD: 1.0, jaw: 0.76, eye: 1.03, nose: 0.92, brow: 0.9, chin: 1 },
  orc: { neck: 0.65, neckThick: 1.4, headW: 1.12, headD: 1.03, jaw: 1.02, eye: 0.85, nose: 1.15, brow: 1.45, chin: 1.25 },
  tiefling: { neck: 1.0, neckThick: 0.95, headW: 0.98, headD: 1.0, jaw: 0.75, eye: 1.04, nose: 0.95, brow: 1.0, chin: 1.05 },
  dragonborn: { neck: 1.3, neckThick: 1.25, headW: 1.0, headD: 1.0, jaw: 1, eye: 1, nose: 1, brow: 1.2, chin: 1 },
};

export interface HeadSpec {
  /** Zentrum des Schädel-Ellipsoids (Modellraum) */
  c: THREE.Vector3;
  hw: number;
  hh: number;
  hd: number;
}

/** Griffpunkt (Requisitenknochen) unterhalb des Handgelenks als Anteil der Handlänge: Mitte der geschlossenen Faust */
export const GRIP_Y = 0.37;

/**
 * Aufbau der Hand im Handraum (Ursprung Handgelenk, Ruhelage: Finger nach −Y, Handfläche zur Körpermitte,
 * Daumen nach vorn +Z). `x` zeigt in die Handfläche hinein (Linke Hand: −X der Figur, rechte Hand: +X).
 * Gemeinsam für Knochen (computeBody) und Geometrie (hands.ts) – unabhängig von der Detailstufe.
 */
export interface HandLayout {
  /** Handlänge (Handgelenk → Mittelfingerspitze ≈ 0,97 · hl), Handbreite, halbe Handdicke */
  hl: number;
  hw: number;
  th: number;
  /** Abstand Handgelenk → Fingergrundgelenke (Knöchellinie) */
  mcp: number;
  /** Abstand Handgelenk → Mittelgelenke */
  pip: number;
  /** Fingerradius (Mittelfinger) */
  fr: number;
  /** Mitte der Hand entlang z (relativ zum Handknochen) */
  z0: number;
  /** Daumen-Sattelgelenk [in die Handfläche, nach oben (negativ = unten), nach vorn] */
  thumb: [number, number, number];
  /** Finger (Anteile von Handlänge und -breite); Goblins und Skelette haben eigene */
  digits: readonly FingerSpec[];
  /** Fülle von Fingern und Handteller (Griffberechnung): 1 = Haut, kleiner = blanke Knochen */
  flesh: number;
}

export function handLayout(s: number, ls: number, handLen: number, handW: number): HandLayout {
  const hl = handLen;
  const hw = handW;
  const th = 0.0135 * s * Math.sqrt(ls / s);
  return {
    hl,
    hw,
    th,
    mcp: hl * 0.48,
    pip: hl * 0.69,
    fr: hw * 0.105,
    z0: 0.002 * s,
    thumb: [th * 0.25, -hl * 0.12, hw * 0.34],
    digits: FINGER_SHAPE,
    flesh: 1,
  };
}

/** Fingerknochen beider Hände an die Gelenke setzen (nach dem Ändern von `hand.digits` erneut aufrufen) */
export function placeHandBones(bones: THREE.Vector3[], hand: HandLayout): void {
  const { hl, hw, mcp, pip, z0, thumb, digits } = hand;
  for (const side of [1, -1]) {
    const wr = bones[side > 0 ? B.L_HAND : B.R_HAND];
    const set = (b: number, x: number, y: number, z: number): void => void bones[b].set(wr.x - side * x, wr.y + y, wr.z + z0 + z);
    digits.forEach((f, i) => {
      const yK = -mcp + f.up * hl, yD = -pip - (f.len * hl - (pip - mcp)) * DIP_AT;
      const z = (y: number): number => f.z * hw + f.fan * (yK - y);
      set(fingerBone(side, i, 0), 0, yK, z(yK));
      set(fingerBone(side, i, 1), 0, -pip, z(-pip));
      set(fingerBone(side, i, 2), 0, yD, z(yD));
    });
    const t = THUMB_LEN * THUMB_JOINT * hl;
    set(fingerBone(side, 4, 0), thumb[0], thumb[1], thumb[2]);
    set(fingerBone(side, 4, 1), thumb[0] + THUMB_DIR[0] * t, thumb[1] + THUMB_DIR[1] * t, thumb[2] + THUMB_DIR[2] * t);
  }
}

export interface BodySpec {
  race: RaceDef;
  app: Appearance;
  female: boolean;
  preset: BodyPresetDef;
  face: FacePresetDef;
  style: RaceStyle;
  H: number;
  s: number;
  ws: number;
  ls: number;
  crownY: number;
  chinY: number;
  headH: number;
  shoulderY: number;
  chestY: number;
  waistY: number;
  hipY: number;
  crotchY: number;
  kneeY: number;
  ankleY: number;
  hipX: number;
  shoulderX: number;
  uArm: number;
  fArm: number;
  handLen: number;
  handW: number;
  /** Handaufbau (Finger, Daumen) */
  hand: HandLayout;
  thigh: number;
  shin: number;
  footLen: number;
  footW: number;
  rThigh: number;
  rKnee: number;
  rCalf: number;
  rAnkle: number;
  rUArm: number;
  rElbow: number;
  rFArm: number;
  rWrist: number;
  rNeck: number;
  hipW: number;
  waistW: number;
  chestW: number;
  shoulderW: number;
  dChestF: number;
  dChestB: number;
  dWaistF: number;
  dWaistB: number;
  dHipF: number;
  dHipB: number;
  bust: number;
  head: HeadSpec;
  eyeY: number;
  eyeZ: number;
  skin: RGB;
  hair: RGB;
  eye: RGB;
  lips: RGB;
  horn: RGB;
  belly: RGB;
  scaled: boolean;
  bigFeet: boolean;
  barefootOpt: boolean;
  /** Ruheposition der Knochen (Modellraum) */
  bones: THREE.Vector3[];
  dims: CharacterDims;
  seed: number;
  /** bewegliche Teile (Umhang, Haar, Bart), beim Aufbau der Geometrie angemeldet */
  swing: SwingRig;
  opt(id: string, def: number): number;
  optS(id: string, def: string): string;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function computeBody(appIn: Appearance): BodySpec {
  const app = sanitizeAppearance(appIn);
  const race = RACE_MAP[app.race];
  const female = app.bodyType === 'f';
  const preset = BODY_PRESETS.find((p) => p.id === app.bodyPreset) ?? BODY_PRESETS[1];
  const face = race.facePresets.find((f) => f.id === app.facePreset) ?? race.facePresets[0];
  const style = STYLE[race.id];
  const opt = (id: string, def: number): number => {
    const v = app.raceOptions[id];
    return typeof v === 'number' ? v : def;
  };
  const optS = (id: string, def: string): string => {
    const v = app.raceOptions[id];
    return typeof v === 'string' ? v : def;
  };

  const rb = race.body;
  const hMul = lerp(race.heightRange[0], race.heightRange[1], clamp(app.height, 0, 1));
  const H = rb.height * hMul * (female ? 0.96 : 1);
  const s = H / 1.78;
  const ws = s * rb.width;
  const ls = s * rb.limbThickness * preset.limbs * (female ? 0.9 : 1);
  const dragon = race.id === 'dragonborn';

  // Vertikale Gliederung
  const headH = 0.235 * FIGURE_STYLE.head * s * rb.headScale * clamp(1 + 0.6 * (1 - s), 0.94, 1.35);
  const crownY = H;
  const chinY = H - headH;
  const neckLen = 0.072 * s * style.neck;
  const shoulderY = chinY - neckLen + (dragon ? 0.02 * s : 0);
  const hipY = (rb.legRatio + (female ? 0.008 : 0)) * H;
  const T = shoulderY - hipY;
  const ankleY = 0.044 * H * (race.features.bigFeet ? 1.12 : 1);
  const kneeY = ankleY + (hipY - ankleY) * 0.53;
  const waistY = hipY + 0.36 * T;
  const chestY = hipY + 0.74 * T;
  const crotchY = hipY - 0.07 * s * Math.sqrt(rb.width);

  // Breiten
  const wd = s * (0.55 + 0.45 * rb.width);
  const shoulderW = 0.205 * FIGURE_STYLE.shoulders * ws * preset.shoulders * (female ? 0.87 : 1);
  const shoulderX = shoulderW - 0.03 * ws;
  const hipW = 0.158 * ws * preset.hips * (female ? 1.1 : 1);
  const hipX = 0.085 * ws * Math.sqrt(preset.hips) * (female ? 1.06 : 1);
  const waistW = 0.132 * ws * Math.pow(preset.belly, 0.8) * (female ? 0.86 : 1);
  const chestW = 0.168 * ws * preset.chest * (female ? 0.92 : 1);
  const dChestF = 0.1 * wd * preset.chest * (female ? 0.95 : 1);
  const dChestB = 0.088 * wd * Math.sqrt(preset.chest);
  const dWaistF = 0.088 * wd * Math.pow(preset.belly, 1.6);
  const dWaistB = 0.078 * wd;
  const dHipF = 0.085 * wd * Math.pow(preset.belly, 0.6);
  const dHipB = 0.098 * wd * preset.hips * (female ? 1.12 : 1);
  const bust = female ? 0.032 * wd * preset.chest : 0;

  // Gliedmaßen
  const armTotal = shoulderY - hipY - 0.012 * H;
  const uArm = armTotal * 0.53;
  const fArm = armTotal * 0.47;
  const handLen = 0.18 * s * Math.pow(rb.limbThickness, 0.3);
  const handW = 0.082 * ls / (rb.limbThickness * preset.limbs) * Math.pow(rb.limbThickness, 0.6);
  const hand = handLayout(s, ls, handLen, handW);
  const thigh = hipY - kneeY;
  const shin = kneeY - ankleY;
  const bigFeet = !!race.features.bigFeet;
  const footLen = 0.25 * s * (bigFeet ? 1.45 : 1) * (race.id === 'dwarf' ? 1.12 : 1);
  const footW = 0.088 * s * (bigFeet ? 1.3 : 1) * (race.id === 'dwarf' || race.id === 'orc' ? 1.15 : 1);

  const rThigh = 0.08 * ls * (female ? 1.08 : 1);
  const rKnee = 0.05 * ls;
  const rCalf = 0.054 * ls;
  const rAnkle = 0.031 * ls;
  const rUArm = 0.053 * ls;
  const rElbow = 0.039 * ls;
  const rFArm = 0.044 * ls;
  const rWrist = 0.029 * ls;
  const rNeck = 0.05 * FIGURE_STYLE.neck * s * style.neckThick * (female ? 0.86 : 1) * Math.sqrt(preset.shoulders);

  // Kopf
  const hk = headH / 0.235;
  const orc = race.id === 'orc';
  const hh = dragon ? headH / 2.5 : headH / (orc ? 2.12 : 2.0);
  const hw = (dragon ? 0.078 : 0.0785) * hk * style.headW * (female ? 0.97 : 1);
  const hd = (dragon ? 0.098 : 0.1) * hk * style.headD;
  const head: HeadSpec = { c: new THREE.Vector3(0, crownY - hh, (dragon ? 0.0 : 0.012) * s), hw, hh, hd };
  const eyeY = head.c.y - (dragon ? 0.15 : 0.08) * hh;
  const eyeZ = head.c.z + hd * 0.8;

  // Farben
  const skin = rgb(app.skin);
  const hair = rgb(app.hairColor);
  const eye = rgb(app.eyeColor);
  let lips: RGB;
  if (race.id === 'orc' || race.id === 'tiefling' || dragon) lips = scaleRGB(skin, 0.72);
  else lips = mix(scaleRGB(skin, 0.84), rgb('#a84a44'), female ? 0.4 : 0.2);
  let horn: RGB = rgb(optS('hornColor', '#3a2e28'));
  if (dragon) horn = mix(rgb('#d8ccb0'), skin, 0.18);
  const belly = rgb(optS('bellyColor', '#e8d8a8'));

  // Knochen
  const bones: THREE.Vector3[] = [];
  for (let i = 0; i < BONE_COUNT; i++) bones.push(new THREE.Vector3());
  bones[B.ROOT].set(0, 0, 0);
  bones[B.HIPS].set(0, hipY, 0);
  bones[B.SPINE].set(0, hipY + 0.3 * T, -0.008 * s);
  bones[B.CHEST].set(0, hipY + 0.62 * T, -0.01 * s);
  bones[B.NECK].set(0, shoulderY + 0.02 * s, -0.012 * s);
  bones[B.HEAD].set(0, chinY + 0.22 * headH, -0.012 * s);
  bones[B.JAW].set(0, head.c.y - 0.2 * hh, head.c.z - 0.2 * hd);
  bones[B.LIDS].set(0, eyeY, eyeZ - 0.012 * (headH / 0.235));
  // Gesichtsknochen (Näherung; CharacterModel setzt sie nach dem Kopfaufbau genau)
  for (const side of [1, -1]) {
    const L = side === 1;
    bones[L ? B.BROW_L : B.BROW_R].set(side * hw * 0.42, eyeY + 0.3 * hh, eyeZ + 0.01 * hk);
    bones[L ? B.MOUTH_L : B.MOUTH_R].set(side * hw * 0.3, head.c.y - 0.52 * hh, head.c.z + hd * 0.86);
    bones[L ? B.EYE_L : B.EYE_R].set(side * hw * 0.37, eyeY, eyeZ - 0.012 * hk);
  }
  for (const side of [1, -1]) {
    const L = side === 1;
    const sho = L ? B.L_SHO : B.R_SHO;
    const ua = L ? B.L_UARM : B.R_UARM;
    const fa = L ? B.L_FARM : B.R_FARM;
    const ha = L ? B.L_HAND : B.R_HAND;
    const pr = L ? B.PROP_L : B.PROP_R;
    bones[sho].set(side * 0.035 * ws, shoulderY - 0.01 * s, -0.012 * s);
    bones[ua].set(side * shoulderX, shoulderY, -0.012 * s);
    bones[fa].set(side * shoulderX, shoulderY - uArm, -0.012 * s);
    bones[ha].set(side * shoulderX, shoulderY - uArm - fArm, -0.012 * s);
    bones[pr].set(side * (shoulderX - 0.018 * s), shoulderY - uArm - fArm - handLen * GRIP_Y, 0.004 * s);
    const th = L ? B.L_THIGH : B.R_THIGH;
    const sh = L ? B.L_SHIN : B.R_SHIN;
    const ft = L ? B.L_FOOT : B.R_FOOT;
    bones[th].set(side * hipX, hipY, 0);
    bones[sh].set(side * hipX, kneeY, 0.004 * s);
    bones[ft].set(side * hipX, ankleY, -0.004 * s);
  }
  placeHandBones(bones, hand);
  bones[B.LANTERN].copy(bones[B.PROP_L]);
  bones[B.LINE].copy(bones[B.PROP_R]);
  const tailBaseZ = -dHipB * 0.85;
  bones[B.TAIL1].set(0, hipY + 0.04 * T, tailBaseZ);
  bones[B.TAIL2].set(0, hipY - 0.05 * H, tailBaseZ - 0.12 * H);
  bones[B.TAIL3].set(0, hipY - 0.13 * H, tailBaseZ - 0.22 * H);

  // Kollisionsradius aus der Schulterbreite vor der Stilisierung (Bewegung, Türen und Wege bleiben wie bisher)
  const radius = clamp((shoulderW / FIGURE_STYLE.shoulders) * 1.25 + 0.04, 0.25, 0.45);
  const dims: CharacterDims = { height: H, eyeHeight: eyeY, radius, hipHeight: hipY, shoulderHeight: shoulderY };

  return {
    race, app, female, preset, face, style,
    H, s, ws, ls, crownY, chinY, headH, shoulderY, chestY, waistY, hipY, crotchY, kneeY, ankleY,
    hipX, shoulderX, uArm, fArm, handLen, handW, hand, thigh, shin, footLen, footW,
    rThigh, rKnee, rCalf, rAnkle, rUArm, rElbow, rFArm, rWrist, rNeck,
    hipW, waistW, chestW, shoulderW, dChestF, dChestB, dWaistF, dWaistB, dHipF, dHipB, bust,
    head, eyeY, eyeZ, skin, hair, eye, lips, horn, belly,
    scaled: !!race.skin.scaled, bigFeet,
    barefootOpt: race.id === 'halfling' && optS('barefoot', 'yes') === 'yes',
    bones, dims,
    seed: hashString(JSON.stringify(app)),
    swing: new SwingRig(),
    opt, optS,
  };
}
