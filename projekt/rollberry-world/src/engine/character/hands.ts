import * as THREE from 'three';
import { polyK } from './body_detail';
import { MeshBuilder, SURF, mix, rgb, scaleRGB, skin1, type RGB, type SkinW } from './meshBuilder';
import { handMesh, handShape } from './hand_shape';
import type { BodyBuildCtx } from './body';
import { B, fingerBone } from './rig';

/**
 * Hände je Detailstufe (mb.detail):
 *  0 Fern  – Fäustling (Handteller, Fingerblock, Daumen; starr am Handknochen), ≈ 80 Dreiecke je Hand
 *  1 Mittel – durchgehend modellierte Hand mit vier Fingern und Daumen an den Fingerknochen, ≈ 350 Dreiecke je Hand
 *  2 Fein  – dazu Gelenkfalten, Ballen, Handlinien, Nägel (Drachenblütige: Krallen), ≈ 2 k Dreiecke je Hand
 * Form und Netz: hand_shape.ts (einmal je Handverhältnis berechnet, dann je Figur nur noch übertragen).
 * Jeder Finger hat drei Knochen (Grund-, Mittel-, Endglied – Drehachse z quer zur Hand), der Daumen zwei; die Ruhelage
 * ist die gestreckte Hand (Posen: hands_pose.ts, Griffe: hands_grip.ts).
 * Handraum: Ursprung Handgelenk, x in die Handfläche, y nach oben (Finger hängen nach −y), z nach vorn (Daumenseite).
 */

export function buildHandsTiered(mb: MeshBuilder, c: BodyBuildCtx): void {
  const { bs } = c;
  const d = mb.detail;
  const prevSurf = mb.surface;
  mb.surface = bs.scaled ? SURF.scales : SURF.skin;
  for (const side of [1, -1]) {
    if (d === 0) mitten(mb, c, side);
    else hand(mb, c, side, d === 2);
  }
  mb.surface = prevSurf;
}

/** Handraum → Figurenraum (Ruhelage) */
function makeHP(bs: BodyBuildCtx['bs'], side: number) {
  const W = bs.bones[side === 1 ? B.L_HAND : B.R_HAND];
  const z0 = bs.hand.z0;
  return (x: number, y: number, z: number, out = new THREE.Vector3()) => out.set(W.x - side * x, W.y + y, W.z + z0 + z);
}

// ───────────────────────────── Fern: Fäustling ─────────────────────────────

function mitten(mb: MeshBuilder, c: BodyBuildCtx, side: number): void {
  const { bs } = c;
  const H = bs.hand;
  const hl = H.hl, hw = H.hw, th = H.th;
  const sk = skin1(side === 1 ? B.L_HAND : B.R_HAND);
  const HP = makeHP(bs, side);
  const opt = { group: c.skinGroup, uvTile: c.skinTile, skin: sk, color: bs.skin };
  const X = new THREE.Vector3(1, 0, 0);
  // Handteller + Fingerblock in einem Zug (leicht zur Handfläche gekrümmt)
  const path = [HP(0, 0.01 * bs.s, 0), HP(0.002 * bs.s, -hl * 0.4, 0), HP(0.01 * bs.s, -hl * 0.72, 0), HP(0.03 * bs.s, -hl * 0.86, 0)];
  mb.sweep(path, [[hw * 0.36, th * 0.85], [hw * 0.5, th], [hw * 0.46, th * 0.75], [hw * 0.36, th * 0.6]], 6, { ...opt, up: v(0, 0, 1), capEnd: true, n: 2.6, shadeBottom: 0.1 });
  void X;
  // Daumen
  const t = H.thumb;
  mb.sweep([HP(t[0], t[1], t[2]), HP(t[0] + 0.012 * bs.s, -hl * 0.3, hw * 0.5), HP(t[0] + 0.022 * bs.s, -hl * 0.46, hw * 0.44)], [[th * 0.9, th * 0.8], [th * 0.75, th * 0.7], [th * 0.6, th * 0.55]], 4, { ...opt, capEnd: true });
}

function v(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

// ───────────────────────────── Mittel / Fein: Hand mit Fingern ─────────────────────────────

/** Teilung des Handgelenkrings = Teilung des Unterarms (siehe buildArms; Rüstungsärmel sind gröber geteilt) */
const wristCols = (c: BodyBuildCtx, fine: boolean): number => (!fine ? 9 : c.g.metalTorso || c.g.scaleTorso ? 18 : 24);

function hand(mb: MeshBuilder, c: BodyBuildCtx, side: number, fine: boolean): void {
  const { bs } = c;
  const H = bs.hand;
  const HB = side === 1 ? B.L_HAND : B.R_HAND;
  const F0 = side === 1 ? B.L_FING : B.R_FING;
  const FA = side === 1 ? B.L_FARM : B.R_FARM;
  const HP = makeHP(bs, side);
  const dragon = bs.scaled;
  const skin = bs.skin;
  const hl = H.hl;
  // Handgelenkring genau wie die letzte Reihe des Unterarms (armPoint: Radius × Polygonausgleich, z × 1,02)
  const cols = wristCols(c, fine);
  const rw = (bs.rWrist * polyK(cols)) / polyK(9);
  const m = handMesh(
    { hw: H.hw / hl, th: H.th / hl, fr: H.fr / hl, mcp: H.mcp / hl, pip: H.pip / hl, z0: H.z0 / hl, rw: rw / hl, rz: (rw * 1.02) / hl, thumb: [H.thumb[0] / hl, H.thumb[1] / hl, H.thumb[2] / hl], claws: dragon },
    fine, cols,
  );
  // Handfläche heller/rosiger, Handrücken etwas dunkler; Röte an Knöcheln und Kuppen
  const palmCol: RGB = dragon ? mix(skin, bs.belly, 0.55) : mix(scaleRGB(skin, 1.04), rgb('#f0bca8'), 0.22);
  const backCol: RGB = scaleRGB(skin, 0.98);
  const rose: RGB = dragon ? scaleRGB(skin, 0.88) : mix(skin, rgb('#c4665a'), 0.32);
  // Nagelbett: Hauttöne rosig, grüne/graue Haut dunkler und hornig
  const bed: RGB = skin[0] > skin[1] * 1.08 ? mix(skin, rgb('#e2988c'), 0.34) : mix(scaleRGB(skin, 0.62), rgb('#6a5a48'), 0.35);
  const nails: RGB[] = [bed, bed, mix(bed, rgb('#f4dccf'), 0.22), mix(bed, rgb('#f0dfca'), 0.4)];
  const n = m.pos.length / 3, first = mb.vcount;
  const p = new THREE.Vector3();
  const surf = mb.surface;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3, i4 = i * 4;
    HP(m.pos[i3] * hl, m.pos[i3 + 1] * hl, m.pos[i3 + 2] * hl, p);
    let col: RGB;
    if (i >= m.nailFrom) {
      // Nagelplatte glatt und feucht glänzend, nur der freie Rand ist Horn
      mb.surface = m.tint[i4 + 3] === 3 ? SURF.horn : SURF.lip;
      col = nails[m.tint[i4 + 3]];
    } else col = mix(mix(backCol, palmCol, m.tint[i4]), rose, m.tint[i4 + 1]);
    const w1 = m.w[i3], w2 = m.w[i3 + 1], w3 = m.w[i3 + 2];
    const sk: SkinW = i < cols ? skin1(FA) : { b0: HB, b1: F0 + m.bone[i3], b2: F0 + m.bone[i3 + 1], b3: F0 + m.bone[i3 + 2], w1, w2, w3 };
    // Texturlage quer/längs in Metern wie bei den Netzen des Rumpfes
    const u = (m.pos[i3 + 2] + m.pos[i3] * 0.7) * hl, v = -m.pos[i3 + 1] * hl;
    mb.vertex(p.x, p.y, p.z, -side * m.nor[i3], m.nor[i3 + 1], m.nor[i3 + 2], scaleRGB(col, m.tint[i4 + 2]), u / c.skinTile, v / c.skinTile, sk);
  }
  mb.surface = surf;
  // links gespiegelt: Umlaufsinn drehen
  for (let i = 0; i < m.idx.length; i += 3) {
    const a = first + m.idx[i], b = first + m.idx[i + 1], d = first + m.idx[i + 2];
    if (side === 1) mb.tri(c.skinGroup, a, d, b);
    else mb.tri(c.skinGroup, a, b, d);
  }
  if (dragon && fine) claws(mb, bs, side, HP);
}

/** Krallen der Drachenblütigen: gebogene Hornkegel, die aus den Kuppen wachsen */
function claws(mb: MeshBuilder, bs: BodyBuildCtx['bs'], side: number, HP: ReturnType<typeof makeHP>): void {
  const H = bs.hand, hl = H.hl;
  const S = handShape({ hw: H.hw / hl, th: H.th / hl, fr: H.fr / hl, mcp: H.mcp / hl, pip: H.pip / hl, z0: 0, rw: 0.1, rz: 0.1, thumb: [H.thumb[0] / hl, H.thumb[1] / hl, H.thumb[2] / hl], claws: true });
  const col = rgb('#2c2520'), root = rgb('#5a4a3a');
  const prev = mb.surface;
  mb.surface = SURF.horn;
  for (const [f, d] of [...S.fingers, S.thumb].entries()) {
    const r = d.r, t = d.dir(d.L), at = (s: number, back: number): THREE.Vector3 => { const p = d.at(d.L); return HP((p[0] + t[0] * s * r + d.back[0] * back * r) * hl, (p[1] + t[1] * s * r + d.back[1] * back * r) * hl, (p[2] + t[2] * s * r + d.back[2] * back * r) * hl); };
    const R = r * hl;
    mb.sweep([at(-1.0, 0.42), at(-0.75, 0.62), at(-0.1, 0.6), at(0.65, 0.3), at(1.25, -0.25)], [[R * 0.42, R * 0.2], [R * 0.56, R * 0.36], [R * 0.48, R * 0.36], [R * 0.28, R * 0.24], [R * 0.02, R * 0.02]], 7, {
      cols: [root, root, col, col, scaleRGB(col, 1.5)], skin: skin1(fingerBone(side, f, f === 4 ? 1 : 2)), up: new THREE.Vector3(0, 0, 1), capStart: true,
    });
  }
  mb.surface = prev;
}
