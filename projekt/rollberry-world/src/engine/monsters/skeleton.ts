import * as THREE from 'three';
import { defaultAppearance } from '../../data/races';
import type { Appearance } from '../../data/types';
import { sectionAt, sectionPoint, torsoSkin, torsoStations } from '../character/body';
import { createCharacterMaterials } from '../character/materials';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, clamp, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { VisualPart } from '../character/outfit';
import { computeBody, type BodySpec } from '../character/proportions';
import { buildMainItem, buildOffItem } from '../character/props';
import { B } from '../character/rig';
import { buildArrowProp } from '../character/weapons';
import { appendTranslated, buildQuiver, capGroups } from './goblin';
import type { HumanoidBuild, HumanoidSetup } from './humanoid';
import { createBoneMaterials } from './materials';
import { mergeFarGroups } from './geom';
import { CREATURE_GROUP_LIMIT, type DetailTier } from './detail';

/**
 * Skelette: Knochengeometrie auf dem Figurenskelett (Schädel mit Augenhöhlen, Nasenhöhle, Jochbögen und
 * Zahnreihen, Unterkiefer, Wirbelsäule mit Fortsätzen, Rippen, Brustbein, Schulterblätter, Becken, Röhrenknochen
 * mit Gelenkköpfen, Hand- und Fußknochen), dazu Rüstungsreste. Leuchtende Augen tief in den Höhlen.
 *  skeleton         – rostiger Helm, zerrissener Kettenkragen, rostige Schulterplatte, Lendentuch, Kurzschwert
 *  skeleton_archer  – zerschlissene Kapuze, Armschutz, Kurzbogen, Köcher
 *  skeleton_captain – Hauptmann Varn: Kettenhemd mit Brustplatte, Schulterstücken und Ringkragen, roter
 *                     Wappenrock mit Turm-Wappen, Helm mit Wangenklappen und Kamm, zerrissener Umhang, Rundschild,
 *                     Langschwert; glühende Augen
 *
 * Detailstufen (detail.ts): 0 Fern ≤ 2 k Dreiecke (vereinfachte Knochen), 1 Mittel ≈ bisheriger Stand,
 * 2 Fein (alle Knochen einzeln mit Gelenkköpfen, Fingerglieder, Wirbelfortsätze, Nähte, Nieten, Rost).
 */

type SkelKind = 'skeleton' | 'skeleton_archer' | 'skeleton_captain';
const PI = Math.PI;

const BONE: RGB = rgb('#d6cbb0');
const BONE_DARK: RGB = rgb('#a89a7c');
const BONE_STAIN: RGB = rgb('#8a7a58');
const RUST: RGB = rgb('#6a4630');
const RUST2: RGB = rgb('#8a5a36');

function part(kind: string, c1: string, c2: string, c3: string, id = 'skel_' + kind): VisualPart {
  return { id, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length: 1 };
}

function skeletonBody(kind: SkelKind): BodySpec {
  const base = defaultAppearance('human', 'm');
  const app: Appearance = { ...base, bodyPreset: kind === 'skeleton_captain' ? 'athletic' : 'slender', height: kind === 'skeleton_captain' ? 0.75 : 0.5, hairStyle: 'bald', beardStyle: 'none', skin: '#d6cbb0' };
  return computeBody(app);
}

function setRGBc(out: RGB, c: RGB): void {
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** gealterter Knochen: Grundton mit Flecken (deterministisch nach Ort) */
function aged(p: THREE.Vector3, k = 1): RGB {
  const h = hash3(p.x * 31.7, p.y * 17.3, p.z * 23.1);
  return mix(BONE, BONE_STAIN, (h > 0.82 ? 0.45 : 0.08 * h) * k);
}

/** Knochenstück mit verdickten Enden (Fein: geformter Schaft und Gelenkknorren) */
function boneSeg(mb: MeshBuilder, tier: DetailTier, a: THREE.Vector3, b: THREE.Vector3, r: number, knobA: number, knobB: number, sk: SkinW, skB?: SkinW): void {
  mb.surface = SURF.bone;
  if (tier === 0) {
    mb.sweep([a, b], [[r * 1.1, r * 1.1], [r * 1.1, r * 1.1]], 4, { color: BONE, skins: skB ? [sk, skB] : undefined, skin: skB ? undefined : sk });
    return;
  }
  if (tier === 1) {
    const pts = [a, a.clone().lerp(b, 0.12), a.clone().lerp(b, 0.5), b.clone().lerp(a, 0.12), b];
    const radii: [number, number][] = [[r * knobA, r * knobA], [r * 1.05, r * 1.05], [r * 0.85, r * 0.85], [r * 1.05, r * 1.05], [r * knobB, r * knobB]];
    mb.sweep(pts, radii, 6, {
      cols: [BONE_DARK, BONE, BONE, BONE, BONE_DARK],
      skins: skB ? [sk, sk, sk, skB, skB] : undefined,
      skin: skB ? undefined : sk,
      capStart: true,
      capEnd: true,
      jitter: 0.06,
    });
    return;
  }
  // Fein: Schaft leicht tailliert, Enden aufgeweitet, je zwei Gelenkknorren
  const ts = [0, 0.06, 0.18, 0.5, 0.82, 0.94, 1];
  const rs = [knobA * 0.8, knobA, 1.08, 0.85, 1.08, knobB, knobB * 0.8];
  const pts = ts.map((t) => a.clone().lerp(b, t));
  mb.sweep(pts, rs.map((k) => [r * k, r * k * 0.92] as [number, number]), 7, {
    cols: pts.map((p, i) => (i === 0 || i === pts.length - 1 ? BONE_DARK : aged(p))),
    skins: skB ? ts.map((t) => (t < 0.6 ? sk : skB)) : undefined,
    skin: skB ? undefined : sk,
    capStart: true,
    capEnd: true,
    jitter: 0.05,
  });
  const d = b.clone().sub(a).normalize();
  const side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? v3(0, 0, 1) : v3(0, 1, 0)).normalize();
  for (const [p, kk, s2] of [[a, knobA, sk], [b, knobB, skB ?? sk]] as [THREE.Vector3, number, SkinW][]) {
    for (const e of [-1, 1]) mb.ellipsoid(p.clone().addScaledVector(side, e * r * kk * 0.45), r * kk * 0.62, r * kk * 0.62, r * kk * 0.62, 2, 6, { color: BONE_DARK, skin: s2 });
  }
}

interface SkullLayout {
  c: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
  k: number;
  /** Tiefe der Augenhöhlen */
  deep: number;
}

function gauss(dx: number, dy: number, dz: number, s: number): number {
  return Math.exp(-(dx * dx + dy * dy + dz * dz) / (s * s));
}

/** Schädel: Augenhöhlen, Nasenloch, Wangenknochen, Schläfengruben; φ bis knapp unter die obere Zahnreihe */
function skullPoint(L: SkullLayout, th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
  const sp = Math.sin(ph);
  const dx = sp * Math.sin(th), dy = Math.cos(ph), dz = sp * Math.cos(th);
  let x = dx, z = dz;
  const y = dy;
  let r = 1;
  r -= L.deep * (gauss(dx - 0.42, dy + 0.02, dz - 0.86, 0.2) + gauss(dx + 0.42, dy + 0.02, dz - 0.86, 0.2));
  r -= (0.12 + (L.deep - 0.2) * 0.6) * gauss(dx, dy + 0.36, dz - 0.95, 0.12);
  r += 0.06 * (gauss(dx - 0.66, dy + 0.22, dz - 0.62, 0.22) + gauss(dx + 0.66, dy + 0.22, dz - 0.62, 0.22));
  // Brauenbogen und Schläfengruben (Fein)
  if (L.deep > 0.25) {
    r += 0.035 * (gauss(dx - 0.4, dy - 0.24, dz - 0.86, 0.14) + gauss(dx + 0.4, dy - 0.24, dz - 0.86, 0.14));
    r -= 0.05 * (gauss(Math.abs(dx) - 0.88, dy - 0.05, dz - 0.25, 0.25));
  }
  if (dz < 0 && dy > -0.3) z *= 1.1;
  const low = smoothstep(-0.1, -0.7, dy);
  x *= 1 - low * 0.3;
  if (dz > 0) z += 0.06 * low;
  out.set(L.c.x + x * L.rx * r, L.c.y + y * L.ry * r, L.c.z + z * L.rz * r);
  return out;
}

const PH_MAX = PI / 2 + 0.62;

function buildSkull(mb: MeshBuilder, bs: BodySpec, eyeGlow: RGB, tier: DetailTier, captain: boolean): { L: SkullLayout; mouth: THREE.Vector3 } {
  const h = bs.head;
  const k = bs.headH / 0.235;
  const fine = tier === 2, far = tier === 0;
  const L: SkullLayout = { c: h.c.clone().add(v3(0, -0.004 * k, -0.004 * k)), rx: h.hw * 0.92, ry: h.hh * 0.94, rz: h.hd * 0.95, k, deep: fine ? 0.3 : 0.2 };
  const SH = skin1(B.HEAD);
  const rows = far ? 7 : fine ? 20 : 13, cols = far ? 10 : fine ? 28 : 20;
  mb.surface = SURF.bone;
  mb.grid(
    rows + 1,
    cols,
    true,
    (i, j, out) => {
      if (i === rows) return out.set(L.c.x, L.c.y - L.ry * 0.62, L.c.z + L.rz * 0.1);
      return skullPoint(L, (j / cols) * PI * 2 - PI, (i / (rows - 1)) * PH_MAX, out);
    },
    {
      skin: SH,
      jitter: far ? 0 : 0.05,
      color: (_i, _j, x, y, z, out) => {
        // Höhlen nach der Richtung bestimmen (die eingedellte Lage läge sonst außerhalb der Höhlenmitte)
        let dx = (x - L.c.x) / L.rx, dy = (y - L.c.y) / L.ry, dz = (z - L.c.z) / L.rz;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const sg = far ? 0.2 : 0.27;
        const hole = gauss(dx - 0.42, dy + 0.02, dz - 0.86, sg) + gauss(dx + 0.42, dy + 0.02, dz - 0.86, sg) + gauss(dx, dy + 0.36, dz - 0.93, far ? 0.13 : 0.16) * 1.3;
        let c = mix(BONE, rgb('#1a1612'), clamp(hole * (far ? 1.4 : 2.6) - 0.2, 0, 1));
        if (fine) {
          // Schädelnähte (Zickzack über Scheitel und quer) und Altersflecken
          const sag = Math.abs(dx - 0.025 * Math.sin(dz * 40)) < 0.018 && dy > 0.45;
          const cor = Math.abs(dz - 0.25 - 0.03 * Math.sin(dx * 38)) < 0.018 && dy > 0.35;
          if (sag || cor) c = mix(c, rgb('#5a4a36'), 0.7);
          if (hash3(x * 50, y * 50, z * 50) > 0.9) c = mix(c, BONE_STAIN, 0.4);
          // Glühen in den Höhlen (Hauptmann): Rand rötlich
          if (captain && hole > 0.35 && hole < 0.75 && dy > -0.2) c = mix(c, rgb('#5a1a08'), 0.5);
        }
        const age = dy > 0.5 ? 0 : 0.12 * smoothstep(0.3, -0.6, dy);
        out[0] = c[0] * (1 - age);
        out[1] = c[1] * (1 - age);
        out[2] = c[2] * (1 - age);
      },
    },
  );
  // Augenlichter tief in den Höhlen (Fein: dazu ein schwächerer Schein dahinter)
  mb.surface = SURF.eye;
  for (const sx of [-1, 1]) {
    // auf dem Grund der Höhle, knapp davor (sonst verdeckt die Delle das Licht)
    const p = skullPoint(L, sx * 0.43, PI / 2 + 0.01, new THREE.Vector3());
    const c = p.clone().add(p.clone().sub(L.c).normalize().multiplyScalar(0.004 * k));
    const hot: RGB = [Math.min(1.6, eyeGlow[0] * 1.5 + 0.3), Math.min(1.6, eyeGlow[1] * 1.5 + 0.3), Math.min(1.6, eyeGlow[2] * 1.5 + 0.3)];
    if (far) {
      mb.ellipsoid(c, 0.016 * k, 0.016 * k, 0.01 * k, 2, 5, { group: G_GLOW, color: hot, skin: SH });
      continue;
    }
    mb.ellipsoid(c, 0.0095 * k, 0.0095 * k, 0.006 * k, 4, 8, { group: G_GLOW, color: eyeGlow, skin: SH });
    mb.ellipsoid(c.clone().add(v3(0, 0, 0.003 * k)), 0.0045 * k, 0.0045 * k, 0.004 * k, 3, 6, { group: G_GLOW, color: hot, skin: SH });
    if (fine) mb.ellipsoid(c.clone().add(v3(0, 0, -0.003 * k)), 0.016 * k, 0.014 * k, 0.005 * k, 3, 8, { group: G_GLOW, color: scaleRGB(eyeGlow, captain ? 0.35 : 0.22), skin: SH });
  }
  mb.surface = SURF.bone;
  if (fine) {
    // Jochbögen
    for (const sx of [-1, 1]) {
      const a = skullPoint(L, sx * 0.62, PI / 2 + 0.3, new THREE.Vector3());
      const b = skullPoint(L, sx * 1.35, PI / 2 + 0.18, new THREE.Vector3());
      const m = a.clone().lerp(b, 0.5).add(v3(sx * 0.008 * k, 0, 0));
      mb.sweep([a, m, b], [[0.0045 * k, 0.003 * k], [0.004 * k, 0.0028 * k], [0.0035 * k, 0.0025 * k]], 5, { color: mix(BONE, BONE_DARK, 0.2), skin: SH, capStart: true, capEnd: true, up: v3(0, 1, 0) });
    }
  }
  // obere Zahnreihe
  const ty = L.c.y + Math.cos(PH_MAX - 0.06) * L.ry;
  const tooth = rgb('#e4dcc4');
  const nT = far ? 0 : fine ? 12 : 8;
  for (let q = 0; q < nT; q++) {
    const th = (q / (nT - 1) - 0.5) * (fine ? 1.5 : 1.3);
    const p = skullPoint(L, th, PH_MAX - 0.05, new THREE.Vector3());
    p.y = ty - 0.006 * k;
    if (fine) {
      const molar = Math.abs(th) > 0.45;
      const len = (molar ? 0.011 : 0.014) * k * (0.85 + 0.3 * hash3(q, 3, 1));
      mb.sweep([p.clone().add(v3(0, 0.006 * k, 0)), p.clone().add(v3(0, -len * 0.5, 0)), p.clone().add(v3(0, -len * 0.62, 0))], [[(molar ? 0.0058 : 0.0045) * k, 0.0032 * k], [(molar ? 0.0055 : 0.0043) * k, 0.003 * k], [0.0018 * k, 0.0014 * k]], 5, { cols: [BONE_DARK, q === 3 ? scaleRGB(tooth, 0.7) : tooth, tooth], skin: SH, up: v3(Math.cos(th), 0, -Math.sin(th)) });
    } else mb.box(p, 0.009 * k, 0.014 * k, 0.006 * k, { color: tooth, skin: SH, q: new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), th) });
  }
  // Unterkiefer (U-Form) mit Zähnen, am Kieferknochen
  const SJ = skin1(B.JAW);
  const jy = ty - 0.022 * k;
  const path: THREE.Vector3[] = [];
  const nj = far ? 4 : fine ? 16 : 10;
  for (let q = 0; q <= nj; q++) {
    const t = (q / nj) * 2 - 1;
    const th = t * 1.25;
    path.push(v3(Math.sin(th) * L.rx * 0.78, jy - (1 - Math.abs(t)) * 0.012 * k - (fine ? (1 - Math.abs(t)) * 0.004 * k : 0), L.c.z + Math.cos(th) * L.rz * 0.8 - 0.02 * k));
  }
  mb.sweep(path, fine ? path.map((_, q) => { const u = 1 - Math.abs((q / nj) * 2 - 1); return [(0.012 + 0.007 * u) * k, (0.006 + 0.003 * u) * k] as [number, number]; }) : [[0.012 * k, 0.006 * k], [0.016 * k, 0.007 * k], [0.018 * k, 0.008 * k], [0.016 * k, 0.007 * k], [0.012 * k, 0.006 * k]], far ? 3 : fine ? 7 : 5, { color: BONE, skin: SJ, up: v3(0, 1, 0), capStart: true, capEnd: true, jitter: 0.05 });
  for (const sx of [-1, 1]) {
    const e = path[sx < 0 ? 0 : nj];
    if (fine) {
      // aufsteigender Ast mit Gelenkfortsatz und Kronenfortsatz
      const top = e.clone().add(v3(0, 0.036 * k, -0.008 * k));
      mb.sweep([e, e.clone().lerp(top, 0.5).add(v3(0, 0, 0.002 * k)), top], [[0.012 * k, 0.005 * k], [0.01 * k, 0.0045 * k], [0.007 * k, 0.004 * k]], 5, { color: BONE, skin: SJ, up: v3(0, 0, 1), capEnd: true });
      mb.ellipsoid(top.clone().add(v3(0, 0.003 * k, -0.002 * k)), 0.006 * k, 0.005 * k, 0.007 * k, 3, 6, { color: BONE_DARK, skin: SJ });
    } else if (!far) mb.sweep([e, e.clone().add(v3(0, 0.032 * k, -0.006 * k))], [[0.011 * k, 0.005 * k], [0.008 * k, 0.005 * k]], 4, { color: BONE, skin: SJ, up: v3(0, 0, 1), capEnd: true });
  }
  const nL = far ? 0 : fine ? 12 : 8;
  for (let q = 0; q < nL; q++) {
    const t = (q / (nL - 1) - 0.5) * 2 * (fine ? 0.66 : 0.62);
    const p = path[Math.round(nj / 2 + (t * nj) / 2 / 1.25)];
    if (fine) {
      const molar = Math.abs(t) > 0.35;
      const len = (molar ? 0.01 : 0.012) * k;
      mb.sweep([p.clone().add(v3(0, 0.002 * k, 0)), p.clone().add(v3(0, len * 0.9, 0)), p.clone().add(v3(0, len, 0))], [[(molar ? 0.0055 : 0.0042) * k, 0.003 * k], [(molar ? 0.0052 : 0.004) * k, 0.0028 * k], [0.0016 * k, 0.0012 * k]], 5, { color: q === 7 ? scaleRGB(tooth, 0.75) : tooth, skin: SJ, up: v3(Math.cos(t * 1.25), 0, -Math.sin(t * 1.25)) });
    } else mb.box(p.clone().add(v3(0, 0.012 * k, 0)), 0.008 * k, 0.012 * k, 0.006 * k, { color: tooth, skin: SJ, q: new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), t * 1.25) });
  }
  return { L, mouth: v3(0, jy, L.c.z + L.rz * 0.8) };
}

/** Wirbelsäule, Rippen, Brustbein, Schlüsselbeine, Schulterblätter, Becken */
function buildTrunk(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, ribsVisible: boolean): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const P = (b: number) => bs.bones[b].clone();
  const fine = tier === 2, far = tier === 0;
  mb.surface = SURF.bone;
  // ── Halswirbel
  const neckTop = P(B.HEAD).add(v3(0, -0.01 * s, -0.012 * s));
  const neckBot = v3(0, bs.shoulderY + 0.01 * s, -0.025 * s);
  if (far) mb.sweep([neckBot, neckTop], [[0.015 * s, 0.015 * s]], 4, { color: BONE, skins: [skin1(B.NECK), skin2(B.NECK, B.HEAD, 0.5)] });
  else {
    const nn = fine ? 6 : 4;
    for (let q = 0; q < nn; q++) {
      const p = neckBot.clone().lerp(neckTop, (q + 0.5) / nn);
      const sk = q < nn / 2 ? skin1(B.NECK) : skin2(B.NECK, B.HEAD, 0.5);
      mb.ellipsoid(p, 0.019 * s, (fine ? 0.0085 : 0.011) * s, 0.017 * s, 3, fine ? 9 : 7, { color: BONE, skin: sk, jitter: 0.06 });
      if (fine) {
        mb.sweep([p.clone().add(v3(0, 0, -0.012 * s)), p.clone().add(v3(0, -0.006 * s, -0.026 * s))], [[0.003 * s, 0.006 * s], [0.002 * s, 0.003 * s]], 4, { color: BONE_DARK, skin: sk, up: v3(1, 0, 0), capEnd: true });
        for (const e of [-1, 1]) mb.sweep([p.clone().add(v3(e * 0.014 * s, 0, -0.004 * s)), p.clone().add(v3(e * 0.026 * s, -0.002 * s, -0.006 * s))], [[0.004 * s, 0.003 * s], [0.002 * s, 0.002 * s]], 4, { color: BONE_DARK, skin: sk, capEnd: true });
      }
    }
  }
  if (!ribsVisible) return;
  // ── Wirbelsäule
  const nv = far ? 0 : fine ? 14 : 12;
  if (far) {
    const pts = [0, 0.33, 0.66, 1].map((t) => {
      const y = lerp(bs.hipY + 0.03 * s, bs.shoulderY, t);
      return v3(0, y, -sectionAt(st, y).zb * 0.55);
    });
    mb.sweep(pts, [[0.02 * s, 0.014 * s]], 4, { color: BONE, skins: pts.map((p) => torsoSkin(bs, p.y)) });
  }
  for (let q = 0; q < nv; q++) {
    const y = lerp(bs.hipY + 0.03 * s, bs.shoulderY, q / (nv - 1));
    const sec = sectionAt(st, y);
    const z = -sec.zb * 0.55;
    const sk = torsoSkin(bs, y);
    const lumbar = q < 4;
    mb.ellipsoid(v3(0, y, z), (lumbar ? 0.027 : 0.024) * s, (fine ? 0.0095 : 0.012) * s, 0.02 * s, 3, fine ? 9 : 7, { color: fine ? aged(v3(0, y, z)) : BONE, skin: sk, jitter: 0.06 });
    mb.sweep([v3(0, y, z - 0.012 * s), v3(0, y - 0.012 * s, z - 0.034 * s)], [[0.004 * s, 0.009 * s], [0.002 * s, 0.004 * s]], 4, { color: BONE_DARK, skin: sk, up: v3(1, 0, 0), capEnd: true });
    if (fine) {
      // Querfortsätze und Bandscheibenfuge
      for (const e of [-1, 1]) mb.sweep([v3(e * 0.016 * s, y, z - 0.006 * s), v3(e * (lumbar ? 0.036 : 0.03) * s, y + 0.002 * s, z - 0.014 * s)], [[0.0045 * s, 0.0035 * s], [0.0025 * s, 0.002 * s]], 4, { color: BONE_DARK, skin: sk, capEnd: true });
    }
  }
  // ── Brustbein und Rippen
  const stTop = sectionPoint(sectionAt(st, bs.shoulderY - 0.04 * s), 0, -0.012 * s, new THREE.Vector3());
  const stBot = sectionPoint(sectionAt(st, bs.waistY + 0.12 * s), 0, -0.014 * s, new THREE.Vector3());
  if (!far) mb.sweep([stTop, stTop.clone().lerp(stBot, 0.5).add(v3(0, 0, 0.004 * s)), stBot], [[0.018 * s, 0.006 * s], [0.015 * s, 0.006 * s], [0.008 * s, 0.005 * s]], fine ? 7 : 5, { color: BONE, skin: skin1(B.CHEST), up: v3(1, 0, 0), capStart: true, capEnd: true });
  if (far) {
    // Fern: Brustkorb als Hülle mit hellen Rippen- und dunklen Lückenstreifen (gleiche Masse wie die Rippen)
    const ys: number[] = [];
    for (let q = 0; q <= 9; q++) ys.push(lerp(bs.shoulderY - 0.05 * s, bs.waistY + 0.02 * s, q / 9));
    mb.grid(ys.length, 8, true, (i, j, out) => sectionPoint(sectionAt(st, ys[i]), (j / 8) * PI * 2, -0.012 * s, out), {
      color: (i, j, _x, _y, _z, out) => setRGBc(out, i % 2 === 0 && !(j === 0 && i > 5) ? BONE : rgb('#2a241c')),
      skin: (i) => torsoSkin(bs, ys[i]),
    });
  }
  const nr = far ? 0 : fine ? 9 : 7;
  const rp = far ? 4 : fine ? 10 : 8;
  for (let i = 0; i < nr; i++) {
    const y0 = lerp(bs.shoulderY - 0.06 * s, bs.waistY + 0.04 * s, i / (nr - 1));
    const floating = i >= nr - 2;
    for (const side of [1, -1]) {
      const pts: THREE.Vector3[] = [];
      const a0 = 2.7, a1 = floating ? 0.95 : 0.42;
      for (let q = 0; q <= rp; q++) {
        const t = q / rp;
        const a = side * lerp(a0, a1, t);
        const y = y0 - 0.04 * s * t * t + 0.008 * s * Math.sin(t * PI);
        const p = sectionPoint(sectionAt(st, y), a, -0.01 * s - 0.006 * s * (1 - Math.sin(t * PI)), new THREE.Vector3());
        p.z -= 0.004 * s;
        pts.push(p);
      }
      const sk = torsoSkin(bs, y0);
      const cart = fine ? rgb('#b8ac8c') : rgb('#c8bc9c');
      mb.sweep(pts, fine ? pts.map((_, q) => [0.0085 * s * (1 - 0.25 * (q / rp)), 0.0045 * s] as [number, number]) : [[0.009 * s, 0.005 * s]], far ? 3 : 4, {
        cols: pts.map((p, q) => (q >= rp - (fine ? 2 : 0) && !floating ? cart : fine ? aged(p) : BONE)), skin: sk, up: v3(0, 1, 0), capEnd: true, jitter: 0.05,
        // (Fein: 10 Abschnitte, Querschnitt flach)
      });
    }
  }
  if (far) {
    mb.ellipsoid(v3(0, bs.hipY + 0.03 * s, 0), bs.hipW * 0.9, 0.06 * s, 0.05 * s, 2, 6, { color: BONE, skin: skin1(B.HIPS) });
    return;
  }
  // ── Schlüsselbeine, Schulterblätter
  for (const side of [1, -1]) {
    const SHO = side > 0 ? B.L_SHO : B.R_SHO;
    const a = v3(side * 0.02 * s, bs.shoulderY - 0.025 * s, stTop.z - 0.004 * s);
    const b = v3(side * bs.shoulderX * 0.95, bs.shoulderY + 0.008 * s, -0.012 * s);
    mb.sweep([a, a.clone().lerp(b, 0.5).add(v3(0, 0.006 * s, 0.012 * s)), b], [[0.008 * s, 0.007 * s]], fine ? 7 : 5, { color: BONE, skins: [skin1(B.CHEST), skin2(B.CHEST, SHO, 0.5), skin1(SHO)], capStart: true, capEnd: true });
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, side * 0.35, side * 0.15));
    const sc = sectionPoint(sectionAt(st, bs.shoulderY - 0.08 * s), side * 2.55, -0.008 * s, new THREE.Vector3());
    if (fine) {
      // dreieckiges Blatt mit Gräte
      mb.grid(5, 6, true, (i, j, out) => {
        const t = i / 4;
        const ang = (j / 6) * PI * 2;
        const w = (1 - t * 0.75) * 0.055 * s;
        return out.set(Math.cos(ang) * w, 0.04 * s - t * 0.11 * s, Math.sin(ang) * 0.007 * s).applyQuaternion(q).add(sc).add(v3(0, 0.03 * s, 0));
      }, { color: BONE, skin: skin1(SHO), jitter: 0.05 });
      mb.sweep([sc.clone().add(v3(-side * 0.04 * s, 0.03 * s, -0.01 * s)), sc.clone().add(v3(side * 0.035 * s, 0.045 * s, -0.012 * s))], [[0.004 * s, 0.008 * s], [0.006 * s, 0.01 * s]], 4, { color: BONE_DARK, skin: skin1(SHO), up: v3(0, 0, 1), capStart: true, capEnd: true });
    } else mb.ellipsoid(sc, 0.055 * s, 0.07 * s, 0.009 * s, 3, 8, { color: BONE, skin: skin1(SHO), jitter: 0.05 }, q);
  }
  // ── Becken
  const SHIP = skin1(B.HIPS);
  for (const side of [1, -1]) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, side * 0.65, side * -0.25));
    const c = v3(side * bs.hipW * 0.62, bs.hipY + 0.05 * s, -0.015 * s);
    if (fine) {
      // Darmbeinschaufel (gewölbt, mit Kamm) und Hüftpfanne
      mb.grid(6, 9, false, (i, j, out) => {
        const t = i / 5, u = (j / 8) * 2 - 1;
        const w = Math.sqrt(Math.max(0, 1 - u * u)) * (0.4 + 0.6 * t);
        return out.set(u * 0.07 * s, -0.065 * s + t * 0.13 * s * w + 0.005 * s, -0.01 * s * u * u + 0.004 * s * Math.sin(t * PI)).applyQuaternion(q).add(c);
      }, { color: BONE, skin: SHIP, jitter: 0.06 });
      mb.grid(6, 9, false, (i, j, out) => {
        const t = i / 5, u = (j / 8) * 2 - 1;
        const w = Math.sqrt(Math.max(0, 1 - u * u)) * (0.4 + 0.6 * t);
        return out.set(u * 0.07 * s, -0.065 * s + t * 0.13 * s * w + 0.005 * s, -0.01 * s * u * u + 0.004 * s * Math.sin(t * PI) - 0.006 * s).applyQuaternion(q).add(c);
      }, { color: BONE_DARK, skin: SHIP, orient: -1 });
      const crest: THREE.Vector3[] = [];
      for (let j = 0; j <= 8; j++) {
        const u = (j / 8) * 2 - 1;
        const w = Math.sqrt(Math.max(0, 1 - u * u));
        crest.push(v3(u * 0.07 * s, -0.065 * s + 0.13 * s * w + 0.005 * s, -0.01 * s * u * u - 0.003 * s).applyQuaternion(q).add(c));
      }
      mb.sweep(crest, [[0.005 * s, 0.005 * s]], 4, { color: BONE, skin: SHIP });
    } else mb.ellipsoid(c, 0.07 * s, 0.065 * s, 0.018 * s, 4, 9, { color: BONE, skin: SHIP, jitter: 0.06 }, q);
    mb.ellipsoid(v3(side * bs.hipX, bs.hipY, 0), 0.03 * s, 0.03 * s, 0.03 * s, 3, fine ? 9 : 7, { color: BONE_DARK, skin: SHIP });
  }
  mb.ellipsoid(v3(0, bs.hipY + 0.02 * s, -sectionAt(st, bs.hipY).zb * 0.6), 0.045 * s, 0.06 * s, 0.022 * s, 3, fine ? 10 : 8, { color: BONE, skin: SHIP });
  mb.sweep([v3(bs.hipX, bs.hipY - 0.01 * s, 0.02 * s), v3(0.04 * s, bs.crotchY + 0.03 * s, 0.05 * s), v3(-0.04 * s, bs.crotchY + 0.03 * s, 0.05 * s), v3(-bs.hipX, bs.hipY - 0.01 * s, 0.02 * s)], [[0.011 * s, 0.009 * s]], fine ? 7 : 5, { color: BONE, skin: SHIP });
}

/** Arme mit Händen, Beine mit Füßen */
function buildLimbs(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, armsCovered: number): void {
  const s = bs.s;
  const P = (b: number) => bs.bones[b].clone();
  const fine = tier === 2, far = tier === 0;
  mb.surface = SURF.bone;
  // ── Arme
  for (const side of [1, -1]) {
    const UA = side > 0 ? B.L_UARM : B.R_UARM;
    const FA = side > 0 ? B.L_FARM : B.R_FARM;
    const HA = side > 0 ? B.L_HAND : B.R_HAND;
    const sh = P(UA), el = P(FA), wr = P(HA);
    if (far) {
      boneSeg(mb, 0, sh.clone().add(v3(0, -0.01 * s, 0)), el, 0.012 * s, 1, 1, skin1(UA));
      boneSeg(mb, 0, el, wr, 0.01 * s, 1, 1, skin1(FA));
      mb.ellipsoid(wr.clone().add(v3(0, -0.04 * s, 0)), 0.016 * s, 0.035 * s, 0.022 * s, 2, 4, { color: BONE, skin: skin1(HA) });
      continue;
    }
    if (armsCovered < 0.5) mb.ellipsoid(sh.clone().add(v3(0, -0.005 * s, 0)), 0.024 * s, 0.024 * s, 0.024 * s, 3, fine ? 9 : 7, { color: BONE, skin: skin1(UA) });
    boneSeg(mb, tier, sh.clone().add(v3(0, -0.02 * s, 0)), el.clone().add(v3(0, 0.012 * s, 0)), 0.0105 * s, 1.4, 1.6, skin1(UA));
    mb.ellipsoid(el, 0.016 * s, 0.016 * s, 0.016 * s, 3, fine ? 8 : 6, { color: BONE_DARK, skin: skin2(UA, FA, 0.5) });
    for (const dz of [-0.008, 0.008]) boneSeg(mb, tier, el.clone().add(v3(0, -0.012 * s, dz * s)), wr.clone().add(v3(0, 0.008 * s, dz * 0.7 * s)), 0.0072 * s, 1.3, 1.3, skin1(FA));
    // Hand: Handwurzel und gekrümmte Finger (Greifhaltung); fein mit Mittelhand und Fingergliedern
    const SHd = skin1(HA);
    if (fine) {
      for (let q = 0; q < 4; q++) mb.ellipsoid(wr.clone().add(v3(0, -0.012 * s - (q >> 1) * 0.009 * s, ((q & 1) - 0.5) * 0.014 * s)), 0.007 * s, 0.006 * s, 0.007 * s, 2, 6, { color: BONE_DARK, skin: SHd });
    } else mb.ellipsoid(wr.clone().add(v3(0, -0.018 * s, 0)), 0.014 * s, 0.018 * s, 0.022 * s, 3, 6, { color: BONE, skin: SHd });
    for (let f = 0; f < 4; f++) {
      const zf = (f - 1.5) * 0.011 * s;
      const p0 = wr.clone().add(v3(side * 0.004 * s, -0.035 * s, zf));
      const p1 = p0.clone().add(v3(0, -0.032 * s, 0));
      const p2 = p1.clone().add(v3(-side * 0.016 * s, -0.016 * s, 0));
      const p3 = p2.clone().add(v3(-side * 0.02 * s, 0.008 * s, 0));
      if (fine) {
        // Mittelhandknochen + drei Glieder mit Gelenkknöpfchen
        const m0 = wr.clone().add(v3(side * 0.002 * s, -0.022 * s, zf * 0.8));
        mb.sweep([m0, p0.clone().lerp(p1, 0.05)], [[0.0034 * s, 0.0034 * s], [0.0036 * s, 0.0036 * s]], 5, { color: BONE, skin: SHd, capStart: true });
        for (const [a, b, r] of [[p0, p1, 0.0038], [p1, p2, 0.0033], [p2, p3, 0.0026]] as [THREE.Vector3, THREE.Vector3, number][]) {
          mb.sweep([a.clone().lerp(b, 0.12), a.clone().lerp(b, 0.5), b.clone().lerp(a, 0.12)], [[r * 1.1 * s, r * 1.1 * s], [r * 0.85 * s, r * 0.85 * s], [r * 1.05 * s, r * 1.05 * s]], 5, { color: BONE, skin: SHd, capStart: true, capEnd: true });
        }
      } else mb.sweep([p0, p1, p2, p3], [[0.0042 * s, 0.0042 * s], [0.0038 * s, 0.0038 * s], [0.0032 * s, 0.0032 * s], [0.0018 * s, 0.0018 * s]], 4, { color: BONE, skin: SHd, capEnd: true });
    }
    const t0 = wr.clone().add(v3(-side * 0.008 * s, -0.025 * s, 0.018 * s));
    mb.sweep([t0, t0.clone().add(v3(-side * 0.012 * s, -0.02 * s, 0.014 * s)), t0.clone().add(v3(-side * 0.024 * s, -0.03 * s, 0.01 * s))], [[0.0045 * s, 0.0045 * s], [0.0035 * s, 0.0035 * s], [0.002 * s, 0.002 * s]], fine ? 5 : 4, { color: BONE, skin: SHd, capEnd: true });
  }
  // ── Beine
  for (const side of [1, -1]) {
    const TH = side > 0 ? B.L_THIGH : B.R_THIGH;
    const SN = side > 0 ? B.L_SHIN : B.R_SHIN;
    const FT = side > 0 ? B.L_FOOT : B.R_FOOT;
    const hip = P(TH), knee = P(SN), ank = P(FT);
    if (far) {
      boneSeg(mb, 0, hip.clone().add(v3(side * 0.01 * s, 0, 0)), knee, 0.015 * s, 1, 1, skin1(TH));
      boneSeg(mb, 0, knee, ank, 0.013 * s, 1, 1, skin1(SN));
      mb.ellipsoid(v3(ank.x, 0.02 * s, ank.z + bs.footLen * 0.35), 0.022 * s, 0.018 * s, bs.footLen * 0.5, 2, 5, { color: BONE, skin: skin1(FT) });
      continue;
    }
    mb.ellipsoid(hip.clone().add(v3(side * 0.008 * s, 0.006 * s, 0)), 0.024 * s, 0.024 * s, 0.024 * s, 3, fine ? 9 : 7, { color: BONE, skin: skin1(TH) });
    if (fine) {
      // Oberschenkelhals zum großen Rollhügel
      mb.sweep([hip.clone().add(v3(side * 0.008 * s, 0.006 * s, 0)), hip.clone().add(v3(side * 0.03 * s, -0.022 * s, 0))], [[0.012 * s, 0.012 * s], [0.014 * s, 0.014 * s]], 7, { color: BONE, skin: skin1(TH) });
      mb.ellipsoid(hip.clone().add(v3(side * 0.034 * s, -0.012 * s, -0.004 * s)), 0.014 * s, 0.018 * s, 0.014 * s, 3, 7, { color: BONE_DARK, skin: skin1(TH) });
    }
    boneSeg(mb, tier, hip.clone().add(v3(side * (fine ? 0.026 : 0.012) * s, -0.025 * s, 0)), knee.clone().add(v3(0, 0.02 * s, 0)), 0.013 * s, 1.5, 1.8, skin1(TH));
    mb.ellipsoid(knee.clone().add(v3(0, 0.004 * s, 0.022 * s)), 0.014 * s, 0.017 * s, 0.008 * s, 3, fine ? 8 : 6, { color: BONE, skin: skin1(SN) });
    boneSeg(mb, tier, knee.clone().add(v3(0, -0.012 * s, 0.003 * s)), ank.clone().add(v3(0, 0.02 * s, 0)), 0.012 * s, 1.7, 1.4, skin1(SN));
    boneSeg(mb, tier, knee.clone().add(v3(side * 0.02 * s, -0.025 * s, -0.01 * s)), ank.clone().add(v3(side * 0.018 * s, 0.025 * s, -0.008 * s)), 0.006 * s, 1.3, 1.4, skin1(SN));
    // Fuß
    const SF = skin1(FT);
    mb.ellipsoid(ank.clone().add(v3(0, -0.012 * s, -0.012 * s)), 0.02 * s, 0.022 * s, 0.03 * s, 3, fine ? 8 : 7, { color: BONE, skin: SF });
    if (fine) mb.ellipsoid(ank.clone().add(v3(0, -0.02 * s, -0.035 * s)), 0.014 * s, 0.014 * s, 0.018 * s, 3, 7, { color: BONE_DARK, skin: SF });
    for (let q = 0; q < 5; q++) {
      const x = ank.x + side * ((q - 2) * 0.011 * s) * 0.9 - side * 0.004 * s;
      const p0 = v3(x * 0.96 + ank.x * 0.04, ank.y - 0.018 * s, ank.z + 0.02 * s);
      const p1 = v3(x, 0.018 * s, ank.z + bs.footLen * (0.55 - Math.abs(q - 1) * 0.03));
      const p2 = v3(x, 0.008 * s, ank.z + bs.footLen * (0.78 - Math.abs(q - 1) * 0.05));
      if (fine) {
        mb.sweep([p0, p0.clone().lerp(p1, 0.5).add(v3(0, 0.003 * s, 0)), p1], [[0.0055 * s, 0.0055 * s], [0.0042 * s, 0.0042 * s], [0.005 * s, 0.005 * s]], 5, { color: BONE, skin: SF, capStart: true });
        mb.ellipsoid(p1, 0.0055 * s, 0.0055 * s, 0.0055 * s, 2, 5, { color: BONE_DARK, skin: SF });
        mb.sweep([p1, p2], [[0.0042 * s, 0.0042 * s], [0.003 * s, 0.003 * s]], 5, { color: BONE, skin: SF, capEnd: true });
      } else mb.sweep([p0, p1, p2], [[0.006 * s, 0.006 * s], [0.0045 * s, 0.0045 * s], [0.003 * s, 0.003 * s]], 4, { color: BONE, skin: SF, capEnd: true });
    }
  }
}

// ───────────────────────────── Ausrüstung ─────────────────────────────

/** Rost: Grundton mit Rostflecken (deterministisch nach Ort) */
function rusty(p: THREE.Vector3, base: RGB, k = 1): RGB {
  const h = hash3(p.x * 41.3, p.y * 27.9, p.z * 33.1);
  const h2 = hash3(p.x * 7.1, p.y * 5.3, p.z * 6.7);
  return mix(base, h2 > 0.5 ? RUST2 : RUST, Math.min(1, (0.35 + 0.65 * h * h) * k));
}

/** Helm: Kalotte (Halbkugel), Rand, Nasal; Hauptmann zusätzlich Wangenklappen und Kamm */
function buildHelmet(mb: MeshBuilder, L: SkullLayout, tier: DetailTier, captain: boolean): void {
  const k = L.k;
  const fine = tier === 2, far = tier === 0;
  const SH = skin1(B.HEAD);
  const iron = captain ? rgb('#5e6064') : rgb('#5a5450');
  const rustK = captain ? 0.15 : 0.85;
  mb.surface = SURF.metal;
  const nr = far ? 3 : fine ? 9 : 6;
  const seg = far ? 8 : fine ? 22 : 16;
  const rings: { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; ru: number; rv: number }[] = [];
  // Hauptmann: tiefer sitzender Helm; einfaches Skelett: kleine, schief sitzende Kappe
  const tilt = captain ? 0 : 0.18;
  const top = captain ? 1.06 : 1.08, bottom = captain ? 0.95 : 0.6;
  for (let q = 0; q <= nr; q++) {
    const t = q / nr;
    const y = L.c.y + L.ry * (top - t * bottom);
    const f = Math.sqrt(Math.max(0, 1 - Math.pow((y - L.c.y) / (L.ry * 1.08), 2)));
    rings.push({ c: v3(0, y + (q === 0 && captain ? 0.03 * k : 0), L.c.z - 0.004 * k), u: v3(Math.cos(tilt), Math.sin(tilt), 0), v: v3(0, 0, 1), ru: q === 0 ? 0 : L.rx * 1.12 * f + 0.008 * k, rv: q === 0 ? 0 : L.rz * 1.12 * f + 0.008 * k });
  }
  // gesamte Kappe leicht seitlich gekippt (einfaches Skelett)
  const pivot = v3(0, L.c.y + L.ry * 0.5, L.c.z);
  const qt = new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), -tilt * 0.6);
  for (const r of rings) {
    r.c.sub(pivot).applyQuaternion(qt).add(pivot);
    r.u.set(1, 0, 0).applyQuaternion(qt);
    r.v.set(0, 0, 1).applyQuaternion(qt);
  }
  mb.tube(rings, seg, {
    group: G_METAL, skin: SH, jitter: 0.06,
    color: fine ? (_i, _j, x, y, z, out) => {
      // Rostflecken je Ecke (Hauptmann: kaum Rost, dunkler Stahl)
      const c = rusty(v3(x * 3, y * 3, z * 3), iron, rustK);
      out[0] = c[0];
      out[1] = c[1];
      out[2] = c[2];
    } : (captain ? iron : rusty(L.c, iron, 0.5)),
  });
  const last = rings[rings.length - 1];
  const rim: THREE.Vector3[] = [];
  const rn = far ? 8 : 18;
  for (let q = 0; q <= rn; q++) {
    const a = (q / rn) * PI * 2;
    rim.push(last.c.clone().addScaledVector(last.u, Math.sin(a) * (last.ru + 0.003 * k)).addScaledVector(last.v, Math.cos(a) * (last.rv + 0.003 * k)));
  }
  mb.sweep(rim, [[0.009 * k, 0.005 * k]], far ? 3 : 4, { group: G_METAL, color: scaleRGB(captain ? iron : rusty(L.c.clone().addScalar(1), iron, rustK), 0.8), skin: SH, up: last.u.clone().cross(last.v).negate() });
  if (far) return;
  if (fine) {
    // Rostflecken und Nieten auf der Kalotte, Spange über den Scheitel
    for (let q = 0; q < (captain ? 0 : 7); q++) {
      const a = hash3(q, 1, 2) * PI * 2, h = 0.15 + hash3(q, 3, 4) * 0.5;
      const ring = rings[Math.max(1, Math.round(h * nr))];
      const p = ring.c.clone().addScaledVector(ring.u, Math.sin(a) * ring.ru * 1.01).addScaledVector(ring.v, Math.cos(a) * ring.rv * 1.01);
      const n = p.clone().sub(ring.c).normalize();
      mb.ellipsoid(p, 0.012 * k, 0.012 * k, 0.012 * k, 2, 6, { group: G_METAL, color: q % 2 ? RUST : RUST2, skin: SH }, new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), PI / 2)));
    }
    for (let q = 0; q < 12; q++) {
      const a = (q / 12) * PI * 2;
      mb.ellipsoid(last.c.clone().addScaledVector(last.u, Math.sin(a) * (last.ru + 0.006 * k)).addScaledVector(last.v, Math.cos(a) * (last.rv + 0.006 * k)).add(v3(0, 0.008 * k, 0)), 0.0035 * k, 0.0035 * k, 0.0035 * k, 2, 5, { group: G_METAL, color: captain ? rgb('#b89a5a') : rgb('#4a3a2a'), skin: SH });
    }
    const band: THREE.Vector3[] = [];
    for (let q = 1; q <= nr; q++) band.push(rings[q].c.clone().addScaledVector(rings[q].v, rings[q].rv + 0.002 * k));
    band.unshift(rings[1].c.clone().add(v3(0, 0.012 * k, 0)));
    mb.sweep(band, [[0.008 * k, 0.003 * k]], 4, { group: G_METAL, color: captain ? rgb('#8a7a4a') : scaleRGB(RUST, 0.9), skin: SH, up: v3(0, 0, 1) });
  }
  // Nasal
  const nz = last.c.z + last.rv + 0.004 * k;
  if (captain) mb.box(v3(last.c.x, last.c.y - 0.03 * k, nz), 0.012 * k, 0.07 * k, 0.006 * k, { group: G_METAL, color: iron, skin: SH });
  if (!captain) return;
  // Wangenklappen
  for (const sx of [-1, 1]) {
    mb.grid(fine ? 5 : 3, fine ? 5 : 3, false, (i, j, out) => {
      const t = i / (fine ? 4 : 2), u = j / (fine ? 4 : 2);
      const a = sx * (0.95 + u * 0.75);
      const y = last.c.y - t * 0.085 * k;
      const rr = 1.0 - 0.18 * t;
      return out.set(Math.sin(a) * (last.ru + 0.006 * k) * rr, y, last.c.z + Math.cos(a) * (last.rv + 0.006 * k) * rr);
    }, { group: G_METAL, color: scaleRGB(iron, 0.9), skin: SH, orient: 1 });
    mb.grid(fine ? 5 : 3, fine ? 5 : 3, false, (i, j, out) => {
      const t = i / (fine ? 4 : 2), u = j / (fine ? 4 : 2);
      const a = sx * (0.95 + u * 0.75);
      const y = last.c.y - t * 0.085 * k;
      const rr = 1.0 - 0.18 * t;
      return out.set(Math.sin(a) * (last.ru + 0.002 * k) * rr, y, last.c.z + Math.cos(a) * (last.rv + 0.002 * k) * rr);
    }, { group: G_METAL, color: scaleRGB(iron, 0.5), skin: SH, orient: -1 });
  }
  // Kamm (Rosshaar) von vorn nach hinten
  const crest: THREE.Vector3[] = [];
  const cn = fine ? 14 : 8;
  for (let q = 0; q <= cn; q++) {
    const a = -0.6 + (q / cn) * 2.4;
    crest.push(v3(0, L.c.y + Math.cos(a) * L.ry * 1.12 + 0.03 * k, L.c.z + Math.sin(a) * L.rz * 1.12 - 0.01 * k));
  }
  mb.surface = SURF.hair;
  mb.sweep(crest, crest.map((_, q) => [0.008 * k, (0.035 + 0.02 * Math.sin((q / cn) * PI)) * k] as [number, number]), fine ? 6 : 4, { group: G_SCALES, uvTile: 0.02, color: rgb('#8a1a12'), skin: SH, up: v3(1, 0, 0), capStart: true, capEnd: true, jitter: 0.1 });
  if (fine) {
    // Haarsträhnen hängen hinten aus dem Kamm
    for (let q = 0; q < 7; q++) {
      const p = crest[1 + (q % 3)].clone().add(v3((q - 3) * 0.004 * k, -0.01 * k, 0));
      mb.sweep([p, p.clone().add(v3((q - 3) * 0.006 * k, -0.04 * k, -0.025 * k)), p.clone().add(v3((q - 3) * 0.01 * k, -0.085 * k, -0.03 * k))], [[0.004 * k, 0.0025 * k], [0.0035 * k, 0.002 * k], [0.001 * k, 0.001 * k]], 3, { group: G_SCALES, color: scaleRGB(rgb('#8a1a12'), 0.8 + 0.05 * q), skin: SH });
    }
  }
  mb.surface = SURF.metal;
  // Kammhalter
  mb.sweep([crest[0].clone().add(v3(0, -0.02 * k, 0)), crest[0]], [[0.005 * k, 0.005 * k]], 5, { group: G_METAL, color: rgb('#b89a5a'), skin: SH });
}

/** Zerrissener, rostiger Kettenkragen über Schultern und Brust (einfaches Skelett) */
function buildMailMantle(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const fine = tier === 2, far = tier === 0;
  const rows = far ? 3 : fine ? 7 : 5, cols = far ? 8 : fine ? 26 : 16;
  const chain = rgb('#6c6a66');
  const pt = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const t = i / (rows - 1);
    const a = (j / cols) * PI * 2;
    // vorn tiefer als hinten, unten zerfetzt
    const front = Math.max(0, Math.cos(a));
    let y = bs.shoulderY + 0.03 * s - t * (0.075 + 0.045 * front) * s;
    if (i === rows - 1) y += (hash3(j, 3, 1) - 0.3) * 0.05 * s;
    const sec = sectionAt(st, Math.min(y, bs.shoulderY + 0.035 * s));
    const sho = Math.pow(Math.abs(Math.sin(a)), 3) * 0.012 * s * (1 - t * 0.5);
    return sectionPoint(sec, a, -0.002 * s + sho + t * 0.004 * s - inset, out);
  };
  const skinAt = (x: number, y: number): SkinW => {
    if (y > bs.shoulderY - 0.02 * s && Math.abs(x) > bs.shoulderX * 0.75) return skin2(B.CHEST, x > 0 ? B.L_SHO : B.R_SHO, 0.45);
    return torsoSkin(bs, y);
  };
  mb.surface = SURF.metal;
  mb.grid(rows, cols, true, (i, j, out) => pt(i, j, 0, out), {
    group: G_METAL, uvTile: 0.012, jitter: 0.08,
    color: (_i, _j, x, y, z, out) => {
      const c = rusty(v3(x, y, z), chain, 0.45);
      out[0] = c[0];
      out[1] = c[1];
      out[2] = c[2];
    },
    skin: (_i, _j, x, y) => skinAt(x, y),
  });
  if (!far) mb.grid(rows, cols, true, (i, j, out) => pt(i, j, 0.004 * s, out), { group: G_METAL, color: scaleRGB(RUST, 0.45), skin: (_i, _j, x, y) => skinAt(x, y), orient: -1 });
  if (fine) {
    // herabhängende Kettenfetzen
    for (let q = 0; q < 6; q++) {
      const j = Math.round(((q * 0.37 + 0.1) % 1) * cols);
      const p = pt(rows - 1, j, -0.002 * s, new THREE.Vector3());
      const len = (0.03 + 0.03 * hash3(q, 1, 1)) * s;
      mb.sweep([p, p.clone().add(v3(0, -len, 0.004 * s))], [[0.006 * s, 0.0015 * s], [0.004 * s, 0.0015 * s]], 4, { group: G_METAL, color: rusty(p, chain, 0.9), skin: torsoSkin(bs, p.y), up: v3(p.x, 0, p.z).normalize() });
    }
  }
}

/** Armschutz (Leder, rissig) am linken Unterarm – Bogenarm des Wächters */
function buildBracer(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const e = bs.bones[B.L_FARM], w = bs.bones[B.L_HAND];
  const a = e.clone().lerp(w, 0.3), b = e.clone().lerp(w, 0.9);
  mb.surface = SURF.leather;
  mb.sweep([a, a.clone().lerp(b, 0.5), b], [[0.02 * s, 0.022 * s], [0.018 * s, 0.02 * s], [0.016 * s, 0.017 * s]], tier === 2 ? 10 : 6, { group: G_SCALES, color: rgb('#3a2a1c'), skin: skin1(B.L_FARM), uvTile: 0.03, jitter: 0.08 });
  if (tier === 2) {
    for (let q = 0; q < 3; q++) {
      const p = a.clone().lerp(b, 0.2 + q * 0.3);
      const ring: THREE.Vector3[] = [];
      for (let k = 0; k <= 8; k++) {
        const ang = (k / 8) * PI * 2;
        ring.push(p.clone().add(v3(Math.cos(ang) * 0.021 * s, 0, Math.sin(ang) * 0.022 * s)));
      }
      mb.sweep(ring, [[0.0018 * s, 0.0018 * s]], 3, { group: G_METAL, color: rusty(p, rgb('#6a6060'), 0.8), skin: skin1(B.L_FARM) });
    }
  }
}

/** Kettenhemd, Brustplatte, Schulterstücke, Ringkragen, Wappenrock und Umhang des Knochenhauptmanns */
function buildCaptainGear(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const fine = tier === 2, far = tier === 0;
  const chain = rgb('#7c8086');
  const steel = rgb('#6a6e74');
  const gold = rgb('#b89a5a');
  const red = rgb('#6e1a14');
  // Kettenhemd (Rumpf)
  const nRows = far ? 4 : fine ? 12 : 8;
  const segs = far ? 8 : fine ? 24 : 18;
  const rows: number[] = [];
  for (let q = 0; q <= nRows; q++) rows.push(lerp(bs.hipY - 0.04 * s, bs.shoulderY + 0.03 * s, q / nRows));
  mb.surface = SURF.metal;
  mb.grid(rows.length, segs, true, (i, j, out) => {
    const y = rows[i];
    sectionPoint(sectionAt(st, y), (j / segs) * PI * 2, -0.004 * s, out);
    out.z -= 0.004 * s;
    return out;
  }, { group: G_METAL, uvTile: 0.012, color: chain, skin: (i) => torsoSkin(bs, rows[i]), jitter: 0.05 });
  // Kettenärmel
  for (const side of [1, -1]) {
    const UA = side > 0 ? B.L_UARM : B.R_UARM;
    const x = side * bs.shoulderX;
    const pts: THREE.Vector3[] = [v3(x * 0.96, bs.shoulderY + 0.025 * s, -0.012 * s), v3(x, bs.shoulderY - 0.03 * s, -0.012 * s), v3(x, bs.shoulderY - bs.uArm * 0.45, -0.012 * s)];
    mb.sweep(pts, [[bs.rUArm * 0.7, bs.rUArm * 0.75], [bs.rUArm * 0.85, bs.rUArm * 0.9], [bs.rUArm * 0.72, bs.rUArm * 0.75]], far ? 5 : 8, { group: G_METAL, uvTile: 0.012, color: chain, skin: skin1(UA), capStart: false });
  }
  // Kettenschurz (vorn/hinten geteilt)
  if (!far) {
    for (const front of [1, -1]) {
      mb.grid(4, 7, false, (i, j, out) => {
        const t = i / 3;
        const u = j / 6 - 0.5;
        const y = bs.hipY - 0.03 * s - t * 0.22 * s;
        const sc = sectionAt(st, Math.max(y, bs.crotchY + 0.01 * s));
        return out.set(u * (bs.hipW * 1.9 + t * 0.04 * s), y, front * ((front > 0 ? sc.zf : sc.zb) + 0.02 * s + t * 0.03 * s));
      }, {
        group: G_METAL, uvTile: 0.012, color: scaleRGB(chain, 0.92), orient: front > 0 ? 1 : -1,
        skin: (_i, _j, x, y) => (y > bs.crotchY ? skin1(B.HIPS) : { b0: B.HIPS, b1: B.L_THIGH, w1: x > 0 ? 0.55 : 0.1, b2: B.R_THIGH, w2: x > 0 ? 0.1 : 0.55, b3: 0, w3: 0 }),
      });
    }
  }
  // Wappenrock (vorn + hinten) mit Turm-Wappen (Alte Warte)
  mb.surface = SURF.cloth;
  const tr = far ? 3 : fine ? 12 : 8, tc = far ? 3 : fine ? 8 : 6;
  const emblem = (x: number, y: number): RGB | null => {
    const cx = x / s, cy = (y - (bs.chestY - 0.03 * s)) / s;
    const d = Math.hypot(cx, cy);
    if (d > 0.03 && d < 0.05) return gold;
    if (fine && Math.abs(cx) < 0.012 && cy > -0.022 && cy < 0.018) return gold;
    if (fine && Math.abs(cx) < 0.018 && cy > 0.012 && cy < 0.02 && Math.sin(cx * 500) > 0) return gold;
    return null;
  };
  for (const front of [1, -1]) {
    mb.grid(tr, tc, false, (i, j, out) => {
      const t = i / (tr - 1);
      const u = j / (tc - 1) - 0.5;
      const ragged = (Math.sin(j * 6.1 + front * 2) * 0.5 + 0.5) * 0.06 * s * smoothstep(0.85, 1, t);
      const y = lerp(bs.shoulderY - 0.01 * s, bs.hipY - 0.3 * s, t) + ragged;
      const sc = sectionAt(st, Math.max(y, bs.crotchY + 0.01 * s));
      const w = (y > bs.waistY ? 0.13 : 0.14) * s;
      out.set(u * w * 2, y, front * ((front > 0 ? sc.zf : sc.zb) + 0.012 * s + (y < bs.hipY ? 0.03 * s * (bs.hipY - y) / (0.3 * s) : 0)));
      if (y < bs.crotchY) out.z = front * (0.08 * s + 0.03 * s * t);
      return out;
    }, {
      group: G_SCALES, uvTile: 0.03, jitter: 0.06, orient: front > 0 ? 1 : -1,
      color: (_i, j, x, y, _z, out) => {
        let c = (front > 0 && !far && emblem(x, y)) || red;
        // goldener Saum an den Seiten (Fein)
        if (fine && (j === 0 || j === tc - 1)) c = mix(red, gold, 0.6);
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
      },
      skin: (_i, _j, x, y) => (y > bs.hipY ? torsoSkin(bs, y) : { b0: B.HIPS, b1: B.L_THIGH, w1: x > 0 ? 0.45 : 0.1, b2: B.R_THIGH, w2: x > 0 ? 0.1 : 0.45, b3: 0, w3: 0 }),
    });
  }
  // Gürtel mit Schnalle
  {
    const y = bs.waistY - 0.005 * s;
    const ring: THREE.Vector3[] = [];
    const n = far ? 8 : 18;
    for (let q = 0; q <= n; q++) ring.push(sectionPoint(sectionAt(st, y), (q / n) * PI * 2, 0.02 * s, new THREE.Vector3()));
    mb.surface = SURF.leather;
    mb.sweep(ring, [[0.004 * s, 0.014 * s]], far ? 3 : 4, { group: G_SCALES, color: rgb('#2a1a12'), skin: torsoSkin(bs, y), up: v3(0, 1, 0) });
    if (!far) {
      mb.surface = SURF.metal;
      mb.box(sectionPoint(sectionAt(st, y), 0, 0.026 * s, new THREE.Vector3()), 0.03 * s, 0.026 * s, 0.006 * s, { group: G_METAL, color: gold, skin: torsoSkin(bs, y) });
    }
  }
  if (!far) {
    // Brustplatte über dem Kettenhemd (unter dem Wappenrock sichtbar an den Seiten), Ringkragen
    mb.surface = SURF.metal;
    const gr = fine ? 4 : 3, gc = fine ? 16 : 10;
    mb.grid(gr, gc + 1, false, (i, j, out) => {
      const y = bs.shoulderY + 0.045 * s - (i / (gr - 1)) * 0.045 * s;
      const a = -1.9 + (j / gc) * 3.8;
      return sectionPoint(sectionAt(st, y), a, 0.022 * s + (i / (gr - 1)) * 0.006 * s, out);
    }, { group: G_METAL, color: steel, skin: (_i, _j, _x, y) => (y > bs.shoulderY + 0.03 * s ? skin2(B.CHEST, B.NECK, 0.3) : skin1(B.CHEST)), jitter: 0.04 });
    // Schulterstücke (zwei Lamellen) mit goldenem Rand
    for (const side of [1, -1]) {
      const UA = side > 0 ? B.L_UARM : B.R_UARM;
      const SHO = side > 0 ? B.L_SHO : B.R_SHO;
      const x = side * bs.shoulderX;
      for (let lam = 0; lam < 2; lam++) {
        const r = bs.rUArm * 1.55 + 0.016 * s - lam * 0.004 * s;
        const yOff = -lam * 0.028 * s;
        const pr = fine ? 5 : 3, pc = fine ? 11 : 7;
        mb.grid(pr, pc, false, (i, j, out) => {
          const ph = (i / (pr - 1)) * 1.2;
          const th = ((j / (pc - 1)) * 2 - 1) * 1.65;
          return out.set(x + side * 0.004 * s + side * Math.sin(ph) * r * Math.cos(th) * 0.95, bs.shoulderY + 0.006 * s + yOff + Math.cos(ph) * r * 0.45, -0.01 * s + Math.sin(ph) * Math.sin(th) * r);
        }, { group: G_METAL, color: lam ? scaleRGB(steel, 0.85) : steel, skin: lam ? skin1(UA) : skin2(SHO, UA, 0.5), orient: 1, jitter: 0.04 });
        if (fine) {
          const edge: THREE.Vector3[] = [];
          for (let j = 0; j < pc; j++) {
            const th = ((j / (pc - 1)) * 2 - 1) * 1.65;
            edge.push(v3(x + side * 0.004 * s + side * Math.sin(1.2) * r * Math.cos(th) * 0.95, bs.shoulderY + 0.006 * s + yOff + Math.cos(1.2) * r * 0.45, -0.01 * s + Math.sin(1.2) * Math.sin(th) * r));
          }
          mb.sweep(edge, [[0.003 * s, 0.003 * s]], 4, { group: G_METAL, color: gold, skin: lam ? skin1(UA) : skin2(SHO, UA, 0.5) });
        }
      }
    }
  }
  // Umhang über den Rücken (Umhangknochen schwingen nach), Saum zerrissen, Fibel
  {
    const nY = far ? 4 : fine ? 11 : 7;
    const nX = far ? 5 : fine ? 15 : 11;
    const yTop = bs.shoulderY + 0.04 * s;
    const yHem = bs.kneeY - 0.02 * s;
    const ys: number[] = [];
    for (let q = 0; q <= nY; q++) ys.push(lerp(yTop, yHem, q / nY));
    const skinFn = (i: number): SkinW => {
      const t = i / nY;
      if (t < 0.15) return skin1(B.CHEST);
      if (t < 0.35) return skin2(B.CHEST, B.CLOAK1, smoothstep(0.15, 0.35, t));
      if (t < 0.55) return skin1(B.CLOAK1);
      return skin2(B.CLOAK1, B.CLOAK2, smoothstep(0.55, 0.95, t));
    };
    const pt = (i: number, j: number, inset: number, out: THREE.Vector3) => {
      const y = ys[i];
      const u = j / (nX - 1);
      const a = PI + (u * 2 - 1) * 1.05;
      const sc = sectionAt(st, Math.max(y, bs.crotchY));
      const d = bs.shoulderY - y;
      const rx = Math.max(sc.rx, bs.hipW) + 0.05 * s + d * 0.06;
      const zb = Math.max(sc.zb, bs.dHipB) + 0.05 * s + d * 0.1;
      const fold = fine ? 0.012 * s * Math.sin(u * 19) * smoothstep(yTop, yHem, y) : 0;
      const ragged = i === nY ? (Math.sin(j * 4.7) * 0.5 + 0.5) * 0.09 * s + (fine ? hash3(j, 2, 2) * 0.04 * s : 0) : 0;
      return out.set(Math.sin(a) * (rx - inset), y + ragged, Math.cos(a) * (zb - inset + fold) - 0.01 * s);
    };
    mb.surface = SURF.cloth;
    mb.grid(ys.length, nX, false, (i, j, out) => pt(i, j, 0, out), {
      group: G_SCALES, uvTile: 0.03, skin: skinFn, jitter: 0.06,
      color: (i, _j, _x, _y, _z, out) => {
        const c = scaleRGB(red, 0.85 - 0.25 * (i / nY));
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
      },
    });
    mb.grid(ys.length, nX, false, (i, j, out) => pt(i, j, 0.006 * s, out), { group: G_SCALES, color: scaleRGB(red, 0.4), skin: skinFn, orient: -1 });
    if (fine) {
      // Fibeln an beiden Schultern (Gold) und Löcher-Ränder am Saum (dunkel)
      mb.surface = SURF.metal;
      for (const side of [1, -1]) {
        const p = v3(side * bs.shoulderX * 0.85, bs.shoulderY + 0.03 * s, -0.005 * s);
        mb.ellipsoid(p, 0.017 * s, 0.017 * s, 0.007 * s, 3, 10, { group: G_METAL, color: gold, skin: skin1(B.CHEST) }, new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), -PI / 2));
      }
      mb.surface = SURF.cloth;
      const hem: THREE.Vector3[] = [];
      for (let j = 0; j < nX; j++) hem.push(pt(nY, j, -0.002 * s, new THREE.Vector3()));
      mb.sweep(hem, [[0.004 * s, 0.004 * s]], 4, { group: G_SCALES, color: scaleRGB(red, 0.35), skin: skinFn(nY) });
    }
  }
}

function buildSkeleton(kind: SkelKind, bs: BodySpec, tier: DetailTier): HumanoidBuild {
  const mb = new MeshBuilder();
  mb.detail = tier;
  const s = bs.s;
  const st = torsoStations(bs);
  const P = (b: number) => bs.bones[b].clone();
  const captain = kind === 'skeleton_captain';
  const fine = tier === 2, far = tier === 0;
  const glow: RGB = captain ? [1.3, 0.42, 0.12] : [0.4, 0.95, 1.05];
  const { L, mouth } = buildSkull(mb, bs, glow, tier, captain);
  // Rumpf: beim Hauptmann unter Kettenhemd und Wappenrock verborgen → nur Halswirbel
  buildTrunk(mb, bs, tier, !captain);
  buildLimbs(mb, bs, tier, captain ? 1 : 0);

  // ── Ausrüstung
  // Gürtel + Lendentuch
  const beltY = bs.hipY + 0.06 * s;
  if (!captain) {
    const sec = sectionAt(st, beltY);
    const ring: THREE.Vector3[] = [];
    const n = far ? 8 : 16;
    for (let q = 0; q <= n; q++) ring.push(sectionPoint(sec, (q / n) * PI * 2, -0.012 * s, new THREE.Vector3()));
    mb.surface = SURF.leather;
    mb.sweep(ring, [[0.012 * s, 0.006 * s]], far ? 3 : 4, { group: G_SCALES, uvTile: 0.03, color: rgb('#4a3a26'), skin: skin1(B.HIPS), up: v3(0, 1, 0) });
    const col = kind === 'skeleton' ? rgb('#5a4a36') : rgb('#4a4a3a');
    mb.surface = SURF.cloth;
    const lr = far ? 3 : fine ? 7 : 5, lc = far ? 3 : fine ? 8 : 6;
    for (const front of [1, -1]) {
      mb.grid(lr, lc, false, (i, j, out) => {
        const t = i / (lr - 1);
        const u = j / (lc - 1) - 0.5;
        const ragged = (Math.sin(j * 7.3 + front * 3) * 0.5 + 0.5) * 0.05 * s;
        const y = beltY - 0.005 * s - t * (0.25 * s - ragged * (t > 0.9 ? 1 : 0));
        const sc = sectionAt(st, Math.max(y, bs.crotchY + 0.01 * s));
        return out.set(u * 0.17 * s, y, front * (front > 0 ? sc.zf : sc.zb) * 0.8 + front * 0.02 * s * t);
      }, {
        group: G_SCALES, uvTile: 0.03, jitter: 0.08, orient: front > 0 ? 1 : -1,
        color: fine ? (i, j, _x, _y, _z, out) => {
          // Flecken und dunklere, ausgefranste Kante
          const c = mix(col, rgb('#2a2218'), (i === lr - 1 ? 0.45 : 0) + (hash3(i, j, front) > 0.85 ? 0.3 : 0));
          out[0] = c[0];
          out[1] = c[1];
          out[2] = c[2];
        } : col,
        skin: (_i, _j, x, y) => (y > bs.crotchY ? skin1(B.HIPS) : { b0: B.HIPS, b1: B.L_THIGH, w1: x > 0 ? 0.5 : 0.1, b2: B.R_THIGH, w2: x > 0 ? 0.1 : 0.5, b3: 0, w3: 0 }),
      });
    }
  }
  let bowString: number | undefined;
  let muzzle: THREE.Vector3 | undefined;
  const main: VisualPart =
    kind === 'skeleton_archer' ? part('bow_short', '#5a4a38', '#2a2018', '#c8c0a8') : captain ? part('longsword', '#9a9ca0', '#2a1a12', '#6a5a40') : part('sword', '#8a7a68', '#3a2a1a', '#5a4a3a');
  {
    mb.surface = SURF.metal;
    const info = buildMainItem(mb, main, bs, P(B.PROP_R), skin1(B.PROP_R));
    bowString = info.bowString;
    muzzle = info.muzzle;
  }
  if (kind === 'skeleton') {
    // rostiger Helm, zerrissener Kettenkragen
    buildHelmet(mb, L, tier, false);
    buildMailMantle(mb, bs, tier);
    // rostige Schulterplatte links
    const UA = B.L_UARM;
    const x = bs.shoulderX;
    const r = bs.rUArm * 1.5 + 0.018 * s;
    const pr = far ? 3 : fine ? 6 : 4, pc = far ? 5 : fine ? 13 : 9;
    mb.surface = SURF.metal;
    for (const layer of [0, 1]) {
      if (far && layer === 0) continue;
      mb.grid(pr, pc, false, (i, j, out) => {
        const ph = (i / (pr - 1)) * 1.2;
        const th = ((j / (pc - 1)) * 2 - 1) * 1.6;
        const rr = r + layer * 0.004 * s - (layer ? 0 : 0.003 * s);
        return out.set(x + Math.sin(ph) * rr * Math.cos(th) * 0.9, bs.shoulderY - 0.004 * s + Math.cos(ph) * rr * 0.42, -0.012 * s + Math.sin(ph) * Math.sin(th) * rr * 0.95);
      }, {
        group: G_METAL, skin: skin1(UA), orient: layer ? 1 : -1, jitter: 0.12,
        color: layer ? (fine ? (_i, _j, px, py, pz, o) => { const c = rusty(v3(px, py, pz), rgb('#6a5848'), 0.8); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } : rgb('#6a5240')) : rgb('#4a3a2e'),
      });
    }
    if (fine) {
      for (let q = 0; q < 5; q++) {
        const th = ((q / 4) * 2 - 1) * 1.3;
        mb.ellipsoid(v3(x + Math.sin(0.9) * (r + 0.005 * s) * Math.cos(th) * 0.9, bs.shoulderY - 0.004 * s + Math.cos(0.9) * (r + 0.005 * s) * 0.42, -0.012 * s + Math.sin(0.9) * Math.sin(th) * (r + 0.005 * s) * 0.95), 0.004 * s, 0.004 * s, 0.004 * s, 2, 5, { group: G_METAL, color: RUST, skin: skin1(UA) });
      }
    }
    // Riemen quer über die Brust
    if (!far) {
      const a = v3(bs.shoulderX * 0.7, bs.shoulderY + 0.01 * s, -0.01 * s);
      const m = sectionPoint(sectionAt(st, bs.chestY - 0.04 * s), -0.2, 0.0, new THREE.Vector3());
      const b = sectionPoint(sectionAt(st, beltY + 0.02 * s), -1.2, -0.004 * s, new THREE.Vector3());
      mb.surface = SURF.leather;
      mb.sweep([a, m, b], [[0.003 * s, 0.014 * s]], 4, { group: G_SCALES, color: rgb('#3a2a1a'), skins: [skin1(B.CHEST), skin1(B.CHEST), skin2(B.SPINE, B.HIPS, 0.5)], up: v3(0, 0, 1) });
    }
  }
  if (kind === 'skeleton_archer') {
    buildQuiver(mb, bs, rgb('#3a2e22'));
    if (!far) {
      const sub = new MeshBuilder();
      sub.surface = SURF.wood;
      buildArrowProp(sub, Math.pow(bs.s, 0.6), skin1(B.PROP_L));
      appendTranslated(mb, sub, bs.bones[B.PROP_L]);
      buildBracer(mb, bs, tier);
    }
    // zerschlissene Kapuze
    const k = L.k;
    const col = rgb('#3e3a32');
    const hr = far ? 4 : fine ? 10 : 7, hc = far ? 8 : fine ? 22 : 15;
    const cap = Math.round((hr - 1) * 0.66);
    mb.surface = SURF.cloth;
    mb.grid(hr, hc, false, (i, j, out) => {
      const th = 0.7 + (j / (hc - 1)) * (PI * 2 - 1.4) - PI;
      const thw = th > 0 ? th - PI : th + PI;
      if (i <= cap) {
        const ph = 0.05 + (i / cap) * 1.85;
        skullPoint(L, thw, ph, out).sub(L.c).multiplyScalar(1.18).add(L.c);
        out.y += 0.01 * k;
        return out;
      }
      const t = (i - cap) / (hr - 1 - cap);
      const top = skullPoint(L, thw, 1.9, new THREE.Vector3()).sub(L.c).multiplyScalar(1.18).add(L.c);
      const sh = v3(Math.sin(thw) * bs.shoulderW * 0.85, bs.shoulderY + 0.02 * s, Math.cos(thw) * bs.dChestF);
      out.copy(top).lerp(sh, t);
      out.y -= (Math.sin(j * 5.1) * 0.5 + 0.5) * 0.04 * s * t + (fine && i === hr - 1 ? hash3(j, 1, 1) * 0.03 * s : 0);
      return out;
    }, {
      group: G_SCALES, uvTile: 0.03, jitter: 0.1,
      color: fine ? (i, j, _x, _y, _z, o) => { const c = mix(col, rgb('#2a2620'), (i >= hr - 2 ? 0.4 : 0) + (hash3(i, j, 9) > 0.88 ? 0.35 : 0)); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } : col,
      skin: (i) => (i <= cap ? skin1(B.HEAD) : i <= cap + 1 ? skin2(B.HEAD, B.NECK, 0.6) : skin2(B.NECK, B.CHEST, 0.7)),
    });
    if (!far) mb.grid(cap + 1, hc, false, (i, j, out) => {
      const th = 0.7 + (j / (hc - 1)) * (PI * 2 - 1.4) - PI;
      const thw = th > 0 ? th - PI : th + PI;
      const ph = 0.05 + (i / cap) * 1.85;
      skullPoint(L, thw, ph, out).sub(L.c).multiplyScalar(1.15).add(L.c);
      out.y += 0.01 * k;
      return out;
    }, { color: scaleRGB(col, 0.4), skin: skin1(B.HEAD), orient: -1 });
  }
  if (captain) {
    buildCaptainGear(mb, bs, tier);
    buildHelmet(mb, L, tier, true);
    mb.surface = SURF.wood;
    buildOffItem(mb, part('shield_round', '#3a2a22', '#6a1a14', '#55565a'), bs, P(B.PROP_L), skin1(B.PROP_L), skin1(B.LANTERN));
  }

  if (far) mergeFarGroups(mb);
  capGroups(mb, CREATURE_GROUP_LIMIT[kind]);
  void G_MATTE;
  const geo = mb.build();
  const H = bs.H;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.45, 0), H * 1.05 + 0.4);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-H, -0.6, -H), new THREE.Vector3(H, H * 1.3, H));
  return { geo, mouth: mouth.sub(bs.bones[B.HEAD]), headCenter: L.c.clone().sub(bs.bones[B.HEAD]), bowString, muzzle };
}

/** Materialien der Skelette: Knochen (Poren-Relief), Metall der Figuren, Leuchten, Stoff/Leder (Gewebe-Relief) */
function skeletonMaterials(): { list: THREE.Material[]; rim: { value: THREE.Color }[] } {
  const base = createCharacterMaterials();
  const keep = new Set<THREE.Material>([base.list[1], base.list[2]]);
  for (const m of base.list) if (!keep.has(m)) m.dispose();
  return createBoneMaterials(base.list[1], base.list[2], base.rim[1]);
}

export function skeletonSetup(kind: SkelKind, seed: number): HumanoidSetup {
  const bs = skeletonBody(kind);
  return {
    kind,
    bs,
    mainKind: kind === 'skeleton_archer' ? 'bow_short' : kind === 'skeleton_captain' ? 'longsword' : 'sword',
    offKind: kind === 'skeleton_captain' ? 'shield_round' : null,
    hasCloak: kind === 'skeleton_captain',
    arrowInGeometry: kind === 'skeleton_archer',
    armAbd: 0.07,
    hunch: kind === 'skeleton_captain' ? 0.05 : 0.18,
    key: 'skeleton:' + kind,
    build: (tier) => buildSkeleton(kind, bs, tier),
    materials: skeletonMaterials,
    actions:
      kind === 'skeleton_archer'
        ? { attack: 'attack_melee', attack2: 'attack_melee', shoot: 'shoot_bow', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' }
        : { attack: 'attack_melee', attack2: 'attack_heavy', shoot: 'throw', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' },
    tint: new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 4.3) % 1)),
  };
}
