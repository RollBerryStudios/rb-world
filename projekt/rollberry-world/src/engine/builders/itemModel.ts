import * as THREE from 'three';
import type { ItemDef } from '../../data/types';
import { GeometrySink } from './sink';
import { Kit, shade } from './b2_kit';
import { armsGeo } from './figure_parts';
import { featherGeo, hideGeo } from './dungeon_parts';
import { ingotGeo } from './furniture_parts';
import { candleGeo, foodGeo, helmGeo, mushroomGeo, ropeCoilGeo, sackGeo, scrollGeo, tankard, yarnBall } from './goods';
import * as G from './item_goods';
import * as W from './item_wear';
import { bloomGeo } from './outdoor_parts';

/**
 * Weltmodelle für Gegenstände (Aufsammelobjekte, abgelegte Gegenstände). Seit 3.2.0 hat jeder Gegenstand sein eigenes,
 * geformtes Modell (Teile in item_goods.ts, item_wear.ts und goods.ts; Waffen und Schilde wie in der Hand der Figuren).
 * Ursprung = Unterseite (liegt auf dem Boden), Größe ≈ 0.15–0.5 m, Stangenwaffen länger. Jedes Modell besteht aus 1–3
 * Meshes (Vertex-Farben je Material zusammengeführt). Prototypen werden je Gegenstand gecacht; jeder Aufruf liefert
 * eine Kopie (geteilte Geometrie & Materialien).
 */

const IM = {
  vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.05 }),
  /** Stoff, Leder, Fell */
  soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.6 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  /** Mondkraut-Blüten: leuchten nachts schwach bläulich (siehe updateItemMaterials) */
  moon: new THREE.MeshStandardMaterial({ color: '#b8d8ff', emissive: new THREE.Color('#5a9cff'), emissiveIntensity: 0.3, roughness: 0.5 }),
  /** Sternenamulett-Stein */
  star: new THREE.MeshStandardMaterial({ color: '#9ac8ff', emissive: new THREE.Color('#4a90ff'), emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1 }),
  /** Laternenglas (Gegenstand) */
  lantern: new THREE.MeshStandardMaterial({ color: '#fff0c0', emissive: new THREE.Color('#ffb850'), emissiveIntensity: 0.25, roughness: 0.3 }),
};

/** Für Spiel/Builder: Mondkraut leuchtet nachts, Sternenstein pulsiert. */
export function updateItemMaterials(nightFactor: number, time: number): void {
  IM.moon.emissiveIntensity = 0.22 + nightFactor * 1.5 + 0.12 * Math.sin(time * 1.7) * nightFactor;
  IM.star.emissiveIntensity = 1.2 + 0.5 * Math.sin(time * 2.2);
}

export const itemMaterials = IM;

const protoCache = new Map<string, THREE.Object3D>();

export function createItemModel(item: ItemDef): THREE.Object3D {
  let proto = protoCache.get(item.id);
  if (!proto) {
    proto = buildItem(item);
    protoCache.set(item.id, proto);
  }
  const o = proto.clone();
  o.name = `item:${item.id}`;
  o.userData.itemId = item.id;
  return o;
}

/** Geformtes Teil mit eigenen Farben ablegen (gleichmäßig skaliert) */
function lay(k: Kit, g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, o: { rx?: number; ry?: number; rz?: number } = {}, s = 1): void {
  k.geo(g, mat, x, y, z, s, s, s, { ...o, keepColors: true });
}

/** Waffe oder Schild flach auf den Boden legen: Klinge nach +X, Schildvorderseite nach oben */
function layArms(k: Kit, kind: string, c1: string, c2: string, c3: string, up: boolean, glow: THREE.Material | null): void {
  const a = armsGeo(kind, c1, c2, c3, 2), box = new THREE.Box3();
  for (const g of [a.metal, a.matte]) if (g) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  const c = box.getCenter(new THREE.Vector3());
  // up: +X → +Y (Schilde); sonst +Y → +X (Klingen liegen auf der Flachseite)
  const o = up ? { rz: Math.PI / 2 } : { rz: -Math.PI / 2 };
  const x = up ? c.y : -c.y, y = up ? -box.min.x : box.max.x, z = -c.z;
  if (a.metal) lay(k, a.metal, IM.metal, x, y, z, o);
  if (a.matte) lay(k, a.matte, IM.vc, x, y, z, o);
  if (a.glow && glow) lay(k, a.glow, glow, x, y, z, o);
}

function flask(k: Kit, kind: G.Flask, liquid: string, accent: string, seal: string): void {
  lay(k, G.flaskGeo(kind, liquid, '#ffffff'), IM.gloss);
  lay(k, G.flaskTrimGeo(kind, accent, seal), IM.vc);
}

const PENDANT: Record<string, W.Pendant> = {
  amulet_bone: 'fangs', amulet_leaf: 'leaf', amulet_fox: 'fox', amulet_company: 'company', amulet_star: 'star', amulet_star_bound: 'star',
  pendant_oak: 'oak', holy_symbol: 'sun', amulet_protection: 'ward', amulet_dawn: 'dawn',
};

type Builder = (k: Kit, c: string, acc: string | undefined) => void;

/** Gegenstände mit eigener Form; alles Übrige ergibt sich aus der Art (Waffe, Kleidung …) */
const MODELS: Record<string, Builder> = {
  // Tränke und Fläschchen
  potion_heal_small: (k, c) => flask(k, 'round', c, '#c83a3a', ''),
  potion_heal: (k, c) => flask(k, 'grand', c, '', '#8a1a22'),
  potion_stamina: (k, c) => flask(k, 'cone', c, '#4a9a3a', ''),
  potion_cleanse: (k, c) => flask(k, 'drop', c, '', '#e8ecf4'),
  holy_water: (k, c) => flask(k, 'holy', c, '', '#d8b04a'),
  antitoxin: (k, c) => flask(k, 'vial', c, '#5a8a34', ''),
  sacred_oil: (k, c) => flask(k, 'oil', c, '', '#d8b04a'),
  mead: (k, c) => lay(k, G.meadBottleGeo(c), IM.gloss),
  // Beutel, Säcke, Vorräte
  spark_powder: (k, _c, a) => lay(k, G.pouchGeo('#6a4a34', '#d8a040', 'flame', a ?? '#ff9a3a'), IM.soft),
  charcoal: (k) => {
    lay(k, sackGeo(4, true, '#8a7250', '#1f1d1d'), IM.soft, 0, 0, 0, {}, 0.42);
    for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.3; lay(k, G.chunkGeo(40 + (i % 4), '#2a2828', '', 0.75, 0.6, false), IM.vc, Math.cos(a) * (0.125 + 0.02 * (i % 2)), 0, Math.sin(a) * 0.12, { ry: a * 2 }, 0.02 + 0.006 * (i % 3)); }
  },
  charcoal_sack: (k) => {
    lay(k, sackGeo(4, true, '#7a6446', '#1f1d1d'), IM.soft, 0, 0, 0, {}, 0.62);
    for (let i = 0; i < 7; i++) { const a = i * 0.95; lay(k, G.chunkGeo(40 + (i % 4), '#2a2828', '', 0.75, 0.6, false), IM.vc, Math.cos(a) * 0.19, 0, Math.sin(a) * 0.18, { ry: a * 2 }, 0.026 + 0.008 * (i % 3)); }
  },
  rations: (k, c, a) => {
    lay(k, G.rationClothGeo(shade(c, 1.15), a ?? '#6a4a2a'), IM.soft);
    lay(k, foodGeo('loaf'), IM.vc, -0.035, 0.008, -0.03, { ry: 0.35 }, 0.72);
    lay(k, foodGeo('cheese'), IM.vc, -0.05, 0.008, 0.055, { ry: -0.9 }, 0.62);
  },
  bait_meat: (k, c) => lay(k, G.rawMeatGeo(c), IM.gloss),
  smoke_ball: (k, c, a) => {
    k.sphere(IM.vc, 0.05, 0.05, 0.05, 0, 0.049, 0, { color: c, w: 20, h: 14 });
    lay(k, ropeRing('#b8a070'), IM.soft, 0, 0.049, 0, { rx: 0.35 });
    lay(k, ropeRing('#b8a070'), IM.soft, 0, 0.049, 0, { rz: 1.4, rx: 0.3 });
    k.cylB(IM.vc, 0.011, 0.014, 0.004, 0.095, 0, { color: '#4a4440', seg: 10 });
    k.rod(IM.soft, 0.004, 0.105, 0, 0.022, 0.128, 0.006, 0.0032, { color: a ?? '#c8c0b0', seg: 5 });
    k.sphere(IM.glow, 0.0045, 0.0045, 0.0045, 0.023, 0.13, 0.006, { color: '#ffb040', w: 6, h: 4 });
  },
  bone_dust: (k, c, a) => lay(k, G.boneDustGeo(c, a ?? '#8a8270'), IM.soft),
  thieves_tools: (k, c, a) => { const t = G.lockpicksGeo(c, a ?? '#5a3a22'); lay(k, t.roll, IM.soft); lay(k, t.tools, IM.metal); },
  // Speisen
  bread: (k) => lay(k, foodGeo('loaf'), IM.vc),
  cheese: (k, c) => {
    lay(k, foodGeo('wheel', 0, shade(c, 0.86)), IM.vc, 0, 0, 0, {}, 0.72);
    lay(k, foodGeo('cheese', 0, shade(c, 0.86)), IM.vc, 0.09, 0, 0.09, { ry: 0.5 }, 0.62);
  },
  salt_pretzel: (k) => lay(k, G.pretzelGeo(), IM.vc),
  smoked_sausage: (k, c) => lay(k, G.smokedSausageGeo(c), IM.gloss),
  rock_salt: (k, c) => {
    lay(k, G.chunkGeo(3, c, '#ffffff', 0.8, 0.22), IM.gloss, 0, 0, 0, {}, 0.062);
    lay(k, G.chunkGeo(8, shade(c, 1.05), '', 0.9, 0.25), IM.gloss, 0.075, 0, 0.03, { ry: 1 }, 0.028);
    lay(k, G.chunkGeo(12, shade(c, 0.94), '', 0.8, 0.25), IM.gloss, -0.05, 0, 0.06, { ry: 2 }, 0.022);
  },
  apple: (k, c) => lay(k, foodGeo('apple', 0, c), IM.gloss),
  stew: (k, c) => { dish(k, 'bowl', '#8a6040'); lay(k, G.brothGeo('stew', c), IM.gloss); spoon(k); },
  meal_crayfish: (k, c) => { dish(k, 'bowl', '#6a7a86'); lay(k, G.brothGeo('crayfish', c), IM.gloss); spoon(k); },
  meal_pike: (k, c) => { dish(k, 'bowl', '#9a5a3a'); lay(k, G.brothGeo('pike', c), IM.gloss); spoon(k); },
  meal_silverscale: (k, c) => { dish(k, 'bowl', '#d8d4c8'); lay(k, G.brothGeo('silver', c), IM.gloss); spoon(k); },
  meal_roach: (k) => {
    dish(k, 'plate', '#4a4a4c', IM.metal);
    lay(k, G.fishGeo('fried'), IM.gloss, 0, 0.009, -0.026, { ry: 0.12 }, 0.98);
    lay(k, G.fishGeo('fried'), IM.gloss, 0.004, 0.009, 0.04, { ry: -0.1 }, 0.9);
    lemon(k, 0.07, 0.014, 0.085); parsley(k, -0.075, 0.016, 0.07);
  },
  meal_trout: (k) => {
    dish(k, 'plate', '#a8acb2', IM.metal);
    lay(k, G.fishGeo('fried'), IM.gloss, 0, 0.009, 0.005, { ry: 0.2 }, 1.18);
    for (let i = 0; i < 9; i++) k.sphere(IM.vc, 0.0075, 0.0022, 0.0045, -0.06 + i * 0.016, 0.0375 - Math.abs(i - 5) * 0.0012, 0.004 + 0.012 * Math.sin(i * 2.3), { color: '#f0dcb0', ry: i * 1.3, rx: 0.2, w: 7, h: 4 });
    lemon(k, -0.06, 0.012, 0.075); lemon(k, -0.035, 0.012, 0.088); parsley(k, 0.075, 0.014, -0.065);
  },
  meal_eel: (k) => {
    dish(k, 'plate', '#8a5a3a');
    lay(k, G.eelGeo('#7a4e28', '#d8a860', true), IM.gloss, 0, 0.009, 0);
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; sageLeaf(k, Math.cos(a) * 0.05, 0.034, Math.sin(a) * 0.05, a); }
  },
  honey_cake: (k, c) => lay(k, G.honeyCakeGeo(c), IM.gloss),
  ale: (k) => lay(k, tankard('wood'), IM.vc, 0, 0, 0, {}, 1.15),
  linden_tea: (k, c) => lay(k, G.teaCupGeo(c), IM.gloss, 0, 0, 0, {}, 1.1),
  // Fische
  fish_trout: (k) => lay(k, G.fishGeo('trout'), IM.gloss),
  fish_roach: (k) => lay(k, G.fishGeo('roach'), IM.gloss),
  fish_silverscale: (k) => lay(k, G.fishGeo('silver'), IM.gloss),
  fish_pike: (k) => lay(k, G.fishGeo('pike'), IM.gloss),
  fish_smoked: (k) => {
    lay(k, G.fishGeo('smoked'), IM.gloss);
    k.rod(IM.soft, 0.075, 0.02, 0.022, 0.16, 0.004, 0.075, 0.0025, { color: '#c8a870', seg: 5 });
    k.rod(IM.soft, 0.16, 0.004, 0.075, 0.2, 0.003, 0.045, 0.0025, { color: '#c8a870', seg: 5 });
  },
  fish_eel: (k, c, a) => lay(k, G.eelGeo(c, a ?? '#c8c098'), IM.gloss),
  fish_crayfish: (k, c, a) => lay(k, G.crayfishGeo(c, a ?? '#5a2a1a'), IM.gloss),
  // Pflanzen
  herb_moonwort: (k, _c, a) => { lay(k, G.moonwortGeo(a ?? '#3a6a4a'), IM.soft); k.geo(G.moonBloomGeo(), IM.moon, 0, 0, 0); },
  herb_sage: (k, c, a) => lay(k, G.sagePlantGeo(c, a ?? '#5a7a4a'), IM.soft),
  flower_marigold: (k) => lay(k, bloomGeo('marigold', 2), IM.soft),
  mushroom_forest: (k, c, a) => {
    const g = mushroomGeo(shade(c, 1.05), a ?? '#e8dcc0'), h = mushroomGeo(shade(c, 0.88), a ?? '#e8dcc0');
    lay(k, g, IM.vc, 0, 0, 0, { rz: 0.06 }, 1.12);
    lay(k, h, IM.vc, 0.078, 0, 0.03, { rz: -0.22, ry: 1 }, 0.8);
    lay(k, g, IM.vc, -0.05, 0, 0.055, { rz: 0.28, ry: 2 }, 0.58);
    lay(k, h, IM.vc, 0.02, 0, -0.07, { rx: -0.25 }, 0.42);
  },
  tinder: (k, c, a) => lay(k, G.tinderGeo(c, a ?? '#d8cfc0'), IM.soft),
  // Werkstoffe
  fleece: (k, c, a) => lay(k, G.fleeceGeo(c, a ?? '#b8a888'), IM.soft),
  wool: (k, c) => {
    lay(k, yarnBall(c), IM.soft, 0, 0.055, 0);
    lay(k, looseYarn(c), IM.soft);
  },
  wolf_pelt: (k, c) => lay(k, hideGeo(3, c), IM.soft, 0, 0, 0, {}, 0.36),
  greyfell_pelt: (k, c, a) => lay(k, W.furTuftGeo(c, a ?? '#6a6e74', '#7a2a22'), IM.soft, 0, 0, -0.05),
  leather: (k, c) => lay(k, G.leatherRollGeo(c), IM.soft),
  spider_silk: (k, c, a) => lay(k, G.silkGeo(c, a ?? '#a8a8b8'), IM.gloss),
  feather: (k, c) => {
    lay(k, G.quillGeo(0.24, c, '#6a625a'), IM.soft, -0.02, 0, 0.1, { ry: 0.14 });
    lay(k, G.quillGeo(0.19, shade(c, 0.95), '#857a6e'), IM.soft, 0.045, 0, 0.09, { ry: -0.24 });
  },
  iron_ingot: (k, c) => {
    for (const [x, y, ry] of [[-0.045, 0, 0], [0.045, 0, 0.05], [0.0, 0.05, 0.42]]) k.geo(ingotGeo(), IM.metal, x, y + 0.029, 0, 1, 1, 1, { ry, color: shade(c, y ? 1.12 : 0.95) });
  },
  silver_ore: (k, c, a) => {
    lay(k, G.chunkGeo(21, c, '', 0.78, 0.3), IM.vc, 0, 0, 0, {}, 0.078);
    lay(k, G.chunkGeo(27, shade(c, 0.88), '', 0.8, 0.3), IM.vc, 0.09, 0, 0.035, { ry: 1.3 }, 0.036);
    for (let i = 0; i < 9; i++) { const t = i * 2.4, e = 0.25 + 0.12 * (i % 5), r = 0.062; lay(k, G.chunkGeo(50 + (i % 3), a ?? '#e0e4ec', '', 1, 0.3, false), IM.metal, Math.cos(t) * Math.cos(e) * r, 0.036 + Math.sin(e) * 0.052, Math.sin(t) * Math.cos(e) * r, { ry: t }, 0.0115 + 0.004 * (i % 3)); }
  },
  wheel_fitting: (k, c) => lay(k, G.wheelFittingGeo(c), IM.metal),
  dwarf_wedges: (k, c, a) => {
    for (const [i, x, y, z, ry] of [[0, 0, 0, -0.05, 0.08], [1, 0.006, 0, 0.05, -0.1], [2, -0.005, 0.046, 0, 0.5]]) {
      lay(k, G.wedgeGeo(c, a ?? '#3a3e44'), IM.metal, x, y, z, { ry });
      lay(k, G.wedgeRunesGeo('#d8a850', 0.15, 0.042, 3, i), IM.glow, x, y, z, { ry });
    }
  },
  rune_wedge: (k, c, a) => {
    lay(k, G.wedgeGeo(c, shade(c, 0.7), 0.22, 0.085, 0.07), IM.metal);
    lay(k, G.wedgeRunesGeo(shade(a ?? '#4a6a5a', 2.2), 0.22, 0.07, 3, 1), IM.glow);
    for (const x of [-0.092, 0.03]) k.box(IM.metal, 0.009, 0.004, 0.08, x, x < 0 ? 0.083 : 0.07, 0, { color: shade(c, 1.35), rz: x < 0 ? -0.1 : -0.2 });
  },
  // Kleinzeug
  river_pearl: (k, c) => { lay(k, G.shellGeo(), IM.gloss, 0, 0.009, 0); k.sphere(IM.gloss, 0.0165, 0.0165, 0.0165, 0.002, 0.033, 0.0, { color: c, w: 18, h: 12 }); k.sphere(IM.glow, 0.0035, 0.0035, 0.0035, 0.0065, 0.047, 0.006, { color: '#ffffff', w: 6, h: 4 }); },
  gem_amber: (k, c) => lay(k, G.amberGeo(c), IM.gloss),
  glass_bead: (k, c) => lay(k, G.glassBeadGeo(c), IM.gloss),
  old_coin: (k, c) => {
    const g = G.coinGeo(c);
    for (const [x, y, z, ry, rx] of [[0, 0, 0, 0.4, 0], [0.004, 0.0058, 0.003, 2, 0], [-0.003, 0.0116, -0.002, 4, 0], [0.05, 0, 0.018, 1, 0], [-0.04, 0, 0.034, 5, 0], [0.034, 0.0065, -0.03, 3, -0.38], [-0.036, 0, -0.03, 0.2, 0]]) lay(k, g, IM.metal, x, y, z, { ry, rx }, 0.0245);
  },
  council_seal: (k, c, a) => {
    // Petschaft: gedrechselter Griff, Silberplatte mit Eichenblatt, Wachsabdruck daneben
    lay(k, G.stampGeo('#5a3420', shade(a ?? '#c8d0dc', 0.8)), IM.gloss, -0.02, 0, 0);
    lay(k, G.waxPrintGeo('#8a1e1a', shade(c, 1.4)), IM.gloss, 0.062, 0, 0.03);
  },
  candle: (k) => {
    lay(k, candleGeo(0.0135, 0.15, 1, false), IM.vc, -0.075, 0.0145, -0.012, { rz: -Math.PI / 2 });
    lay(k, candleGeo(0.0135, 0.15, 2, false), IM.vc, -0.072, 0.0145, 0.018, { rz: -Math.PI / 2, ry: 0.05 });
    lay(k, candleGeo(0.0135, 0.15, 3, false), IM.vc, -0.076, 0.037, 0.004, { rz: -Math.PI / 2, ry: -0.04 });
    lay(k, bundleTie(), IM.soft);
  },
  dawn_candle: (k) => {
    lay(k, G.dawnHolderGeo('#d8b04a'), IM.metal);
    lay(k, candleGeo(0.026, 0.15, 5, true), IM.vc, 0, 0.018, 0);
    k.geo(G.flameGeo(), IM.glow, 0, 0.176, 0, 1, 1, 1, { keepColors: true });
  },
  rope: (k, c) => { lay(k, ropeCoilGeo(0.105, 0.0125, 4, c), IM.soft); },
  rope_knotted: (k, c) => {
    lay(k, ropeCoilGeo(0.1, 0.013, 4, c), IM.soft);
    for (let i = 0; i < 4; i++) { const a = 0.5 + i * 1.6, y = 0.034 + i * 0.02; lay(k, G.knotGeo(c), IM.soft, Math.cos(a) * 0.106, y, Math.sin(a) * 0.106, { ry: -a + Math.PI / 2 }); }
    lay(k, G.knotGeo(c), IM.soft, 0.145, 0.031, 0.045, { ry: 0.8 });
  },
  chalk_sigil: (k, c, a) => { lay(k, G.chalkGeo(c), IM.vc); lay(k, G.sigilGeo(a ?? '#8a5ad8'), IM.glow); },
  sheep_bell: (k, c, a) => {
    lay(k, G.sheepBellGeo(c), IM.metal, -0.01, 0.055, 0.02, { rz: 1.42, ry: 0.2 });
    lay(k, G.strapGeo('sheepbell', [[-0.13, 0.05, 0.02], [-0.165, 0.028, 0.07], [-0.13, 0.006, 0.13], [-0.02, 0.004, 0.155], [0.08, 0.004, 0.12], [0.11, 0.004, 0.06]], 0.024, a ?? '#a02a1e'), IM.soft);
    k.box(IM.metal, 0.026, 0.008, 0.032, 0.11, 0.006, 0.055, { color: '#c8a24a', ry: 0.3 });
  },
  mine_key: (k, c) => lay(k, G.keyGeo('mine', shade(c, 0.92)), IM.metal),
  cage_key: (k, c) => lay(k, G.keyGeo('cage', c), IM.metal),
  // Schriftstücke
  letter_elder: (k, c, a) => lay(k, G.envelopeGeo(c, a ?? '#a01a1a'), IM.vc),
  goblin_orders: (k, c) => lay(k, G.paperGeo('orders', c), IM.soft),
  rubbing_tablet: (k, c) => lay(k, G.paperGeo('rubbing_tablet', c), IM.soft),
  stone_rubbing: (k) => lay(k, G.paperGeo('rubbing_stone', '#e2d6b8'), IM.soft),
  oath_copy: (k) => lay(k, G.paperGeo('copy', '#e8dcc0'), IM.soft),
  archive_letter: (k) => lay(k, G.paperGeo('archive', '#e0cfa8'), IM.soft),
  charcoal_stick: (k) => lay(k, G.paperGeo('sketch', '#e4d8bc'), IM.soft),
  scroll_magic_missile: (k, c, a) => magicScroll(k, c, a ?? '#c080ff'),
  scroll_cure_wounds: (k, c, a) => magicScroll(k, c, a ?? '#80ff9a'),
  // Behälter
  mead_barrel: (k, c, a) => {
    lay(k, G.kegGeo(shade(c, 1.1)), IM.vc);
    for (const [y, r, w] of [[0.028, 0.1255, 0.024], [0.088, 0.1405, 0.02], [0.222, 0.1405, 0.02], [0.282, 0.1255, 0.024]]) k.cyl(IM.metal, r, w, 0, y, 0, { color: a ?? '#5a5a5a', seg: 40, open: true });
    k.cylB(IM.vc, 0.019, 0.022, 0, 0.155, 0.143, { rx: Math.PI / 2, color: '#a88054', seg: 12, top: 0.8 });
    k.rod(IM.vc, 0, 0.06, 0.128, 0, 0.055, 0.178, 0.01, { color: '#b08a5a', seg: 8 });
    k.rod(IM.vc, 0, 0.078, 0.166, 0, 0.05, 0.166, 0.006, { color: '#8a6440', seg: 6 });
  },
  lead_casket: (k, c, a) => {
    const s = a ?? '#c8d0dc';
    k.boxB(IM.metal, 0.24, 0.1, 0.155, 0, 0.008, 0, { color: c });
    k.boxB(IM.metal, 0.256, 0.012, 0.17, 0, 0, 0, { color: shade(c, 0.75) });
    k.boxB(IM.metal, 0.25, 0.018, 0.165, 0, 0.108, 0, { color: shade(c, 1.12) });
    k.boxB(IM.metal, 0.19, 0.012, 0.11, 0, 0.126, 0, { color: shade(c, 0.95) });
    for (const x of [-0.086, 0.086]) { k.boxB(IM.metal, 0.02, 0.122, 0.17, x, 0.008, 0, { color: shade(c, 0.68) }); for (const z of [-0.055, 0, 0.055]) k.sphere(IM.metal, 0.005, 0.004, 0.005, x, 0.1305, z, { color: s, w: 8, h: 5 }); for (const y of [0.035, 0.085]) k.sphere(IM.metal, 0.005, 0.005, 0.004, x, y, 0.0855, { color: s, w: 8, h: 5 }); }
    // Siegelplatte mit Rune, darunter das Schloss
    k.boxB(IM.metal, 0.052, 0.062, 0.01, 0, 0.062, 0.079, { color: s });
    k.cyl(IM.vc, 0.0065, 0.003, 0, 0.082, 0.0895, { rx: Math.PI / 2, color: '#1c1a1c', seg: 12 });
    k.box(IM.vc, 0.005, 0.017, 0.003, 0, 0.071, 0.0892, { color: '#1c1a1c' });
    lay(k, G.wedgeRunesGeo('#9ab8d8', 0.15, 0.05, 3, 4), IM.glow, 0.004, 0.0885, 0);
  },
  ember_pot: (k, c, a) => {
    lay(k, G.emberPotGeo('#5a4a44', a ?? '#c8d0dc'), IM.metal);
    lay(k, G.emberBedGeo(c), IM.glow);
    lay(k, G.potBailGeo(a ?? '#c8d0dc'), IM.metal);
  },
};

const ropeRing = (c: string): THREE.BufferGeometry => G.cordRingGeo(0.051, 0.0032, c);
const looseYarn = (c: string): THREE.BufferGeometry => G.cordGeo('yarn', [[0.03, 0.012, 0.045], [0.06, 0.004, 0.075], [0.11, 0.004, 0.06], [0.13, 0.004, 0.1], [0.09, 0.004, 0.125], [0.05, 0.004, 0.11]], 0.0034, c);
const bundleTie = (): THREE.BufferGeometry => G.cordGeo('candletie', [[0.0, 0.002, -0.03], [0.002, 0.02, -0.031], [0.0, 0.045, -0.012], [0.002, 0.053, 0.004], [0.0, 0.043, 0.022], [0.002, 0.02, 0.036], [0.0, 0.002, 0.034], [0.012, 0.004, 0.05], [0.03, 0.003, 0.06]], 0.0026, '#b8955a');

function dish(k: Kit, kind: 'bowl' | 'plate', color: string, mat: THREE.Material = IM.gloss): void {
  lay(k, G.dishGeo(kind, color), mat);
}

function spoon(k: Kit): void {
  lay(k, G.spoonGeo('#b08a5a'), IM.vc, 0.035, 0.064, 0.02, { ry: -0.6 }, 1.05);
}

/** Zitronenscheibe */
function lemon(k: Kit, x: number, y: number, z: number): void {
  k.cyl(IM.gloss, 0.0175, 0.004, x, y, z, { color: '#e8c83a', seg: 20, rx: 0.12 });
  k.cyl(IM.gloss, 0.0148, 0.0046, x, y, z, { color: '#f8eeb0', seg: 20, rx: 0.12 });
}

function parsley(k: Kit, x: number, y: number, z: number): void {
  for (let i = 0; i < 7; i++) { const a = i * 0.9; k.sphere(IM.soft, 0.0075, 0.0045, 0.0055, x + Math.cos(a) * 0.009 * (i ? 1 : 0), y + 0.002 * (i % 3), z + Math.sin(a) * 0.009 * (i ? 1 : 0), { color: i % 2 ? '#4f8a34' : '#6aa844', w: 6, h: 4, ry: a }); }
}

function sageLeaf(k: Kit, x: number, y: number, z: number, a: number): void {
  k.sphere(IM.soft, 0.017, 0.0022, 0.0075, x, y, z, { color: '#8aa878', ry: a, rz: 0.12, w: 10, h: 5 });
  k.box(IM.soft, 0.028, 0.001, 0.001, x, y + 0.0024, z, { color: '#c4d4b4', ry: a, rz: 0.12 });
}

function magicScroll(k: Kit, paper: string, glow: string): void {
  lay(k, scrollGeo(0.24, paper, shade(glow, 0.45)), IM.vc);
  lay(k, G.scrollRunesGeo(0.24, glow), IM.glow);
  for (const s of [-1, 1]) { k.cyl(IM.metal, 0.0125, 0.022, s * 0.128, 0.032, 0, { rz: Math.PI / 2, color: '#c8a040', seg: 14 }); k.sphere(IM.metal, 0.0145, 0.0145, 0.0145, s * 0.144, 0.032, 0, { color: '#d8b04a', w: 12, h: 8 }); }
}

function wear(k: Kit, item: ItemDef): boolean {
  const v = item.visual, c = v?.color ?? item.icon.color;
  if (!v) return false;
  switch (item.slot) {
    case 'body': {
      const s = W.garmentSpec(v.kind, c, v.color2 ?? shade(c, 0.75), v.color3 ?? '#5a3a22'), g = W.garmentGeo(s);
      const metal = s.weave === 'mail' || s.weave === 'scale';
      lay(k, g.main, metal ? IM.metal : IM.soft);
      lay(k, g.trim, IM.metal);
      return true;
    }
    case 'legs': lay(k, W.trousersGeo(c, v.kind === 'leggings'), IM.soft); return true;
    case 'cloak': {
      lay(k, W.cloakGeo(c, v.color2 ?? shade(c, 0.6), item.icon.accent ?? shade(c, 0.6)), IM.soft);
      for (const s of [-1, 1]) k.sphere(IM.metal, 0.013, 0.0065, 0.013, s * 0.028, 0.062, -0.112, { color: v.color3 ?? '#b08a3a', w: 14, h: 8 });
      k.rod(IM.metal, -0.026, 0.065, -0.11, 0.026, 0.065, -0.11, 0.0028, { color: v.color3 ?? '#b08a3a', seg: 6 });
      return true;
    }
    case 'feet': {
      const g = W.footwearGeo(v.kind === 'shoes' || v.kind === 'iron_boots' ? v.kind : 'boots', c, v.color2 ?? shade(c, 0.7));
      lay(k, g, IM.vc, 0.058, 0, 0, { ry: 0.14 });
      lay(k, g, IM.vc, -0.058, 0, 0.012, { ry: -0.1 });
      return true;
    }
    case 'head':
      if (v.kind === 'helm') { lay(k, helmGeo(c, v.color2 ?? '#6a6e74'), IM.metal, 0, 0.09, 0); return true; }
      if (v.kind === 'circlet') {
        const leafy = item.id.includes('gold');
        lay(k, W.circletGeo(c, leafy ? v.color2 ?? '#6a9a4a' : ''), IM.metal);
        k.sphere(IM.gloss, 0.0085, 0.011, 0.006, 0, 0.041, 0.112, { color: leafy ? '#c83a3a' : v.color2 ?? '#6aa6c8', w: 12, h: 8 });
        return true;
      }
      lay(k, W.hatGeo(v.kind, c, v.color2 ?? shade(c, 0.75), v.color3 ?? shade(c, 1.25)), IM.soft);
      if (v.kind === 'hat_feather') {
        lay(k, featherGeo(0.25, v.color3 ?? '#8a6a3a', '#e8dcc0'), IM.soft, 0.08, 0.028, 0.035, { rx: -0.75, rz: -0.32 });
        k.sphere(IM.metal, 0.011, 0.011, 0.006, 0.081, 0.027, 0.03, { color: '#d8b04a', ry: 1.2, w: 10, h: 7 });
      }
      return true;
    default:
      return false;
  }
}

function buildItem(item: ItemDef): THREE.Object3D {
  const sink = new GeometrySink();
  const k = new Kit(sink);
  const c = item.icon.color, acc = item.icon.accent, v = item.visual;
  const own = MODELS[item.id], pendant = PENDANT[item.id];
  if (own) own(k, c, acc);
  else if (pendant) {
    const metal = pendant === 'star' ? '#c8ccd4' : v?.color ?? c;
    lay(k, W.amuletGeo(pendant, metal, v?.color2 ?? acc ?? '#c8a040'), ['fangs', 'leaf', 'fox'].includes(pendant) ? IM.vc : IM.metal);
    if (pendant === 'star') k.sphere(IM.star, 0.0145, 0.011, 0.0145, 0, 0.0085, 0.052, { w: 16, h: 10 });
    if (pendant === 'ward') k.sphere(IM.gloss, 0.0088, 0.0062, 0.0088, 0, 0.0078, 0.048, { color: '#5ab8f0', w: 14, h: 9 });
    if (pendant === 'dawn') k.sphere(IM.glow, 0.0035, 0.0022, 0.0035, 0, 0.0092, 0.057, { color: '#fff0c0', w: 8, h: 5 });
  } else if (item.id === 'lute') lay(k, G.luteGeo(v?.color ?? c, v?.color2 ?? '#5a3a22'), IM.gloss, -0.14, 0.139, 0);
  else if (v && (item.slot === 'mainHand' || item.slot === 'offHand')) {
    if (v.kind === 'lantern') {
      const a = armsGeo('lantern', v.color, v.color2 ?? '#ffcc66', v.color3 ?? '#8a6a3a', 2), y = Math.max(0, ...[a.metal, a.matte].map((g) => { g?.computeBoundingBox(); return g ? -g.boundingBox!.min.y : 0; }));
      if (a.metal) lay(k, a.metal, IM.metal, 0, y, 0);
      if (a.matte) lay(k, a.matte, IM.vc, 0, y, 0);
      if (a.glow) k.geo(a.glow, IM.lantern, 0, y, 0);
    } else layArms(k, v.kind, v.color, v.color2 ?? acc ?? '#6a4a2a', v.color3 ?? '#b08a3a', v.kind.startsWith('shield'), v.kind === 'torch' ? null : IM.glow);
  } else if (!wear(k, item)) lay(k, G.pouchGeo(c, acc ?? '#6a4a2a'), IM.soft);

  const g = sink.build();
  const root = new THREE.Group();
  root.add(g);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return root;
}
