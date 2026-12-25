import * as THREE from 'three';
import { defaultAppearance } from '../../data/races';
import type { Appearance } from '../../data/types';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildHands, buildLegs, buildNeck, buildSkirt, buildTorso, makeCtx,
  sectionAt, sectionPoint, torsoSkin, torsoStations,
} from '../character/body';
import { createCharacterMaterials } from '../character/materials';
import { G_GLOW, G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, clamp, hash3, mix, rgb, scaleRGB, skin1, skin2, smoothstep, v3, type RGB, type SkinW } from '../character/meshBuilder';
import type { Outfit, VisualPart } from '../character/outfit';
import { computeBody, type BodySpec } from '../character/proportions';
import { buildMainItem, buildOffItem } from '../character/props';
import { B } from '../character/rig';
import { buildArrowProp } from '../character/weapons';
import type { HumanoidBuild, HumanoidSetup } from './humanoid';
import { CREATURE_GROUP_LIMIT, CREATURE_TRI_BUDGET, type DetailTier } from './detail';
import { mergeFarGroups, tuft } from './geom';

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

type GoblinKind = 'goblin' | 'goblin_archer' | 'goblin_boss';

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
  // Lidknochen an die Goblinaugen setzen (Lidschlag des Animators)
  const L = headLayout(bs);
  bs.bones[B.LIDS].set(0, L.eye.y, L.eye.z);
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

// ───────────────────────────── Kopf ─────────────────────────────

interface Layout {
  c: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
  k: number;
  eye: THREE.Vector3;
}

function headLayout(bs: BodySpec): Layout {
  const h = bs.head;
  const k = bs.headH / 0.235;
  const c = h.c.clone();
  const rx = h.hw * 1.06, ry = h.hh * 0.97, rz = h.hd * 1.06;
  const L: Layout = { c, rx, ry, rz, k, eye: new THREE.Vector3() };
  const p = headPoint(L, 0.5, PI / 2 - 0.04, new THREE.Vector3());
  L.eye.set(0, p.y, p.z - 0.012 * k);
  return L;
}

function gauss(dx: number, dy: number, dz: number, s: number): number {
  return Math.exp(-(dx * dx + dy * dy + dz * dz) / (s * s));
}

/** Goblinschädel: fliehende Stirn, Brauenwulst, vorstehende Mundpartie, spitzes Kinn */
function headPoint(L: Layout, th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
  const sp = Math.sin(ph);
  const dx = sp * Math.sin(th), dy = Math.cos(ph), dz = sp * Math.cos(th);
  let x = dx, z = dz;
  const y = dy;
  let r = 1;
  // Brauenwulst
  if (dz > 0.3) r += 0.07 * Math.exp(-Math.pow((dy - 0.2) / 0.1, 2)) * smoothstep(0.4, 0.85, dz);
  // Augenhöhlen
  r -= 0.05 * (gauss(dx - 0.46, dy - 0.04, dz - 0.86, 0.17) + gauss(dx + 0.46, dy - 0.04, dz - 0.86, 0.17));
  // Wangenknochen
  r += 0.05 * (gauss(dx - 0.62, dy + 0.18, dz - 0.62, 0.25) + gauss(dx + 0.62, dy + 0.18, dz - 0.62, 0.25));
  // fliehende Stirn
  if (dy > 0.25 && dz > 0) z *= 1 - 0.18 * (dy - 0.25);
  // langer Hinterkopf
  if (dz < 0 && dy > -0.3) z *= 1.12;
  // Unterkiefer schmal, Mundpartie vorstehend, spitzes Kinn
  const low = smoothstep(-0.05, -0.9, dy);
  x *= 1 - low * 0.42;
  if (dz > 0) z += 0.22 * gauss(0, dy + 0.42, 0, 0.3) * smoothstep(0.2, 0.9, dz);
  if (dz > 0) z += 0.1 * gauss(dx, dy + 0.88, 0, 0.18);
  out.set(L.c.x + x * L.rx * r, L.c.y + y * L.ry * r, L.c.z + z * L.rz * r);
  return out;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
function headNormal(L: Layout, th: number, ph: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 0.01;
  ph = clamp(ph, 0.02, PI - 0.02);
  headPoint(L, th + e, ph, _a).sub(headPoint(L, th - e, ph, _b));
  const t1 = _a.clone();
  headPoint(L, th, ph + e, _a).sub(headPoint(L, th, ph - e, _b));
  out.crossVectors(t1, _a).normalize();
  headPoint(L, th, ph, _b).sub(L.c);
  if (out.dot(_b) < 0) out.negate();
  return out;
}

/** Punkt auf der Kopfhaut, um `lift` entlang der Normale angehoben */
function onHead(L: Layout, th: number, ph: number, lift: number): THREE.Vector3 {
  return headPoint(L, th, ph, new THREE.Vector3()).addScaledVector(headNormal(L, th, ph, new THREE.Vector3()), lift);
}

const MOUTH_PH = PI / 2 + 0.5;

/** Hautfarbe des Kopfes mit Augenpartie, Falten, Warzen; Häuptling mit Kriegsbemalung und Narben */
function headColor(L: Layout, skin: RGB, kind: GoblinKind, tier: DetailTier, x: number, y: number, z: number, out: RGB): void {
  const dark = scaleRGB(skin, 0.72);
  const dx = (x - L.c.x) / L.rx, dy = (y - L.c.y) / L.ry, dz = (z - L.c.z) / L.rz;
  let c: RGB = skin;
  // dunkle Augenpartie, Brauen
  const sock = gauss(dx - 0.46, dy - 0.04, dz - 0.86, 0.22) + gauss(dx + 0.46, dy - 0.04, dz - 0.86, 0.22);
  if (sock > 0.05) c = mix(c, dark, Math.min(0.7, sock));
  if (dz > 0.4 && dy > 0.12 && dy < 0.3) c = mix(c, dark, 0.35);
  // Scheitel etwas dunkler, Warzenflecken
  if (dy > 0.6) c = mix(c, dark, 0.25 * smoothstep(0.6, 1, dy));
  const wart = Math.sin(x * 900) * Math.sin(y * 777) * Math.sin(z * 613);
  if (wart > 0.93) c = mix(c, dark, 0.5);
  if (tier === 2) {
    // Stirnfalten, Nasolabialfalten, Tränensäcke, rötliche Wangen
    if (dz > 0.35 && dy > 0.32 && dy < 0.62 && Math.abs(dx) < 0.45) {
      const w = Math.sin(dy * 58 + Math.cos(dx * 4) * 1.5);
      if (w > 0.6) c = mix(c, dark, 0.45 * smoothstep(0.6, 0.95, w));
    }
    for (const sx of [-1, 1]) {
      const fold = Math.abs(dx - sx * (0.2 - (dy + 0.1) * 0.35)) < 0.035 && dy < 0.0 && dy > -0.42 && dz > 0.6;
      if (fold) c = mix(c, dark, 0.5);
    }
    const bag = gauss(Math.abs(dx) - 0.44, dy + 0.14, dz - 0.84, 0.1);
    if (bag > 0.2) c = mix(c, dark, 0.35 * bag);
    const cheek = gauss(Math.abs(dx) - 0.58, dy + 0.25, dz - 0.66, 0.2);
    if (cheek > 0.1) c = mix(c, rgb('#8a6a3a'), 0.25 * cheek);
  }
  if (kind === 'goblin_boss' && tier > 0) {
    // Kriegsbemalung: rote Binde über den Augen, weiße Kinnstreifen
    if (dz > 0.25 && dy > -0.12 && dy < 0.14) c = mix(c, rgb('#7a1c12'), 0.7 * smoothstep(0.25, 0.45, dz));
    if (dz > 0.5 && dy < -0.55 && Math.abs(Math.sin(dx * 18)) > 0.7) c = mix(c, rgb('#d8d0b8'), 0.75);
    // Narben über dem linken Auge (Kratzspuren)
    for (let q = 0; q < 3; q++) {
      const t = dx - 0.18 - q * 0.11 - (dy - 0.3) * -0.55;
      if (Math.abs(t) < 0.022 && dy > -0.35 && dy < 0.55 && dz > 0.3) c = mix(c, rgb('#b08a70'), 0.75);
    }
  }
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

function buildGoblinHead(mb: MeshBuilder, bs: BodySpec, kind: GoblinKind, L: Layout, tier: DetailTier): { mouth: THREE.Vector3 } {
  const k = L.k;
  const fine = tier === 2, far = tier === 0;
  const skin = bs.skin;
  const dark = scaleRGB(skin, 0.72);
  const SH = skin1(B.HEAD);
  const lipCol = mix(skin, rgb('#4a2a1e'), 0.45);
  // Schädel; unterhalb der Mundlinie am Kiefer
  const rows = far ? 8 : fine ? 25 : 15, cols = far ? 12 : fine ? 36 : 22;
  mb.surface = SURF.skin;
  mb.grid(
    rows,
    cols,
    true,
    (i, j, out) => headPoint(L, (j / cols) * PI * 2 - PI, (i / (rows - 1)) * PI, out),
    {
      skin: (i, j): SkinW => {
        const ph = (i / (rows - 1)) * PI;
        const th = (j / cols) * PI * 2 - PI;
        const w = smoothstep(MOUTH_PH - 0.02, MOUTH_PH + 0.12, ph) * smoothstep(1.3, 0.7, Math.abs(th));
        return w > 0.001 ? skin2(B.HEAD, B.JAW, w) : SH;
      },
      color: (_i, _j, x, y, z, out) => headColor(L, skin, kind, tier, x, y, z, out),
      shadeBottom: 0.1,
      jitter: fine ? 0.03 : 0,
    },
  );
  const mouth = headPoint(L, 0, MOUTH_PH, new THREE.Vector3());
  if (!far) {
    // Mundhöhle (dunkel, sichtbar beim Öffnen)
    mb.surface = SURF.lip;
    mb.ellipsoid(mouth.clone().add(v3(0, -0.005 * k, -0.035 * k)), 0.045 * k, 0.028 * k, 0.03 * k, 4, 8, { color: rgb('#3a1410'), skin: SH });
  }
  // Mundlinie (breites Grinsen)
  {
    const lip: THREE.Vector3[] = [];
    const n = far ? 4 : 10;
    for (let q = 0; q <= n; q++) {
      const th = ((q / n) * 2 - 1) * 0.62;
      const ph = MOUTH_PH - 0.07 * Math.pow(Math.abs(th) / 0.62, 2) + 0.02;
      lip.push(onHead(L, th, ph, 0.001 * k));
    }
    mb.surface = SURF.lip;
    mb.sweep(lip, [[0.004 * k, 0.003 * k]], far ? 3 : 4, { color: rgb('#2a1210'), skin: SH });
    if (fine) {
      // Ober- und Unterlippe (wulstig, dunkler), Unterlippe am Kiefer
      const up: THREE.Vector3[] = [], lo: THREE.Vector3[] = [];
      for (let q = 0; q <= 12; q++) {
        const th = ((q / 12) * 2 - 1) * 0.58;
        const e = Math.pow(Math.abs(th) / 0.58, 2);
        up.push(onHead(L, th, MOUTH_PH - 0.07 * e - 0.025, 0.002 * k));
        lo.push(onHead(L, th, MOUTH_PH - 0.07 * e + 0.06, 0.002 * k));
      }
      const r = (q: number, m: number) => [m * (1 - 0.5 * Math.pow(Math.abs(q / 12 - 0.5) * 2, 2)) * k, m * 0.7 * k] as [number, number];
      mb.sweep(up, up.map((_, q) => r(q, 0.006)), 5, { color: lipCol, skin: SH, capStart: true, capEnd: true });
      mb.sweep(lo, lo.map((_, q) => r(q, 0.0075)), 5, { color: mix(lipCol, skin, 0.25), skin: skin2(B.HEAD, B.JAW, 0.85), capStart: true, capEnd: true });
    }
  }
  // Zähne: Hauer aus dem Unterkiefer, schiefe Spitzzähne oben
  if (!far) {
    mb.surface = SURF.bone;
    const tusk = rgb('#e4d8b0'), toothC = rgb('#e8dcb8');
    for (const sx of [-1, 1]) {
      const th = sx * 0.34;
      const p = onHead(L, th, MOUTH_PH + 0.06, 0.002 * k);
      if (fine) {
        const big = kind === 'goblin_boss' ? 1.35 : 1;
        mb.sweep([p, p.clone().add(v3(sx * 0.002 * k, 0.018 * k * big, 0.006 * k)), p.clone().add(v3(sx * 0.006 * k, 0.034 * k * big, 0.004 * k))], [[0.007 * k * big, 0.0068 * k * big], [0.0052 * k * big, 0.005 * k * big], [0.0008 * k, 0.0008 * k]], 7, { cols: [scaleRGB(tusk, 0.78), tusk, mix(tusk, [1, 1, 1], 0.2)], skin: skin1(B.JAW), capStart: true });
      } else mb.sweep([p, p.clone().add(v3(sx * 0.003 * k, 0.03 * k, 0.006 * k))], [[0.0065 * k, 0.0065 * k], [0.001 * k, 0.001 * k]], 5, { color: tusk, skin: skin1(B.JAW), capStart: true });
      if (fine) {
        // obere Reihe: ungleich, schief, eine Lücke
        for (let q = 0; q < 3; q++) {
          if (sx > 0 && q === 1) continue;
          const tt = sx * (0.05 + q * 0.085);
          const pu = onHead(L, tt, MOUTH_PH - 0.02, 0.002 * k);
          const len = (0.012 + 0.005 * hash3(q, sx, 3)) * k;
          const lean = (hash3(q, sx, 7) - 0.5) * 0.006 * k;
          mb.sweep([pu, pu.clone().add(v3(lean, -len, 0.003 * k))], [[0.0042 * k, 0.0034 * k], [0.0007 * k, 0.0007 * k]], 4, { color: q === 2 ? scaleRGB(toothC, 0.85) : toothC, skin: SH, capStart: true });
        }
        // kleine untere Zähne
        for (let q = 0; q < 2; q++) {
          const tt = sx * (0.1 + q * 0.09);
          const pl = onHead(L, tt, MOUTH_PH + 0.04, 0.0015 * k);
          mb.sweep([pl, pl.clone().add(v3(0, 0.009 * k, 0.002 * k))], [[0.0032 * k, 0.0028 * k], [0.0006 * k, 0.0006 * k]], 4, { color: scaleRGB(toothC, 0.92), skin: skin1(B.JAW), capStart: true });
        }
      } else {
        const pu = onHead(L, sx * 0.12, MOUTH_PH - 0.02, 0.002 * k);
        mb.sweep([pu, pu.clone().add(v3(0, -0.014 * k, 0.003 * k))], [[0.004 * k, 0.004 * k], [0.0008 * k, 0.0008 * k]], 4, { color: toothC, skin: SH, capStart: true });
      }
    }
  }
  // Hakennase
  {
    mb.surface = SURF.skin;
    const n0 = headPoint(L, 0, PI / 2 + 0.02, new THREE.Vector3());
    const n1 = n0.clone().add(v3(0, -0.028 * k, 0.05 * k));
    const n2 = n1.clone().add(v3(0, -0.04 * k, 0.022 * k));
    const nc = mix(skin, rgb('#8a6a3a'), 0.12);
    if (far) {
      mb.sweep([n0, n1, n2], [[0.016 * k, 0.018 * k], [0.017 * k, 0.019 * k], [0.013 * k, 0.012 * k]], 4, { color: nc, skin: SH, capEnd: true, up: v3(1, 0, 0) });
    } else {
      const path = fine ? [n0.clone().add(v3(0, 0.01 * k, -0.01 * k)), n0.clone().lerp(n1, 0.5).add(v3(0, 0.002 * k, 0.003 * k)), n1, n1.clone().lerp(n2, 0.5).add(v3(0, 0, 0.004 * k)), n2] : [n0.clone().add(v3(0, 0.01 * k, -0.01 * k)), n1, n2];
      const radii: [number, number][] = fine ? [[0.016 * k, 0.018 * k], [0.0155 * k, 0.019 * k], [0.017 * k, 0.019 * k], [0.0155 * k, 0.016 * k], [0.013 * k, 0.012 * k]] : [[0.016 * k, 0.018 * k], [0.017 * k, 0.019 * k], [0.013 * k, 0.012 * k]];
      mb.sweep(path, radii, fine ? 12 : 8, { color: nc, skin: SH, capStart: true, capEnd: true, up: v3(1, 0, 0), jitter: fine ? 0.04 : 0 });
      mb.ellipsoid(n2.clone().add(v3(0, 0.004 * k, -0.002 * k)), 0.018 * k, 0.016 * k, 0.017 * k, fine ? 6 : 4, fine ? 10 : 8, { color: mix(skin, rgb('#9a6a4a'), 0.2), skin: SH });
      for (const sx of [-1, 1]) {
        if (fine) {
          // Nasenflügel
          mb.ellipsoid(n2.clone().add(v3(sx * 0.014 * k, -0.004 * k, -0.008 * k)), 0.009 * k, 0.008 * k, 0.011 * k, 3, 7, { color: mix(skin, rgb('#9a6a4a'), 0.25), skin: SH });
        }
        mb.ellipsoid(n2.clone().add(v3(sx * 0.009 * k, -0.008 * k, -0.004 * k)), 0.0045 * k, 0.003 * k, 0.004 * k, 2, 5, { color: rgb('#2a1a10'), skin: SH });
      }
      if (fine) {
        // Warzen auf Nase und Wange
        mb.ellipsoid(n1.clone().add(v3(0.012 * k, 0.004 * k, 0.004 * k)), 0.0045 * k, 0.004 * k, 0.004 * k, 3, 6, { color: mix(skin, rgb('#5a4a2a'), 0.4), skin: SH });
        mb.ellipsoid(onHead(L, -0.62, PI / 2 + 0.38, 0.0), 0.006 * k, 0.0055 * k, 0.005 * k, 3, 6, { color: mix(skin, rgb('#5a4a2a'), 0.35), skin: SH });
        mb.ellipsoid(onHead(L, 0.3, 0.55, 0.0), 0.005 * k, 0.0045 * k, 0.004 * k, 3, 6, { color: mix(skin, rgb('#5a4a2a'), 0.3), skin: SH });
      }
    }
  }
  // Augen: gelb leuchtend, schlitzförmige Pupille; Oberlid am Lidknochen
  for (const sx of [-1, 1]) {
    const th = sx * 0.5, ph = PI / 2 - 0.04;
    const S = headPoint(L, th, ph, new THREE.Vector3());
    const N = headNormal(L, th, ph, new THREE.Vector3());
    const r = 0.019 * k;
    const E = S.clone().addScaledVector(N, -r * 0.35);
    const F = v3(sx * 0.32, 0.02, 1).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), F);
    mb.surface = SURF.eye;
    if (far) {
      mb.ellipsoid(E, r * 1.05, r * 0.85, r, 2, 5, { group: G_GLOW, color: [0.95, 0.72, 0.12], skin: SH }, q);
      continue;
    }
    mb.ellipsoid(E, r * 1.05, r * 0.85, r, fine ? 8 : 5, fine ? 14 : 9, {
      group: G_GLOW,
      color: fine ? (_i, _j, x, y, z, o) => {
        // Iris: heller Kern, orangefarbener Ring, dunkler Rand
        const f = ((x - E.x) * F.x + (y - E.y) * F.y + (z - E.z) * F.z) / r;
        const ring = smoothstep(0.55, 0.8, f);
        const c = mix([0.62, 0.3, 0.05], [1.05, 0.82, 0.16], ring);
        o[0] = c[0] * (0.55 + 0.45 * smoothstep(0.1, 0.6, f));
        o[1] = c[1] * (0.55 + 0.45 * smoothstep(0.1, 0.6, f));
        o[2] = c[2];
      } : [0.95, 0.72, 0.12],
      skin: SH,
    }, q);
    mb.ellipsoid(E.clone().addScaledVector(F, r * 0.92), r * 0.22, r * 0.62, r * 0.12, 3, 6, { color: rgb('#120c06'), skin: SH }, q);
    // Glanzlicht (folgt dem Umgebungslicht, siehe SURF.glint)
    const glintSurf = mb.surface;
    mb.surface = SURF.glint;
    mb.ellipsoid(E.clone().addScaledVector(F, r * 0.96).add(v3(-sx * r * 0.28, r * 0.3, 0)), r * 0.17, r * 0.17, r * 0.08, 2, 5, { group: G_GLOW, color: [1.6, 1.55, 1.4], skin: SH }, q);
    mb.surface = glintSurf;
    // Oberlid
    mb.surface = SURF.skin;
    const U = v3(0, 1, 0);
    const Rr = new THREE.Vector3().crossVectors(U, F).normalize();
    const lidPt = (i: number, j: number, out: THREE.Vector3, rows: number, cols: number, rad: number) => {
      const g = (i / (rows - 1)) * 1.25;
      const dl = ((j / (cols - 1)) * 2 - 1) * 1.7;
      const d = F.clone().multiplyScalar(Math.cos(dl)).addScaledVector(Rr, Math.sin(dl));
      return out.copy(U).multiplyScalar(Math.cos(g)).addScaledVector(d, Math.sin(g)).multiplyScalar(rad).add(E);
    };
    const lr = fine ? 6 : 4, lc = fine ? 11 : 7;
    mb.grid(lr, lc, false, (i, j, out) => lidPt(i, j, out, lr, lc, r * 1.12), { color: dark, skin: skin1(B.LIDS) });
    if (fine) {
      // Lidkante (Wimpernlinie) am Lidknochen, Unterlid am Kopf
      const edge: THREE.Vector3[] = [];
      for (let j = 0; j < lc; j++) edge.push(lidPt(lr - 1, j, new THREE.Vector3(), lr, lc, r * 1.14));
      mb.sweep(edge, [[r * 0.11, r * 0.08]], 4, { color: rgb('#1a120a'), skin: skin1(B.LIDS), capStart: true, capEnd: true });
      const low: THREE.Vector3[] = [];
      for (let j = 0; j <= 8; j++) {
        const dl = ((j / 8) * 2 - 1) * 1.45;
        const d = F.clone().multiplyScalar(Math.cos(dl)).addScaledVector(Rr, Math.sin(dl));
        low.push(E.clone().addScaledVector(U, -r * 0.62).addScaledVector(d, r * 0.98));
      }
      mb.sweep(low, [[r * 0.2, r * 0.14]], 4, { color: mix(dark, skin, 0.5), skin: SH, capStart: true, capEnd: true });
    }
    // böse Braue (wulstig), fein mit Haarbüscheln
    const b0 = onHead(L, sx * 0.25, PI / 2 - 0.3, 0.006 * k);
    const b1 = onHead(L, sx * 0.75, PI / 2 - 0.42, 0.004 * k);
    const browC = scaleRGB(dark, 0.7);
    if (fine) {
      const bm = onHead(L, sx * 0.5, PI / 2 - 0.37, 0.007 * k);
      mb.sweep([b0, bm, b1], [[0.009 * k, 0.006 * k], [0.008 * k, 0.0055 * k], [0.004 * k, 0.003 * k]], 6, { color: browC, skin: SH, capStart: true, capEnd: true });
      for (let h = 0; h < 5; h++) {
        const t = h / 4;
        const p = b0.clone().lerp(b1, t).add(v3(0, 0.003 * k, 0.002 * k));
        const nrm = headNormal(L, sx * (0.25 + 0.5 * t), PI / 2 - 0.36, new THREE.Vector3());
        tuft(mb, p, v3(sx * 0.9, 0.35 - 0.2 * t, -0.2).normalize(), nrm, (0.022 - 0.006 * t) * k, 0.006 * k, { base: rgb('#1e160e'), tip: rgb('#2e2418'), skin: SH, lift: 0.4, surface: SURF.hair, uvTile: 0.02 });
      }
    } else mb.sweep([b0, b1], [[0.008 * k, 0.005 * k], [0.004 * k, 0.003 * k]], 4, { color: browC, skin: SH, capStart: true, capEnd: true });
  }
  // Große, spitze Ohren (seitlich, leicht nach hinten oben); fein mit Ohrrand, Kerben und Ohrringen
  for (const sx of [-1, 1]) {
    const th = sx * PI * 0.47, ph = PI / 2 + 0.02;
    const base = headPoint(L, th, ph, new THREE.Vector3());
    const out = v3(sx, 0.3, -0.42).normalize();
    const up = v3(0, 1, 0.2).normalize();
    const len = 0.17 * k, wid = 0.075 * k;
    const er = far ? 3 : fine ? 9 : 5, ec = far ? 3 : fine ? 9 : 6;
    // Kerbe (Kampfspuren) bei einfachen Goblins und dem Häuptling
    const notch = (kind !== 'goblin_archer' && sx > 0) || (kind === 'goblin_boss' && sx < 0) ? 1 : 0;
    const fill = (inner: boolean) => (i: number, j: number, o: THREE.Vector3) => {
      const t = i / (er - 1);
      const u = j / (ec - 1) - 0.5;
      let w = wid * (1 - t) * (1 + 0.25 * Math.sin(t * PI));
      if (notch && u > 0.3 && fine) w *= 1 - 0.35 * Math.exp(-Math.pow((t - 0.5) / 0.06, 2));
      const cup = (1 - 4 * u * u) * 0.018 * k * (1 - t) * (inner ? 0.8 : 1);
      const droop = -Math.pow(t, 2) * 0.03 * k;
      o.copy(base).addScaledVector(out, t * len - 0.01 * k).addScaledVector(up, u * w + droop);
      o.z -= cup * 0.7;
      o.x -= sx * cup * 0.4;
      if (inner) o.addScaledVector(v3(0, 0, 1), 0.003 * k);
    };
    mb.surface = SURF.skin;
    mb.grid(er, ec, false, fill(false), { color: fine ? (i, _j, _x, _y, _z, o) => { const c = mix(skin, dark, smoothstep(0.6, 1, i / (er - 1)) * 0.6); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } : skin, skin: SH });
    mb.grid(er, ec, false, fill(true), { color: fine ? (i, j, _x, _y, _z, o) => { const u = j / (ec - 1) - 0.5; const c = mix(mix(skin, rgb('#b06a5a'), 0.45), scaleRGB(skin, 0.6), smoothstep(0.15, 0.45, Math.abs(u)) * 0.5 + (i / (er - 1)) * 0.2); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; } : mix(skin, rgb('#b06a5a'), 0.35), skin: SH, orient: -1 });
    if (fine) {
      // Ohrrand (Helix) entlang der oberen Kante
      const rim: THREE.Vector3[] = [];
      for (let i = 0; i < er - 1; i++) {
        const p = new THREE.Vector3();
        fill(false)(i, ec - 1, p);
        rim.push(p);
      }
      mb.sweep(rim, rim.map((_, q) => [0.0045 * k * (1 - q / rim.length * 0.7), 0.0035 * k] as [number, number]), 4, { color: mix(skin, dark, 0.2), skin: SH, capEnd: true });
    }
    // Ohrringe
    const rings = kind === 'goblin_boss' ? (sx > 0 ? 2 : 1) : kind === 'goblin_archer' && sx > 0 ? 1 : 0;
    if (!far && rings) {
      mb.surface = SURF.metal;
      for (let q = 0; q < rings; q++) {
        const p = new THREE.Vector3();
        fill(false)((0.18 + q * 0.16) * (er - 1), 0.1 * (ec - 1), p);
        const rr = (0.012 - q * 0.002) * k;
        const ring: THREE.Vector3[] = [];
        const n = fine ? 12 : 7;
        for (let e = 0; e <= n; e++) {
          const a = (e / n) * PI * 2;
          ring.push(p.clone().addScaledVector(out, Math.cos(a) * rr * 0.4).add(v3(0, -rr + Math.sin(a) * rr, Math.cos(a) * rr * 0.9)));
        }
        mb.sweep(ring, [[0.0018 * k, 0.0018 * k]], fine ? 5 : 3, { group: G_METAL, color: kind === 'goblin_boss' ? rgb('#c8a040') : rgb('#9a8a6a'), skin: SH });
      }
    }
  }
  // Kopfbedeckung / Haare
  if (kind === 'goblin') {
    if (!far) {
      // dünne schwarze Haarsträhnen
      mb.surface = SURF.hair;
      const n = fine ? 15 : 6;
      for (let q = 0; q < n; q++) {
        const h1 = fine ? hash3(q, 1, 2) - 0.5 : 0, h2 = fine ? hash3(q, 2, 3) : 0, h3 = fine ? hash3(q, 4, 5) : 0.5;
        const th = ((q + 0.5) / n - 0.5) * 0.18 * 6 + h1 * 0.14;
        const p0 = headPoint(L, th, 0.25 + h2 * 0.3, new THREE.Vector3());
        const p1 = headPoint(L, th * (1.3 + h1 * 0.6), 0.9 + h2 * 0.25, new THREE.Vector3()).add(v3(0, (0.012 + 0.012 * h3) * k, -0.01 * k));
        const p2 = p1.clone().add(v3(th * 0.05 + h1 * 0.02 * k, -(0.025 + 0.03 * h3) * k, -(0.035 + 0.03 * h3) * k));
        const path = fine ? [p0, p0.clone().lerp(p1, 0.5).add(v3(0, 0.012 * k, 0)), p1, p2.clone().add(v3(0, -0.01 * k * hash3(q, 5, 1), 0))] : [p0, p1, p2];
        const radii: [number, number][] = fine ? [[0.0035 * k, 0.002 * k], [0.003 * k, 0.0018 * k], [0.0024 * k, 0.0014 * k], [0.0006 * k, 0.0006 * k]] : [[0.006 * k, 0.003 * k], [0.004 * k, 0.002 * k], [0.001 * k, 0.001 * k]];
        mb.sweep(path, radii, 3, { color: rgb('#1a1410'), skin: SH });
      }
    }
  } else if (kind === 'goblin_boss') {
    // Krone aus Knochen auf Lederband, mit rotem Stein und Federn
    const bone = rgb('#ddd0b0');
    const ring: THREE.Vector3[] = [];
    const ph = 0.72;
    const rn = far ? 8 : fine ? 30 : 18;
    for (let q = 0; q <= rn; q++) {
      const th = (q / rn) * PI * 2 - PI;
      ring.push(onHead(L, th, ph, 0.006 * k));
    }
    mb.surface = SURF.leather;
    mb.sweep(ring, [[0.012 * k, 0.008 * k]], far ? 3 : 4, { color: rgb('#4a3420'), skin: SH, up: v3(0, 1, 0) });
    mb.surface = SURF.bone;
    const spikes = far ? 5 : fine ? 11 : 9;
    for (let q = 0; q < spikes; q++) {
      const th = (q / spikes) * PI * 2 - PI + 0.17;
      const p = onHead(L, th, ph - 0.05, 0.008 * k);
      const n = headNormal(L, th, ph * 0.6, new THREE.Vector3());
      const front = Math.cos(th) > 0.7;
      const h = (front ? 0.085 : 0.055 + 0.01 * (q % 2)) * k * (fine ? 1.1 : 1);
      const tip = p.clone().addScaledVector(v3(n.x * 0.35, 1, n.z * 0.35).normalize(), h);
      if (far) mb.sweep([p, tip], [[0.011 * k, 0.011 * k], [0.0015 * k, 0.0015 * k]], 3, { color: bone, skin: SH, capStart: true });
      else if (fine) {
        // gebogene Hauer-Zacken mit Kerben
        const mid = p.clone().lerp(tip, 0.55).addScaledVector(n, 0.006 * k);
        mb.sweep([p, p.clone().lerp(mid, 0.5), mid, tip], [[0.012 * k, 0.011 * k], [0.0105 * k, 0.0095 * k], [0.0075 * k, 0.007 * k], [0.0012 * k, 0.0012 * k]], 6, { cols: [scaleRGB(bone, 0.78), scaleRGB(bone, 0.9), bone, mix(bone, [1, 1, 1], 0.15)], skin: SH, capStart: true });
      } else mb.sweep([p, p.clone().lerp(tip, 0.6).add(v3(0, 0, 0.004 * k)), tip], [[0.011 * k, 0.011 * k], [0.007 * k, 0.007 * k], [0.0015 * k, 0.0015 * k]], 5, { color: q % 2 ? bone : scaleRGB(bone, 0.88), skin: SH, capStart: true });
    }
    if (!far) {
      // Schädelchen vorn an der Krone (Augenhöhlen, Zahnreihe), darüber ein roter Stein
      const fp = onHead(L, 0, ph - 0.12, 0).add(v3(0, 0.012 * k, 0.016 * k));
      mb.ellipsoid(fp, 0.022 * k, 0.02 * k, 0.016 * k, fine ? 6 : 4, fine ? 10 : 8, { color: bone, skin: SH });
      mb.surface = SURF.skin;
      for (const sx of [-1, 1]) mb.ellipsoid(fp.clone().add(v3(sx * 0.009 * k, 0.0, 0.012 * k)), 0.0055 * k, 0.006 * k, 0.003 * k, 2, 5, { color: rgb('#1a1410'), skin: SH });
      if (fine) {
        mb.surface = SURF.bone;
        for (let q = 0; q < 4; q++) mb.box(fp.clone().add(v3((q - 1.5) * 0.0055 * k, -0.014 * k, 0.012 * k)), 0.004 * k, 0.006 * k, 0.003 * k, { color: scaleRGB(bone, 0.95), skin: SH });
        mb.surface = SURF.eye;
        mb.ellipsoid(fp.clone().add(v3(0, 0.03 * k, 0.004 * k)), 0.007 * k, 0.009 * k, 0.005 * k, 3, 7, { group: G_GLOW, color: [0.9, 0.08, 0.05], skin: SH });
        // zwei Federn hinten
        for (const sx of [-1, 1]) {
          const fb = onHead(L, PI + sx * 0.35, ph - 0.1, 0.01 * k);
          const fd = v3(sx * 0.35, 0.75, -0.55).normalize();
          tuft(mb, fb, fd, v3(-sx * 0.3, 0.3, -0.9).normalize(), 0.12 * k, 0.03 * k, { base: rgb('#2a2018'), tip: sx > 0 ? rgb('#8a2a1a') : rgb('#3a3a40'), skin: SH, lift: 0.25, surface: SURF.hair, uvTile: 0.02 });
        }
      }
    }
  } else {
    // Kapuze mit Gesichtsöffnung, fällt bis auf die Schultern
    const hoodCol = rgb('#3e4a2c');
    const rowsH = far ? 5 : fine ? 13 : 9, colsH = far ? 8 : fine ? 24 : 16;
    const open = 0.62;
    const pad = 0.022 * k;
    const cap = Math.round((rowsH - 1) * 0.625);
    const hoodPt = (i: number, j: number, out: THREE.Vector3) => {
      const th = open + (j / colsH) * (PI * 2 - 2 * open) - PI;
      const thw = th > 0 ? th - PI : th + PI; // um den Hinterkopf herum
      if (i <= cap) {
        const ph = 0.05 + (i / cap) * (PI * 0.6);
        return headPoint(L, thw, ph, out).addScaledVector(headNormal(L, thw, ph, _b), pad * (1 + 0.3 * (i / cap)));
      }
      // Kragen bis zu den Schultern, unten gezackt (fein)
      const t = (i - cap) / (rowsH - 1 - cap);
      const top = headPoint(L, thw, PI * 0.6, new THREE.Vector3()).addScaledVector(headNormal(L, thw, PI * 0.6, _b), pad * 1.3);
      const sh = v3(Math.sin(thw) * (bs.shoulderW * 0.82), bs.shoulderY + 0.03 * bs.s, Math.cos(thw) * bs.dChestF * 1.05 - 0.01 * bs.s);
      out.copy(top).lerp(sh, t);
      if (fine && i === rowsH - 1) out.y -= (Math.sin(j * 2.7) * 0.5 + 0.5) * 0.025 * bs.s;
      return out;
    };
    mb.surface = SURF.cloth;
    mb.grid(rowsH, colsH + 1, false, hoodPt, {
      uvTile: 0.03,
      skin: (i, _j, _x, y): SkinW => (i <= cap ? SH : y > bs.shoulderY + 0.06 * bs.s ? skin2(B.HEAD, B.NECK, 0.6) : skin2(B.NECK, B.CHEST, 0.7)),
      color: (i, j, _x, _y, _z, out) => {
        let c = i >= rowsH - 1 ? scaleRGB(hoodCol, 0.8) : hoodCol;
        // Flicken hinten (fein)
        if (fine && i > 1 && i < 5 && j > colsH * 0.42 && j < colsH * 0.58) c = mix(c, rgb('#5a4a30'), 0.7);
        out[0] = c[0];
        out[1] = c[1];
        out[2] = c[2];
      },
      jitter: 0.05,
    });
    if (!far) {
      // Innenseite
      mb.grid(cap + 1, colsH + 1, false, (i, j, out) => {
        const th = open + (j / colsH) * (PI * 2 - 2 * open) - PI;
        const thw = th > 0 ? th - PI : th + PI;
        const ph = 0.05 + (i / cap) * (PI * 0.6);
        return headPoint(L, thw, ph, out).addScaledVector(headNormal(L, thw, ph, _b), pad * 0.7);
      }, { color: scaleRGB(hoodCol, 0.45), skin: SH, orient: -1 });
    }
    if (fine) {
      // Naht über den Scheitel (Stiche) und Saum der Gesichtsöffnung
      mb.surface = SURF.leather;
      for (let q = 1; q < cap; q++) {
        const ph = 0.05 + (q / cap) * (PI * 0.6);
        const p = onHead(L, PI, ph * 0.98, pad * 1.45);
        mb.box(p, 0.009 * k, 0.003 * k, 0.003 * k, { color: rgb('#c8b890'), skin: SH, q: new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), ph) });
      }
      const hem: THREE.Vector3[] = [];
      for (let j = 0; j <= colsH; j++) {
        const p = new THREE.Vector3();
        hoodPt(0.0001, j, p);
        hem.push(p);
      }
      const edge: THREE.Vector3[] = [];
      for (let i = 0; i <= cap; i++) {
        const p = new THREE.Vector3();
        hoodPt(i, 0, p);
        edge.unshift(p);
      }
      for (let i = 1; i <= cap; i++) {
        const p = new THREE.Vector3();
        hoodPt(i, colsH, p);
        edge.push(p);
      }
      mb.surface = SURF.cloth;
      mb.sweep(edge, [[0.0055 * k, 0.0045 * k]], 4, { color: scaleRGB(hoodCol, 0.75), skin: SH });
      void hem;
      // Feder seitlich an der Kapuze (liegt an, zeigt nach hinten)
      const fb = onHead(L, 1.25, 1.05, pad * 1.5);
      const fn = headNormal(L, 1.25, 1.05, new THREE.Vector3());
      tuft(mb, fb, v3(0.1, 0.35, -1).normalize(), fn, 0.075 * k, 0.018 * k, { base: rgb('#2a2218'), tip: rgb('#6a5a44'), skin: SH, lift: 0.15, surface: SURF.hair, uvTile: 0.02 });
    }
  }
  return { mouth };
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
  if (fine) {
    // Fellsträhnen auf dem Pelz, zum Rand hin länger
    const P = new THREE.Vector3(), Q = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3();
    const n = collar ? 120 : 70;
    for (let q = 0; q < n; q++) {
      const fi = (rows - 1) * (0.1 + 0.85 * ((q * 0.618034) % 1));
      const fj = (cols - 1) * ((q + 0.5) / n);
      pt(fi, fj, 0, P);
      pt(Math.min(rows - 1, fi + 0.3), fj, 0, Q);
      D.subVectors(Q, P).normalize();
      N.set(P.x, 0, P.z).normalize().multiplyScalar(0.8).add(v3(0, 0.4, 0)).normalize();
      const len = (0.03 + 0.03 * (fi / (rows - 1))) * s * (0.8 + 0.4 * hash3(q, 3, 1));
      tuft(mb, P, D, N, len, 0.012 * s, { base: scaleRGB(col, 0.9), tip: mix(col, rgb('#d8ccb0'), 0.3), skin: skinAt(P.y, P.x), lift: 0.35, uvTile: 0.02 });
    }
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
    mb.ellipsoid(p, 0.034 * s, 0.036 * s, 0.032 * s, fine ? 7 : 4, fine ? 12 : 8, { color: bone, skin: sk, jitter: 0.05 });
    mb.ellipsoid(p.clone().add(v3(0.012 * s, -0.026 * s, 0.006 * s)), 0.022 * s, 0.012 * s, 0.02 * s, 3, fine ? 8 : 6, { color: scaleRGB(bone, 0.92), skin: sk });
    mb.surface = SURF.skin;
    const fwd = v3(0.85, 0, 0.5).normalize();
    for (const e of [-1, 1]) {
      const side = v3(-fwd.z, 0, fwd.x).multiplyScalar(e * 0.013 * s);
      mb.ellipsoid(p.clone().addScaledVector(fwd, 0.028 * s).add(side).add(v3(0, 0.004 * s, 0)), 0.009 * s, 0.01 * s, 0.006 * s, 2, 6, { color: rgb('#1a1410'), skin: sk });
    }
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

/** Stachel-Schulterstück links (Häuptling) */
function buildPauldron(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s;
  const fine = tier === 2;
  const x = bs.shoulderX;
  const r = bs.rUArm * 1.6 + 0.014 * s;
  const UA = B.L_UARM;
  mb.surface = SURF.metal;
  const rows = tier === 0 ? 3 : fine ? 6 : 4, cols = tier === 0 ? 5 : fine ? 12 : 8;
  for (const layer of [0, 1]) {
    if (tier === 0 && layer) continue;
    mb.grid(rows, cols, false, (i, j, out) => {
      const ph = (i / (rows - 1)) * 1.25;
      const th = ((j / (cols - 1)) * 2 - 1) * 1.7;
      const rr = r + layer * 0.004 * s - (layer ? 0 : 0.003 * s);
      return out.set(x + 0.006 * s + Math.sin(ph) * rr * Math.cos(th) * 0.95, bs.shoulderY + 0.004 * s + Math.cos(ph) * rr * 0.5, -0.008 * s + Math.sin(ph) * Math.sin(th) * rr);
    }, { group: G_METAL, color: layer ? rgb('#5a5450') : rgb('#3a302a'), skin: (_i, _j, _x, y) => (y > bs.shoulderY + 0.01 * s ? skin2(B.L_SHO, UA, 0.5) : skin1(UA)), orient: layer ? 1 : -1, jitter: 0.1 });
  }
  if (tier === 0) return;
  // Stacheln
  for (let q = 0; q < (fine ? 4 : 3); q++) {
    const th = (q - (fine ? 1.5 : 1)) * 0.6;
    const p = v3(x + 0.006 * s + Math.sin(0.5) * r * Math.cos(th) * 0.95, bs.shoulderY + 0.004 * s + Math.cos(0.5) * r * 0.5, -0.008 * s + Math.sin(0.5) * Math.sin(th) * r);
    const d = v3(0.55, 0.8, Math.sin(th) * 0.4).normalize();
    mb.sweep([p, p.clone().addScaledVector(d, 0.05 * s)], [[0.011 * s, 0.011 * s], [0.001 * s, 0.001 * s]], fine ? 6 : 4, { group: G_METAL, color: rgb('#6a6460'), skin: skin2(B.L_SHO, UA, 0.6), capStart: true });
  }
  if (fine) {
    // Nieten am Rand
    for (let q = 0; q < 7; q++) {
      const th = ((q / 6) * 2 - 1) * 1.5;
      const p = v3(x + 0.006 * s + Math.sin(1.15) * (r + 0.005 * s) * Math.cos(th) * 0.95, bs.shoulderY + 0.004 * s + Math.cos(1.15) * (r + 0.005 * s) * 0.5, -0.008 * s + Math.sin(1.15) * Math.sin(th) * (r + 0.005 * s));
      mb.ellipsoid(p, 0.004 * s, 0.004 * s, 0.004 * s, 2, 5, { group: G_METAL, color: rgb('#8a8070'), skin: skin1(UA) });
    }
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
  if (tier !== 2) return buildGoblinWith(kind, bs, tier, tier);
  // Fein: Körper in Stufe 2, falls das Budget reicht – sonst Körper in Stufe 1 mit feinem Kopf und Ausrüstung
  const full = buildGoblinWith(kind, bs, 2, 2);
  const n = full.geo.index ? full.geo.index.count / 3 : 0;
  if (n <= CREATURE_TRI_BUDGET[kind][2]) return full;
  full.geo.dispose();
  return buildGoblinWith(kind, bs, 2, 1);
}

function buildGoblinWith(kind: GoblinKind, bs: BodySpec, tier: DetailTier, bodyDetail: DetailTier): HumanoidBuild {
  const mb = new MeshBuilder();
  const outfit = outfitOf(kind);
  const ctx = makeCtx(bs, outfit);
  const L = headLayout(bs);
  mb.detail = tier;
  const { mouth } = buildGoblinHead(mb, bs, kind, L, tier);
  let bowString: number | undefined;
  let muzzle: THREE.Vector3 | undefined;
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
      buildPauldron(mb, bs, 0);
    }
  } else {
    // Körper aus character/body.ts in der gewählten Stufe
    mb.detail = bodyDetail;
    buildNeck(mb, ctx);
    buildTorso(mb, ctx);
    buildArms(mb, ctx);
    buildHands(mb, ctx);
    buildLegs(mb, ctx);
    buildFeet(mb, ctx);
    buildSkirt(mb, ctx);
    buildGarmentExtras(mb, ctx);
    buildAmulet(mb, ctx);
    buildCloak(mb, ctx);
    mb.detail = tier;
    // eigene Ausrüstung
    const leather = rgb(kind === 'goblin_archer' ? '#4a3622' : '#3e2a1a');
    buildStraps(mb, bs, leather, tier, kind !== 'goblin_archer');
    if (kind === 'goblin') {
      buildPelt(mb, bs, rgb('#6a5440'), tier, false, 0);
      buildTrophies(mb, bs, tier, false);
    } else if (kind === 'goblin_boss') {
      buildPelt(mb, bs, rgb('#5e4a38'), tier, true, 0.03);
      buildPauldron(mb, bs, tier);
      buildTrophies(mb, bs, tier, true);
    } else buildHorn(mb, bs, tier);
  }
  mb.detail = tier === 0 ? 0 : bodyDetail;
  mb.surface = SURF.metal;
  if (outfit.main) {
    const info = buildMainItem(mb, outfit.main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));
    bowString = info.bowString;
    muzzle = info.muzzle;
  }
  mb.surface = SURF.wood;
  if (outfit.off) buildOffItem(mb, outfit.off, bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
  mb.detail = tier;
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
  return { geo, mouth: mouth.sub(bs.bones[B.HEAD]), headCenter: L.c.clone().sub(bs.bones[B.HEAD]), bowString, muzzle };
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
    key: `goblin:${kind}:${variant}`,
    build: (tier) => buildGoblin(kind, bs, tier),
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
