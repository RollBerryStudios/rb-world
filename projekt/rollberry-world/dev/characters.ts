import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CharacterModel, type CharacterDetailTier } from '../src/engine/character';
import { headStats } from '../src/engine/character/head';
import { createCharacterMaterials, setCharacterSurfaceDetail } from '../src/engine/character/materials';
import { G_MATTE, G_METAL, G_SCALES, MeshBuilder, SURF, rgb, skin1, v3 } from '../src/engine/character/meshBuilder';
import { characterDetailTier, gateDetailTier } from '../src/engine/character/lod';
import { enableShadowProxies } from '../src/engine/character/shadowProxy';
import { CreatorStudio } from '../src/engine/creatorStudio';
import type { GraphicsQuality } from '../src/engine/graphics';
import { qualityProfile } from '../src/engine/quality';
import { defaultAppearance, RACES } from '../src/data/races';
import { NPCS } from '../src/data/npcs';
import type { Appearance, EquipmentMap, RaceId } from '../src/data/types';
import type { AnimActivity, AnimInput } from '../src/engine/types';

/**
 * Testbühne für das Figurensystem.
 *  /dev/characters.html            – alle 10 Rassen (m/w) mit Ausrüstung und Animationen
 *  ?closeup=1                      – Kopf-Nahaufnahmen (Gesichter prüfen), ?angle=0.4 Blickwinkel, ?people=1 Bewohner,
 *                                    ?pick=0,4 Auswahl, ?hair=bald ?beard=none ?bare=1 nur Kopfform
 *  ?npc=1                          – die 15 Bewohner mit ihrer Ausrüstung
 *  ?act=walk|run|sit|…             – alle Figuren auf eine Tätigkeit setzen
 *  ?t=2.5                          – feste Zeit simulieren und anhalten (für Screenshots)
 *  ?cam=x,y,z,tx,ty,tz             – Kamera
 *  ?only=dwarf                     – nur eine Rasse
 *  ?tier=0|1|2|auto                – Detailstufe der Geometrie (Fern/Mittel/Fein; auto = nach Kameraabstand wie im
 *                                    Spiel, Grenze aus ?quality=high|medium|low); ohne Angabe Mittel
 *  ?proxy=1                        – Schatten über Stellvertreter wie im Spiel (nie die feine Geometrie)
 *  ?studio=1                       – Charaktererstellung (CreatorStudio) mit der ersten Figur (?only=…, ?i=…),
 *                                    ?face=1 Gesicht, ?yaw=…, ?anim=walk|run|talk
 *  ?night=1 / ?indoor=1            – Lichtprobe: Nacht (Mond + Laterne) bzw. Innenraum mit Kerzenlicht
 *  ?swatch=1                       – Materialprobe: je Oberflächenkanal (SURF) eine Kugel und ein Zylinder
 */

const params = new URLSearchParams(location.search);
const tierParam = params.get('tier');
const autoTier = tierParam === 'auto';
const fixedTier: CharacterDetailTier = tierParam === '0' ? 0 : tierParam === '2' ? 2 : 1;
const quality = (params.get('quality') ?? 'high') as GraphicsQuality;
const tierNear = qualityProfile(quality).characterDetailDistance;
const useProxy = !!params.get('proxy');
const TIER_NAMES = ['Fern', 'Mittel', 'Fein'];
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb4c6');
scene.fog = new THREE.Fog('#9fb4c6', 30, 70);
const hemi = new THREE.HemisphereLight('#dfe8f0', '#5a5040', 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff2dc', 2.4);
sun.position.set(6, 12, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -14;
sun.shadow.camera.right = 14;
sun.shadow.camera.top = 10;
sun.shadow.camera.bottom = -6;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight('#c8d8ff', 0.5);
fill.position.set(-8, 5, 6);
scene.add(fill);
if (useProxy) enableShadowProxies(sun);
if (params.get('night')) {
  // Mondnacht mit warmem Laternenlicht
  scene.background = new THREE.Color('#0d1424');
  scene.fog = new THREE.Fog('#0d1424', 12, 40);
  hemi.color.set('#3a4a70');
  hemi.groundColor.set('#141008');
  hemi.intensity = 0.35;
  sun.color.set('#8aa4e0');
  sun.intensity = 0.45;
  fill.intensity = 0.05;
  const lamp = new THREE.PointLight('#ffb25a', 6, 9, 1.6);
  lamp.position.set(1.2, 2.2, 2.2);
  scene.add(lamp);
} else if (params.get('indoor')) {
  // Innenraum: dunkle Stube mit Kerzen
  scene.background = new THREE.Color('#1a120c');
  scene.fog = new THREE.Fog('#1a120c', 10, 30);
  hemi.color.set('#6a5038');
  hemi.groundColor.set('#1a120a');
  hemi.intensity = 0.45;
  sun.intensity = 0;
  sun.castShadow = false;
  fill.intensity = 0;
  for (const [x, y, z] of [[-1.2, 1.4, 1.4], [1.6, 1.1, 0.9]]) {
    const c = new THREE.PointLight('#ff9a48', 3.2, 6, 1.8);
    c.position.set(x, y, z);
    scene.add(c);
  }
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: '#6f7a52', roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(40, 40, 0x4a5236, 0x5a6442);
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.35;
grid.position.y = 0.002;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

interface Entry {
  model: CharacterModel;
  label: string;
  sub: string;
  input: AnimInput;
  baseX: number;
  baseZ: number;
  move?: boolean;
}

const entries: Entry[] = [];
const labelsDiv = document.getElementById('labels')!;
const infoDiv = document.getElementById('info')!;

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

const benchMat = new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 });
const bedMat = new THREE.MeshStandardMaterial({ color: '#c8bca0', roughness: 0.9 });
function addSeat(x: number, z: number, h: number, w = 0.6): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.45), benchMat);
  m.position.set(x, h / 2, z - 0.05);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
}
function addBed(x: number, z: number, len: number): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, len), bedMat);
  m.position.set(x, 0.275, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: '#efe8d8' }));
  pillow.position.set(x, 0.58, z - len / 2 + 0.2);
  scene.add(pillow);
}

function add(a: Appearance, eq: EquipmentMap, x: number, z: number, act: string, label: string, sub = ''): Entry {
  const t0 = performance.now();
  const model = new CharacterModel(a, eq, { castShadow: true, shadowProxy: useProxy, detail: autoTier ? 1 : fixedTier });
  const ms = performance.now() - t0;
  const input: AnimInput = { speed: 0, running: false, airborne: false, activity: 'idle' };
  let move = false;
  switch (act) {
    case 'walk':
      input.speed = 1.4;
      break;
    case 'walkfast':
      input.speed = 2.4;
      break;
    case 'run':
      input.speed = 5.2;
      input.running = true;
      break;
    case 'jump':
      input.airborne = true;
      break;
    case 'walkmove':
      input.speed = 1.4;
      move = true;
      break;
    default:
      input.activity = act as AnimActivity;
  }
  model.root.position.set(x, 0, z);
  if (act === 'sit' || act === 'drink' || act === 'read') {
    const h = act === 'read' && params.get('standread') ? 0 : 0.45;
    if (h > 0) {
      addSeat(x, z, h);
      model.root.position.y = h;
    }
    model.seatHeight = h;
  }
  if (act === 'sleep') {
    addBed(x, z, Math.max(1.2, model.dims.height + 0.25));
    model.root.position.y = 0.55;
  }
  scene.add(model.root);
  const e: Entry = { model, label, sub: sub || act, input, baseX: x, baseZ: z, move };
  entries.push(e);
  const div = document.createElement('div');
  div.className = 'lbl';
  div.innerHTML = `${label}<br><small>${e.sub}</small>`;
  labelsDiv.appendChild(div);
  (e as Entry & { div: HTMLDivElement }).div = div;
  console.log(`[build] ${label}: ${ms.toFixed(1)} ms, Stufe ${model.detailTier}, ${model.triangles} tris ${JSON.stringify(model.triBreakdown)} ${JSON.stringify(headStats)}`);
  buildTimes.push({ label, ms, tris: model.triangles });
  return e;
}
const buildTimes: { label: string; ms: number; tris: number }[] = [];

const mode = params.get('swatch') ? 'swatch' : params.get('studio') ? 'studio' : params.get('npc') ? 'npc' : params.get('closeup') || params.get('variants') || params.get('bodies') ? 'closeup' : 'races';
let studio: CreatorStudio | null = null;
const swatchLabels: { div: HTMLDivElement; p: THREE.Vector3 }[] = [];
const forceAct = params.get('act');
const only = params.get('only');

// ───────────── Aufbau ─────────────

type Setup = { race: RaceId; bt: 'm' | 'f'; over?: Partial<Appearance>; eq: EquipmentMap; act: string };
const SETUPS: Setup[] = [
  { race: 'human', bt: 'm', over: { beardStyle: 'short', hairStyle: 'short', raceOptions: { scar: 'cheek' } }, eq: { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', cloak: 'cloak_travel', mainHand: 'staff_oak' }, act: 'walk' },
  { race: 'human', bt: 'f', over: { hairStyle: 'ponytail', hairColor: '#9a3a1e', raceOptions: { freckles: 0.8 } }, eq: { body: 'tunic_peasant', legs: 'trousers_linen', feet: 'shoes_simple', head: 'kerchief', mainHand: 'sickle' }, act: 'idle' },
  { race: 'high_elf', bt: 'm', over: { hairStyle: 'long', hairColor: '#e8d29a', raceOptions: { circlet: 'line' } }, eq: { body: 'robe_scholar', legs: 'trousers_dark', feet: 'shoes_simple', offHand: 'lantern' }, act: 'talk' },
  { race: 'high_elf', bt: 'f', over: { hairStyle: 'braid', hairColor: '#d9d9e0', raceOptions: { earLength: 1.3 } }, eq: { body: 'vestment_temple', feet: 'sandals_x', head: 'circlet_silver', amulet: 'amulet_star_bound' }, act: 'pray' },
  { race: 'wood_elf', bt: 'm', over: { hairStyle: 'wild', hairColor: '#4a6a2a', raceOptions: { facepaint: 'stripes', paintColor: '#7a2a1a' } }, eq: { body: 'jerkin_ranger', legs: 'trousers_leather', feet: 'boots_leather', head: 'hood_green', mainHand: 'dagger' }, act: 'run' },
  { race: 'wood_elf', bt: 'f', over: { hairStyle: 'long', hairColor: '#c25a2a', raceOptions: { facepaint: 'leaves' } }, eq: { body: 'dress_green', feet: 'shoes_simple', mainHand: 'ladle', cloak: 'cloak_elven' }, act: 'work_stir' },
  { race: 'dwarf', bt: 'm', over: { beardStyle: 'braided', hairStyle: 'bald', hairColor: '#c25a2a', raceOptions: { beardLength: 1.4, beardRings: 'gold' } }, eq: { body: 'tunic_artisan', legs: 'trousers_leather', feet: 'boots_iron', mainHand: 'hammer_smith' }, act: 'work_hammer' },
  { race: 'dwarf', bt: 'f', over: { hairStyle: 'braid', hairColor: '#7a3a1e' }, eq: { body: 'chainmail', legs: 'trousers_wool', feet: 'boots_leather', mainHand: 'axe_hand', offHand: 'shield_round' }, act: 'guard' },
  { race: 'halfling', bt: 'm', over: { hairStyle: 'curly', hairColor: '#5a3a22' }, eq: { body: 'tunic_peasant', legs: 'trousers_wool' }, act: 'sweep' },
  { race: 'halfling', bt: 'f', over: { hairStyle: 'bun', hairColor: '#b07a43', raceOptions: { cheeks: 1 } }, eq: { body: 'dress_blue', head: 'kerchief' }, act: 'drink' },
  { race: 'gnome', bt: 'm', over: { hairStyle: 'wild', hairColor: '#e6e6e0', beardStyle: 'mustache', raceOptions: { goggles: 'brass', noseSize: 1.4 } }, eq: { body: 'doublet_fine', legs: 'trousers_dark', feet: 'shoes_simple', offHand: 'book_prayer' }, act: 'read' },
  { race: 'gnome', bt: 'f', over: { hairStyle: 'mohawk', hairColor: '#e86a9a', raceOptions: { earSize: 1.3 } }, eq: { body: 'gambeson', legs: 'trousers_linen', feet: 'boots_riding', mainHand: 'sword_short' }, act: 'talk' },
  { race: 'half_elf', bt: 'm', over: { hairStyle: 'long', hairColor: '#8c8c8c', beardStyle: 'goatee' }, eq: { body: 'jerkin_ranger', legs: 'trousers_linen', feet: 'boots_leather', head: 'hat_feather', mainHand: 'fishing_rod' }, act: 'fish' },
  { race: 'half_elf', bt: 'f', over: { hairStyle: 'braid', hairColor: '#d6b06a', raceOptions: { freckles: 0.5 } }, eq: { body: 'dress_green', feet: 'boots_leather', head: 'kerchief', mainHand: 'hoe' }, act: 'work_hoe' },
  { race: 'orc', bt: 'm', over: { hairStyle: 'mohawk', beardStyle: 'stubble', raceOptions: { warpaint: 'jaw', tuskLength: 1.4 } }, eq: { body: 'leather_armor', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'sword_long', cloak: 'cloak_red' }, act: 'walk' },
  { race: 'orc', bt: 'f', over: { hairStyle: 'topknot', raceOptions: { warpaint: 'eyes', scar: 'brow' } }, eq: { body: 'tunic_artisan', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'hammer_smith' }, act: 'idle' },
  { race: 'tiefling', bt: 'm', over: { hairStyle: 'short', hairColor: '#1c1410', beardStyle: 'goatee', raceOptions: { hornStyle: 'ram', eyeGlow: 'glow' } }, eq: { body: 'robe_elder', feet: 'boots_riding', amulet: 'pendant_oak' }, act: 'sit' },
  { race: 'tiefling', bt: 'f', over: { hairStyle: 'long', hairColor: '#2a1a3a', skin: '#5a3a7a', raceOptions: { hornStyle: 'swept', eyeGlow: 'none', hornColor: '#d8c8b0' } }, eq: { body: 'robe_scholar', legs: 'trousers_dark', feet: 'boots_riding', offHand: 'book_prayer', cloak: 'cloak_red' }, act: 'idle' },
  { race: 'dragonborn', bt: 'm', over: { skin: '#a83a2a', raceOptions: { crest: 'spikes' } }, eq: { body: 'chainmail', legs: 'trousers_leather', feet: 'boots_iron', head: 'helm_iron', mainHand: 'sword_long', offHand: 'shield_heater', cloak: 'cloak_travel' }, act: 'guard' },
  { race: 'dragonborn', bt: 'f', over: { skin: '#2a5aa8', raceOptions: { crest: 'frill', hornStyle: 'crown', bellyColor: '#c8c8c0' } }, eq: { body: 'gambeson', legs: 'trousers_wool', feet: 'boots_leather', amulet: 'amulet_bone' }, act: 'walk' },
];

// Varianten aller Rassenoptionen (Gesichter) und Körpervarianten
const V = (race: RaceId, bt: 'm' | 'f', over: Partial<Appearance>, eq: EquipmentMap = { body: 'shirt_plain' }): Setup => ({ race, bt, over, eq, act: 'idle' });
const VARIANTS: Setup[] = [
  V('human', 'm', { beardStyle: 'full', hairStyle: 'curly', raceOptions: { scar: 'brow' } }),
  V('human', 'm', { beardStyle: 'mustache', hairStyle: 'bald', raceOptions: { freckles: 1 } }),
  V('human', 'f', { hairStyle: 'bun', hairColor: '#e8d29a', raceOptions: { scar: 'cheek', freckles: 0.4 } }),
  V('human', 'f', { hairStyle: 'wild', hairColor: '#1c1410', facePreset: 'h3' }),
  V('high_elf', 'm', { hairStyle: 'topknot', raceOptions: { earLength: 0.6, circlet: 'dot' } }),
  V('high_elf', 'f', { hairStyle: 'ponytail', raceOptions: { earLength: 1.4, circlet: 'none' }, facePreset: 'he2' }),
  V('wood_elf', 'm', { hairStyle: 'short', raceOptions: { facepaint: 'leaves', paintColor: '#d8d0b0', earLength: 1.3 } }),
  V('wood_elf', 'f', { hairStyle: 'braid', raceOptions: { facepaint: 'stripes', paintColor: '#2a3a5a', earLength: 0.7 } }),
  V('dwarf', 'm', { beardStyle: 'long', hairStyle: 'long', hairColor: '#8c8c8c', raceOptions: { beardLength: 1.6, beardRings: 'iron' } }),
  V('dwarf', 'm', { beardStyle: 'forked', hairStyle: 'wild', hairColor: '#1c1410', raceOptions: { beardLength: 0.5, beardRings: 'gold' } }),
  V('dwarf', 'm', { beardStyle: 'full', hairStyle: 'topknot', raceOptions: { beardRings: 'none' }, facePreset: 'dw2' }),
  V('dwarf', 'f', { beardStyle: 'short', hairStyle: 'bald', facePreset: 'dw3' }),
  V('halfling', 'm', { hairStyle: 'long', beardStyle: 'stubble', raceOptions: { cheeks: 0 } }),
  V('halfling', 'f', { hairStyle: 'ponytail', raceOptions: { cheeks: 1 }, facePreset: 'ha3' }),
  V('gnome', 'm', { hairStyle: 'bald', beardStyle: 'full', raceOptions: { noseSize: 0.7, earSize: 0.7, goggles: 'none' } }),
  V('gnome', 'f', { hairStyle: 'bun', hairColor: '#5a8ad8', raceOptions: { noseSize: 1.5, earSize: 1.4, goggles: 'brass' } }),
  V('gnome', 'm', { hairStyle: 'curly', hairColor: '#6ac86a', beardStyle: 'goatee', facePreset: 'gn4' }),
  V('half_elf', 'm', { hairStyle: 'ponytail', beardStyle: 'short', raceOptions: { earLength: 1.3, freckles: 0.9 } }),
  V('half_elf', 'f', { hairStyle: 'curly', raceOptions: { earLength: 0.6 }, facePreset: 'hf2' }),
  V('orc', 'm', { hairStyle: 'long', beardStyle: 'goatee', raceOptions: { tuskLength: 0.4, warpaint: 'eyes', scar: 'cheek' } }),
  V('orc', 'm', { hairStyle: 'braid', beardStyle: 'short', raceOptions: { tuskLength: 1.6, warpaint: 'none' }, facePreset: 'or3' }),
  V('orc', 'f', { hairStyle: 'mohawk', hairColor: '#5a3a22', raceOptions: { warpaint: 'jaw' } }),
  V('tiefling', 'm', { hairStyle: 'cropped', raceOptions: { hornStyle: 'straight', hornColor: '#8a7a6a', eyeGlow: 'none' } }),
  V('tiefling', 'f', { hairStyle: 'bun', skin: '#3a4a7a', raceOptions: { hornStyle: 'crown', hornColor: '#d8c8b0', eyeGlow: 'glow' } }),
  V('tiefling', 'm', { hairStyle: 'wild', skin: '#c86a5a', raceOptions: { hornStyle: 'swept', hornColor: '#3a2a4a' } }),
  V('tiefling', 'f', { hairStyle: 'braid', skin: '#d8a890', raceOptions: { hornStyle: 'ram', hornColor: '#4a3a30' } }),
  V('dragonborn', 'm', { skin: '#c8962a', raceOptions: { hornStyle: 'ram', snoutLength: 0.7, crest: 'none', bellyColor: '#a8a080' } }),
  V('dragonborn', 'm', { skin: '#3a8a4a', raceOptions: { hornStyle: 'straight', snoutLength: 1.3, crest: 'frill' } }),
  V('dragonborn', 'f', { skin: '#a8b0b8', raceOptions: { hornStyle: 'crown', crest: 'spikes', bellyColor: '#e8b8a0' } }),
  V('dragonborn', 'f', { skin: '#6a3a8a', raceOptions: { hornStyle: 'swept', crest: 'frill', bellyColor: '#d8b878' }, facePreset: 'db2' }),
];
const BODIES: Setup[] = [
  V('human', 'm', { bodyPreset: 'slender', height: 0 }, { legs: 'trousers_wool' }),
  V('human', 'm', { bodyPreset: 'average', height: 0.5 }, { legs: 'trousers_wool' }),
  V('human', 'm', { bodyPreset: 'athletic', height: 1 }, { legs: 'trousers_wool' }),
  V('human', 'm', { bodyPreset: 'sturdy', height: 0.5 }, { legs: 'trousers_wool' }),
  V('human', 'f', { bodyPreset: 'slender' }, {}),
  V('human', 'f', { bodyPreset: 'sturdy' }, {}),
  V('halfling', 'm', { raceOptions: { barefoot: 'yes' } }, { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather' }),
  V('halfling', 'm', { raceOptions: { barefoot: 'no' } }, { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather' }),
  V('tiefling', 'f', { raceOptions: { tailLength: 0.5 } }, { body: 'shirt_plain', legs: 'trousers_dark', feet: 'sandals_none' }),
  V('tiefling', 'f', { raceOptions: { tailLength: 1.5 } }, { body: 'shirt_plain', legs: 'trousers_dark' }),
  V('dragonborn', 'm', { bodyPreset: 'sturdy', raceOptions: { crest: 'spikes' } }, { legs: 'trousers_leather' }),
  V('dwarf', 'f', { bodyPreset: 'athletic' }, { body: 'leather_armor', legs: 'trousers_leather', feet: 'boots_iron', head: 'helm_iron', cloak: 'cloak_elven' }),
  V('gnome', 'm', {}, { body: 'robe_elder', head: 'hat_feather', mainHand: 'staff_oak' }),
  V('orc', 'f', {}, { body: 'vestment_temple', head: 'hood_green', cloak: 'cloak_travel' }),
  V('high_elf', 'm', {}, { body: 'gambeson', legs: 'trousers_dark', feet: 'boots_riding', head: 'cap_wool', mainHand: 'axe_hand', offHand: 'shield_round' }),
  V('wood_elf', 'f', {}, { body: 'chainmail', legs: 'trousers_leather', feet: 'shoes_simple', head: 'kerchief', amulet: 'amulet_bone' }),
];

if (mode === 'races') {
  const list = SETUPS.filter((s) => !only || s.race === only);
  const sp = 1.15;
  const perRow = only ? list.length : 10;
  list.forEach((s, i) => {
    const row = only ? 0 : s.bt === 'm' ? 1 : 0;
    const col = only ? i : Math.floor(i / 2);
    const x = (col - (perRow - 1) / 2) * sp + (row ? 0 : sp * 0.5) * (only ? 0 : 1);
    const z = row ? -1.4 : 0.6;
    const race = RACES.find((r) => r.id === s.race)!;
    add(app(s.race, s.bt, s.over), s.eq, x, z, forceAct ?? s.act, `${race.name} (${s.bt})`);
  });
  camera.position.set(0, 2.6, 15);
  controls.target.set(0, 0.85, -0.3);
} else if (mode === 'swatch') {
  // Materialprobe: Kugel (Ellipsoid) + stehender Zylinder je Kanal, Farben wie an den Figuren
  const mats = createCharacterMaterials();
  const SW: [string, number, string, number][] = [
    ['Stoff', SURF.cloth, '#6a7a3a', G_MATTE],
    ['Haut', SURF.skin, '#e0a888', G_MATTE],
    ['Haar', SURF.hair, '#6a4428', G_MATTE],
    ['Leder', SURF.leather, '#6a4226', G_MATTE],
    ['Metall', SURF.metal, '#b8bcc4', G_METAL],
    ['Holz', SURF.wood, '#8a6238', G_MATTE],
    ['Auge', SURF.eye, '#f2efe8', G_MATTE],
    ['Lippe', SURF.lip, '#c87a70', G_MATTE],
    ['Horn', SURF.horn, '#d8c8a8', G_MATTE],
    ['Fell', SURF.fur, '#8a7458', G_MATTE],
    ['Schuppen', SURF.scales, '#3a7a4a', G_SCALES],
    ['Stein', SURF.stone, '#8a8680', G_MATTE],
    ['Knochen', SURF.bone, '#e2d8c0', G_MATTE],
  ];
  const sk = skin1(0);
  SW.forEach(([name, surf, hex, group], i) => {
    const mb = new MeshBuilder();
    mb.surface = surf;
    const row = Math.floor(i / 7);
    const x = ((i % 7) - 3 + row * 0.5) * 0.62, z = row * -1.1;
    // Kugel: Metall als Blech (ohne UV), Zylinder: Metall als Kettenhemd (UV wie am Körper)
    mb.ellipsoid(v3(x, 1.05, z), 0.2, 0.2, 0.2, 24, 32, { group, color: rgb(hex), skin: sk, uvTile: group === G_SCALES ? 0.035 : group === G_METAL ? 0 : 0.03 });
    mb.tube(
      [0, 0.25, 0.5, 0.75].map((y) => ({ c: v3(x, 0.1 + y, z), u: v3(1, 0, 0), v: v3(0, 0, 1), ru: 0.12, rv: 0.12 })),
      28,
      { group, color: rgb(hex), skin: sk, uvTile: group === G_SCALES ? 0.035 : group === G_METAL ? 0.012 : 0.03 },
    );
    const mesh = new THREE.Mesh(mb.build(), mats.list);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    const div = document.createElement('div');
    div.className = 'lbl';
    div.textContent = name;
    labelsDiv.appendChild(div);
    swatchLabels.push({ div, p: new THREE.Vector3(x, 1.32, z) });
  });
  camera.position.set(0.2, 2.5, 4.6);
  controls.target.set(0.2, 0.7, -0.5);
} else if (mode === 'studio') {
  const list = SETUPS.filter((s) => !only || s.race === only);
  const s = list[Number(params.get('i') ?? 0)] ?? list[0];
  studio = new CreatorStudio();
  // wie im Spiel: Kamera der Grafik (62°), keine Maussteuerung
  camera.fov = 62;
  camera.near = 0.08;
  camera.far = 1000;
  controls.enabled = false;
  const t0 = performance.now();
  studio.setCharacter(app(s.race, s.bt, s.over), s.eq);
  buildTimes.push({ label: 'studio', ms: performance.now() - t0, tris: studio.model?.triangles ?? 0 });
  if (params.get('face')) studio.focus('face');
  const anim = params.get('anim');
  if (anim === 'walk' || anim === 'run' || anim === 'talk') studio.setAnimation(anim);
  if (params.get('yaw')) studio.rotateBy(Number(params.get('yaw')));
} else if (mode === 'closeup') {
  let list = SETUPS.filter((s) => !only || s.race === only);
  if (params.get('variants')) list = VARIANTS;
  if (params.get('bodies')) list = BODIES;
  if (params.get('people')) list = NPCS.map((n) => ({ race: n.appearance.race, bt: n.appearance.bodyType, over: n.appearance, eq: n.equipment, act: 'idle' }));
  // Frisuren-/Bartschau: styles=short,long:f … (Stil[:m|f[:Volk[:Bart[:Gesicht]]]])
  const styles = params.get('styles');
  if (styles) {
    const COL = ['#5a3a22', '#c98a4a', '#2a1a12', '#8a3a1e', '#d9b56a', '#7a5a3a', '#b8b0a0'];
    list = styles.split(',').map((x, i) => {
      const [st, bt = 'm', race = 'human', beard = 'none', face] = x.split(':');
      const col = params.get('col') ? '#' + params.get('col') : COL[i % COL.length];
      return { race: race as RaceId, bt: bt as 'm' | 'f', over: { hairStyle: st, beardStyle: beard, hairColor: col, ...(face ? { facePreset: face } : {}) }, eq: { body: 'shirt_plain' }, act: 'idle' };
    });
  }
  // marks=1: alle Gesichtszeichnungen (Narben, Bemalung, Sommersprossen, Stirnzeichen)
  if (params.get('marks')) {
    const M: [RaceId, 'm' | 'f', Record<string, string | number>][] = [
      ['wood_elf', 'f', { facepaint: 'leaves' }], ['wood_elf', 'm', { facepaint: 'stripes' }], ['orc', 'm', { warpaint: 'jaw' }], ['orc', 'f', { warpaint: 'eyes' }],
      ['human', 'm', { scar: 'cheek' }], ['orc', 'm', { scar: 'brow' }], ['human', 'f', { freckles: 1 }], ['high_elf', 'f', { circlet: 'dot' }], ['high_elf', 'm', { circlet: 'line' }], ['wood_elf', 'm', { facepaint: 'leaves', paintColor: '#d8d0b0' }],
    ];
    list = M.map(([race, bt, raceOptions]) => ({ race, bt, over: { raceOptions, hairStyle: 'ponytail', beardStyle: 'none' } as Partial<Appearance>, eq: { body: 'shirt_plain' }, act: 'idle' }));
  }
  const pick = params.get('pick');
  if (pick) list = pick.split(',').map((q) => list[Number(q)]).filter(Boolean);
  // ?hair=bald&beard=none&bare=1 – nur die Kopfform zeigen
  const hairOv = params.get('hair'), beardOv = params.get('beard');
  if (hairOv || beardOv || params.get('bare')) {
    list = list.map((s) => ({ ...s, over: { ...s.over, ...(hairOv ? { hairStyle: hairOv } : {}), ...(beardOv ? { beardStyle: beardOv } : {}) } as Partial<Appearance>, eq: params.get('bare') ? { body: 'shirt_plain' } : s.eq }));
  }
  list.forEach((s, i) => {
    const race = RACES.find((r) => r.id === s.race)!;
    const e = add(app(s.race, s.bt, s.over), s.eq, (i % 10) * 3, Math.floor(i / 10) * 3, forceAct ?? (params.get('natural') ? s.act : 'idle'), `${race.name} (${s.bt})`);
    void e;
  });
} else {
  NPCS.forEach((n, i) => {
    const act = forceAct ?? n.schedule.find((e) => e.activity !== 'sleep')?.activity ?? 'idle';
    const row = Math.floor(i / 5);
    const x = ((i % 5) - 2) * 1.7 + (row % 2 ? 0.85 : 0);
    const z = 1.2 - row * 1.9;
    add(n.appearance, n.equipment, x, z, act, n.name.split(' ')[0], `${n.title} · ${act}`);
  });
  camera.position.set(0, 3.0, 11.5);
  controls.target.set(0, 0.8, -0.6);
}

const cam = params.get('cam');
if (cam) {
  const v = cam.split(',').map(Number);
  camera.position.set(v[0], v[1], v[2]);
  controls.target.set(v[3], v[4], v[5]);
}
if (!studio) controls.update();

// ───────────── Schleife ─────────────

let simTime = 0;
const tmp = new THREE.Vector3();
const lanternLight = new THREE.PointLight('#ffb050', 0, 4, 2);
scene.add(lanternLight);

const tierCount = [0, 0, 0];
/** Stufenwahl wie im Spiel (höchstens ein Fein-Aufbau je Bild) nach Abstand zur jeweiligen Kamera */
function chooseTiers(cam0: THREE.Camera, perEntry?: (e: Entry) => THREE.Vector3): void {
  const fineBudget = { left: 1 };
  tierCount[0] = tierCount[1] = tierCount[2] = 0;
  for (const e of entries) {
    if (autoTier) {
      const p = perEntry ? perEntry(e) : cam0.position;
      e.model.root.getWorldPosition(tmp);
      tmp.y += e.model.dims.height * 0.6;
      const want = characterDetailTier(p.distanceTo(tmp), e.model.detailTier, tierNear);
      e.model.setDetailTier(gateDetailTier(want, e.model.detailTier, e.model.tierReady(2), false, fineBudget));
    }
    tierCount[e.model.detailTier]++;
  }
}

function step(dt: number): void {
  simTime += dt;
  if (studio) {
    studio.update(dt, camera);
    return;
  }
  for (const e of entries) {
    if (e.move) {
      const r = 1.2;
      const a = simTime * (e.input.speed / r);
      e.model.root.position.set(e.baseX + Math.sin(a) * r, e.model.root.position.y, e.baseZ + Math.cos(a) * r);
      e.model.root.rotation.y = a + Math.PI / 2;
    }
    e.model.update(dt, e.input);
    if (e.model.getLanternWorldPos(tmp)) {
      lanternLight.position.copy(tmp);
      lanternLight.intensity = 1.5;
    }
  }
}

function updateLabels(cam0: THREE.Camera, w: number, h: number): void {
  for (const l of swatchLabels) {
    tmp.copy(l.p).project(cam0);
    l.div.style.left = `${((tmp.x + 1) / 2) * w}px`;
    l.div.style.top = `${((1 - tmp.y) / 2) * h}px`;
  }
  for (const e of entries as (Entry & { div: HTMLDivElement })[]) {
    if (mode === 'closeup') {
      e.div.style.display = 'none';
      continue;
    }
    tmp.copy(e.model.root.position);
    tmp.y += e.model.dims.height + 0.12;
    tmp.project(cam0);
    const tl = tierParam ? ` · ${TIER_NAMES[e.model.detailTier]} ${(e.model.triangles / 1000).toFixed(1)}k` : '';
    if (tl !== (e as Entry & { tl?: string }).tl) {
      (e as Entry & { tl?: string }).tl = tl;
      e.div.innerHTML = `${e.label}<br><small>${e.sub}${tl}</small>`;
    }
    e.div.style.left = `${((tmp.x + 1) / 2) * w}px`;
    e.div.style.top = `${((1 - tmp.y) / 2) * h}px`;
    e.div.style.display = tmp.z < 1 ? 'block' : 'none';
  }
}

const closeCam = new THREE.PerspectiveCamera(22, 1, 0.02, 50);
const closePos = new THREE.Vector3();
function render(): void {
  const w = window.innerWidth, h = window.innerHeight;
  if (studio) {
    renderer.setViewport(0, 0, w, h);
    renderer.render(studio.scene, camera);
    const m = studio.model;
    infoDiv.textContent = m ? `Charaktererstellung · ${TIER_NAMES[m.detailTier]} · ${m.triangles} Dreiecke · Drawcalls ${renderer.info.render.calls}` : '';
    return;
  }
  if (mode === 'closeup') {
    const angle0 = Number(params.get('angle') ?? 0.35);
    chooseTiers(closeCam, (e) => {
      const d = e.model.dims;
      const dist = params.get('full') ? d.height * 3.2 : 0.36 + d.height * 0.22;
      return closePos.set(e.model.root.position.x + Math.sin(angle0) * dist, e.model.root.position.y + d.eyeHeight, e.model.root.position.z + Math.cos(angle0) * dist);
    });
  } else chooseTiers(camera);
  if (mode === 'closeup') {
    const cols = Number(params.get('cols') ?? 5);
    const rows = Math.ceil(entries.length / cols);
    const cw = w / cols, ch = h / rows;
    const angle = Number(params.get('angle') ?? 0.35);
    const full = params.get('full');
    renderer.setScissorTest(true);
    entries.forEach((e, i) => {
      const cx = (i % cols) * cw;
      const cy = h - (Math.floor(i / cols) + 1) * ch;
      renderer.setViewport(cx, cy, cw, ch);
      renderer.setScissor(cx, cy, cw, ch);
      closeCam.aspect = cw / ch;
      const d = e.model.dims;
      const tgt = new THREE.Vector3(e.model.root.position.x, e.model.root.position.y + (full ? d.height * 0.5 : d.eyeHeight - 0.02 * d.height), e.model.root.position.z);
      const dist = full ? d.height * 3.2 : 0.36 + d.height * 0.22;
      closeCam.fov = 22 / Number(params.get('zoom') ?? 1);
      tgt.y += Number(params.get('ty') ?? 0);
      closeCam.position.set(tgt.x + Math.sin(angle) * dist, tgt.y + dist * 0.08, tgt.z + Math.cos(angle) * dist);
      closeCam.lookAt(tgt);
      closeCam.updateProjectionMatrix();
      renderer.render(scene, closeCam);
    });
    renderer.setScissorTest(false);
  } else {
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, camera);
    updateLabels(camera, w, h);
  }
  const triNow = entries.reduce((a, e) => a + e.model.triangles, 0);
  const maxNow = Math.max(0, ...entries.map((e) => e.model.triangles));
  infoDiv.textContent = `t=${simTime.toFixed(2)}s · Figuren: ${entries.length} · Ø Aufbau ${(buildTimes.reduce((a, b) => a + b.ms, 0) / Math.max(1, buildTimes.length)).toFixed(1)} ms · Stufen F/M/Fe ${tierCount.join('/')} · Dreiecke ${(triNow / 1000).toFixed(1)}k (max ${maxNow}) · Drawcalls ${renderer.info.render.calls}`;
}

const fixedT = params.get('t');
let paused = !!fixedT || !!params.get('pause');
if (fixedT) {
  const T = Number(fixedT);
  const dt = 1 / 30;
  for (let q = 0; q < Math.round(T / dt); q++) step(dt);
}

let lastT = performance.now();
function loop(): void {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (!paused) step(dt);
  if (!studio) controls.update();
  render();
}
loop();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});
camera.aspect = window.innerWidth / window.innerHeight;
camera.updateProjectionMatrix();

// Steuerung für automatisierte Tests
(window as unknown as Record<string, unknown>).__harness = {
  advance(sec: number, dt = 1 / 30) {
    for (let q = 0; q < Math.round(sec / dt); q++) step(dt);
    render();
    return simTime;
  },
  pause(p: boolean) {
    paused = p;
  },
  setAct(act: string, speed = 0, running = false) {
    for (const e of entries) {
      e.input.activity = (act as AnimActivity) ?? 'idle';
      e.input.speed = speed;
      e.input.running = running;
    }
  },
  lookAt(x: number, y: number, z: number) {
    for (const e of entries) e.input.lookAt = new THREE.Vector3(x, y, z);
  },
  highlight(i: number, on: boolean) {
    entries[i]?.model.setHighlight(on);
  },
  rebuild() {
    const t0 = performance.now();
    for (const e of entries) e.model.setEquipment({});
    return performance.now() - t0;
  },
  stats() {
    return { buildTimes, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  },
  /** Kennzahlen je Figur und Stufe (baut fehlende Stufen; für Messungen) */
  tiers() {
    return entries.map((e) => ({
      label: e.label,
      tier: e.model.detailTier,
      stats: ([0, 1, 2] as const).map((t) => e.model.tierStats(t, true)),
    }));
  },
  /** Reichweite der Oberflächen-Feinstruktur (0 = aus) – für Messungen */
  surfaceDetail(k: number) {
    setCharacterSurfaceDetail(k);
  },
  camPos() {
    return { pos: camera.position.toArray(), fov: camera.fov, studio: !!studio };
  },
  setTier(t: CharacterDetailTier) {
    for (const e of entries) e.model.setDetailTier(t);
    render();
  },
  camera(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    camera.position.set(x, y, z);
    controls.target.set(tx, ty, tz);
    controls.update();
    render();
  },
};
