import * as THREE from 'three';
import { CharacterModel, type Expression } from '../src/engine/character';
import { computeBody, type BodySpec } from '../src/engine/character/proportions';
import { resolveOutfit, type Outfit } from '../src/engine/character/outfit';
import { MeshBuilder, rgb, skin1, v3 } from '../src/engine/character/meshBuilder';
import { buildHead } from '../src/engine/character/head';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildHands, buildLegs, buildNeck, buildSkirt, buildTail, buildTorso,
  makeCtx, tailPath,
} from '../src/engine/character/body';
import { buildMainItem, buildOffItem } from '../src/engine/character/props';
import { B } from '../src/engine/character/rig';
import type { GestureKind } from '../src/engine/character/gestures';
import { defaultAppearance, RACES } from '../src/data/races';
import { NPCS } from '../src/data/npcs';
import type { Appearance, EquipmentMap, RaceId } from '../src/data/types';
import type { AnimActivity, AnimInput } from '../src/engine/types';

/**
 * Prüfbühne für Körper, Hände, Kleidung und gehaltene Gegenstände je Detailstufe (Rolle F2b).
 *  /dev/look_body.html?detail=2              – Fein (0 Fern, 1 Mittel, 2 Fein)
 *  ?set=races|outfits|weapons|npc|hands|feet  – Auswahl
 *  ?view=full|upper|hands|feet|legs           – Bildausschnitt je Figur
 *  ?tiers=1                                   – jede Figur dreifach (Fern | Mittel | Fein) nebeneinander
 *  ?act=idle|walk|sit|guard|…  ?combat=1  ?gest=point  ?expr=happy  ?t=1.5  ?angle=0.4  ?cols=5  ?only=dwarf  ?hand=L
 *  ?set=one&n=4&angles=0,1.6,…&race=dwarf&body=…&legs=…&feet=…&cloak=…&head=…&main=…&off=…  – eine Figur aus mehreren Winkeln
 * Die Figuren werden als CharacterModel gebaut (Skelett, Animator); das Netz wird danach mit der gewünschten
 * Detailstufe neu erzeugt (alle Stufen teilen ein Skelett). Bietet CharacterModel `setDetailTier`, wird das genutzt.
 */

const params = new URLSearchParams(location.search);
const detail = Number(params.get('detail') ?? 2) as 0 | 1 | 2;
const view = params.get('view') ?? 'full';
const tiersMode = !!params.get('tiers');
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !params.get('noshadow');
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb4c6');
scene.add(new THREE.HemisphereLight('#dfe8f0', '#5a5040', 1.25));
const sun = new THREE.DirectionalLight('#fff2dc', 2.4);
sun.position.set(6, 12, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -20;
sun.shadow.camera.right = 40;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -10;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight('#c8d8ff', 0.5);
fill.position.set(-8, 5, 6);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#6f7a52', roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

interface Entry {
  model: CharacterModel;
  label: string;
  input: AnimInput;
  d: 0 | 1 | 2;
  /** Dreiecke Körper inkl. Kopf (ohne Gegenstände) je Stufe, Gegenstände je Stufe */
  tris: [number, number, number];
  items: [number, number, number];
  ms: [number, number, number];
}
const entries: Entry[] = [];

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

/** Wie CharacterModel.build: Körper (inkl. Kopf) und Gegenstände in Stufe d in mb */
function buildAll(mb: MeshBuilder, bs: BodySpec, outfit: Outfit, d: 0 | 1 | 2): { body: number; items: number } {
  mb.detail = d;
  const ctx = makeCtx(bs, outfit);
  const tp = tailPath(bs);
  if (tp) {
    const n = tp.length - 1;
    bs.bones[B.TAIL1].copy(tp[Math.round(n * 0.12)]);
    bs.bones[B.TAIL2].copy(tp[Math.round(n * 0.42)]);
    bs.bones[B.TAIL3].copy(tp[Math.round(n * 0.75)]);
  }
  const hw = outfit.head ? { kind: outfit.head.kind, c1: outfit.head.c1, c2: outfit.head.c2, c3: outfit.head.c3 } : null;
  buildHead(mb, bs, hw);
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
  buildTail(mb, ctx, tp);
  const body = mb.triangleCount();
  if (outfit.main) {
    const info = buildMainItem(mb, outfit.main, bs, bs.bones[B.PROP_R].clone(), skin1(B.PROP_R));
    if (info.rodTip) {
      bs.bones[B.LINE].copy(bs.bones[B.PROP_R]).add(info.rodTip);
      const lp = bs.bones[B.LINE];
      const sk = skin1(B.LINE);
      mb.sweep([lp.clone(), lp.clone().add(v3(0, -1.4, 0))], [[0.0016, 0.0016]], 3, { color: outfit.main.c2, skin: sk });
      mb.ellipsoid(lp.clone().add(v3(0, -0.9, 0)), 0.016, 0.022, 0.016, 4, 6, { color: rgb('#c83a2a'), skin: sk });
    }
  }
  if (outfit.off) buildOffItem(mb, outfit.off, bs, bs.bones[B.PROP_L].clone(), skin1(B.PROP_L), skin1(B.LANTERN));
  return { body, items: mb.triangleCount() - body };
}

function stats(a: Appearance, eq: EquipmentMap): { tris: [number, number, number]; items: [number, number, number]; ms: [number, number, number] } {
  const tris: number[] = [], items: number[] = [], ms: number[] = [];
  for (const d of [0, 1, 2] as const) {
    const t0 = performance.now();
    const r = buildAll(new MeshBuilder(), computeBody(a), resolveOutfit(eq), d);
    ms.push(performance.now() - t0);
    tris.push(r.body);
    items.push(r.items);
  }
  return { tris: tris as [number, number, number], items: items as [number, number, number], ms: ms as [number, number, number] };
}

/** Netz der Figur mit Detailstufe d neu aufbauen */
function rebuild(model: CharacterModel, a: Appearance, eq: EquipmentMap, d: 0 | 1 | 2): void {
  const m = model as unknown as { setDetailTier?: (t: 0 | 1 | 2) => void };
  if (typeof m.setDetailTier === 'function') {
    m.setDetailTier(d);
    return;
  }
  const mesh = model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh | undefined;
  if (!mesh) return;
  const mb = new MeshBuilder();
  buildAll(mb, computeBody(a), resolveOutfit(eq), d);
  const geo = mb.build();
  geo.boundingSphere = mesh.geometry.boundingSphere?.clone() ?? null;
  geo.boundingBox = mesh.geometry.boundingBox?.clone() ?? null;
  mesh.geometry.dispose();
  mesh.geometry = geo;
}

let slot = 0;
function add(a: Appearance, eq: EquipmentMap, act: string, label: string): void {
  const st = stats(a, eq);
  const tiers: (0 | 1 | 2)[] = tiersMode ? [0, 1, 2] : [detail];
  for (const d of tiers) {
    const model = new CharacterModel(a, eq, { castShadow: true });
    rebuild(model, a, eq, d);
    const input: AnimInput = { speed: 0, running: false, airborne: false, activity: 'idle' };
    if (act === 'walk') input.speed = 1.4;
    else if (act === 'run') {
      input.speed = 5.2;
      input.running = true;
    } else input.activity = act as AnimActivity;
    const i = slot++;
    model.root.position.set((i % 10) * 4, 0, Math.floor(i / 10) * 4);
    if (act === 'sit' || act === 'drink' || (act === 'read' && !params.get('standread'))) {
      const h = 0.45;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, h, 0.45), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 }));
      seat.position.set(model.root.position.x, h / 2, model.root.position.z - 0.05);
      seat.castShadow = seat.receiveShadow = true;
      scene.add(seat);
      model.root.position.y = h;
      model.seatHeight = h;
    }
    const expr = params.get('expr');
    if (expr) model.setExpression(expr as Expression, 1);
    if (params.get('combat')) model.setCombatStance(true);
    if (params.get('conv')) model.setConversation(true);
    scene.add(model.root);
    entries.push({ model, label: tiersMode ? `${label} · ${['Fern', 'Mittel', 'Fein'][d]}` : label, input, d, ...st });
  }
}

type Setup = { race: RaceId; bt: 'm' | 'f'; over?: Partial<Appearance>; eq: EquipmentMap; act?: string; label?: string };
const S = (race: RaceId, bt: 'm' | 'f', over: Partial<Appearance>, eq: EquipmentMap, act?: string, label?: string): Setup => ({ race, bt, over, eq, act, label });
const RACESET: Setup[] = [
  S('human', 'm', { beardStyle: 'short', hairStyle: 'short' }, { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', cloak: 'cloak_travel', mainHand: 'staff_oak' }),
  S('human', 'f', { hairStyle: 'ponytail', hairColor: '#9a3a1e' }, { body: 'tunic_peasant', legs: 'trousers_linen', feet: 'shoes_simple', head: 'kerchief', mainHand: 'sickle' }),
  S('high_elf', 'm', { hairStyle: 'long', hairColor: '#e8d29a' }, { body: 'robe_scholar', legs: 'trousers_dark', feet: 'shoes_simple', offHand: 'lantern' }),
  S('high_elf', 'f', { hairStyle: 'braid', hairColor: '#d9d9e0' }, { body: 'vestment_temple', head: 'circlet_silver', amulet: 'amulet_star_bound' }),
  S('wood_elf', 'm', { hairStyle: 'wild', hairColor: '#4a6a2a' }, { body: 'jerkin_ranger', legs: 'trousers_leather', feet: 'boots_leather', head: 'hood_green', mainHand: 'dagger' }),
  S('wood_elf', 'f', { hairStyle: 'long', hairColor: '#c25a2a' }, { body: 'dress_green', feet: 'shoes_simple', mainHand: 'ladle', cloak: 'cloak_elven' }),
  S('dwarf', 'm', { beardStyle: 'braided', hairStyle: 'bald', hairColor: '#c25a2a' }, { body: 'tunic_artisan', legs: 'trousers_leather', feet: 'boots_iron', mainHand: 'hammer_smith' }),
  S('dwarf', 'f', { hairStyle: 'braid', hairColor: '#7a3a1e' }, { body: 'chainmail', legs: 'trousers_wool', feet: 'boots_leather', mainHand: 'axe_hand', offHand: 'shield_round' }),
  S('halfling', 'm', { hairStyle: 'curly', hairColor: '#5a3a22' }, { body: 'tunic_peasant', legs: 'trousers_wool' }),
  S('halfling', 'f', { hairStyle: 'bun', hairColor: '#b07a43' }, { body: 'dress_blue', head: 'kerchief' }),
  S('gnome', 'm', { hairStyle: 'wild', hairColor: '#e6e6e0', beardStyle: 'mustache' }, { body: 'doublet_fine', legs: 'trousers_dark', feet: 'shoes_simple', offHand: 'book_prayer' }),
  S('gnome', 'f', { hairStyle: 'mohawk', hairColor: '#e86a9a' }, { body: 'gambeson', legs: 'trousers_linen', feet: 'boots_riding', mainHand: 'sword_short' }),
  S('half_elf', 'm', { hairStyle: 'long', hairColor: '#8c8c8c', beardStyle: 'goatee' }, { body: 'jerkin_ranger', legs: 'trousers_linen', feet: 'boots_leather', head: 'hat_feather', mainHand: 'fishing_rod' }),
  S('half_elf', 'f', { hairStyle: 'braid', hairColor: '#d6b06a' }, { body: 'dress_green', feet: 'boots_leather', head: 'kerchief', mainHand: 'hoe' }),
  S('orc', 'm', { hairStyle: 'mohawk', beardStyle: 'stubble' }, { body: 'leather_armor', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'sword_long', cloak: 'cloak_red' }),
  S('orc', 'f', { hairStyle: 'topknot' }, { body: 'tunic_artisan', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'hammer_smith' }),
  S('tiefling', 'm', { hairStyle: 'short', hairColor: '#1c1410', beardStyle: 'goatee', raceOptions: { hornStyle: 'ram' } }, { body: 'robe_elder', feet: 'boots_riding', amulet: 'pendant_oak' }),
  S('tiefling', 'f', { hairStyle: 'long', hairColor: '#2a1a3a', skin: '#5a3a7a', raceOptions: { hornStyle: 'swept' } }, { body: 'robe_scholar', legs: 'trousers_dark', feet: 'boots_riding', offHand: 'book_prayer', cloak: 'cloak_red' }),
  S('dragonborn', 'm', { skin: '#a83a2a', raceOptions: { crest: 'spikes' } }, { body: 'chainmail', legs: 'trousers_leather', feet: 'boots_iron', head: 'helm_iron', mainHand: 'sword_long', offHand: 'shield_heater', cloak: 'cloak_travel' }),
  S('dragonborn', 'f', { skin: '#2a5aa8', raceOptions: { crest: 'frill' } }, { body: 'gambeson', legs: 'trousers_wool', feet: 'boots_leather', amulet: 'amulet_bone' }),
];
const H = (body: string, extra: EquipmentMap = {}, bt: 'm' | 'f' = 'm', race: RaceId = 'human'): Setup =>
  S(race, bt, { hairStyle: bt === 'm' ? 'short' : 'bun' }, { body, legs: 'trousers_wool', feet: 'boots_leather', ...extra }, undefined, body);
const OUTFITSET: Setup[] = [
  S('human', 'm', { hairStyle: 'short' }, {}, undefined, '(nackt)'),
  H('shirt_plain', { feet: 'shoes_simple', legs: 'trousers_linen' }),
  H('tunic_peasant', { feet: 'shoes_simple' }, 'f'),
  H('tunic_traveler', { cloak: 'cloak_travel' }),
  H('tunic_artisan', { feet: 'boots_iron', legs: 'trousers_leather' }),
  H('robe_scholar', { feet: 'shoes_simple', legs: 'trousers_dark' }),
  H('robe_elder', { feet: 'boots_riding' }),
  H('vestment_temple', { feet: 'boots_elven' }, 'f'),
  H('dress_blue', { feet: 'shoes_simple' }, 'f'),
  H('dress_green', { cloak: 'cloak_elven' }, 'f'),
  H('jerkin_ranger', { legs: 'trousers_leather', head: 'hood_green' }),
  H('doublet_fine', { legs: 'trousers_dark', feet: 'boots_riding' }),
  H('gambeson', { legs: 'trousers_leather' }, 'f'),
  H('leather_armor', { legs: 'trousers_leather', cloak: 'cloak_red' }),
  H('leather_studded', { legs: 'trousers_leather' }, 'f'),
  H('chainmail', { feet: 'boots_iron' }),
  H('chain_mail_heavy', { feet: 'boots_iron', head: 'helm_iron' }),
  H('scale_mail', { feet: 'boots_iron' }, 'f'),
  H('tunic_traveler', { legs: 'trousers_dark', feet: 'boots_elven' }, 'f', 'high_elf'),
  H('leather_armor', { feet: 'boots_iron' }, 'm', 'dwarf'),
];
const W = (main: string, off?: string, race: RaceId = 'human'): Setup =>
  S(race, 'm', { hairStyle: 'short' }, { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', mainHand: main, ...(off ? { offHand: off } : {}) }, undefined, main + (off ? ' + ' + off : ''));
const WEAPONSET: Setup[] = [
  W('sword_short', 'shield_round'), W('sword_long', 'shield_heater'), W('sword_moonsilver', 'torch'), W('rapier', 'lantern'), W('scimitar', 'book_prayer'),
  W('dagger', 'spellbook'), W('axe_hand', 'lute'), W('battleaxe'), W('mace'), W('warhammer'),
  W('greatsword'), W('spear'), W('staff_oak'), W('bow_short'), W('bow_long'),
  W('crossbow_light'), W('hammer_smith'), W('hoe'), W('sickle'), W('ladle'),
];
const HANDSET: Setup[] = [
  S('human', 'm', {}, { body: 'tunic_traveler' }, 'idle', 'entspannt'),
  S('human', 'm', {}, { body: 'tunic_traveler', mainHand: 'sword_long' }, 'guard', 'Schwert'),
  S('human', 'f', {}, { body: 'tunic_peasant' }, 'drink', 'Krug'),
  S('human', 'm', {}, { body: 'tunic_traveler', mainHand: 'staff_oak' }, 'idle', 'Stab'),
  S('dwarf', 'm', {}, { body: 'tunic_artisan' }, 'work_hammer', 'Hammer'),
  S('human', 'f', {}, { body: 'dress_blue' }, 'work_stir', 'Kelle'),
  S('human', 'm', {}, { body: 'tunic_traveler' }, 'sweep', 'Besen'),
  S('orc', 'm', {}, { body: 'leather_armor' }, 'idle', 'Ork'),
  S('dragonborn', 'm', {}, { body: 'chainmail' }, 'idle', 'Drache'),
  S('halfling', 'f', {}, { body: 'dress_green' }, 'read', 'Buch'),
];

const set = params.get('set') ?? 'races';
const only = params.get('only');
const actP = params.get('act');
// Einzelfigur mehrfach (für Ansichten aus mehreren Winkeln: ?set=one&n=4&angles=…&act=…)
if (set === 'one') {
  const n = Number(params.get('n') ?? 4);
  const race = (params.get('race') ?? 'human') as RaceId;
  const eq: EquipmentMap = params.get('main') ? { body: 'tunic_traveler', mainHand: params.get('main')! } : { body: params.get('body') ?? 'tunic_traveler' };
  if (params.get('off')) eq.offHand = params.get('off')!;
  for (const k of ['legs', 'feet', 'cloak', 'head', 'amulet'] as const) if (params.get(k)) eq[k] = params.get(k)!;
  for (let i = 0; i < n; i++) add(app(race, (params.get('bt') ?? 'm') as 'm' | 'f'), eq, actP ?? 'idle', `${race} ${i}`);
}
if (set === 'one') {
  // siehe oben
} else if (set === 'npc') {
  NPCS.filter((n) => !only || n.appearance.race === only).forEach((n) => {
    const act = actP ?? n.schedule.find((e) => e.activity !== 'sleep')?.activity ?? 'idle';
    add(n.appearance, n.equipment, act, n.name.split(' ')[0]);
  });
} else {
  const list = (set === 'outfits' ? OUTFITSET : set === 'weapons' ? WEAPONSET : set === 'hands' ? HANDSET : RACESET).filter((s) => !only || s.race === only);
  list.forEach((s) => {
    const race = RACES.find((r) => r.id === s.race)!;
    add(app(s.race, s.bt, s.over), s.eq, actP ?? s.act ?? 'idle', s.label ?? `${race.name} (${s.bt})`);
  });
}
const gest = params.get('gest');
if (gest) for (const e of entries) e.model.gesture(gest as GestureKind);

// ───────────── Schleife ─────────────

let simTime = 0;
function step(dt: number): void {
  simTime += dt;
  for (const e of entries) e.model.update(dt, e.input);
}

const labels = document.getElementById('labels')!;
const info = document.getElementById('info')!;
const cam = new THREE.PerspectiveCamera(22, 1, 0.02, 80);
const tmp = new THREE.Vector3();
function frame(e: Entry): { tgt: THREE.Vector3; dist: number } {
  const d = e.model.dims;
  const p = e.model.root.position;
  const mesh = e.model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh | undefined;
  const boneW = (b: number) => {
    const bone = mesh?.skeleton.bones[b];
    if (!bone) return tmp.set(p.x, p.y + d.height * 0.5, p.z);
    bone.updateWorldMatrix(true, false);
    return tmp.setFromMatrixPosition(bone.matrixWorld);
  };
  const k = Number(params.get('dist') ?? 1);
  switch (view) {
    case 'upper':
      return { tgt: new THREE.Vector3(p.x, p.y + d.shoulderHeight - 0.05 * d.height, p.z), dist: d.height * 1.25 * k };
    case 'hands': {
      const hb = params.get('hand') === 'L' ? B.PROP_L : B.PROP_R;
      return { tgt: boneW(hb).clone(), dist: 0.42 * Math.pow(d.height / 1.78, 0.7) * k };
    }
    case 'feet':
      return { tgt: new THREE.Vector3(p.x, p.y + 0.12 * d.height, p.z + 0.05), dist: d.height * 0.7 * k };
    case 'legs':
      return { tgt: new THREE.Vector3(p.x, p.y + d.hipHeight * 0.6, p.z), dist: d.height * 1.5 * k };
    default:
      return { tgt: new THREE.Vector3(p.x, p.y + d.height * 0.52, p.z), dist: d.height * 2.75 * k };
  }
}
function render(): void {
  const w = window.innerWidth, h = window.innerHeight;
  const cols = Number(params.get('cols') ?? (tiersMode ? 6 : 5));
  const rows = Math.ceil(entries.length / cols);
  const cw = w / cols, ch = h / rows;
  const angle = Number(params.get('angle') ?? 0.35);
  const angles = params.get('angles')?.split(',').map(Number);
  const pitch = Number(params.get('pitch') ?? 0.12);
  renderer.setScissorTest(true);
  let html = '';
  entries.forEach((e, i) => {
    const cx = (i % cols) * cw;
    const cy = h - (Math.floor(i / cols) + 1) * ch;
    renderer.setViewport(cx, cy, cw, ch);
    renderer.setScissor(cx, cy, cw, ch);
    cam.aspect = cw / ch;
    const f = frame(e);
    const a = (angles ? angles[i % angles.length] : angle) + e.model.root.rotation.y;
    cam.position.set(f.tgt.x + Math.sin(a) * f.dist, f.tgt.y + f.dist * pitch, f.tgt.z + Math.cos(a) * f.dist);
    cam.lookAt(f.tgt);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    html += `<div class="lbl" style="left:${cx + 4}px;top:${h - cy - ch + 3}px">${e.label} · ${e.tris.join(' / ')} (+${e.items[e.d]})</div>`;
  });
  renderer.setScissorTest(false);
  labels.innerHTML = html;
  const mx = [0, 1, 2].map((q) => Math.max(...entries.map((e) => e.tris[q])));
  info.textContent = `Detail ${tiersMode ? '0/1/2' : detail} · t=${simTime.toFixed(2)}s · Figur-Dreiecke (ohne Gegenstände) max fern/mittel/fein ${mx.join(' / ')} · Drawcalls ${renderer.info.render.calls}`;
}

const fixedT = Number(params.get('t') ?? 1.5);
const dt = 1 / 30;
for (let q = 0; q < Math.round(fixedT / dt); q++) step(dt);
render();
(window as unknown as Record<string, unknown>).__stats = entries.map((e) => ({ label: e.label, tris: e.tris, items: e.items, ms: e.ms }));
(window as unknown as Record<string, unknown>).__harness = {
  advance(sec: number) {
    for (let q = 0; q < Math.round(sec / dt); q++) step(dt);
    render();
    return simTime;
  },
};
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  render();
});
