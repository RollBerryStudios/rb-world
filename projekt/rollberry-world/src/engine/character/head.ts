import * as THREE from 'three';
import { G_MATTE, G_SCALES, SURF, mix, rgb, smoothstep, type MeshBuilder, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import { HeadShape, PI, SKIN_HEAD, gauss, setRGB, warpedSamples } from './head_shape';
import { buildBrows, buildEyes, eyeFrame } from './head_eyes';
import { buildEars, buildMarkings, buildMouth, buildNose, buildTusks, lipShape, mouthAnchors, mouthSlot } from './head_face';
import { buildHair, hairVolume } from './hair';
import { buildBeard } from './hair_beard';
import { buildDragonHead, buildGoggles, buildHorns } from './head_race';
import { buildHeadwear, type HeadwearSpec } from './head_wear';

/**
 * Kopfaufbau der Figuren (alle zehn Völker): Schädel/Gesicht, Augen, Brauen, Nase, Mund, Ohren, Bemalung, Haare, Bart,
 * Hörner, Brille und Kopfbedeckung. Die Detailstufe kommt aus `mb.detail` (0 Fern, 1 Mittel, 2 Fein); die
 * Gesichtsknoten (Rückgabe) sind in allen Stufen gleich. Oberflächenkanäle (SURF) werden je Teil gesetzt.
 *
 * Aufteilung: head_shape.ts (Kopfform, Hautgewichte), head_eyes.ts, head_face.ts, hair.ts, hair_beard.ts,
 * head_race.ts (Hörner, Drachenkopf, Brille), head_wear.ts (Kopfbedeckungen).
 */

export { HeadShape } from './head_shape';
export type { HeadwearSpec } from './head_wear';

/** Dreiecke je Teil des zuletzt gebauten Kopfes (Diagnose) */
export const headStats = { eyes: 0, face: 0, hair: 0, skull: 0, brows: 0, nose: 0, mouth: 0, ears: 0, marks: 0, beard: 0, extras: 0, total: 0 };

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
  if (!dragon) buildSkull(mb, bs, hs, hairStyle, beard);
  else buildDragonHead(mb, bs, hs, anchors);
  headStats.skull = mark();

  buildEyes(mb, bs, hs, anchors);
  headStats.eyes = mark();
  headStats.brows = headStats.nose = headStats.mouth = headStats.ears = headStats.marks = 0;
  if (!dragon) {
    buildBrows(mb, bs, hs, anchors);
    headStats.brows = mark();
    buildNose(mb, bs, hs);
    headStats.nose = mark();
    if (mb.detail > 0) buildMouth(mb, bs, hs, anchors);
    else mouthAnchors(bs, hs, anchors);
    if (race === 'orc') buildTusks(mb, bs, hs);
    headStats.mouth = mark();
    buildEars(mb, bs, hs, cover);
    headStats.ears = mark();
    buildMarkings(mb, bs, hs);
    headStats.marks = mark();
  }
  headStats.face = headStats.brows + headStats.nose + headStats.mouth + headStats.ears + headStats.marks;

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

/** Abtastwinkel des Schädels je Stufe (Gesicht dichter); Ergebnis wird je Stufe zwischengespeichert */
function skullSamples(mb: MeshBuilder, hs: HeadShape): { ph: number[]; th: number[] } {
  if (mb.detail === 0) {
    const ph: number[] = [];
    const th: number[] = [];
    for (let i = 0; i <= 7; i++) ph.push((i / 7) * PI);
    for (let j = 0; j < 10; j++) th.push((j / 10) * PI * 2 - PI);
    return { ph, th };
  }
  const fine = mb.detail === 2;
  const nPh = fine ? 24 : 15;
  const nTh = fine ? 32 : 20;
  const aPh = fine ? 1.9 : 0.7;
  const aTh = fine ? 2.3 : 0.8;
  const ph = warpedSamples(nPh, 0, PI, (a) => 1 + aPh * Math.exp(-Math.pow((a - 1.95) / 0.55, 2)));
  const thAll = warpedSamples(nTh, -PI, PI, (a) => 1 + aTh * Math.exp(-Math.pow(a / 0.95, 2)));
  if (fine) {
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

function buildSkull(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, hairStyle: string, beard: string): void {
  const race = bs.race.id;
  const det = mb.detail;
  const fine = det === 2;
  const skinGroup = bs.scaled ? G_SCALES : G_MATTE;
  const skinTile = bs.scaled ? 0.05 : 0;
  // ── Hautfarben
  const blushAmt = 0.15 + (race === 'halfling' ? bs.opt('cheeks', 0.5) * 0.55 : 0) + (race === 'gnome' ? 0.18 : 0) + (bs.female ? 0.06 : 0);
  const blushCol = mix(bs.skin, rgb('#d65f55'), 0.55);
  const stubble = beard === 'stubble' || (beard !== 'none' && beard !== 'mustache' && beard !== 'goatee');
  const stubbleCol = mix(bs.skin, bs.hair, 0.35);
  const mohawk = hairStyle === 'mohawk' || hairStyle === 'topknot';
  const shavedCol = mix(bs.skin, bs.hair, 0.28);
  const shadowCol: RGB = bs.scaled ? mix(bs.skin, [0, 0, 0], 0.25) : mix(bs.skin, rgb('#5a3a40'), 0.22);
  const L = det === 0 ? lipShape(bs, hs) : null;
  const ex = Math.sin(hs.eyeTh), ey = Math.cos(hs.eyePh);
  const { ph: PH, th: TH } = skullSamples(mb, hs);
  const rows = PH.length;
  const cols = TH.length;
  const colorAt = (th: number, ph: number, out: RGB) => {
    const sp = Math.sin(ph);
    const dx = sp * Math.sin(th), dy = Math.cos(ph), dz = sp * Math.cos(th);
    const ax = Math.abs(dx);
    let c = bs.skin;
    // Wangenröte
    const bl = blushAmt * gauss(ax - ex - 0.05, dy + 0.3, dz - 0.8, 0.3);
    if (bl > 0.01) c = mix(c, blushCol, Math.min(0.7, bl));
    // Augenhöhlen: Lidfalte unter der Braue und leichte Schatten unter den Augen
    if (det > 0 && dz > 0.3) {
      const up = gauss(ax - ex, (dy - ey - 0.13) * 1.4, dz - 0.86, 0.17);
      const under = gauss(ax - ex * 1.05, (dy - ey + 0.15) * 1.6, dz - 0.88, 0.14);
      c = mix(c, shadowCol, 0.42 * up + 0.22 * under);
    }
    // Nasenrücken heller, Lippen-/Kinnpartie leicht wärmer
    if (fine && dz > 0.5) {
      c = mix(c, mix(bs.skin, [1, 0.95, 0.9], 0.35), 0.25 * gauss(dx * 2.2, dy - ey + 0.15, dz - 1, 0.25));
      c = mix(c, blushCol, 0.1 * gauss(dx * 0.9, dy + 0.62, dz - 0.85, 0.22));
    }
    // Bartschatten
    if (stubble && dy < -0.25 && dz > -0.2) {
      const w = smoothstep(-0.25, -0.5, dy) * smoothstep(-0.2, 0.2, dz) * (beard === 'stubble' ? 0.75 : 0.9);
      const mouthHole = gauss(dx, dy + 0.58, dz - 0.85, 0.16);
      c = mix(c, stubbleCol, w * (1 - mouthHole));
    }
    if (mohawk && dy > -0.1 && ax > 0.22) c = mix(c, shavedCol, smoothstep(-0.1, 0.25, dy) * 0.9);
    // Nasenrücken bei Zwergen rötlich
    if (race === 'dwarf') c = mix(c, blushCol, gauss(dx, dy + 0.25, dz - 1, 0.25) * 0.25);
    // Fern: Lippen und Brauen nur als Farbe
    if (L && dz > 0.5) {
      const s = th / L.w;
      if (Math.abs(s) < 1.05) {
        const inLip = ph > L.upper(s) - 0.02 && ph < L.lower(s) + 0.02 ? 1 : 0;
        c = mix(c, bs.lips, inLip * 0.75);
      }
    }
    setRGB(out, c);
  };
  const base = mb.idx[skinGroup].length;
  mb.grid(
    rows,
    cols,
    true,
    (i, j, out) => {
      hs.point(TH[j], PH[i], out);
    },
    {
      group: skinGroup,
      uvTile: skinTile,
      skin: fine ? (i, j) => hs.skinAtAngles(TH[j], PH[i]) : SKIN_HEAD,
      color: (i, j, _x, _y, _z, out) => colorAt(TH[j], PH[i], out),
      shadeBottom: 0.12,
    },
  );
  // ── Mundschlitz: Haut hinter den Lippen öffnen (nur fein; die Lippen überdecken den Rand)
  if (fine) {
    const I = mb.idx[skinGroup];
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
