import * as THREE from 'three';
import { G_MATTE, SURF, hash3, mix, rgb, scaleRGB, smoothstep, type MeshBuilder, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import { HeadShape, PI, SKIN_HEAD, gauss, setRGB, warpedSamples } from './head_shape';
import { buildBrows, buildEyes, eyeFrame } from './head_eyes';
import { buildEars, buildMarkings, buildMouth, buildTusks, lipShape, mouthAnchors, mouthSlot } from './head_face';
import { buildHair, hairStyleParams, hairVolume, hairline } from './hair';
import { buildBeard } from './hair_beard';
import { buildDragonHead, buildGoggles, buildHorns } from './head_race';
import { buildHeadwear, type HeadwearSpec } from './head_wear';

/**
 * Kopfaufbau der Figuren (alle zehn Völker): Schädel/Gesicht mit Nase, Augen, Brauen, Mund, Ohren, Bemalung, Haare, Bart,
 * Hörner, Brille und Kopfbedeckung. Die Detailstufe kommt aus `mb.detail` (0 Fern, 1 Mittel, 2 Fein); die
 * Gesichtsknoten (Rückgabe) sind in allen Stufen gleich. Oberflächenkanäle (SURF) werden je Teil gesetzt.
 *
 * Aufteilung: head_sculpt.ts (Skulptur), head_shape.ts (Kopfform, Hautgewichte), head_eyes.ts, head_face.ts, hair.ts, hair_beard.ts,
 * head_race.ts (Hörner, Drachenkopf, Brille), head_wear.ts (Kopfbedeckungen).
 */

export { HeadShape } from './head_shape';
export type { HeadwearSpec } from './head_wear';

/** Dreiecke je Teil des zuletzt gebauten Kopfes (Diagnose) */
export const headStats = { eyes: 0, face: 0, hair: 0, skull: 0, brows: 0, mouth: 0, ears: 0, marks: 0, beard: 0, extras: 0, total: 0 };

export interface HeadBuildResult {
  shape: HeadShape;
  mouth: THREE.Vector3;
  /** Drehpunkt der Lider (Mittelpunkt beider Augäpfel, x = 0) */
  eyeCenter: THREE.Vector3;
  /** Gesichtsknoten für die Mimik (Figurenraum) */
  face: FaceAnchors;
}

/** Drehpunkte der Gesichtsknochen (Figurenraum) und Ruheblickrichtung der Augen */
export interface FaceAnchors {
  browL: THREE.Vector3;
  browR: THREE.Vector3;
  mouthL: THREE.Vector3;
  mouthR: THREE.Vector3;
  eyeL: THREE.Vector3;
  eyeR: THREE.Vector3;
  eyeDirL: THREE.Vector3;
  eyeDirR: THREE.Vector3;
  /** Kopfmaßstab relativ zum Menschenkopf */
  k: number;
  hasBrows: boolean;
  hasLips: boolean;
}

function emptyAnchors(hs: HeadShape): FaceAnchors {
  const z = () => new THREE.Vector3();
  return { browL: z(), browR: z(), mouthL: z(), mouthR: z(), eyeL: z(), eyeR: z(), eyeDirL: new THREE.Vector3(0, 0, 1), eyeDirR: new THREE.Vector3(0, 0, 1), k: hs.k, hasBrows: false, hasLips: false };
}

export function buildHead(mb: MeshBuilder, bs: BodySpec, hw: HeadwearSpec | null): HeadBuildResult {
  const hs = new HeadShape(bs);
  const k = hs.k;
  const race = bs.race.id;
  const hairStyle = race === 'dragonborn' ? 'none' : bs.app.hairStyle;
  const beard = bs.app.beardStyle;
  const cover = hw ? hw.kind : '';
  const dragon = hs.dragon;
  const prevSurf = mb.surface;

  // ── Mundposition (Animator: Trinken/Essen)
  const mouthP = hs.point(0, hs.mouthPh, new THREE.Vector3());
  const anchors = emptyAnchors(hs);

  mb.surface = bs.scaled ? SURF.scales : SURF.skin;
  const tStart = mb.triangleCount();
  let tMark = tStart;
  const mark = (): number => {
    const t = mb.triangleCount();
    const d = t - tMark;
    tMark = t;
    return d;
  };
  const tint = dragon ? null : faceColor(mb, bs, hs, hairStyle, beard, cover);
  if (tint) buildSkull(mb, hs, tint);
  else buildDragonHead(mb, bs, hs, anchors);
  headStats.skull = mark();

  buildEyes(mb, bs, hs, anchors, tint);
  headStats.eyes = mark();
  headStats.brows = headStats.mouth = headStats.ears = headStats.marks = 0;
  if (!dragon) {
    buildBrows(mb, bs, hs, anchors);
    headStats.brows = mark();
    if (mb.detail > 0) buildMouth(mb, bs, hs, anchors);
    else mouthAnchors(bs, hs, anchors);
    if (race === 'orc') buildTusks(mb, bs, hs);
    headStats.mouth = mark();
    buildEars(mb, bs, hs, cover);
    headStats.ears = mark();
    buildMarkings(mb, bs, hs);
    headStats.marks = mark();
  }
  headStats.face = headStats.brows + headStats.mouth + headStats.ears + headStats.marks;

  // ── Haare / Bart
  if (hairStyle !== 'none' && hairStyle !== 'bald') buildHair(mb, bs, hs, hairStyle, cover);
  headStats.hair = mark();
  if (beard !== 'none' && beard !== 'stubble' && !dragon) buildBeard(mb, bs, hs, beard);
  headStats.beard = mark();

  // ── Hörner
  if (bs.race.features.horns) buildHorns(mb, bs, hs);

  // ── Gnom-Brille
  if (race === 'gnome' && bs.optS('goggles', 'none') === 'brass' && cover !== 'helm' && cover !== 'hood') {
    const hv = hairStyle === 'bald' || hairStyle === 'mohawk' ? 0 : Math.max(0.006 * k, hairVolume(hairStyle, bs, k) * 0.85);
    buildGoggles(mb, bs, hs, hv);
  }

  // ── Kopfbedeckung
  if (hw) buildHeadwear(mb, bs, hs, hw, hairStyle);
  headStats.extras = mark();
  headStats.total = mb.triangleCount() - tStart;

  mb.surface = prevSurf;
  const ef = eyeFrame(hs, 1, bs);
  return { shape: hs, mouth: mouthP, eyeCenter: new THREE.Vector3(0, ef.E.y, ef.E.z), face: anchors };
}

// ───────────────────────────── Schädel / Gesichtshaut ─────────────────────────────

/** Abtastwinkel des Schädels je Stufe (Gesicht dichter) */
function skullSamples(mb: MeshBuilder, hs: HeadShape): { ph: number[]; th: number[] } {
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

/** Glocke im Maß des Menschenkopfs (Meter) */
function spot(p: THREE.Vector3, x: number, y: number, z: number, r: number): number {
  return gauss(Math.abs(p.x) - x, p.y - y, p.z - z, r);
}

const _rp = new THREE.Vector3();

/** Hautfarbe je Kopfstelle (Winkel): Schädel und Lider nutzen dieselbe Funktion, damit Übergänge unsichtbar sind */
export type FaceColor = (th: number, ph: number, out: RGB) => void;

function faceColor(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, hairStyle: string, beard: string, cover: string): FaceColor {
  const race = bs.race.id;
  const det = mb.detail;
  const fine = det === 2;
  const s = hs.sculpt!;
  const fem = bs.female;
  // ── Hautfarben: Stirn heller und gelblicher, Mittelgesicht durchbluteter, Kieferpartie kühler
  const fantasy = race === 'orc' || race === 'tiefling';
  const red = fantasy ? mix(bs.skin, scaleRGB(bs.skin, 0.62), 0.8) : mix(bs.skin, rgb('#c4473c'), 0.6);
  const blushAmt = (fantasy ? 0.3 : 0.26) + (race === 'halfling' ? bs.opt('cheeks', 0.5) * 0.45 : 0) + (race === 'gnome' ? 0.16 : 0) + (race === 'dwarf' ? 0.14 : 0) + (fem ? 0.05 : 0);
  const light = mix(bs.skin, [1, 0.94, 0.84], 0.14);
  const cool = mix(bs.skin, fantasy ? scaleRGB(bs.skin, 0.8) : rgb('#6f7a86'), fem ? 0.05 : 0.12);
  const shade = mix(scaleRGB(bs.skin, 0.6), fantasy ? scaleRGB(bs.skin, 0.45) : rgb('#6e2f2c'), 0.35);
  const nostril = mix(scaleRGB(bs.skin, 0.22), rgb('#2a0e0b'), 0.5);
  const stubble = beard !== 'none' && beard !== 'mustache' && beard !== 'goatee';
  const stubbleCol = mix(bs.skin, bs.hair, 0.42);
  const shaved = hairStyle === 'mohawk' || hairStyle === 'topknot';
  const shavedCol = mix(bs.skin, bs.hair, 0.4);
  const bald = hairStyle === 'none' || hairStyle === 'bald' || cover === 'hood';
  // Kopfhaut unter der Frisur trägt die Haarfarbe: nirgends blitzt Haut durch die Strähnen
  const scalpCol = scaleRGB(bs.hair, 0.5);
  const scalpLine = bald || shaved ? null : hairStyleParams(hairStyle, bs, hs.k).hl;
  const L = det === 0 ? lipShape(bs, hs) : null;
  return (th, ph, out) => {
    const p = hs.refPoint(th, ph, _rp);
    const front = smoothstep(-0.01, 0.045, p.z);
    let c = mix(bs.skin, light, smoothstep(0.02, 0.05, p.y) * front * 0.7);
    if (!stubble) c = mix(c, cool, smoothstep(-0.055, -0.085, p.y) * front);
    // Durchblutung: Wangen, Nasenspitze, Kinn
    c = mix(c, red, Math.min(0.75, blushAmt * (spot(p, 0.04, -0.034, 0.058, 0.026) + 0.35 * spot(p, 0.02, -0.036, 0.09, 0.016))));
    c = mix(c, red, (race === 'dwarf' || race === 'gnome' ? 0.42 : 0.22) * spot(p, 0, s.noseTipY, s.noseTipZ, s.noseTipR * 1.7));
    c = mix(c, red, 0.12 * spot(p, 0, -0.1, 0.085, 0.017));
    if (det > 0) {
      // Augenhöhle: Schatten über dem Lid und zur Nasenwurzel, warmer Rand unter dem Auge
      c = mix(c, shade, (fem ? 0.42 : 0.3) * spot(p, s.ex + 0.002, s.ey + 0.0125, s.ez + s.er * 0.8, 0.0125));
      c = mix(c, shade, 0.3 * spot(p, s.ex - 0.0145, s.ey + 0.006, 0.078, 0.0075));
      c = mix(c, red, 0.2 * spot(p, s.ex, s.ey - 0.0135, 0.077, 0.009));
      // Nase: Flanken und Flügelfurche dunkler, Rücken heller
      c = mix(c, light, 0.5 * spot(p, 0, -0.018, 0.093, 0.011));
      c = mix(c, shade, 0.14 * spot(p, 0.0125, -0.018, 0.08, 0.011));
      c = mix(c, shade, 0.4 * spot(p, s.alaX + s.alaR * 1.05, s.noseTipY - 0.002, s.noseTipZ - 0.017, 0.0055));
      c = mix(c, nostril, Math.min(1, 1.35 * spot(p, s.alaX * 0.52, s.noseTipY - 0.0042 - s.alaR * 0.62, s.noseTipZ - 0.0075, s.alaR * 0.5)));
      // unter der Unterlippe
      c = mix(c, shade, 0.26 * gauss(p.x * 0.6, p.y - s.mouthY + 0.0145, p.z - 0.088, 0.008));
    }
    // unter dem Kiefer
    c = mix(c, shade, 0.5 * smoothstep(-0.09, -0.118, p.y) * smoothstep(0.075, 0.03, p.z));
    // Bartschatten (Schnurrbart-, Kinn- und Kieferzone, Mund frei)
    if (stubble && p.z > -0.02) {
      const jaw = smoothstep(-0.032, -0.062, p.y + 0.35 * Math.max(0, Math.abs(p.x) - 0.045)) * smoothstep(-0.02, 0.012, p.z);
      const mouth = gauss(p.x * 0.75, p.y - s.mouthY, 0, 0.0085);
      const noise = fine ? 0.8 + 0.2 * hash3(p.x * 900, p.y * 900, p.z * 900) : 0.9;
      c = mix(c, stubbleCol, jaw * (1 - mouth) * noise * (beard === 'stubble' ? 0.72 : 0.9));
    }
    if (shaved) {
      const line = hairline({ front: 0.86, temple: 1.12, side: 1.5, back: 2.2 }, th);
      c = mix(c, shavedCol, smoothstep(line + 0.07, line - 0.07, ph) * 0.92);
    } else if (scalpLine) {
      const line = hairline(scalpLine, th);
      c = mix(c, scalpCol, smoothstep(line + 0.05, line - 0.05, ph));
    }
    // Fern: Lippen nur als Farbe
    if (L && p.z > 0.05) {
      const q = th / L.w;
      if (Math.abs(q) < 1.05 && ph > L.upper(q) - 0.02 && ph < L.lower(q) + 0.02) c = mix(c, bs.lips, 0.75);
    }
    setRGB(out, c);
  };
}

function buildSkull(mb: MeshBuilder, hs: HeadShape, colorAt: FaceColor): void {
  const fine = mb.detail === 2;
  const { ph: PH, th: TH } = skullSamples(mb, hs);
  const rows = PH.length;
  const cols = TH.length;
  const base = mb.idx[G_MATTE].length;
  mb.grid(
    rows,
    cols,
    true,
    (i, j, out) => {
      hs.point(TH[j], PH[i], out);
    },
    {
      normal: (i, j, out) => {
        hs.normal(TH[j], PH[i], out);
      },
      skin: fine ? (i, j) => hs.skinAtAngles(TH[j], PH[i]) : SKIN_HEAD,
      color: (i, j, _x, _y, _z, out) => colorAt(TH[j], PH[i], out),
      shadeBottom: 0.08,
    },
  );
  // ── Mundschlitz: Haut hinter den Lippen öffnen (nur fein; die Lippen überdecken den Rand)
  if (fine) {
    const I = mb.idx[G_MATTE];
    const C = cols + 1;
    const cells = (rows - 1) * (C - 1);
    if (I.length - base === cells * 6) {
      const slot = mouthSlot(hs);
      const keep: number[] = [];
      for (let i = 0; i < rows - 1; i++) {
        const phc = (PH[i] + PH[i + 1]) / 2;
        const inRow = phc > slot.ph0 && phc < slot.ph1;
        for (let j = 0; j < C - 1; j++) {
          const th0 = TH[j];
          const th1 = j + 1 < cols ? TH[j + 1] : TH[0] + PI * 2;
          const thc = (th0 + th1) / 2;
          if (inRow && Math.abs(thc) < slot.th) continue;
          const o = base + (i * (C - 1) + j) * 6;
          for (let q = 0; q < 6; q++) keep.push(I[o + q]);
        }
      }
      I.length = base;
      for (let q = 0; q < keep.length; q++) I.push(keep[q]);
    }
  }
}
