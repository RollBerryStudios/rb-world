import * as THREE from 'three';
import { G_GLOW, G_MATTE, G_SCALES, SURF, clamp, hash3, lerp, mix, rgb, scaleRGB, smoothstep, v3, type MeshBuilder, type RGB } from './meshBuilder';
import type { BodySpec } from './proportions';
import { HeadShape, PI, SKIN_BROW, SKIN_EYE, SKIN_HEAD, SKIN_LIDS, lod, setRGB } from './head_shape';
import type { FaceAnchors, FaceColor } from './head';

/**
 * Augen (Augapfel mit Iris/Pupille, Ober- und Unterlid, Wimpern, Glanzlicht) und Augenbrauen.
 *
 * Lider: Das Oberlid ist eine Schale um den Augapfel am Lid-Knochen (LIDS, Drehung um X durch die Augenmitte); das
 * Unterlid sitzt ruhend etwas weiter außen, so gleitet das Oberlid beim Blinzeln dahinter. Öffnung oben + unten
 * (Mitte) bleibt unter dem Lidschluss des Animators (`LID_CLOSE`), damit die Augen ganz schließen.
 */

const tA = new THREE.Vector3();

/**
 * Lidschluss des Animators (Radiant am Lidknochen). Seit 2.5 größer (vorher 0,88): die Lidspalte ist höher, die Augen
 * sind runder und im Gespräch besser zu lesen.
 */
export const LID_CLOSE = 1.0;

export interface EyeFrame {
  /** Augenmitte */
  E: THREE.Vector3;
  /** Ruheblick, oben, rechts (Augenrahmen) */
  F: THREE.Vector3;
  U: THREE.Vector3;
  R: THREE.Vector3;
  /** Augapfelradius */
  r: number;
}

export function eyeFrame(hs: HeadShape, side: number, bs: BodySpec): EyeFrame {
  let r: number;
  const E = new THREE.Vector3();
  if (hs.sculpt) {
    // Lage aus der Skulptur: Augenhöhle und Lidwulst sind um genau diesen Augapfel geformt
    const s = hs.sculpt;
    r = s.er * hs.k;
    E.set(hs.c.x + side * s.ex * s.sx * hs.k, hs.c.y + s.ey * s.sy * hs.k, hs.c.z + s.ez * s.sz * hs.k);
  } else {
    r = 0.0178 * hs.k * bs.style.eye * lerp(0.88, 1.2, bs.face.eyeSize) * (bs.female ? 1.04 : 1);
    hs.point(side * hs.eyeTh, hs.eyePh, E).addScaledVector(hs.normal(side * hs.eyeTh, hs.eyePh, new THREE.Vector3()), -r * 0.4);
  }
  // Ruheblick nur leicht nach außen (bis 2.4: 0,16): beim Blick auf ein Gegenüber stand die Iris sonst im inneren
  // Lidwinkel – die Figur schielte
  const outward = hs.dragon ? 0.55 : 0.09;
  const F = new THREE.Vector3(Math.sin(side * outward), -0.03, Math.cos(outward)).normalize();
  const U = new THREE.Vector3(0, 1, 0).addScaledVector(F, -F.y).normalize();
  const R = new THREE.Vector3().crossVectors(U, F).normalize();
  return { E, F, U, R, r };
}

/** Lidform je Figur (Winkel im Augenrahmen: α Höhe über dem Ruheblick, β seitlich, + = Richtung R) */
interface LidShape {
  /** Oberlidkante in der Mitte, Unterlidkante (negativ) */
  up0: number;
  low0: number;
  /** Lidwinkel innen/außen */
  cIn: number;
  cOut: number;
  /** halbe Lidspaltbreite (Azimut) */
  B: number;
  iris: number;
  pupil: number;
}

function lidShape(hs: HeadShape, bs: BodySpec): LidShape {
  const race = bs.race.id;
  const f = bs.face;
  const elf = race === 'high_elf' || race === 'wood_elf';
  const heavy = f.brow > 0.72 && !bs.female ? 0.04 : 0;
  // Summe aus Ober- und Unterlid (Mitte) < LID_CLOSE → schließt beim Blinzeln vollständig
  const up0 = clamp((bs.female ? 0.47 : 0.45) + (f.eyeSize - 0.5) * 0.08 - heavy - (race === 'orc' ? 0.03 : 0), 0.42, 0.52);
  const low0 = -Math.min(clamp(0.43 + (f.eyeSize - 0.5) * 0.04 + (race === 'gnome' || race === 'halfling' ? 0.01 : 0), 0.33, 0.44), LID_CLOSE - 0.02 - up0);
  const tilt = elf ? 0.11 : race === 'tiefling' || race === 'half_elf' ? 0.07 : race === 'orc' ? -0.02 : 0.03;
  // Iris mit der höheren Lidspalte mitgewachsen: das Oberlid deckt sie weiter leicht an (kein erschrockener Blick)
  const iris = race === 'gnome' || race === 'halfling' ? 0.62 : race === 'orc' ? 0.53 : 0.59;
  return { up0, low0, cIn: -0.07, cOut: -0.03 + tilt, B: 0.9, iris, pupil: race === 'orc' ? 0.19 : 0.235 };
}

/**
 * Lidöffnung einer Figur (Winkel über/unter dem Ruheblick in der Lidmitte). Oberlid + Unterlid bleiben unter dem
 * Lidschluss des Animators (`LID_CLOSE`), sonst bliebe beim Blinzeln ein Spalt.
 */
export function eyeLidAngles(bs: BodySpec): { up: number; low: number; iris: number } {
  const L = lidShape(new HeadShape(bs), bs);
  return { up: L.up0, low: L.low0, iris: L.iris };
}

/** Oberlidkante bei normierter Breite uo (−1 innen … +1 außen) */
function upperEdge(L: LidShape, uo: number): number {
  const c = lerp(L.cIn, L.cOut, (clamp(uo, -1, 1) + 1) / 2);
  const t = Math.min(1, Math.abs(uo + 0.1) / 1.1);
  return c + (L.up0 - c) * Math.pow(1 - t * t, 0.6);
}

function lowerEdge(L: LidShape, uo: number): number {
  const c = lerp(L.cIn, L.cOut, (clamp(uo, -1, 1) + 1) / 2);
  const t = Math.min(1, Math.abs(uo - 0.15) / 1.15);
  return c + (L.low0 - c) * Math.pow(1 - t * t, 0.7);
}

/** Richtung im Augenrahmen */
function eyeDir(fr: EyeFrame, a: number, b: number, out: THREE.Vector3): THREE.Vector3 {
  const ca = Math.cos(a);
  return out.copy(fr.F).multiplyScalar(ca * Math.cos(b)).addScaledVector(fr.R, ca * Math.sin(b)).addScaledVector(fr.U, Math.sin(a));
}

/**
 * Punkt einer Lidschale: Lidkante (Höhe a, seitlich b) um die Querachse R um `roll` weitergedreht – so wie sich das
 * Lid beim Blinzeln bewegt. Dadurch hat die Schale keinen Pol und deckt beim Schließen lückenlos.
 */
function lidPoint(fr: EyeFrame, a: number, b: number, roll: number, rad: number, out: THREE.Vector3): THREE.Vector3 {
  const ca = Math.cos(a);
  const vF = ca * Math.cos(b), vU = Math.sin(a), vR = ca * Math.sin(b);
  const c = Math.cos(roll), s = Math.sin(roll);
  const f2 = vF * c - vU * s;
  const u2 = vF * s + vU * c;
  return out.copy(fr.F).multiplyScalar(f2 * rad).addScaledVector(fr.U, u2 * rad).addScaledVector(fr.R, vR * rad).add(fr.E);
}

export function buildEyes(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, anchors: FaceAnchors, tint: FaceColor | null = null): void {
  const glow = bs.race.id === 'tiefling' && bs.optS('eyeGlow', 'glow') === 'glow';
  const dragon = hs.dragon;
  const eye = bs.eye;
  const L = lidShape(hs, bs);
  const pupilR = dragon ? 0.1 : L.pupil;
  const irisR = dragon ? 0.95 : L.iris;
  const sclera: RGB = glow ? scaleRGB(eye, 0.5) : dragon ? mix(eye, rgb('#3a2a10'), 0.5) : rgb('#f2ede6');
  const scleraBack: RGB = glow ? scaleRGB(eye, 0.35) : dragon ? scaleRGB(sclera, 0.7) : rgb('#d9cfc6');
  const irisIn: RGB = glow ? [Math.min(1.6, eye[0] * 1.7 + 0.25), Math.min(1.6, eye[1] * 1.7 + 0.2), Math.min(1.6, eye[2] * 1.7 + 0.15)] : mix(mix(eye, rgb('#e0b860'), 0.18), [1, 1, 1], 0.2);
  const irisMid: RGB = glow ? mix(irisIn, eye, 0.5) : eye;
  const irisOut: RGB = glow ? eye : scaleRGB(eye, 0.55);
  const limbus: RGB = glow ? scaleRGB(eye, 0.6) : scaleRGB(eye, 0.25);
  const pupil: RGB = glow ? scaleRGB(eye, 0.3) : rgb('#0b0909');
  const prevSurf = mb.surface;
  const scaled = bs.scaled;
  const skinGroup = scaled ? G_SCALES : G_MATTE;
  const skinTile = scaled ? 0.05 : 0;
  for (const side of [1, -1]) {
    const fr = eyeFrame(hs, side, bs);
    const { E, F, U, R, r } = fr;
    (side > 0 ? anchors.eyeL : anchors.eyeR).copy(E);
    (side > 0 ? anchors.eyeDirL : anchors.eyeDirR).copy(F);

    // ── Augapfel (Kappe nach vorn; die Rückseite liegt immer im Schädel)
    mb.surface = SURF.eye;
    let alphas: number[];
    let cols: number;
    if (dragon) {
      alphas = lod(mb, [0, 0.6, 1.5], [0, pupilR, pupilR, irisR * 0.7, irisR, 1.25, 1.6], [0, pupilR, pupilR, irisR * 0.45, irisR * 0.7, irisR, 1.15, 1.35, 1.6]);
      cols = lod(mb, 6, 10, 14);
    } else {
      alphas = lod(
        mb,
        [0, irisR, 1.5],
        [0, pupilR, irisR * 0.75, irisR + 0.04, 1.0, 1.55],
        [0, pupilR, pupilR + 0.03, irisR * 0.6, irisR * 0.85, irisR - 0.015, irisR + 0.03, 0.95, 1.5],
      );
      cols = lod(mb, 6, 10, 18);
    }
    const ni = alphas.length;
    const colAt = (a: number, j: number, out: RGB) => {
      let c: RGB;
      if (mb.detail === 0) c = a < 0.01 ? mix(pupil, irisOut, 0.4) : a <= irisR + 1e-4 ? irisOut : sclera;
      else if (a < pupilR - 1e-4) c = pupil;
      else if (a <= pupilR + 1e-4) c = pupil;
      else if (a < irisR - 0.03) {
        const t = (a - pupilR) / (irisR - pupilR);
        c = t < 0.5 ? mix(irisIn, irisMid, t / 0.5) : mix(irisMid, irisOut, (t - 0.5) / 0.5);
        // Speichen der Iris
        if (mb.detail === 2 && !glow) c = scaleRGB(c, 0.9 + 0.2 * hash3(j * 1.7, side, a * 13));
      } else if (a < irisR + 0.01) c = mb.detail === 2 ? limbus : irisOut;
      else if (a < irisR + 0.05) c = mix(limbus, sclera, 0.55);
      else c = mix(sclera, scleraBack, smoothstep(0.7, 1.5, a));
      if (mb.detail > 0 && !glow && !dragon) {
        // Schatten des Oberlids auf dem Augapfel; unten fängt die Iris Licht
        const y = Math.cos((j / cols) * PI * 2) * Math.sin(a);
        c = scaleRGB(c, 1 - 0.42 * smoothstep(0.12, 0.46, y));
        if (a > pupilR + 0.01 && a < irisR - 0.02) c = scaleRGB(c, 1 + 0.45 * smoothstep(0.02, -0.4, y));
      }
      setRGB(out, c);
    };
    mb.grid(
      ni,
      cols,
      true,
      (i, j, out) => {
        const a = alphas[i];
        const b = (j / cols) * PI * 2;
        out.copy(F).multiplyScalar(Math.cos(a)).addScaledVector(U, Math.cos(b) * Math.sin(a)).addScaledVector(R, Math.sin(b) * Math.sin(a));
        out.multiplyScalar(r).add(E);
      },
      {
        group: glow ? G_GLOW : G_MATTE,
        skin: SKIN_EYE(side),
        color: (i, j, _x, _y, _z, out) => colAt(alphas[i], j, out),
      },
    );
    if (dragon) {
      // Schlitzpupille
      const P = E.clone().addScaledVector(F, r * 1.0);
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), F);
      mb.ellipsoid(P, r * 0.14, r * 0.62, r * 0.06, lod(mb, 2, 3, 4), lod(mb, 4, 6, 8), { color: rgb('#0c0a08'), skin: SKIN_EYE(side) }, q);
    }
    // ── Glanzlicht (am Kopf: bleibt stehen, wenn das Auge blickt)
    if (mb.detail > 0) {
      const d = F.clone().multiplyScalar(Math.cos(0.32)).addScaledVector(U, Math.sin(0.32) * 0.82).addScaledVector(R, -side * Math.sin(0.32) * 0.55).normalize();
      const P = E.clone().addScaledVector(d, r * 1.003);
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d);
      const gs = mb.detail === 2 ? 0.12 : 0.15;
      // Glanzlichter folgen dem Umgebungslicht (Kanal glint), leuchtende Augen bleiben hell
      const glintSurf = mb.surface;
      mb.surface = glow ? SURF.eye : SURF.glint;
      mb.ellipsoid(P, r * gs, r * gs, r * 0.006, mb.detail === 2 ? 6 : 4, mb.detail === 2 ? 10 : 6, { group: G_GLOW, color: glow ? [1.4, 1.35, 1.2] : [0.95, 0.95, 0.93], skin: SKIN_HEAD }, q);
      if (mb.detail === 2 && !glow) {
        const d2 = F.clone().multiplyScalar(Math.cos(0.3)).addScaledVector(U, -Math.sin(0.3) * 0.6).addScaledVector(R, side * Math.sin(0.3) * 0.8).normalize();
        const q2 = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), d2);
        mb.ellipsoid(E.clone().addScaledVector(d2, r * 1.003), r * 0.06, r * 0.045, r * 0.005, 4, 6, { group: G_GLOW, color: [0.72, 0.74, 0.76], skin: SKIN_HEAD }, q2);
      }
      mb.surface = glintSurf;
    }

    // ── Lider
    mb.surface = scaled ? SURF.scales : SURF.skin;
    const lidCol = scaled ? scaleRGB(bs.skin, 0.88) : mix(scaleRGB(bs.skin, 0.95), rgb('#a05a50'), 0.07);
    const creaseCol = scaled ? scaleRGB(bs.skin, 0.7) : mix(scaleRGB(bs.skin, 0.8), rgb('#7a4a48'), 0.12);
    const lashCol = dragon ? scaleRGB(bs.skin, 0.55) : mix(rgb('#1a1310'), bs.hair, 0.15);
    const waterCol = scaled ? scaleRGB(bs.skin, 0.8) : mix(bs.skin, rgb('#c8786e'), 0.45);
    const Bc = L.B;
    const ucols = lod(mb, 4, 8, 17);
    const uOf = (j: number) => lerp(-1.25, 1.25, j / (ucols - 1));
    /** Lidschalen laufen in Farbe und Normale in die Gesichtshaut über (w: 0 Lidkante … 1 Rand der Schale) */
    const _p = new THREE.Vector3(), _hn = new THREE.Vector3();
    const angOf = (x: number, y: number, z: number): [number, number] => {
      const dx = (x - hs.c.x) / hs.hw, dy = (y - hs.c.y) / hs.hh, dz = (z - hs.c.z) / hs.hd;
      return [Math.atan2(dx, dz), Math.acos(clamp(dy / Math.hypot(dx, dy, dz), -1, 1))];
    };
    const blendNormal = (w: number, out: THREE.Vector3) => {
      _p.copy(out);
      out.sub(E).normalize();
      if (w > 0) {
        const [th, ph] = angOf(_p.x, _p.y, _p.z);
        out.lerp(hs.normal(th, ph, _hn), w).normalize();
      }
    };
    const blendColor = (w: number, x: number, y: number, z: number, c: RGB): RGB => {
      if (!tint || w <= 0) return c;
      const [th, ph] = angOf(x, y, z);
      const t: RGB = [0, 0, 0];
      tint(th, ph, t);
      return mix(c, t, w);
    };
    // Oberlid: Zeilen von der Lidkante (eingerollt) nach oben in den Schädel
    const upRows: [number, number][] = lod(
      mb,
      [[0.0, 1.08], [0.9, 1.08], [1.85, 1.0]],
      [[-0.01, 1.01], [0.05, 1.05], [0.6, 1.058], [1.2, 1.045], [1.85, 1.0]],
      [[-0.02, 1.0], [0.012, 1.032], [0.06, 1.045], [0.25, 1.05], [0.5, 1.05], [0.75, 1.047], [1.05, 1.04], [1.4, 1.028], [1.85, 1.0]],
    );
    const upAt = (i: number, j: number, out: THREE.Vector3) => {
      const uo = uOf(j);
      const [da, rr] = upRows[i];
      lidPoint(fr, upperEdge(L, uo), side * uo * Bc, da, r * rr, out);
    };
    const upBlend = (i: number, j: number) => Math.max(smoothstep(0.3, 0.85, upRows[i][0]), smoothstep(0.92, 1.12, Math.abs(uOf(j))));
    mb.grid(
      upRows.length,
      ucols,
      false,
      upAt,
      {
        normal: dragon ? undefined : (i, j, out) => {
          upAt(i, j, out);
          blendNormal(upBlend(i, j), out);
        },
        group: skinGroup,
        uvTile: skinTile,
        skin: SKIN_LIDS,
        color: (i, j, x, y, z, out) => {
          const da = upRows[i][0];
          let c = i === 0 ? waterCol : lidCol;
          if (i === 1 && !dragon) c = mix(lidCol, lashCol, (mb.detail === 2 ? 0.4 : 0.5) * (bs.female ? 1.2 : 0.7));
          if (da > 0.25 && da < 0.9) c = mix(c, creaseCol, 0.3);
          setRGB(out, i < 2 ? c : blendColor(upBlend(i, j), x, y, z, c));
        },
      },
    );
    // Wimpern (Karte entlang der Oberlidkante, außen länger; Frauen mit Schwung)
    if (!dragon && mb.detail > 0) {
      const lcols = mb.detail === 2 ? 10 : 6;
      const fem = bs.female;
      const lashLen = (j: number) => {
        const uo = lerp(-1.05, 1.08, j / (lcols - 1));
        const outer = smoothstep(-0.2, 1, uo);
        return { uo, len: (fem ? 0.115 : 0.05) * (0.5 + 0.8 * outer) * (1 - smoothstep(0.92, 1.08, uo) * 0.6) * (1 - smoothstep(-0.8, -1.05, uo) * 0.7) };
      };
      const lashPt = (q: number, j: number, out: THREE.Vector3) => {
        const { uo, len } = lashLen(j);
        const a0 = upperEdge(L, uo) + 0.012;
        const t = q / 2;
        // Wurzel an der Lidkante, nach vorn-außen, Spitze leicht nach oben geschwungen
        const a = a0 + t * len * (fem ? 0.9 : 0.6);
        const rr = 1.035 + t * len * 1.1;
        const b = side * uo * Bc * (1 + t * 0.08 * Math.max(0, uo));
        eyeDir(fr, a, b, out).multiplyScalar(r * rr).add(E);
      };
      for (const o of [1, -1] as const) {
        mb.grid(2, lcols, false, (i, j, out) => lashPt(i * 2, j, out), {
          color: lashCol,
          skin: SKIN_LIDS,
          orient: o,
        });
      }
      mb.surface = scaled ? SURF.scales : SURF.skin;
    }
    // Unterlid: ruhend, etwas weiter außen als das Oberlid
    const lowRows: [number, number][] = lod(
      mb,
      [[0.0, 1.07], [-1.2, 1.0]],
      [[0.01, 1.02], [-0.05, 1.06], [-1.2, 0.9]],
      [[0.015, 1.0], [-0.01, 1.045], [-0.05, 1.066], [-0.18, 1.07], [-0.42, 1.045], [-0.75, 0.98], [-1.2, 0.9]],
    );
    const lowAt = (i: number, j: number, out: THREE.Vector3) => {
      const uo = uOf(j);
      const [da, rr] = lowRows[i];
      // jenseits der Lidwinkel in den Schädel einziehen
      const tuck = 1 - 0.05 * smoothstep(1.0, 1.25, Math.abs(uo));
      lidPoint(fr, lowerEdge(L, uo), side * uo * Bc, da, r * rr * tuck, out);
    };
    const lowBlend = (i: number, j: number) => Math.max(smoothstep(0.05, 0.42, -lowRows[i][0]), smoothstep(0.92, 1.12, Math.abs(uOf(j))));
    mb.grid(
      lowRows.length,
      ucols,
      false,
      lowAt,
      {
        normal: dragon ? undefined : (i, j, out) => {
          lowAt(i, j, out);
          blendNormal(lowBlend(i, j), out);
        },
        group: skinGroup,
        uvTile: skinTile,
        skin: SKIN_HEAD,
        orient: 1,
        color: (i, j, x, y, z, out) => {
          let c = i === 0 ? waterCol : scaleRGB(bs.skin, 0.96);
          if (i === 1 && !dragon) c = mix(bs.skin, lashCol, mb.detail === 2 ? 0.28 : 0.2);
          if (lowRows[i][0] < -0.08 && lowRows[i][0] > -0.9 && !scaled) c = mix(c, mix(scaleRGB(bs.skin, 0.9), rgb('#6a4a60'), 0.1), 0.25);
          setRGB(out, i < 2 ? c : blendColor(lowBlend(i, j), x, y, z, c));
        },
      },
    );
    // Tränenkarunkel im inneren Lidwinkel
    if (mb.detail === 2 && !dragon) {
      mb.surface = SURF.lip;
      const P = eyeDir(fr, (L.cIn + 0.0) * 0.5, -side * Bc * 0.93, tA).multiplyScalar(r * 1.0).add(E);
      mb.ellipsoid(P.clone(), r * 0.085, r * 0.07, r * 0.07, 4, 7, { color: mix(bs.skin, rgb('#d07a76'), 0.55), skin: SKIN_HEAD });
    }
  }
  mb.surface = prevSurf;
}

// ───────────────────────────── Brauen ─────────────────────────────

/** Brauenbogen (Punkte auf der Haut), halbe Höhe und Drehpunkt – unabhängig von der Detailstufe */
function browPath(bs: BodySpec, hs: HeadShape, side: number): { at: (t: number) => { th: number; ph: number }; half: (t: number) => number; lift: number } {
  const f = bs.face;
  const race = bs.race.id;
  const s = hs.sculpt!;
  const bushy = race === 'dwarf' ? 1.5 : race === 'gnome' ? 1.35 : race === 'orc' ? 1.15 : 1;
  const thick = (0.0021 + 0.0017 * f.brow) * (bs.female ? 0.66 : 1) * bushy;
  const grim = (f.brow - 0.5) * 0.006 * (bs.female ? 0.5 : 1);
  const slant = race === 'high_elf' || race === 'wood_elf' || race === 'tiefling' ? 0.0045 : race === 'half_elf' ? 0.002 : 0;
  const x0 = s.ex - 0.0205, x1 = s.ex + 0.0205;
  const N = 8;
  const pts: { th: number; ph: number }[] = [];
  for (let q = 0; q <= N; q++) {
    const t = q / N;
    // Bogen: steigt bis zum äußeren Drittel, fällt zur Schläfe ab
    const arch = 0.0052 * (bs.female ? 1.25 : 0.85) * Math.sin(Math.pow(t, 1.25) * PI) - 0.0025 * smoothstep(0.7, 1, t);
    pts.push(hs.anglesAt(lerp(x0, x1, t), s.browY + 0.0035 + arch - grim * (1 - t) * 1.3 + slant * t));
  }
  return {
    at: (t) => {
      const q = clamp(t, 0, 1) * N;
      const i = Math.min(N - 1, Math.floor(q));
      return { th: side * lerp(pts[i].th, pts[i + 1].th, q - i), ph: lerp(pts[i].ph, pts[i + 1].ph, q - i) };
    },
    // innen voll und stumpf, zur Schläfe spitz auslaufend
    half: (t) => thick * (0.72 + 0.4 * smoothstep(0, 0.22, t)) * (1 - 0.86 * smoothstep(0.42, 1, t)),
    lift: 0.0011 * bushy * bushy * hs.k,
  };
}

/** Brauen als flaches Haarband auf der Haut: in der Mitte gewölbt, Ränder laufen in die Hautfarbe aus */
export function buildBrows(mb: MeshBuilder, bs: BodySpec, hs: HeadShape, anchors: FaceAnchors): void {
  const browCol = mix(scaleRGB(bs.hair, 0.8), rgb('#241a14'), bs.app.hairStyle === 'bald' ? 0.4 : 0.25);
  const edgeCol = mix(browCol, bs.skin, 0.62);
  const scar = bs.optS('scar', 'none') === 'brow';
  const prevSurf = mb.surface;
  mb.surface = SURF.hair;
  const cols = lod(mb, 4, 9, 22);
  const across = lod(mb, [-1, 1], [-1, 0, 1], [-1, -0.62, 0, 0.62, 1]);
  for (const side of [1, -1]) {
    const B0 = browPath(bs, hs, side);
    const mid = B0.at(0.5);
    // Drehpunkt der Braue: Mitte des Bogens, auf der Haut
    (side > 0 ? anchors.browL : anchors.browR).copy(hs.point(mid.th, mid.ph, new THREE.Vector3()));
    anchors.hasBrows = true;
    const sk = SKIN_BROW(side);
    const strip = (t0: number, t1: number, n: number) =>
      mb.grid(
        across.length,
        n,
        false,
        (i, j, out) => {
          const t = lerp(t0, t1, j / (n - 1));
          const a = B0.at(t);
          const v = across[i];
          // Härchen: Ober- und Unterkante leicht unregelmäßig
          const rag = mb.detail === 2 ? 1 + 0.22 * (hash3(j * 3.1, i, side) - 0.5) * Math.abs(v) : 1;
          const dph = (v * B0.half(t) * rag) / 0.1175;
          hs.surf(a.th, a.ph + dph, B0.lift * (0.25 + 0.75 * (1 - v * v)) * (1 - 0.5 * t), out);
        },
        {
          skin: sk,
          normal: (_i, j, out) => {
            const a = B0.at(lerp(t0, t1, j / (n - 1)));
            hs.normal(a.th, a.ph, out);
          },
          color: (i, j, _x, _y, _z, out) => {
            const t = lerp(t0, t1, j / (n - 1));
            const v = Math.abs(across[i]);
            let c = mix(browCol, edgeCol, mb.detail === 0 ? 0.2 : Math.pow(v, 3) * 0.9);
            c = mix(c, edgeCol, 0.5 * smoothstep(0.1, 0, t));
            if (mb.detail === 2) c = scaleRGB(c, 0.88 + 0.24 * hash3(j * 1.3, i * 2.7, side * 9));
            setRGB(out, c);
          },
        },
      );
    if (scar && side === 1 && mb.detail > 0) {
      strip(0, 0.5, Math.ceil(cols * 0.5));
      strip(0.6, 1, Math.ceil(cols * 0.45));
    } else strip(0, 1, cols);
  }
  mb.surface = prevSurf;
}
