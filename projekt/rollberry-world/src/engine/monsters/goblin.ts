import * as THREE from 'three';
import { defaultAppearance } from '../../data/races';
import type { Appearance } from '../../data/types';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildLegs, buildNeck, buildSkirt, buildTorso, makeCtx,
  sectionAt, sectionPoint, torsoSkin, torsoStations,
} from '../character/body';
import { FOOT_GOBLIN } from '../character/foot_bare';
import { createCharacterMaterials } from '../character/materials';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, clamp, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { Outfit, VisualPart } from '../character/outfit';
import { computeBody, placeHandBones, type BodySpec } from '../character/proportions';
import { buildMainItem, buildOffItem } from '../character/props';
import { B } from '../character/rig';
import { buildArrowProp } from '../character/weapons';
import type { HumanoidBuild, HumanoidSetup } from './humanoid';
import { CREATURE_GROUP_LIMIT, type DetailTier } from './detail';
import { mergeFarGroups, tuft } from './geom';
import { buildCrown, buildHair, buildHood, buildSkullTrophy } from './goblin_gear';
import { GOBLIN_FINGERS, buildGoblinHands } from './goblin_limbs';
import { prepGoblinHead, buildGoblinHead, goblinHead, goblinLook, placeFaceBones, type GoblinKind } from './goblin_head';

/**
 * Goblins: Grundkörper eines Halblings (klein, große Füße) mit grüner Haut, eigenem Kopf
 * (große spitze Ohren, Hakennase, Unterbiss mit Hauern, gelbe Augen) und eigener Ausrüstung.
 *  goblin        – Lederwams, Krummsäbel, Rundschild, Fellstück über der Schulter, Trophäen am Gürtel
 *  goblin_archer – Kapuze, Wams, Kurzbogen, Köcher, Armschutz, Alarmhorn
 *  goblin_boss   – größer, Kettenhemd, Fellumhang mit Fellkragen, Knochenkrone, Kriegsbemalung und Narben,
 *                  Stachel-Schulterstück, Schädeltrophäe, Krummsäbel, Schild
 *
 * Detailstufen (detail.ts): 0 Fern = eigener, sehr einfacher Körper (≤ 2 k Dreiecke); 1 Mittel = bisheriger
 * Stand (Körper aus character/body.ts in Stufe 1); 2 Fein = feiner Kopf (Lider, Wimpernkante, Lippen, schiefe
 * Zähne, Ohrenrand mit Kerben, Ohrringe, Warzen, Falten), Nähte, Fellsträhnen, Trophäen; Körper in Stufe 2,
 * falls das Budget es erlaubt, sonst Stufe 1.
 */

const PI = Math.PI;

function part(kind: string, c1: string, c2: string, c3: string, length = 1, id = 'gob_' + kind): VisualPart {
  return { id, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length };
}

const SKINS = ['#6d7f3a', '#7b8b40', '#5d7132', '#83873e'];

function goblinBody(kind: GoblinKind, seed: number): BodySpec {
  const base = defaultAppearance('halfling', 'm');
  const app: Appearance = {
    ...base,
    bodyPreset: kind === 'goblin_boss' ? 'athletic' : 'slender',
    height: kind === 'goblin_boss' ? 1 : 0.22,
    skin: SKINS[Math.floor(seed * 97) % SKINS.length],
    hairStyle: 'bald',
    beardStyle: 'none',
    raceOptions: { ...base.raceOptions, barefoot: 'yes', cheeks: 0 },
  };
  const bs = computeBody(app);
  // kräftigerer Hals für den großen Kopf; Lid-, Augen- und Mimikknochen an das Goblingesicht setzen
  bs.rNeck *= 1.45;
  bs.hand.digits = GOBLIN_FINGERS;
  bs.hand.flesh = 1.12;
  placeHandBones(bs.bones, bs.hand);
  placeFaceBones(bs, goblinHead(bs, kind));
  return bs;
}

function outfitOf(kind: GoblinKind): Outfit {
  switch (kind) {
    case 'goblin':
      return {
        body: part('leather_armor', '#5a4430', '#3a2a1c', '#7a786e'),
        legs: part('trousers', '#4a3a2a', '#3a2a1a', '#2a1a10'),
        feet: null,
        head: null,
        cloak: null,
        main: part('scimitar', '#8e877c', '#3a2a1a', '#6a5a40'),
        off: part('shield_round', '#6a5030', '#8a2a1a', '#55534e'),
        amulet: part('amulet', '#e0d4b4', '#4a3420', '#000000', 1, 'gob_tooth'),
      };
    case 'goblin_archer':
      return {
        body: part('jerkin', '#4a4430', '#3e4a2a', '#2a1e14'),
        legs: part('trousers', '#3a3024', '#2a2018', '#1a1410'),
        feet: null,
        head: null,
        cloak: null,
        main: part('bow_short', '#6a4a2a', '#2a1a10', '#d8d0b8'),
        off: null,
        amulet: null,
      };
    case 'goblin_boss':
      return {
        body: part('chainmail', '#7a7e84', '#4a3a2a', '#3a2a1a'),
        legs: part('trousers', '#3a2a1e', '#2a1a12', '#1a120c'),
        feet: null,
        head: null,
        cloak: part('cloak', '#5e4a38', '#3a2c20', '#d8ccb0', 0.42, 'gob_fur'),
        main: part('scimitar', '#b0b4b8', '#2a1a12', '#8a6a3a'),
        off: part('shield_round', '#4a3020', '#7a1a10', '#6a6a68'),
        amulet: part('amulet', '#e8dcc0', '#4a3420', '#000000', 1, 'gob_tooth'),
      };
  }
}

// ───────────────────────────── Ausrüstung ─────────────────────────────

/** Köcher auf dem Rücken (Bogenschützen) */
export function buildQuiver(mb: MeshBuilder, bs: BodySpec, leather: RGB): void {
  const s = bs.s;
  const fine = mb.detail === 2, far = mb.detail === 0;
  const sk = skin1(B.CHEST);
  const back = -(bs.dChestB + 0.035 * s);
  const a = v3(0.06 * s, bs.waistY - 0.04 * s, back - 0.03 * s);
  const b = v3(-0.08 * s, bs.shoulderY + 0.08 * s, back - 0.06 * s);
  const r = 0.042 * Math.pow(s, 0.8);
  const prev = mb.surface;
  mb.surface = SURF.leather;
  mb.sweep([a, b], [[r, r * 0.85]], far ? 5 : fine ? 12 : 8, { color: leather, skin: sk, capStart: true, uvTile: 0.03 });
  if (far) {
    mb.surface = prev;
    return;
  }
  mb.sweep([b.clone().lerp(a, 0.02), b.clone().lerp(a, -0.01)], [[r * 1.08, r * 0.95]], fine ? 12 : 8, { color: scaleRGB(leather, 0.7), skin: sk });
  const dir = b.clone().sub(a).normalize();
  if (fine) {
    // Lederbänder und Naht
    for (const t of [0.25, 0.7]) mb.sweep([a.clone().lerp(b, t - 0.015), a.clone().lerp(b, t + 0.015)], [[r * 1.05, r * 0.9]], 12, { color: scaleRGB(leather, 0.6), skin: sk });
    for (let q = 1; q < 12; q++) {
      const p = a.clone().lerp(b, q / 12).add(v3(r * 0.98, 0, 0));
      mb.box(p, 0.003 * s, 0.008 * s, 0.003 * s, { color: rgb('#c8b890'), skin: sk, q: new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir) });
    }
  }
  const na = fine ? 9 : 6;
  for (let q = 0; q < na; q++) {
    const ang = (q / na) * PI * 2;
    const off = v3(Math.cos(ang) * r * 0.5, 0, Math.sin(ang) * r * 0.5);
    const p0 = b.clone().add(off).addScaledVector(dir, -0.04 * s);
    const p1 = p0.clone().addScaledVector(dir, 0.11 * s + (q % 2) * 0.015 * s);
    mb.surface = SURF.wood;
    mb.sweep([p0, p1], [[0.003 * s, 0.003 * s]], 3, { color: rgb('#8a6a42'), skin: sk });
    mb.surface = SURF.hair;
    mb.sweep([p1.clone().addScaledVector(dir, -0.05 * s), p1], [[0.002 * s, 0.012 * s]], 3, { color: q % 3 ? rgb('#d8d0b8') : rgb('#8a2a1a'), skin: sk, up: v3(Math.cos(ang), 0, Math.sin(ang)) });
  }
  // Riemen
  mb.surface = SURF.leather;
  const s1 = v3(-bs.shoulderX * 0.6, bs.shoulderY + 0.02 * s, -0.005 * s);
  const s2 = v3(bs.waistW * 0.6, bs.waistY + 0.02 * s, bs.dWaistF + 0.012 * s);
  mb.sweep([s1, v3(-0.02 * s, bs.chestY, bs.dChestF + 0.014 * s), s2], [[0.003 * s, 0.01 * s]], 4, { color: scaleRGB(leather, 0.8), skin: sk, up: v3(0, 0, 1) });
  mb.surface = prev;
}

/** Riemen über die Brust mit Schnalle und Stichen (Nähte), Gürteltasche, Armschienen aus Leder */
function buildStraps(mb: MeshBuilder, bs: BodySpec, leather: RGB, tier: DetailTier, cross: boolean): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const fine = tier === 2;
  const off = 0.022 * s;
  mb.surface = SURF.leather;
  if (cross) {
    // Schräger Riemen: rechte Schulter → linke Hüfte, vorn und hinten
    for (const side of [1, -1]) {
      const pts: THREE.Vector3[] = [];
      const skins: SkinW[] = [];
      const n = fine ? 10 : 6;
      for (let q = 0; q <= n; q++) {
        const t = q / n;
        const y = bs.shoulderY + 0.01 * s - t * (bs.shoulderY - bs.waistY + 0.03 * s);
        const a = side > 0 ? -0.55 + t * 1.6 : PI + 0.55 - t * 1.6;
        pts.push(sectionPoint(sectionAt(st, y), a, off, new THREE.Vector3()));
        skins.push(torsoSkin(bs, y));
      }
      mb.sweep(pts, [[0.003 * s, 0.011 * s]], 4, { color: leather, skins, up: v3(0, 0, side) });
      if (fine) {
        // Stiche entlang beider Kanten
        for (let q = 1; q < pts.length - 1; q++) {
          const d = pts[q + 1].clone().sub(pts[q - 1]).normalize();
          for (const e of [-1, 1]) {
            const nrm = v3(pts[q].x, 0, pts[q].z).normalize();
            const side2 = new THREE.Vector3().crossVectors(d, nrm).normalize();
            const p = pts[q].clone().addScaledVector(side2, e * 0.0075 * s).addScaledVector(nrm, 0.0035 * s);
            mb.box(p, 0.0022 * s, 0.006 * s, 0.0016 * s, { color: rgb('#c8b890'), skin: skins[q], q: new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d) });
          }
        }
      }
      if (side > 0) {
        // Schnalle auf der Brust
        const P = pts[Math.round(n * 0.45)];
        mb.surface = SURF.metal;
        mb.box(P.clone().add(v3(0, 0, 0.004 * s)), 0.022 * s, 0.018 * s, 0.004 * s, { group: G_METAL, color: rgb('#8a7a5a'), skin: torsoSkin(bs, P.y), q: new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), -0.6) });
        mb.surface = SURF.leather;
      }
    }
  }
  // Gürteltasche rechts vorn mit Klappe
  {
    const y = bs.hipY + 0.035 * s;
    const p = sectionPoint(sectionAt(st, y), -0.7, off + 0.015 * s, new THREE.Vector3());
    const sk = skin2(B.HIPS, B.R_THIGH, 0.2);
    mb.ellipsoid(p, 0.03 * s, 0.032 * s, 0.018 * s, fine ? 4 : 3, fine ? 8 : 6, { color: scaleRGB(leather, 1.1), skin: sk }, new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), -0.7));
    mb.ellipsoid(p.clone().add(v3(0, 0.016 * s, 0.006 * s)), 0.031 * s, 0.014 * s, 0.017 * s, 3, fine ? 8 : 6, { color: scaleRGB(leather, 0.8), skin: sk }, new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), -0.7));
  }
  // Armschienen (Leder, geschnürt)
  for (const sd of [1, -1]) {
    const FA = sd > 0 ? B.L_FARM : B.R_FARM;
    const HA = sd > 0 ? B.L_HAND : B.R_HAND;
    const e = bs.bones[FA], w = bs.bones[HA];
    const a = e.clone().lerp(w, 0.35), b = e.clone().lerp(w, 0.92);
    const r0 = bs.rFArm * 1.12 + 0.006 * s, r1 = bs.rWrist * 1.15 + 0.006 * s;
    mb.sweep([a, a.clone().lerp(b, 0.5), b], [[r0, r0], [(r0 + r1) / 2, (r0 + r1) / 2], [r1, r1]], fine ? 10 : 7, { color: scaleRGB(leather, 0.92), skin: skin1(FA), capStart: false, capEnd: false, uvTile: 0.03 });
    if (fine) {
      // Schnürung
      for (let q = 0; q < 4; q++) {
        const p = a.clone().lerp(b, 0.15 + q * 0.22);
        const rr = r0 + (r1 - r0) * (0.15 + q * 0.22) + 0.002 * s;
        const ring: THREE.Vector3[] = [];
        for (let k = 0; k <= 8; k++) {
          const ang = (k / 8) * PI * 2;
          ring.push(p.clone().add(v3(Math.cos(ang) * rr, 0, Math.sin(ang) * rr)));
        }
        mb.sweep(ring, [[0.0015 * s, 0.0015 * s]], 3, { color: rgb('#2a1a10'), skin: skin1(FA) });
      }
    }
  }
}

/** Fellstück: Pelz über einer Schulter (Goblin) bzw. Fellkragen rundum (Häuptling), fein mit Strähnen */
function buildPelt(mb: MeshBuilder, bs: BodySpec, col: RGB, tier: DetailTier, collar: boolean, extra: number): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const fine = tier === 2;
  const rows = fine ? 7 : tier === 1 ? 5 : 3, cols = fine ? 15 : tier === 1 ? 9 : 5;
  // Bogen um den Hals: Kragen rundum, Pelz nur links (über der Schulter, vorn und hinten herab)
  const a0 = collar ? -PI : 0.15, a1 = collar ? PI : PI - 0.15;
  const pt = (i: number, j: number, inset: number, out: THREE.Vector3) => {
    const t = i / (rows - 1);
    const u = j / (cols - 1);
    const a = a0 + (a1 - a0) * u;
    const drop = (collar ? 0.08 : 0.13) * s * t * (1 + (collar ? 0 : 0.8 * Math.sin(u * PI))) + extra * t * s;
    const y = bs.shoulderY + 0.045 * s - drop;
    const sec = sectionAt(st, Math.min(y, bs.shoulderY + 0.03 * s));
    const reach = collar ? 1 : 0.55 + 0.45 * Math.sin(u * PI);
    const off = 0.026 * s + 0.03 * s * t * reach - inset;
    // Fell über die Schulterkuppe (seitlich weiter außen)
    const shoulder = Math.max(0, Math.sin(a)) * (collar ? 1 : 1.2) * 0.02 * s * (1 - t);
    sectionPoint(sec, a, off + shoulder, out);
    // ausgefranster Rand
    if (i === rows - 1) out.y -= (Math.sin(j * 3.7) * 0.5 + 0.5) * 0.02 * s;
    return out;
  };
  const skinAt = (y: number, x: number): SkinW => {
    if (y > bs.shoulderY - 0.02 * s) return Math.abs(x) > bs.shoulderX * 0.7 ? skin2(B.CHEST, x > 0 ? B.L_SHO : B.R_SHO, 0.4) : skin1(B.CHEST);
    return torsoSkin(bs, y);
  };
  mb.surface = SURF.fur;
  mb.grid(rows, cols, false, (i, j, out) => pt(i, j, 0, out), { color: col, skin: (_i, _j, x, y) => skinAt(y, x), jitter: 0.08, uvTile: 0.02 });
  mb.grid(rows, cols, false, (i, j, out) => pt(i, j, 0.005 * s, out), { color: scaleRGB(col, 0.55), skin: (_i, _j, x, y) => skinAt(y, x), orient: -1 });
  if (tier === 0) return;
  // dichte Fellsträhnen in Lagen, zum Rand hin länger; Töne leicht gemischt
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3();
  const n = (collar ? 520 : 300) * (fine ? 1 : 0.2);
  for (let q = 0; q < n; q++) {
    const u = Math.pow((q + 0.5) / n, 0.85); // obere Lagen zuletzt: von unten nach oben decken
    const fi = (rows - 1) * (0.98 - 0.95 * u);
    const fj = (cols - 1) * ((q * 0.618034 + 0.13 * hash3(q, 1, 8)) % 1);
    pt(fi, fj, 0, P);
    pt(Math.min(rows - 1, fi + 0.3), fj, 0, Q);
    if (Q.distanceToSquared(P) < 1e-10) continue;
    D.subVectors(Q, P).normalize();
    D.x += (hash3(q, 4, 2) - 0.5) * 0.7;
    D.z += (hash3(q, 6, 2) - 0.5) * 0.5;
    D.normalize();
    N.set(P.x, 0, P.z).normalize().multiplyScalar(0.8).add(v3(0, 0.5, 0)).normalize();
    const len = (0.034 + 0.03 * (fi / (rows - 1))) * s * (0.75 + 0.5 * hash3(q, 3, 1)) * (fine ? 1 : 1.5);
    const h = hash3(q, 9, 4);
    const c = mix(scaleRGB(col, 0.62 + 0.5 * h), rgb('#a08a6c'), 0.22 * hash3(q, 2, 7));
    tuft(mb, P, D, N, len, (fine ? 0.013 : 0.03) * s, { base: scaleRGB(c, 0.62), tip: scaleRGB(c, 1.18), skin: skinAt(P.y, P.x), lift: 0.32, uvTile: 0.02, flat: true });
  }
}

/** Trophäen am Gürtel: kleine Knochen, Zähne, (Häuptling) Schädel */
function buildTrophies(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, skull: boolean): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const fine = tier === 2;
  const bone = rgb('#ddd0b0');
  const y = bs.hipY + 0.05 * s;
  mb.surface = SURF.bone;
  if (skull) {
    // Schädel an der linken Hüfte (hängt an einer Schnur)
    const p = sectionPoint(sectionAt(st, y), 1.15, 0.05 * s, new THREE.Vector3()).add(v3(0, -0.06 * s, 0));
    const sk = skin2(B.HIPS, B.L_THIGH, 0.25);
    buildSkullTrophy(mb, p, new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), 1.0).multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), 0.55)), 0.1 * s, sk, fine, bone);
    mb.surface = SURF.leather;
    mb.sweep([sectionPoint(sectionAt(st, y), 1.15, 0.02 * s, new THREE.Vector3()), p.clone().add(v3(0, 0.035 * s, 0))], [[0.002 * s, 0.002 * s]], 3, { color: rgb('#3a2a1a'), skin: skin1(B.HIPS) });
  }
  if (!fine) return;
  // Fein: drei kleine Knochen/Zähne an Schnüren vorn links
  for (let q = 0; q < 3; q++) {
    const a = 0.25 + q * 0.22;
    const top = sectionPoint(sectionAt(st, y), a, 0.02 * s, new THREE.Vector3());
    const bot = top.clone().add(v3(0.004 * s, -(0.05 + 0.015 * q) * s, 0.01 * s));
    const sk = skin2(B.HIPS, B.L_THIGH, 0.15);
    mb.surface = SURF.leather;
    mb.sweep([top, bot], [[0.0015 * s, 0.0015 * s]], 3, { color: rgb('#3a2a1a'), skin: sk });
    mb.surface = SURF.bone;
    if (q === 1) mb.sweep([bot, bot.clone().add(v3(0.002 * s, -0.03 * s, 0.004 * s))], [[0.006 * s, 0.005 * s], [0.0008 * s, 0.0008 * s]], 5, { color: bone, skin: sk, capStart: true });
    else {
      const b2 = bot.clone().add(v3(0, -0.035 * s, 0));
      mb.sweep([bot, b2], [[0.004 * s, 0.004 * s]], 5, { color: scaleRGB(bone, 0.95), skin: sk });
      for (const e of [bot, b2]) for (const d of [-1, 1]) mb.ellipsoid(e.clone().add(v3(d * 0.004 * s, 0, 0)), 0.0045 * s, 0.0045 * s, 0.0045 * s, 2, 5, { color: bone, skin: sk });
    }
  }
}

export interface PauldronStyle {
  iron: RGB;
  worn: RGB;
  rust: RGB;
  /** Anteil Rostflecken (0 … 1) */
  rusty: number;
  rim: RGB;
  /** Schalen übereinander (oberste zuerst) */
  plates: number;
  spikes: boolean;
  scale: number;
}
const PAULDRON_CHIEF: PauldronStyle = { iron: rgb('#4c4843'), worn: rgb('#8a8378'), rust: rgb('#5e3520'), rusty: 0.9, rim: rgb('#8a8378'), plates: 2, spikes: true, scale: 1 };

/** Schulterstück: überlappende Eisenschalen mit Wulstrand und Nieten, beim Häuptling mit Dornen; side +1 = links */
export function buildPauldron(mb: MeshBuilder, bs: BodySpec, tier: DetailTier, side: number, P: PauldronStyle = PAULDRON_CHIEF): void {
  const s = bs.s;
  const fine = tier === 2, far = tier === 0;
  const x = bs.shoulderX;
  const r = (bs.rUArm * 1.65 + 0.018 * s) * P.scale;
  const UA = side > 0 ? B.L_UARM : B.R_UARM, SHO = side > 0 ? B.L_SHO : B.R_SHO;
  const rows = far ? 3 : fine ? 8 : 5, cols = far ? 5 : fine ? 18 : 10;
  const { iron, worn, rust } = P;
  /** Punkt der Schale `q` (0 oben, 1 darunter): Winkel vom Scheitel ph, um den Arm th */
  const at = (q: number, ph: number, th: number, off: number, o: THREE.Vector3): THREE.Vector3 => {
    const rr = r * (1 - 0.06 * q) + off;
    return o.set(side * (x - 0.002 * s + Math.sin(ph) * rr * Math.cos(th) * 0.98), bs.shoulderY + (0.012 - 0.024 * q) * s + Math.cos(ph) * rr * 0.62, -0.008 * s + Math.sin(ph) * Math.sin(th) * rr * 1.06);
  };
  const skinY = (y: number): SkinW => (y > bs.shoulderY + 0.01 * s ? skin2(SHO, UA, 0.5) : skin2(SHO, UA, 0.85));
  const span = 1.75;
  mb.surface = SURF.metal;
  for (let q = far ? 0 : P.plates - 1; q >= 0; q--) {
    const p0 = q ? 0.35 + 0.4 * q : 0.04, p1 = 1.22 + 0.5 * q;
    for (const inner of far ? [false] : [false, true])
      mb.grid(rows, cols, false, (i, j, o) => at(q, p0 + (p1 - p0) * (i / (rows - 1)), ((j / (cols - 1)) * 2 - 1) * span, inner ? -0.004 * s : 0, o), {
        group: G_METAL, orient: inner ? -1 : 1, skin: (_i, _j, _x, y) => skinY(y),
        color: (i, j, px, py, pz, o) => {
          // Beulen und Rostflecken, blanke Kante
          const n = Math.sin(px * 190 + 1) * Math.sin(py * 210) * Math.sin(pz * 170 + 2);
          const c = inner ? scaleRGB(iron, 0.4) : mix(mix(iron, rust, Math.max(0, n) * P.rusty), worn, i === rows - 1 ? 0.6 : 0.25 * hash3(i, j, q));
          o[0] = c[0];
          o[1] = c[1];
          o[2] = c[2];
        },
      });
    if (far) continue;
    // Wulstrand
    const rim: THREE.Vector3[] = [];
    for (let j = 0; j < cols; j++) rim.push(at(q, p1, ((j / (cols - 1)) * 2 - 1) * span, 0, new THREE.Vector3()));
    mb.sweep(rim, [[0.0045 * s, 0.0045 * s]], fine ? 6 : 4, { group: G_METAL, color: P.rim, skins: rim.map((p) => skinY(p.y)), capStart: true, capEnd: true });
    // Nieten entlang des Randes
    if (fine)
      for (let j = 0; j < 8; j++) {
        const p = at(q, p1 - 0.17, ((j / 7) * 2 - 1) * span * 0.9, 0.0008 * s, new THREE.Vector3());
        mb.ellipsoid(p, 0.0046 * s, 0.0046 * s, 0.0046 * s, 3, 6, { group: G_METAL, color: scaleRGB(P.rim, 1.15), skin: skinY(p.y) });
      }
  }
  if (far || !P.spikes) return;
  // Dornen auf der oberen Schale: Sockel und gebogene Spitze
  const c0 = new THREE.Vector3(side * (x - 0.002 * s), bs.shoulderY - 0.02 * s, -0.008 * s);
  for (const [ph, th, len] of [[0.12, 0, 0.066], [0.62, -0.75, 0.052], [0.62, 0.75, 0.052], [0.72, 0, 0.058]] as const) {
    const p = at(0, ph, th, -0.002 * s, new THREE.Vector3());
    const d = p.clone().sub(c0).normalize();
    const tip = p.clone().addScaledVector(d, len * s).add(v3(0, 0.012 * s, 0));
    const w = 0.0115 * s;
    mb.sweep([p, p.clone().addScaledVector(d, 0.008 * s), p.clone().addScaledVector(d, 0.0085 * s), p.clone().lerp(tip, 0.55), tip], [[w * 1.35, w * 1.35], [w * 1.25, w * 1.25], [w * 0.9, w * 0.9], [w * 0.58, w * 0.58], [w * 0.05, w * 0.05]], fine ? 9 : 5, { group: G_METAL, cols: [iron, worn, iron, worn, scaleRGB(worn, 1.35)], skin: skinY(p.y), capStart: true });
  }
}

/** Alarmhorn an der rechten Hüfte (Späher) */
function buildHorn(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const y = bs.hipY + 0.02 * s;
  const p = sectionPoint(sectionAt(st, y), -1.45, 0.04 * s, new THREE.Vector3());
  const sk = skin2(B.HIPS, B.R_THIGH, 0.2);
  const pts = [p.clone().add(v3(0, 0.02 * s, -0.04 * s)), p.clone().add(v3(-0.008 * s, -0.01 * s, 0)), p.clone().add(v3(-0.004 * s, -0.035 * s, 0.035 * s))];
  mb.surface = SURF.horn;
  mb.sweep(pts, [[0.006 * s, 0.006 * s], [0.012 * s, 0.012 * s], [0.02 * s, 0.02 * s]], tier === 2 ? 10 : 6, { cols: [rgb('#3a2a1a'), rgb('#b8a078'), rgb('#d8c8a0')], skin: sk, capStart: true });
  if (tier === 2) {
    mb.surface = SURF.metal;
    mb.sweep([pts[2].clone().lerp(pts[1], 0.08), pts[2].clone().lerp(pts[1], -0.02)], [[0.021 * s, 0.021 * s]], 10, { group: G_METAL, color: rgb('#8a7a5a'), skin: sk });
  }
}

// ───────────────────────────── Fernstufe: einfacher Körper ─────────────────────────────

/**
 * Sehr einfacher Humanoidkörper für die Fernstufe (Rumpf, Hals, Arme, Hände, Beine, Füße; ≈ 0,5 k Dreiecke),
 * gebunden an dieselben Knochen wie der volle Körper. Farben entsprechen der Kleidung.
 */
export function buildFarBody(mb: MeshBuilder, bs: BodySpec, look: { skin: RGB; top: RGB; sleeve: RGB | null; legs: RGB; feet: RGB; bare: boolean }): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const P = (b: number) => bs.bones[b];
  // Rumpf
  const ys = [bs.crotchY + 0.005 * s, bs.hipY, bs.waistY, bs.chestY, bs.shoulderY - 0.005 * s, bs.shoulderY + 0.045 * s];
  mb.surface = SURF.cloth;
  mb.grid(ys.length, 8, true, (i, j, out) => sectionPoint(sectionAt(st, ys[i]), (j / 8) * PI * 2, 0.008 * s, out), {
    color: (i, _j, _x, y, _z, out) => {
      const c = y < bs.hipY + 0.01 * s ? mix(look.legs, look.top, 0.3) : look.top;
      out[0] = c[0];
      out[1] = c[1];
      out[2] = c[2];
      void i;
    },
    skin: (i) => torsoSkin(bs, ys[i]),
  });
  // Hals
  mb.surface = SURF.skin;
  mb.sweep([v3(0, bs.shoulderY + 0.03 * s, -0.005 * s), P(B.HEAD).clone().add(v3(0, 0.01 * s, -0.005 * s))], [[bs.rNeck, bs.rNeck]], 5, { color: look.skin, skins: [skin1(B.NECK), skin2(B.NECK, B.HEAD, 0.6)] });
  // Arme, Hände
  for (const sd of [1, -1]) {
    const UA = sd > 0 ? B.L_UARM : B.R_UARM, FA = sd > 0 ? B.L_FARM : B.R_FARM, HA = sd > 0 ? B.L_HAND : B.R_HAND;
    const sh = P(UA), el = P(FA), wr = P(HA);
    mb.surface = look.sleeve ? SURF.cloth : SURF.skin;
    mb.sweep([sh.clone().add(v3(-sd * 0.01 * s, 0.01 * s, 0)), el, wr], [[bs.rUArm * 1.1, bs.rUArm * 1.1], [bs.rElbow, bs.rElbow], [bs.rWrist, bs.rWrist]], 5, {
      cols: [look.sleeve ?? look.skin, look.sleeve ?? look.skin, look.skin], skins: [skin1(UA), skin2(UA, FA, 0.5), skin1(FA)], capStart: true,
    });
    mb.surface = SURF.skin;
    mb.ellipsoid(wr.clone().add(v3(0, -bs.handLen * 0.45, 0)), bs.handW * 0.55, bs.handLen * 0.55, bs.handW * 0.4, 3, 5, { color: look.skin, skin: skin1(HA) });
  }
  // Beine, Füße
  for (const sd of [1, -1]) {
    const TH = sd > 0 ? B.L_THIGH : B.R_THIGH, SN = sd > 0 ? B.L_SHIN : B.R_SHIN, FT = sd > 0 ? B.L_FOOT : B.R_FOOT;
    const hip = P(TH), knee = P(SN), ank = P(FT);
    mb.surface = SURF.cloth;
    mb.sweep([hip.clone().add(v3(0, 0.02 * s, 0)), knee, ank], [[bs.rThigh, bs.rThigh], [bs.rKnee, bs.rKnee], [bs.rAnkle, bs.rAnkle]], 5, { color: look.legs, skins: [skin1(TH), skin2(TH, SN, 0.5), skin1(SN)] });
    mb.surface = look.bare ? SURF.skin : SURF.leather;
    const fy = Math.max(0.03 * s, ank.y * 0.6);
    mb.ellipsoid(v3(ank.x, fy, ank.z + bs.footLen * 0.22), bs.footW * 0.55, fy, bs.footLen * 0.55, 3, 6, { color: look.feet, skin: skin1(FT) });
  }
}

/** Drawcall-Grenze: überzählige Materialgruppen in die matte Gruppe legen (Glanz regelt der Oberflächenkanal) */
export function capGroups(mb: MeshBuilder, limit: number): void {
  const used = () => mb.idx.filter((g) => g.length > 0).length;
  for (const g of [G_SCALES, G_METAL]) {
    if (used() <= limit) return;
    const src = mb.idx[g];
    if (!src.length) continue;
    for (let i = 0; i < src.length; i++) mb.idx[G_MATTE].push(src[i]);
    src.length = 0;
  }
}

function buildGoblin(kind: GoblinKind, bs: BodySpec, tier: DetailTier): HumanoidBuild {
  const mb = new MeshBuilder();
  const outfit = outfitOf(kind);
  const ctx = makeCtx(bs, outfit);
  const L = goblinHead(bs, kind);
  mb.detail = tier;
  const { mouth } = buildGoblinHead(mb, bs, kind, L, tier);
  if (kind === 'goblin') buildHair(mb, L, tier);
  else if (kind === 'goblin_boss') buildCrown(mb, L, tier);
  else buildHood(mb, bs, L, tier);
  let bowString: number | undefined;
  let muzzle: THREE.Vector3 | undefined;
  let mainGrip: number | undefined;
  if (tier === 0) {
    buildFarBody(mb, bs, {
      skin: bs.skin,
      top: outfit.body ? mix(outfit.body.c1, outfit.body.c2, kind === 'goblin_boss' ? 0.45 : 0.15) : bs.skin,
      sleeve: kind === 'goblin_boss' && outfit.body ? mix(outfit.body.c1, outfit.body.c2, 0.45) : null,
      legs: outfit.legs?.c1 ?? bs.skin,
      feet: bs.skin,
      bare: true,
    });
    if (kind === 'goblin_boss') {
      buildPelt(mb, bs, rgb('#5e4a38'), 0, true, 0.1);
      buildPauldron(mb, bs, 0, 1);
    }
  } else {
    // Körper aus character/body.ts
    buildNeck(mb, ctx);
    buildTorso(mb, ctx);
    buildArms(mb, ctx);
    buildGoblinHands(mb, bs, tier);
    buildLegs(mb, ctx);
    buildFeet(mb, ctx, FOOT_GOBLIN);
    buildSkirt(mb, ctx);
    buildGarmentExtras(mb, ctx);
    buildAmulet(mb, ctx);
    buildCloak(mb, ctx);
    // eigene Ausrüstung
    const leather = rgb(kind === 'goblin_archer' ? '#4a3622' : '#3e2a1a');
    buildStraps(mb, bs, leather, tier, kind !== 'goblin_archer');
    if (kind === 'goblin') {
      buildPelt(mb, bs, rgb('#6a5440'), tier, false, 0);
      buildTrophies(mb, bs, tier, false);
    } else if (kind === 'goblin_boss') {
      buildPelt(mb, bs, rgb('#5e4a38'), tier, true, 0.03);
      buildPauldron(mb, bs, tier, 1);
      buildTrophies(mb, bs, tier, true);
    } else buildHorn(mb, bs, tier);
  }
  mb.surface = SURF.metal;
  if (outfit.main) {
    const info = buildMainItem(mb, outfit.main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));
    bowString = info.bowString;
    muzzle = info.muzzle;
    mainGrip = info.grip;
  }
  mb.surface = SURF.wood;
  if (outfit.off) buildOffItem(mb, outfit.off, bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
  if (kind === 'goblin_archer') {
    buildQuiver(mb, bs, rgb('#5a3a22'));
    if (tier > 0) {
      // Pfeil für die Zughand (am Knochen PROP_L, nur beim Schießen sichtbar)
      const sub = new MeshBuilder();
      sub.surface = SURF.wood;
      buildArrowProp(sub, Math.pow(bs.s, 0.6), skin1(B.PROP_L));
      appendTranslated(mb, sub, bs.bones[B.PROP_L]);
    }
  }
  if (tier === 0) mergeFarGroups(mb);
  capGroups(mb, CREATURE_GROUP_LIMIT[kind]);
  const geo = mb.build();
  const H = bs.H;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.45, 0), H * 1.1 + 0.4);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-H, -0.6, -H), new THREE.Vector3(H, H * 1.3, H));
  return { geo, mouth: mouth.sub(bs.bones[B.HEAD]), headCenter: L.c.clone().sub(bs.bones[B.HEAD]), bowString, muzzle, mainGrip };
}

/** Teilgeometrie (aus einem eigenen MeshBuilder) verschoben anhängen */
export function appendTranslated(dst: MeshBuilder, src: MeshBuilder, off: THREE.Vector3): void {
  const base = dst.vcount;
  for (let i = 0; i < src.vcount; i++) {
    dst.pos.push(src.pos[i * 3] + off.x, src.pos[i * 3 + 1] + off.y, src.pos[i * 3 + 2] + off.z);
    dst.nrm.push(src.nrm[i * 3], src.nrm[i * 3 + 1], src.nrm[i * 3 + 2]);
    dst.col.push(src.col[i * 3], src.col[i * 3 + 1], src.col[i * 3 + 2]);
    dst.uv.push(src.uv[i * 2], src.uv[i * 2 + 1]);
    dst.surf.push(src.surf[i] ?? 0);
    dst.si.push(src.si[i * 4], src.si[i * 4 + 1], src.si[i * 4 + 2], src.si[i * 4 + 3]);
    dst.sw.push(src.sw[i * 4], src.sw[i * 4 + 1], src.sw[i * 4 + 2], src.sw[i * 4 + 3]);
  }
  dst.vcount += src.vcount;
  for (let g = 0; g < src.idx.length; g++) for (const ix of src.idx[g]) dst.idx[g].push(ix + base);
}

export function goblinSetup(kind: GoblinKind, seed: number): HumanoidSetup {
  const bs = goblinBody(kind, seed);
  const outfit = outfitOf(kind);
  const variant = Math.floor(seed * 97) % SKINS.length;
  return {
    kind,
    bs,
    mainKind: outfit.main?.kind ?? null,
    offKind: outfit.off?.kind ?? null,
    hasCloak: !!outfit.cloak,
    arrowInGeometry: kind === 'goblin_archer',
    armAbd: kind === 'goblin_boss' ? 0.2 : 0.14,
    hunch: 0.55,
    face: { k: bs.headH / 0.235, eyeDirL: goblinLook(1), eyeDirR: goblinLook(-1), hasBrows: true, hasLips: true },
    key: `goblin:${kind}:${variant}`,
    build: (tier) => buildGoblin(kind, bs, tier),
    prep: (tier, ms) => prepGoblinHead(kind, tier, ms),
    materials: () => createCharacterMaterials(),
    actions:
      kind === 'goblin_archer'
        ? { attack: 'attack_melee', attack2: 'attack_melee', shoot: 'shoot_bow', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' }
        : kind === 'goblin_boss'
          ? { attack: 'attack_melee', attack2: 'throw', shoot: 'throw', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' }
          : { attack: 'attack_melee', attack2: 'attack_heavy', shoot: 'throw', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' },
    tint: new THREE.Color(1, 1, 1).multiplyScalar(0.95 + 0.1 * ((seed * 3.7) % 1)),
  };
}
