import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CharacterModel, type AnimStatus, type CharacterAction } from '../src/engine/character';
import { createCreatureModel, cachedGeometryCount, type CreatureAction, type CreatureModel, type CreatureStats, type CreatureStatus, type CreatureUpdateInput } from '../src/engine/monsters';
import { creatureDetailTier, type DetailTier } from '../src/engine/monsters/detail';
import { qualityProfile } from '../src/engine/quality';
import { CombatFx, type ImpactKind, type ProjectileKind } from '../src/engine/fx';
import { defaultAppearance } from '../src/data/races';
import { ITEM_MAP } from '../src/data/items';
import type { Appearance, EquipmentMap, ItemDef, MonsterModelKind, RaceId } from '../src/data/types';
import type { AnimInput } from '../src/engine/types';

/**
 * Testbühne für Kreaturen, Kampfanimationen, neue Waffen/Rüstungen und Kampfeffekte (docs/SPEC_DND.md §12).
 *  /dev/monsters.html                 – alle 12 Kreaturen + Spielfiguren mit neuen Waffen (Bedienfeld rechts)
 *  ?view=creatures&kinds=wolf,rat     – nur Kreaturen (n=3 Exemplare je Art)
 *  ?view=heroes&only=0,3              – nur Spielfiguren (Index der Aufstellung)
 *  ?view=fx                           – Effektbühne
 *  ?act=attack                        – Aktion in Schleife (Kreaturen bzw. Figuren)
 *  ?combat=1  ?t=1.2  ?pause=1  ?cam=x,y,z,tx,ty,tz  ?panel=0  ?labels=0
 *  ?tier=0|1|2                        – Detailstufe der Kreaturen (Fern/Mittel/Fein; Standard Mittel)
 *  ?autotier=high|medium|low          – Detailstufe nach Kameraabstand wie im Spiel (creatureDetailTier)
 */

const params = new URLSearchParams(location.search);

// ───────────── Gegenstände der Erweiterung (nur falls die Daten sie noch nicht enthalten) ─────────────
function devItem(id: string, name: string, slot: ItemDef['slot'], visual: NonNullable<ItemDef['visual']>): void {
  if (ITEM_MAP[id]) return;
  ITEM_MAP[id] = { id, name, description: '', category: 'equipment', value: 1, stackable: false, slot, icon: { shape: 'sword', color: visual.color }, visual };
}
devItem('mace', 'Streitkolben', 'mainHand', { kind: 'mace', color: '#a8acb4', color2: '#5a3a22', color3: '#8a7a5a' });
devItem('rapier', 'Rapier', 'mainHand', { kind: 'rapier', color: '#d8dce4', color2: '#3a2414', color3: '#c8a040' });
devItem('scimitar', 'Krummsäbel', 'mainHand', { kind: 'scimitar', color: '#c8ccd4', color2: '#4a2a1a', color3: '#b08a3a' });
devItem('spear', 'Speer', 'mainHand', { kind: 'spear', color: '#b8bcc4', color2: '#8a6a42', color3: '#6a4a2a' });
devItem('warhammer', 'Kriegshammer', 'mainHand', { kind: 'warhammer', color: '#9aa0a8', color2: '#5a3a22', color3: '#808080' });
devItem('battleaxe', 'Streitaxt', 'mainHand', { kind: 'battleaxe', color: '#b0b4bc', color2: '#6a4a2a', color3: '#808080' });
devItem('greatsword', 'Zweihänder', 'mainHand', { kind: 'greatsword', color: '#d8dce4', color2: '#3a2414', color3: '#8a8e94' });
devItem('bow_short', 'Kurzbogen', 'mainHand', { kind: 'bow_short', color: '#7a5230', color2: '#3a2414', color3: '#e0d8c0' });
devItem('bow_long', 'Langbogen', 'mainHand', { kind: 'bow_long', color: '#8a6238', color2: '#4a2a14', color3: '#e0d8c0' });
devItem('crossbow_light', 'Leichte Armbrust', 'mainHand', { kind: 'crossbow', color: '#6a4628', color2: '#5a5a60', color3: '#8a8e94' });
devItem('leather_studded', 'Beschlagenes Leder', 'body', { kind: 'studded_leather', color: '#5a3a22', color2: '#3a2414', color3: '#b8b8b8' });
devItem('scale_mail', 'Schuppenpanzer', 'body', { kind: 'scale_mail', color: '#9aa0a8', color2: '#6a4a2a', color3: '#4a3020' });
devItem('chain_mail_heavy', 'Kettenpanzer', 'body', { kind: 'chain_mail_heavy', color: '#8a9098', color2: '#5a3a2a', color3: '#4a3020' });
devItem('spellbook', 'Zauberbuch', 'offHand', { kind: 'book', color: '#3a2a5a', color2: '#c8a040' });
devItem('lute', 'Laute', 'offHand', { kind: 'lute', color: '#a8743a', color2: '#5a3a1e', color3: '#4a3020' });
devItem('holy_symbol', 'Heiliges Symbol', 'amulet', { kind: 'amulet', color: '#e0b84a', color2: '#6a4a2a' });

// ───────────── Szene ─────────────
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
const night = params.get('night') === '1';
scene.background = new THREE.Color(night ? '#1a2230' : '#9fb4c6');
scene.fog = new THREE.Fog(scene.background.getHex(), 30, 80);
scene.add(new THREE.HemisphereLight(night ? '#5a6a8a' : '#dfe8f0', '#3a3428', night ? 0.6 : 1.25));
const sun = new THREE.DirectionalLight(night ? '#9ab0d8' : '#fff2dc', night ? 0.7 : 2.4);
sun.position.set(6, 12, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -16;
sun.shadow.camera.right = 16;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -10;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 42;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight('#c8d8ff', 0.5);
fill.position.set(-8, 5, 6);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: night ? '#3a4232' : '#6f7a52', roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

const labelsDiv = document.getElementById('labels')!;
const infoDiv = document.getElementById('info')!;
const panel = document.getElementById('panel')!;
if (params.get('panel') === '0') panel.classList.add('hidden');
const showLabels = params.get('labels') !== '0';

const fx = new CombatFx(scene, { groundAt: () => 0 });
fx.setViewport(window.innerHeight, camera.fov);

// ───────────── Kreaturen ─────────────
interface Beast {
  model: CreatureModel;
  kind: MonsterModelKind;
  label: string;
  input: CreatureUpdateInput;
  div: HTMLDivElement;
  loopAct: CreatureAction | null;
  timer: number;
  buildMs: number;
}
const beasts: Beast[] = [];
const KINDS: MonsterModelKind[] = ['goblin', 'goblin_archer', 'goblin_boss', 'skeleton', 'skeleton_archer', 'skeleton_captain', 'wolf', 'dire_wolf', 'worg', 'rat', 'spider_small', 'spider'];
const KIND_NAMES: Record<MonsterModelKind, string> = {
  goblin: 'Goblin', goblin_archer: 'Goblin-Schütze', goblin_boss: 'Goblinboss', skeleton: 'Skelett', skeleton_archer: 'Skelettschütze', skeleton_captain: 'Knochenhauptmann',
  wolf: 'Wolf', dire_wolf: 'Schreckenswolf', worg: 'Worg', rat: 'Riesenratte', spider_small: 'Wolfsspinne', spider: 'Riesenspinne',
};

const tierParam = params.get('tier');
const autoTier = params.get('autotier') as 'high' | 'medium' | 'low' | null;
const autoNear = autoTier ? qualityProfile(autoTier).characterDetailDistance : 0;

function beastLabel(b: { model: CreatureModel; kind: MonsterModelKind; buildMs: number; div: HTMLDivElement }): void {
  const st = (b.model as unknown as { stats?: CreatureStats }).stats;
  const tier = b.model.detailTier ?? 1;
  b.div.innerHTML = `${KIND_NAMES[b.kind]}<br><small>${['Fern', 'Mittel', 'Fein'][tier]} · ${st ? st.triangles + ' Dr. · ' + st.groups + ' Gr. · ' : ''}${b.buildMs.toFixed(1)} ms</small>`;
}

function addBeast(kind: MonsterModelKind, x: number, z: number, seed: number): Beast {
  const t0 = performance.now();
  const model = createCreatureModel(kind, { seed });
  if (tierParam) model.setDetailTier?.(Number(tierParam) as DetailTier, true);
  const ms = performance.now() - t0;
  model.root.position.set(x, 0, z);
  scene.add(model.root);
  const div = document.createElement('div');
  div.className = 'lbl';
  labelsDiv.appendChild(div);
  const b: Beast = { model, kind, label: KIND_NAMES[kind], input: { speed: 0, running: false, combat: params.get('combat') === '1' }, div, loopAct: null, timer: 0, buildMs: ms };
  beastLabel(b);
  beasts.push(b);
  return b;
}

// ───────────── Spielfiguren ─────────────
interface Hero {
  model: CharacterModel;
  label: string;
  input: AnimInput;
  div: HTMLDivElement;
  loopAct: CharacterAction | null;
  timer: number;
}
const heroes: Hero[] = [];

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

function addHero(a: Appearance, eq: EquipmentMap, x: number, z: number, label: string): Hero {
  const model = new CharacterModel(a, eq, { castShadow: true });
  model.root.position.set(x, 0, z);
  scene.add(model.root);
  const div = document.createElement('div');
  div.className = 'lbl';
  div.innerHTML = `${label}<br><small>${model.triangles} Dr. · ${model.lastBuildMs.toFixed(1)} ms</small>`;
  labelsDiv.appendChild(div);
  const h: Hero = { model, label, input: { speed: 0, running: false, airborne: false, activity: 'idle' }, div, loopAct: null, timer: 0 };
  heroes.push(h);
  return h;
}

const HERO_SETUPS: { race: RaceId; bt: 'm' | 'f'; over?: Partial<Appearance>; eq: EquipmentMap; label: string }[] = [
  { race: 'human', bt: 'm', eq: { body: 'chain_mail_heavy', legs: 'trousers_wool', feet: 'boots_iron', mainHand: 'sword_long', offHand: 'shield_round' }, label: 'Kämpfer · Langschwert' },
  { race: 'half_elf', bt: 'f', eq: { body: 'leather_studded', legs: 'trousers_dark', feet: 'boots_leather', mainHand: 'rapier' }, label: 'Schurkin · Rapier' },
  { race: 'dwarf', bt: 'm', over: { beardStyle: 'braided' }, eq: { body: 'scale_mail', legs: 'trousers_leather', feet: 'boots_iron', mainHand: 'mace', offHand: 'shield_heater', amulet: 'holy_symbol' }, label: 'Kleriker · Streitkolben' },
  { race: 'wood_elf', bt: 'm', eq: { body: 'leather_armor', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'bow_long', cloak: 'cloak_elven' }, label: 'Waldläufer · Langbogen' },
  { race: 'gnome', bt: 'f', eq: { body: 'robe_scholar', feet: 'shoes_simple', mainHand: 'staff_oak', offHand: 'spellbook' }, label: 'Magierin · Stab + Buch' },
  { race: 'halfling', bt: 'm', eq: { body: 'leather_armor', legs: 'trousers_wool', mainHand: 'rapier', offHand: 'lute' }, label: 'Barde · Rapier + Laute' },
  { race: 'orc', bt: 'm', eq: { body: 'chain_mail_heavy', legs: 'trousers_leather', feet: 'boots_iron', mainHand: 'greatsword' }, label: 'Zweihänder' },
  { race: 'human', bt: 'f', eq: { body: 'gambeson', legs: 'trousers_wool', feet: 'boots_leather', mainHand: 'crossbow_light' }, label: 'Leichte Armbrust' },
  { race: 'dragonborn', bt: 'm', eq: { body: 'scale_mail', legs: 'trousers_leather', feet: 'boots_iron', mainHand: 'battleaxe' }, label: 'Streitaxt' },
  { race: 'tiefling', bt: 'f', eq: { body: 'leather_studded', legs: 'trousers_dark', feet: 'boots_riding', mainHand: 'spear' }, label: 'Speer' },
  { race: 'human', bt: 'm', over: { hairStyle: 'short' }, eq: { body: 'tunic_traveler', legs: 'trousers_wool', feet: 'boots_leather', mainHand: 'warhammer', offHand: 'shield_heater' }, label: 'Kriegshammer + Schild' },
  { race: 'half_elf', bt: 'm', eq: { body: 'jerkin_ranger', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'bow_short' }, label: 'Kurzbogen' },
  { race: 'human', bt: 'f', eq: { body: 'shirt_plain', legs: 'trousers_linen', feet: 'shoes_simple' }, label: 'waffenlos' },
  { race: 'orc', bt: 'f', eq: { body: 'leather_armor', legs: 'trousers_leather', feet: 'boots_leather', mainHand: 'scimitar' }, label: 'Krummsäbel' },
];
const WEAPONS = ['sword_long', 'sword_short', 'dagger', 'mace', 'rapier', 'scimitar', 'spear', 'warhammer', 'battleaxe', 'greatsword', 'bow_short', 'bow_long', 'crossbow_light', 'staff_oak', 'axe_hand', ''];

// ───────────── Aufbau ─────────────
const view = params.get('view') ?? 'all';
const only = params.get('only');
const actParam = params.get('act');

if (view === 'creatures' || view === 'all') {
  const list = (params.get('kinds')?.split(',') as MonsterModelKind[] | undefined) ?? KINDS;
  const n = Number(params.get('n') ?? 1);
  const spacing = Number(params.get('sp') ?? 2.4);
  const perRow = Number(params.get('cols') ?? Math.min(6, list.length * n));
  let i = 0;
  for (const k of list) {
    for (let c = 0; c < n; c++, i++) {
      const row = Math.floor(i / perRow);
      const col = i % perRow;
      const b = addBeast(k, (col - (perRow - 1) / 2) * spacing, -row * spacing * 1.15 - (view === 'all' ? 3 : 0), 0.13 + c * 0.29 + i * 0.07);
      if (actParam) b.loopAct = actParam as CreatureAction;
    }
  }
  camera.position.set(0, 4.2, 13);
  controls.target.set(0, 0.6, -2.5);
}
if (view === 'heroes' || view === 'all') {
  const list = HERO_SETUPS.filter((_h, i) => !only || only.split(',').includes(String(i)));
  const use = view === 'all' ? list.slice(0, 6) : list;
  const perRow = Math.min(7, use.length);
  use.forEach((h, i) => {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const x = (col - (perRow - 1) / 2) * 1.5 + (row % 2 ? 0.75 : 0);
    const z = (view === 'all' ? 2.2 : 0) - row * 2.0;
    const hero = addHero(app(h.race, h.bt, h.over), h.eq, x, z, h.label);
    hero.model.setCombatStance(params.get('combat') !== '0');
    if (actParam && view === 'heroes') hero.loopAct = actParam as CharacterAction;
  });
  if (view === 'heroes') {
    camera.position.set(0, 3.0, 13);
    controls.target.set(0, 0.9, -1);
  }
}
if (view === 'fx') {
  // Ziele für Effekte
  addBeast('goblin', -2.5, -3, 0.2);
  addBeast('skeleton', 0, -3.5, 0.4);
  addBeast('wolf', 2.6, -3, 0.6);
  const h = addHero(app('human', 'f'), { body: 'robe_scholar', feet: 'shoes_simple', mainHand: 'staff_oak', offHand: 'spellbook' }, 0, 2.5, 'Magierin');
  h.model.setCombatStance(true);
  h.model.root.rotation.y = Math.PI;
  camera.position.set(6, 5, 9);
  controls.target.set(0, 0.6, -0.5);
}

const cam = params.get('cam');
if (cam) {
  const v = cam.split(',').map(Number);
  camera.position.set(v[0], v[1], v[2]);
  controls.target.set(v[3], v[4], v[5]);
}
controls.update();

// ───────────── Effekte (Vorführung) ─────────────
const origin = (): THREE.Vector3 => {
  const h = heroes[0];
  if (h) return h.model.getMuzzleWorldPos(new THREE.Vector3(), 'hand');
  return new THREE.Vector3(0, 1.2, 3);
};
const targetPos = (i = 0): THREE.Vector3 => {
  const b = beasts[i % Math.max(1, beasts.length)];
  return b ? b.model.getHeadWorldPos(new THREE.Vector3()).add(new THREE.Vector3(0, -0.15, 0)) : new THREE.Vector3(0, 1, -3);
};
let auraHandle: ReturnType<CombatFx['aura']> | null = null;
const FX_DEMOS: Record<string, () => void> = {
  Pfeil: () => void fx.projectile('arrow', origin(), targetPos(0), { impact: 'hit' }),
  Bolzen: () => void fx.projectile('bolt', origin(), targetPos(1), { impact: 'crit' }),
  Wurfspeer: () => void fx.projectile('javelin', targetPos(0), origin(), { impact: 'hit' }),
  Feuerpfeil: () => void fx.projectile('firebolt', origin(), targetPos(1), { impact: 'fire' }),
  Kältestrahl: () => void fx.ray(origin(), targetPos(2), '#9fd8ff', 0.6).then(() => fx.impact(targetPos(2), 'frost')),
  'Magisches Geschoss': () => {
    for (let i = 0; i < 3; i++) setTimeout(() => void fx.projectile('dart', origin(), targetPos(i), { impact: 'force' }), i * 120);
  },
  Lenkend: () => void fx.projectile('radiant', origin(), targetPos(0), { impact: 'radiant' }),
  Blitz: () => void fx.projectile('lightning', origin(), targetPos(2), { impact: 'lightning' }),
  Netz: () => void fx.projectile('web', targetPos(2), origin()),
  Weihwasser: () => void fx.projectile('vial', origin(), targetPos(1), { impact: 'radiant' }),
  'Sengender Strahl': () => {
    for (let i = 0; i < 3; i++) setTimeout(() => void fx.ray(origin(), targetPos(i), '#ff6020', 0.4).then(() => fx.impact(targetPos(i), 'fire')), i * 180);
  },
  Feuerball: () => fx.burst(new THREE.Vector3(0, 0.3, -3.2), 3, '#ff6a20'),
  Donnerwoge: () => fx.burst(new THREE.Vector3(0, 0.6, 2.5), 2.5, '#c0d8ff'),
  'Brennende Hände': () => fx.cone(origin(), new THREE.Vector3(0, 0, -1), 4.5, 0.93, '#ff7030'),
  Aura: () => {
    if (auraHandle?.active) {
      auraHandle.stop();
      auraHandle = null;
    } else if (heroes[0]) auraHandle = fx.aura(heroes[0].model.root, 3, '#fff2b0');
  },
  Heilung: () => fx.heal(heroes[0] ? heroes[0].model.root.position : new THREE.Vector3()),
  Segen: () => heroes[0] && fx.buff(heroes[0].model.root, '#ffe080'),
  Teleport: () => {
    const h = heroes[0];
    if (!h) return;
    const from = h.model.root.position.clone();
    const to = from.clone().add(new THREE.Vector3(from.x > 1 ? -3 : 3, 0, 0));
    fx.teleport(from, to);
    setTimeout(() => h.model.root.position.copy(to), 180);
  },
};
const IMPACTS: ImpactKind[] = ['hit', 'crit', 'miss', 'fire', 'frost', 'radiant', 'force', 'poison', 'thunder', 'lightning', 'psychic'];
let markers = false;
function toggleMarkers(): void {
  markers = !markers;
  if (!markers) {
    fx.aoePreview(null);
    fx.moveRing(null, 0);
    fx.targetRing(null, 0, '#fff');
    fx.pathLine(null);
    return;
  }
  const h = heroes[0];
  const c = h ? h.model.root.position.clone() : new THREE.Vector3(0, 0, 2.5);
  fx.moveRing(c, 4.5);
  if (beasts[0]) fx.targetRing(beasts[0].model.root, beasts[0].model.dims.radius + 0.2, '#ff5040');
  fx.aoePreview({ shape: 'sphere', center: new THREE.Vector3(1.5, 0, -3), radius: 2, color: '#ff8040' });
  fx.pathLine([c, c.clone().add(new THREE.Vector3(-1, 0, -1.5)), c.clone().add(new THREE.Vector3(-1.2, 0, -3.5)), new THREE.Vector3(-2.2, 0, -2.4)]);
}

// ───────────── Bedienfeld ─────────────
const CR_ACTIONS: CreatureAction[] = ['attack', 'attack2', 'shoot', 'cast', 'web', 'roar', 'hit', 'dodge', 'death'];
const CR_STATUS: CreatureStatus[] = ['none', 'asleep', 'prone', 'paralyzed', 'frightened', 'restrained'];
const HERO_ACTIONS: CharacterAction[] = ['attack_melee', 'attack_heavy', 'shoot_bow', 'shoot_crossbow', 'cast', 'cast_heal', 'drink', 'hit', 'dodge', 'death', 'throw'];
const HERO_STATUS: AnimStatus[] = ['none', 'asleep', 'prone', 'paralyzed', 'frightened', 'restrained'];

function button(parent: HTMLElement, text: string, fn: () => void): void {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = fn;
  parent.appendChild(b);
}
function section(title: string): HTMLDivElement {
  const h = document.createElement('h3');
  h.textContent = title;
  panel.appendChild(h);
  const d = document.createElement('div');
  panel.appendChild(d);
  return d;
}
let selKind: MonsterModelKind | 'alle' = 'alle';
let heroCombat = params.get('combat') !== '0';
const selected = (): Beast[] => beasts.filter((b) => selKind === 'alle' || b.kind === selKind);
{
  const d = section('Kreaturen');
  const sel = document.createElement('select');
  for (const k of ['alle', ...KINDS]) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = k === 'alle' ? 'alle' : KIND_NAMES[k as MonsterModelKind];
    sel.appendChild(o);
  }
  sel.onchange = () => (selKind = sel.value as MonsterModelKind | 'alle');
  d.appendChild(sel);
  for (const a of CR_ACTIONS) button(d, a, () => selected().forEach((b) => b.model.play(a)));
  const d2 = section('Kreaturen: Zustand');
  button(d2, 'gehen', () => selected().forEach((b) => ((b.input.speed = b.input.speed > 0 && !b.input.running ? 0 : 1.3), (b.input.running = false))));
  button(d2, 'rennen', () => selected().forEach((b) => ((b.input.speed = b.input.running ? 0 : 6), (b.input.running = !b.input.running))));
  button(d2, 'Kampfhaltung', () => selected().forEach((b) => (b.input.combat = !b.input.combat)));
  button(d2, 'tot (sofort)', () => selected().forEach((b) => b.model.setDead(true)));
  button(d2, 'wiederbeleben', () => selected().forEach((b) => b.model.setDead(false)));
  button(d2, 'hervorheben', () => selected().forEach((b) => b.model.setHighlight(true)));
  button(d2, 'normal', () => selected().forEach((b) => b.model.setHighlight(false)));
  for (const s of CR_STATUS) button(d2, s, () => selected().forEach((b) => b.model.setStatus(s)));
  for (const [t, name] of [[0, 'Fern'], [1, 'Mittel'], [2, 'Fein']] as [DetailTier, string][]) {
    button(d2, `Stufe ${name}`, () => selected().forEach((b) => {
      b.model.setDetailTier?.(t);
      beastLabel(b);
    }));
  }
  const d3 = section('Spielfiguren');
  for (const a of HERO_ACTIONS) button(d3, a, () => heroes.forEach((h) => h.model.playAction(a)));
  const wsel = document.createElement('select');
  for (const w of WEAPONS) {
    const o = document.createElement('option');
    o.value = w;
    o.textContent = w ? ITEM_MAP[w]?.name ?? w : '(keine Waffe)';
    wsel.appendChild(o);
  }
  wsel.onchange = () => {
    const h = heroes[0];
    if (!h) return;
    const eq: EquipmentMap = { body: 'leather_armor', legs: 'trousers_wool', feet: 'boots_leather' };
    if (wsel.value) eq.mainHand = wsel.value;
    h.model.setEquipment(eq);
  };
  const lbl = document.createElement('label');
  lbl.textContent = 'Waffe der ersten Figur:';
  d3.appendChild(lbl);
  d3.appendChild(wsel);
  button(d3, 'Kampfhaltung an/aus', () => {
    heroCombat = !heroCombat;
    heroes.forEach((h) => h.model.setCombatStance(heroCombat));
  });
  button(d3, 'gehen', () => heroes.forEach((h) => (h.input.speed = h.input.speed > 0 ? 0 : 1.4)));
  button(d3, 'aufstehen', () => heroes.forEach((h) => h.model.setDown(false)));
  for (const s of HERO_STATUS) button(d3, s, () => heroes.forEach((h) => h.model.setStatus(s)));
  const d4 = section('Effekte');
  for (const [name, fn] of Object.entries(FX_DEMOS)) button(d4, name, fn);
  button(d4, 'Markierungen', toggleMarkers);
  const d5 = section('Einschläge');
  for (const k of IMPACTS) button(d5, k, () => fx.impact(targetPos(0), k));
}

// ───────────── Schleife ─────────────
let simTime = 0;
const tmp = new THREE.Vector3();

function step(dt: number): void {
  simTime += dt;
  for (const b of beasts) {
    if (b.loopAct) {
      b.timer -= dt;
      if (b.timer <= 0) {
        const d = b.model.play(b.loopAct);
        b.timer = d + 0.6;
        if (b.loopAct === 'death') b.timer = 1e9;
      }
    }
    b.model.update(dt, b.input);
  }
  for (const h of heroes) {
    if (h.loopAct) {
      h.timer -= dt;
      if (h.timer <= 0) {
        const d = h.model.playAction(h.loopAct);
        h.timer = d + 0.6;
        if (h.loopAct === 'death') h.timer = 1e9;
      }
    }
    h.model.update(dt, h.input);
  }
  fx.update(dt);
}

function placeLabel(div: HTMLDivElement, p: THREE.Vector3, w: number, h: number): void {
  p.project(camera);
  div.style.left = `${((p.x + 1) / 2) * w}px`;
  div.style.top = `${((1 - p.y) / 2) * h}px`;
  div.style.display = p.z < 1 && showLabels ? 'block' : 'none';
}

const _camD = new THREE.Vector3();
function render(): void {
  const w = window.innerWidth, h = window.innerHeight;
  if (autoTier) {
    // Detailstufe nach Kameraabstand (wie creatures/system.ts im Spiel)
    for (const b of beasts) {
      const cur = b.model.detailTier ?? 1;
      const n = creatureDetailTier(_camD.copy(b.model.root.position).distanceTo(camera.position), cur, autoNear);
      if (n !== cur) {
        b.model.setDetailTier?.(n);
        beastLabel(b);
      }
    }
  }
  renderer.render(scene, camera);
  for (const b of beasts) placeLabel(b.div, b.model.getHeadWorldPos(tmp).add(new THREE.Vector3(0, 0.35, 0)), w, h);
  for (const x of heroes) placeLabel(x.div, tmp.copy(x.model.root.position).add(new THREE.Vector3(0, x.model.dims.height + 0.15, 0)), w, h);
  const st = fx.stats;
  infoDiv.textContent = `t=${simTime.toFixed(2)}s · Drawcalls ${renderer.info.render.calls} · Dreiecke ${renderer.info.render.triangles} · Partikel ${st.particles} · Geometrien im Cache ${cachedGeometryCount()}`;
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
  controls.update();
  render();
}
loop();

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  fx.setViewport(window.innerHeight, camera.fov);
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
  camera(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    camera.position.set(x, y, z);
    controls.target.set(tx, ty, tz);
    controls.update();
    render();
  },
  // Kreaturen
  play(a: CreatureAction, kind?: MonsterModelKind) {
    return beasts.filter((b) => !kind || b.kind === kind).map((b) => b.model.play(a));
  },
  status(st: CreatureStatus) {
    beasts.forEach((b) => b.model.setStatus(st));
  },
  dead(d: boolean) {
    beasts.forEach((b) => b.model.setDead(d));
  },
  walk(speed: number, running = false) {
    beasts.forEach((b) => ((b.input.speed = speed), (b.input.running = running)));
  },
  combat(on: boolean) {
    beasts.forEach((b) => (b.input.combat = on));
  },
  look(x: number, y: number, z: number) {
    beasts.forEach((b) => (b.input.lookAt = new THREE.Vector3(x, y, z)));
  },
  highlight(on: boolean) {
    beasts.forEach((b) => b.model.setHighlight(on));
  },
  /** Sonnenschatten an/aus (Diagnose) */
  shadows(on: boolean) {
    sun.castShadow = on;
    render();
  },
  /** Detailstufe aller Kreaturen (0 Fern, 1 Mittel, 2 Fein) */
  tier(t: DetailTier) {
    beasts.forEach((b) => {
      b.model.setDetailTier?.(t);
      beastLabel(b);
    });
    render();
    return cachedGeometryCount();
  },
  // Spielfiguren
  playHeroes(a: CharacterAction) {
    heroes.forEach((h) => h.model.playAction(a));
  },
  heroStatus(st: AnimStatus) {
    heroes.forEach((h) => h.model.setStatus(st));
  },
  heroCombat(on: boolean) {
    heroes.forEach((h) => h.model.setCombatStance(on));
  },
  heroWalk(speed: number) {
    heroes.forEach((h) => (h.input.speed = speed));
  },
  // Effekte
  fx(name: string) {
    FX_DEMOS[name]?.();
  },
  impact(kind: ImpactKind, i = 0) {
    fx.impact(targetPos(i), kind);
  },
  projectile(kind: ProjectileKind, i = 0) {
    return fx.projectile(kind, origin(), targetPos(i));
  },
  markers() {
    toggleMarkers();
  },
  /** Impact-Rückrufe zählen (Aktion abspielen, Zeit vorlaufen lassen) */
  impactTest(a: CreatureAction) {
    let n = 0;
    for (const b of beasts) b.model.play(a, { onImpact: () => n++ });
    for (let q = 0; q < 90; q++) step(1 / 30);
    return { callbacks: n, beasts: beasts.length };
  },
  /** Aufbau/Abbau aller Arten n-mal (Leckprüfung): Geometrien im Cache danach */
  churn(n: number) {
    const t0 = performance.now();
    let builds = 0;
    for (let r = 0; r < n; r++) {
      for (const k of KINDS) {
        const m = createCreatureModel(k, { seed: Math.random() });
        scene.add(m.root);
        m.update(1 / 30, { speed: 1, running: false, combat: true });
        m.dispose();
        builds++;
      }
    }
    return { builds, ms: performance.now() - t0, cached: cachedGeometryCount(), sceneChildren: scene.children.length, geometries: renderer.info.memory.geometries };
  },
  /** Volle Aufbauzeit je Art (Geometrie jeweils neu, da nach dispose freigegeben) + Zeit mit geteilter Geometrie */
  buildBench(reps = 5) {
    const out: Record<string, { fullMin: number; fullMed: number; sharedMed: number }> = {};
    for (const k of KINDS) {
      const full: number[] = [];
      const shared: number[] = [];
      for (let r = 0; r < reps; r++) {
        const t0 = performance.now();
        const a = createCreatureModel(k, { seed: 0.31 });
        full.push(performance.now() - t0);
        const t1 = performance.now();
        const b = createCreatureModel(k, { seed: 0.31 });
        shared.push(performance.now() - t1);
        b.dispose();
        a.dispose();
      }
      full.sort((x, y) => x - y);
      shared.sort((x, y) => x - y);
      out[k] = { fullMin: Math.round(full[0] * 10) / 10, fullMed: Math.round(full[Math.floor(reps / 2)] * 10) / 10, sharedMed: Math.round(shared[Math.floor(reps / 2)] * 10) / 10 };
    }
    return out;
  },
  fxStress() {
    for (let i = 0; i < 20; i++) {
      fx.burst(new THREE.Vector3(Math.random() * 6 - 3, 0.3, -3), 2, '#ff6a20');
      fx.impact(targetPos(i), IMPACTS[i % IMPACTS.length]);
    }
    for (let q = 0; q < 60; q++) step(1 / 30);
    return fx.stats;
  },
  fxDispose() {
    const before = renderer.info.memory.geometries;
    fx.dispose();
    render();
    return { before, after: renderer.info.memory.geometries };
  },
  stats() {
    render();
    const perKind: Record<string, { tris: number; groups: number; calls: number; ms: number; tier: number }> = {};
    for (const b of beasts) {
      const st = (b.model as unknown as { stats?: CreatureStats }).stats;
      if (!st || perKind[b.kind]) continue;
      // Drawcalls je Kreatur: Materialgruppen des Netzes
      let calls = 0;
      b.model.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.visible) calls += Array.isArray(m.material) ? m.geometry.groups.length : 1;
      });
      perKind[b.kind] = { tris: st.triangles, groups: st.groups, calls, ms: Math.round(b.buildMs * 10) / 10, tier: b.model.detailTier ?? 1 };
    }
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, perKind, heroes: heroes.map((h) => ({ label: h.label, tris: h.model.triangles, ms: Math.round(h.model.lastBuildMs * 10) / 10 })) };
  },
};
