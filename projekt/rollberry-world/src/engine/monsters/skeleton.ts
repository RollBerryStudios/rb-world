import * as THREE from 'three';
import { defaultAppearance } from '../../data/races';
import type { Appearance } from '../../data/types';
import { sectionAt, sectionPoint, torsoSkin, torsoStations } from '../character/body';
import { createCharacterMaterials } from '../character/materials';
import { G_SCALES, MeshBuilder, SURF, hash3, lerp, mix, rgb, scaleRGB, skin1, skin2, v3 } from '../character/meshBuilder';
import type { VisualPart } from '../character/outfit';
import { computeBody, placeHandBones, type BodySpec } from '../character/proportions';
import { buildMainItem, buildOffItem } from '../character/props';
import { B } from '../character/rig';
import { buildArrowProp } from '../character/weapons';
import { CREATURE_GROUP_LIMIT, type DetailTier } from './detail';
import { mergeFarGroups, setRGB } from './geom';
import { appendTranslated, buildQuiver, capGroups } from './goblin';
import { buildHood, type HoodStyle } from './goblin_gear';
import type { HumanoidBuild, HumanoidSetup } from './humanoid';
import { createBoneMaterials } from './materials';
import { BONE, RAYS, buildBones, buildSkull, prepBones } from './skeleton_bones';
import { SPAULDER_RUST, buildBaldric, buildCaptainGear, buildHelm, buildLoincloth, buildMailRags, buildSpaulder } from './skeleton_gear';

/**
 * Skelette auf dem Figurenskelett (Version 3.1 neu geformt): Knochen aus skeleton_bones.ts, Rüstungsreste aus
 * skeleton_gear.ts. Leuchtende Augen tief in den Höhlen.
 *  skeleton         – rostiger Spangenhelm, zerrissener Kettenkragen, rostige Schulterplatte, Lendentuch, Kurzschwert
 *  skeleton_archer  – zerschlissene Kapuze, Armschutz, Kurzbogen, Köcher
 *  skeleton_captain – Hauptmann Varn: Kettenhemd, Wappenrock mit Turmwappen, Ringkragen, Schulterstücke, Helm mit
 *                     Wangenklappen und Rosshaarkamm, Umhang, Rundschild, Langschwert; rot glühende Augen
 *
 * Detailstufen (detail.ts): 0 Fern ≤ 2 k Dreiecke (geformter Schädel, einfache Stäbe), 1 Mittel, 2 Fein (gleiche
 * Formen, engeres Gitter, Nieten, Zähne einzeln, Sprünge).
 */

type SkelKind = 'skeleton' | 'skeleton_archer' | 'skeleton_captain';
const PI = Math.PI;

const HOOD_GRAVE: HoodStyle = { group: G_SCALES, cloth: rgb('#4a4438'), worn: rgb('#6b6048'), hem: rgb('#2f2a20'), ragged: true, stitches: false, span: 2.5, forward: 0.34, nape: [0.02, 0.104] };

function part(kind: string, c1: string, c2: string, c3: string, id = 'skel_' + kind): VisualPart {
  return { id, kind, c1: rgb(c1), c2: rgb(c2), c3: rgb(c3), length: 1 };
}

function skeletonBody(kind: SkelKind): BodySpec {
  const base = defaultAppearance('human', 'm');
  const app: Appearance = { ...base, bodyPreset: kind === 'skeleton_captain' ? 'athletic' : 'slender', height: kind === 'skeleton_captain' ? 0.75 : 0.5, hairStyle: 'bald', beardStyle: 'none', skin: '#d6cbb0' };
  const bs = computeBody(app);
  bs.hand.digits = RAYS;
  bs.hand.flesh = 0.68;
  placeHandBones(bs.bones, bs.hand);
  return bs;
}

/** Fernstufe: Rumpf als Hülle mit Rippenstreifen, Gliedmaßen als Stäbe (gleiche Masse wie die geformten Knochen) */
function buildFarBones(mb: MeshBuilder, bs: BodySpec, trunk: boolean): void {
  const s = bs.s;
  const st = torsoStations(bs);
  const P = (b: number): THREE.Vector3 => bs.bones[b].clone();
  mb.surface = SURF.bone;
  mb.sweep([v3(0, bs.shoulderY + 0.01 * s, -0.025 * s), P(B.HEAD).add(v3(0, -0.01 * s, -0.012 * s))], [[0.016 * s, 0.016 * s]], 4, { color: BONE, skins: [skin1(B.NECK), skin2(B.NECK, B.HEAD, 0.5)] });
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, bone: number): void => {
    mb.sweep([a, b], [[r * s, r * s]], 4, { color: BONE, skin: skin1(bone) });
  };
  if (trunk) {
    const spine = [0, 0.33, 0.66, 1].map((t) => {
      const y = lerp(bs.hipY + 0.03 * s, bs.shoulderY, t);
      return v3(0, y, -sectionAt(st, y).zb * 0.55);
    });
    mb.sweep(spine, [[0.02 * s, 0.014 * s]], 4, { color: BONE, skins: spine.map((p) => torsoSkin(bs, p.y)) });
    const ys = Array.from({ length: 10 }, (_, q) => lerp(bs.shoulderY - 0.05 * s, bs.hipY + 0.17 * s, q / 9));
    const gap = rgb('#2a241c');
    mb.grid(ys.length, 8, true, (i, j, out) => sectionPoint(sectionAt(st, ys[i]), (j / 8) * PI * 2, -0.012 * s, out), {
      color: (i, j, _x, _y, _z, out) => setRGB(out, i % 2 === 0 && !(j === 0 && i > 5) ? BONE : gap),
      skin: (i) => torsoSkin(bs, ys[i]),
    });
    mb.ellipsoid(v3(0, bs.hipY + 0.03 * s, 0), bs.hipW * 0.9, 0.06 * s, 0.05 * s, 2, 6, { color: BONE, skin: skin1(B.HIPS) });
  }
  for (const side of [1, -1]) {
    const [UA, FA, HA, TH, SN, FT] = side > 0 ? [B.L_UARM, B.L_FARM, B.L_HAND, B.L_THIGH, B.L_SHIN, B.L_FOOT] : [B.R_UARM, B.R_FARM, B.R_HAND, B.R_THIGH, B.R_SHIN, B.R_FOOT];
    const wr = P(HA), ank = P(FT);
    rod(P(UA), P(FA), 0.0135, UA);
    rod(P(FA), wr, 0.013, FA);
    mb.ellipsoid(wr.add(v3(0, -0.04 * s, 0)), 0.016 * s, 0.035 * s, 0.022 * s, 2, 4, { color: BONE, skin: skin1(HA) });
    rod(P(TH).add(v3(side * 0.02 * s, 0, 0)), P(SN), 0.016, TH);
    rod(P(SN), ank, 0.0145, SN);
    mb.ellipsoid(v3(ank.x, 0.02 * s, ank.z + bs.footLen * 0.35), 0.022 * s, 0.018 * s, bs.footLen * 0.5, 2, 5, { color: BONE, skin: skin1(FT) });
  }
}

/** Armschutz aus rissigem Leder am linken Unterarm (Bogenarm), mit Schnürung */
function buildBracer(mb: MeshBuilder, bs: BodySpec, tier: DetailTier): void {
  const s = bs.s, fine = tier === 2;
  const e = bs.bones[B.L_FARM], w = bs.bones[B.L_HAND];
  const sk = skin1(B.L_FARM);
  const hide = rgb('#4a3522');
  const n = fine ? 9 : 5, seg = fine ? 20 : 10;
  const at = (t: number, a: number, grow: number, o: THREE.Vector3): THREE.Vector3 => {
    const r = lerp(0.027, 0.0225, t) + 0.0025 * Math.pow(Math.abs(t * 2 - 1), 6) + grow;
    return o.copy(e).lerp(w, lerp(0.26, 0.88, t)).add(v3(Math.sin(a) * r * 0.86 * s, 0, Math.cos(a) * r * s));
  };
  mb.surface = SURF.leather;
  for (const inner of [false, true])
    mb.grid(n, seg, true, (i, j, o) => at(i / (n - 1), (j / seg) * PI * 2, inner ? -0.003 : 0, o), {
      group: G_SCALES, uvTile: 0.03, skin: sk, orient: inner ? -1 : 1,
      color: (i, j, _x, _y, _z, o) => setRGB(o, scaleRGB(mix(hide, rgb('#7a5a36'), 0.4 * hash3(i, j, 3)), inner ? 0.35 : i === 0 || i === n - 1 ? 0.6 : 0.95)),
    });
  if (!fine) return;
  for (let q = 0; q < 5; q++)
    for (const d of [-1, 1]) mb.sweep([at(0.12 + q * 0.17, PI / 2 - 0.35 * d, 0.0015, v3(0, 0, 0)), at(0.2 + q * 0.17, PI / 2, 0.0035, v3(0, 0, 0)), at(0.28 + q * 0.17, PI / 2 + 0.35 * d, 0.0015, v3(0, 0, 0))], [[0.0016 * s, 0.0016 * s]], 4, { group: G_SCALES, color: rgb('#a38c5e'), skin: sk });
}

function buildSkeleton(kind: SkelKind, bs: BodySpec, tier: DetailTier): HumanoidBuild {
  const mb = new MeshBuilder();
  mb.detail = tier;
  const s = bs.s;
  const captain = kind === 'skeleton_captain';
  const far = tier === 0;
  const { L, mouth } = buildSkull(mb, bs, captain ? [1.3, 0.34, 0.08] : [0.36, 0.92, 1.05], tier, !captain);
  // beim Hauptmann liegen Brustkorb und Wirbelsäule unter Kettenhemd und Wappenrock
  if (far) buildFarBones(mb, bs, !captain);
  else buildBones(mb, bs, tier, !captain);

  const main = kind === 'skeleton_archer' ? part('bow_short', '#5a4a38', '#2a2018', '#c8c0a8') : captain ? part('longsword', '#9a9ca0', '#2a1a12', '#6a5a40') : part('sword', '#8a7a68', '#3a2a1a', '#5a4a3a');
  mb.surface = SURF.metal;
  const { bowString, muzzle, grip: mainGrip } = buildMainItem(mb, main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));

  if (kind === 'skeleton') {
    buildLoincloth(mb, bs, tier, rgb('#6a563a'));
    buildHelm(mb, L, tier, false);
    buildBaldric(mb, bs, tier);
    buildMailRags(mb, bs, tier);
    buildSpaulder(mb, bs, tier, 1, SPAULDER_RUST);
  } else if (kind === 'skeleton_archer') {
    buildLoincloth(mb, bs, tier, rgb('#55533c'));
    buildQuiver(mb, bs, rgb('#4a3826'));
    if (!far) {
      const sub = new MeshBuilder();
      sub.surface = SURF.wood;
      buildArrowProp(sub, Math.pow(s, 0.6), skin1(B.PROP_L));
      appendTranslated(mb, sub, bs.bones[B.PROP_L]);
      buildBracer(mb, bs, tier);
    }
    buildHood(mb, bs, L, tier, HOOD_GRAVE);
  } else {
    buildCaptainGear(mb, bs, tier);
    buildHelm(mb, L, tier, true);
    mb.surface = SURF.wood;
    buildOffItem(mb, part('shield_round', '#3a2a22', '#6a1a14', '#55565a'), bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
  }

  if (far) mergeFarGroups(mb);
  capGroups(mb, CREATURE_GROUP_LIMIT[kind]);
  const geo = mb.build();
  const H = bs.H;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H * 0.45, 0), H * 1.05 + 0.4);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-H, -0.6, -H), new THREE.Vector3(H, H * 1.3, H));
  return { geo, mouth: mouth.sub(bs.bones[B.HEAD]), headCenter: L.c.clone().sub(bs.bones[B.HEAD]), bowString, muzzle, mainGrip };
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
    prep: (tier, ms) => prepBones(bs, kind !== 'skeleton_captain', tier, ms),
    materials: skeletonMaterials,
    actions:
      kind === 'skeleton_archer'
        ? { attack: 'attack_melee', attack2: 'attack_melee', shoot: 'shoot_bow', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' }
        : { attack: 'attack_melee', attack2: 'attack_heavy', shoot: 'throw', cast: 'cast', hit: 'hit', dodge: 'dodge', death: 'death', roar: 'roar' },
    tint: new THREE.Color(1, 1, 1).multiplyScalar(0.94 + 0.12 * ((seed * 4.3) % 1)),
  };
}
