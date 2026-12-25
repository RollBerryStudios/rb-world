import { rgb, scaleRGB, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import type { Outfit } from './outfit';

// ───────────────────────────── Kleidungsableitung ─────────────────────────────

export interface Garment {
  kind: string;
  col: RGB;
  col2: RGB;
  col3: RGB;
  off: number;
  /** Rumpf ab hier (y) Oberteilfarbe; darunter Beinkleid */
  hemY: number;
  /** oberhalb: Haut */
  neckY: number;
  vNeck: number;
  tank: boolean;
  /** Ärmelende als Anteil der Armlänge (0 = ärmellos) */
  sleeveEnd: number;
  sleeveCol: RGB;
  sleeveOff: number;
  cuffCol: RGB | null;
  wideSleeve: boolean;
  puff: boolean;
  /** Unterärmel (z. B. unter Kettenhemd) */
  underEnd: number;
  underCol: RGB;
  skirt: null | { top: number; hem: number; flare: number; col: RGB; trim: RGB | null; metal: boolean; split: boolean; strips: boolean; scales?: boolean };
  metalTorso: boolean;
  /** Schuppenpanzer: Rumpf/Ärmel in der Schuppen-Materialgruppe */
  scaleTorso: boolean;
  quilted: boolean;
  colorFn: ((x: number, y: number, z: number, a: number) => RGB | null) | null;
  /** Höhe des Gürtels: hier endet das Oberteil und beginnt der Schoß/Rock (Naht liegt unter dem Gürtel) */
  beltY: number;
  /** Faltenstärke des Stoffs (0 = steif wie Leder und Metall) */
  soft: number;
  /** über dem Gürtel aufgebauschter Stoff (m) */
  blouse: number;
  /** vorn bis zu diesem Winkel faltenfrei (Knopfleiste, Latz, Stola liegen glatt auf) */
  flat: number;
}

export interface LegWear {
  col: RGB;
  off: number;
  /** bis zu diesem Anteil der Beinlänge (1 = Knöchel) */
  end: number;
  kind: string;
}

export function deriveGarment(bs: BodySpec, o: Outfit): Garment {
  const s = bs.s;
  const T = bs.shoulderY - bs.hipY;
  const legLen = bs.hipY - bs.ankleY;
  const b = o.body;
  const linen = rgb('#e2d8c4');
  const g: Garment = {
    kind: 'undershirt',
    col: linen,
    col2: scaleRGB(linen, 0.85),
    col3: rgb('#5a4028'),
    off: 0.004 * s,
    hemY: bs.hipY + 0.06 * T,
    neckY: bs.shoulderY + 0.012 * s,
    vNeck: 0.03 * s,
    tank: false,
    sleeveEnd: 0.17,
    sleeveCol: linen,
    sleeveOff: 0.003 * s,
    cuffCol: null,
    wideSleeve: false,
    puff: false,
    underEnd: 0,
    underCol: linen,
    skirt: null,
    metalTorso: false,
    scaleTorso: false,
    quilted: false,
    colorFn: null,
    beltY: bs.hipY + 0.06 * T,
    soft: 0.8,
    blouse: 0,
    flat: 0.3,
  };
  if (!b) return g;
  const L = b.length;
  const ankleHem = bs.ankleY + 0.035 * s + (1 - L) * legLen * 1.2;
  g.kind = b.kind;
  g.col = b.c1;
  g.col2 = b.c2;
  g.col3 = b.c3;
  g.tank = false;
  g.sleeveCol = b.c1;
  g.neckY = bs.shoulderY + 0.03 * s;
  switch (b.kind) {
    case 'shirt':
      g.off = 0.006 * s;
      g.sleeveEnd = 0.8;
      g.cuffCol = b.c2;
      g.vNeck = 0.08 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.1 * T, hem: bs.crotchY - 0.02 * s, flare: 0.05, col: b.c1, trim: null, metal: false, split: false, strips: false };
      break;
    case 'tunic':
      g.off = 0.009 * s;
      g.sleeveEnd = 0.97;
      g.cuffCol = b.c2;
      g.vNeck = 0.05 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.hipY - 0.5 * (bs.hipY - bs.kneeY), flare: 0.1, col: b.c1, trim: b.c2, metal: false, split: false, strips: false };
      break;
    case 'robe':
      g.off = 0.011 * s;
      g.sleeveEnd = 1;
      g.wideSleeve = true;
      g.cuffCol = b.c2;
      g.neckY = bs.shoulderY + 0.045 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.14 * T, hem: ankleHem, flare: 0.16, col: b.c1, trim: b.c2, metal: false, split: false, strips: false };
      break;
    case 'vestment':
      g.off = 0.011 * s;
      g.sleeveEnd = 1;
      g.wideSleeve = true;
      g.cuffCol = b.c3;
      g.neckY = bs.shoulderY + 0.04 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.14 * T, hem: ankleHem, flare: 0.2, col: b.c1, trim: b.c3, metal: false, split: false, strips: false };
      break;
    case 'dress':
      g.off = 0.007 * s;
      g.sleeveEnd = 0.92;
      g.sleeveCol = b.c2;
      g.puff = true;
      g.vNeck = 0;
      g.cuffCol = b.c2;
      g.neckY = bs.shoulderY - 0.02 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.waistY, hem: ankleHem, flare: 0.3, col: b.c1, trim: scaleRGB(b.c1, 0.75), metal: false, split: false, strips: false };
      g.colorFn = (x, y, _z, a) => {
        // Bluse am Ausschnitt
        if (y > bs.shoulderY - 0.035 * s && Math.cos(a) > 0.2) return b.c2;
        void x;
        return null;
      };
      break;
    case 'jerkin':
      g.off = 0.014 * s;
      g.sleeveEnd = 0.97;
      g.sleeveCol = b.c2;
      g.cuffCol = scaleRGB(b.c2, 0.8);
      g.vNeck = 0.1 * s;
      g.hemY = bs.hipY - 0.02 * s;
      g.skirt = { top: bs.hipY + 0.1 * T, hem: bs.crotchY - 0.04 * s, flare: 0.06, col: b.c1, trim: scaleRGB(b.c1, 0.75), metal: false, split: false, strips: true };
      break;
    case 'apron':
      g.off = 0.007 * s;
      g.sleeveEnd = 0.55;
      g.cuffCol = scaleRGB(b.c1, 0.85);
      g.vNeck = 0.06 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.1 * T, hem: bs.crotchY - 0.04 * s, flare: 0.05, col: b.c1, trim: null, metal: false, split: false, strips: false };
      break;
    case 'doublet':
      g.off = 0.012 * s;
      g.sleeveEnd = 0.97;
      g.puff = true;
      g.cuffCol = b.c2;
      g.neckY = bs.shoulderY + 0.05 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.crotchY - 0.03 * s, flare: 0.12, col: b.c1, trim: b.c2, metal: false, split: false, strips: false };
      g.colorFn = (x, _y, _z, a) => {
        if (Math.cos(a) > 0 && Math.abs(x) < 0.006 * s) return b.c2;
        return null;
      };
      break;
    case 'gambeson':
      g.off = 0.022 * s;
      g.sleeveEnd = 0.97;
      g.sleeveOff = 0.012 * s;
      g.cuffCol = b.c2;
      g.neckY = bs.shoulderY + 0.05 * s;
      g.hemY = bs.hipY;
      g.quilted = true;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.hipY - 0.45 * (bs.hipY - bs.kneeY), flare: 0.06, col: b.c1, trim: b.c2, metal: false, split: true, strips: false };
      break;
    case 'leather_armor':
      g.off = 0.018 * s;
      g.sleeveEnd = 0.97;
      g.sleeveCol = rgb('#6a5a48');
      g.cuffCol = null;
      g.neckY = bs.shoulderY + 0.04 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.1 * T, hem: bs.hipY - 0.42 * (bs.hipY - bs.kneeY), flare: 0.08, col: b.c1, trim: b.c2, metal: false, split: false, strips: true };
      break;
    case 'chainmail':
      g.off = 0.015 * s;
      g.sleeveEnd = 0.5;
      g.metalTorso = true;
      g.cuffCol = null;
      g.underEnd = 0.97;
      g.underCol = b.c2;
      g.neckY = bs.shoulderY + 0.05 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.hipY - 0.48 * (bs.hipY - bs.kneeY), flare: 0.08, col: b.c1, trim: null, metal: true, split: true, strips: false };
      break;
    case 'chain_mail_heavy':
      // Kettenpanzer: lange Ärmel bis zum Handgelenk, Saum bis zum Knie, Schulterplatten (Extras)
      g.off = 0.02 * s;
      g.sleeveEnd = 0.93;
      g.sleeveOff = 0.009 * s;
      g.metalTorso = true;
      g.cuffCol = null;
      g.underEnd = 0.97;
      g.underCol = b.c2;
      g.neckY = bs.shoulderY + 0.055 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.kneeY + 0.02 * s, flare: 0.1, col: b.c1, trim: null, metal: true, split: true, strips: false };
      break;
    case 'scale_mail':
      // Schuppenpanzer: Schuppen auf Rumpf, Halbärmeln und geschlitztem Schurz über gepolstertem Unterkleid
      g.off = 0.02 * s;
      g.sleeveEnd = 0.45;
      g.sleeveOff = 0.008 * s;
      g.scaleTorso = true;
      g.cuffCol = null;
      g.underEnd = 0.97;
      g.underCol = b.c2;
      g.neckY = bs.shoulderY + 0.045 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.12 * T, hem: bs.hipY - 0.6 * (bs.hipY - bs.kneeY), flare: 0.1, col: b.c1, trim: null, metal: false, split: true, strips: false, scales: true };
      break;
    case 'studded_leather':
      g.off = 0.019 * s;
      g.sleeveEnd = 0.97;
      g.sleeveCol = b.c2;
      g.cuffCol = null;
      g.neckY = bs.shoulderY + 0.04 * s;
      g.hemY = bs.hipY;
      g.skirt = { top: bs.hipY + 0.1 * T, hem: bs.hipY - 0.45 * (bs.hipY - bs.kneeY), flare: 0.08, col: b.c1, trim: b.c2, metal: false, split: false, strips: true };
      break;
    default:
      g.sleeveEnd = 0.9;
  }
  // Gürtelhöhe und Stofflichkeit je Art; Schoß und Rock setzen genau am Gürtel an
  const fit: Record<string, [number, number, number, number]> = {
    // Gürtel (Anteil am Rumpf bzw. −1 = Taille), Falten, Bausch (·s), glatte Vorderseite (Winkel)
    shirt: [0.14, 1, 0.011, 0.22],
    tunic: [0.2, 1, 0.012, 0.2],
    robe: [0.2, 0.9, 0.012, 0.3],
    vestment: [0.2, 0.9, 0.012, 0.95],
    dress: [-1, 0.45, 0, 0.5],
    apron: [-1, 1, 0.003, 0.75],
    doublet: [0.14, 0.45, 0.003, 0.3],
    jerkin: [0.2, 0.35, 0.002, 0.3],
  };
  const f = fit[b.kind];
  g.soft = f ? f[1] : 0;
  g.blouse = f ? f[2] * s : 0;
  g.flat = f ? f[3] : 0;
  g.beltY = f ? (f[0] < 0 ? bs.waistY : bs.hipY + f[0] * T) : bs.hipY + 0.2 * T;
  if (g.skirt) {
    g.skirt.top = g.beltY;
    g.hemY = g.beltY - 0.004 * s;
  }
  return g;
}

export function deriveLegs(bs: BodySpec, o: Outfit): LegWear {
  const s = bs.s;
  if (!o.legs) return { col: rgb('#d6ccb6'), off: 0.004 * s, end: 0.32, kind: 'underpants' };
  if (o.legs.kind === 'leggings') return { col: o.legs.c1, off: 0.0035 * s, end: 1, kind: 'leggings' };
  return { col: o.legs.c1, off: 0.009 * s, end: 1, kind: 'trousers' };
}

