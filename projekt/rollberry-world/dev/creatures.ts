import * as THREE from 'three';
import '../src/ui/css/base.css';
import '../src/ui/css/game.css';
import '../src/ui/css/windows.css';
import '../src/ui/css/start.css';
import { defaultAppearance } from '../src/data/races';
import type { ClassId, EncounterDef, RaceId, ResolveHow } from '../src/data/types';
import { AudioEngine } from '../src/engine/audio';
import { AbilitySystem, idForKey } from '../src/engine/abilities';
import { CreatureSystem, type CreatureAreaLike } from '../src/engine/creatures';
import type { CreatureModel } from '../src/engine/monsters';
import { creatureDetailTier, type DetailTier } from '../src/engine/monsters/detail';
import { qualityProfile, type GraphicsQuality } from '../src/engine/quality';
import { CombatFx } from '../src/engine/fx';
import { PlayerController } from '../src/engine/player';
import type { Collider } from '../src/engine/types';
import { HOW_LABEL } from '../src/rules/groups';
import { maxHpOf, maxStaminaOf } from '../src/rules/hero';
import { addItem, removeItem } from '../src/systems/inventory';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import { AbilityBar } from '../src/ui/abilityBar';
import { FloatLayer } from '../src/ui/floats';
import { CollisionWorld } from '../src/world/collision';

/**
 * Testbühne „Kreaturen & Fähigkeiten“ (docs/SPEC_WELT.md §3/§4): Boden, Hindernisse, Spielfigur mit WASD,
 * alle Kreaturgruppen, echte Fähigkeitenleiste (src/ui/abilityBar.ts), Gefahren-Vignette, Unterhandlung als Stellvertreter-Dialog.
 *
 *  ?class=fighter|wizard|rogue|cleric|ranger|bard   ?race=human|dragonborn|…   ?level=1..5   ?night=1
 *  ?manual=1  (keine eigene Schleife – Playwright steuert über window.arena.advance)   ?groups=den,camp,…
 *  ?tier=auto|0|1|2  Detailstufe der Kreaturen (auto = nach Kameraabstand wie im Spiel, Schnipsel für creatures/system.ts)
 *  ?quality=high|medium|low  Qualitätsprofil für tier=auto (characterDetailDistance)
 *
 * window.arena: teleport(x,z,yaw), face(x,z), input({forward,strafe,run,sneak}), use(id), key(k), talk(), advance(s),
 *               list(), threat(), hp(), log, state, creatures, abilities, cam(dist,height,yaw)
 */

const params = new URLSearchParams(location.search);
const classId = (params.get('class') ?? 'wizard') as ClassId;
const race = (params.get('race') ?? 'human') as RaceId;
const level = Math.max(1, Math.min(5, Number(params.get('level') ?? 5)));
const night = params.get('night') === '1';
const manual = params.get('manual') === '1';

// ───────────── Spielstand ─────────────
const state: GameState = createNewGame({
  name: 'Testheldin',
  appearance: defaultAppearance(race, 'f'),
  outfitId: 'traveler',
  id: 'arena',
  hero: { classId, background: 'sage', bonusTalent: race === 'human' ? 'schleichen' : undefined },
});
state.character.hero.level = level;
state.world.minute = night ? 23 * 60 : 11 * 60;
state.player.hp = maxHpOf(state);
for (const id of ['holy_water', 'spark_powder', 'bait_meat', 'smoke_ball']) addItem(state.inventory, id, 3, 99, { force: true });
let stamina = maxStaminaOf(state);

// ───────────── Szene ─────────────
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const sky = new THREE.Color(night ? '#141c2c' : '#a8bccb');
scene.background = sky;
scene.fog = new THREE.Fog(sky.getHex(), 28, 85);
scene.add(new THREE.HemisphereLight(night ? '#4a5a7a' : '#e2ebf2', night ? '#1a1814' : '#4a4030', night ? 0.55 : 1.3));
const sun = new THREE.DirectionalLight(night ? '#8aa0d0' : '#fff0d8', night ? 0.45 : 2.3);
sun.position.set(14, 26, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 90 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 220);

// Boden mit Flecken
function groundTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = night ? '#2c3426' : '#5e6c44';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 1 + Math.random() * 5;
    const k = Math.random();
    g.fillStyle = k < 0.5 ? 'rgba(40,52,24,0.35)' : k < 0.8 ? 'rgba(120,130,70,0.25)' : 'rgba(110,90,60,0.3)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 8);
  return t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.97 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Hindernisse (sichtbar + Kollision)
const colliders: Collider[] = [];
const rockMat = new THREE.MeshStandardMaterial({ color: '#7a7468', roughness: 0.9, flatShading: true });
const woodMat = new THREE.MeshStandardMaterial({ color: '#5a3e26', roughness: 0.85 });
const leafMat = new THREE.MeshStandardMaterial({ color: night ? '#24361e' : '#3e5a2a', roughness: 0.9, flatShading: true });
const wallMat = new THREE.MeshStandardMaterial({ color: '#8a8070', roughness: 0.95 });
function rock(x: number, z: number, r: number, h = r * 1.2): void {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
  m.position.set(x, h * 0.35, z);
  m.scale.set(1, h / r * 0.7, 1);
  m.rotation.y = x * 1.7 + z;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  colliders.push({ kind: 'circle', x, z, r: r * 0.9, y0: 0, y1: h, tag: 'rock' });
}
function tree(x: number, z: number): void {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 3, 7), woodMat);
  trunk.position.set(x, 1.5, z);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8, 0), leafMat);
  crown.position.set(x, 4, z);
  trunk.castShadow = crown.castShadow = true;
  scene.add(trunk, crown);
  colliders.push({ kind: 'circle', x, z, r: 0.35, y0: 0, y1: 6, tag: 'tree' });
}
function wall(x: number, z: number, w: number, d: number, rot = 0, h = 2.4): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  m.position.set(x, h / 2, z);
  m.rotation.y = rot;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  colliders.push({ kind: 'box', x, z, hw: w / 2, hd: d / 2, rot, y0: 0, y1: h, tag: 'wall' });
}
// Wolfsbau (Felsen), Goblinlager (Feuer), Ruine (Mauern), Spinnenhöhle, Halle
rock(-21, -17, 2.2, 2.6);
rock(-16.5, -19.5, 1.4);
rock(-23, -12, 1.2);
wall(19, 21.5, 7, 0.6);
wall(15, 18, 0.6, 5);
wall(4, 3, 0.6, 6, 0.3);
wall(-6, 2, 5, 0.6, -0.2);
rock(-14, 19.5, 1.6, 2.2);
rock(-21.5, 18, 1.8, 2.4);
for (const [x, z] of [[-30, -4], [-27, 4], [28, 4], [30, -6], [-8, -24], [9, -22], [-34, 22], [34, 26], [-2, 34], [12, 32]] as [number, number][]) tree(x, z);
wall(-6, -36, 0.6, 9);
wall(6, -36, 0.6, 9);
// Lagerfeuer
const fire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 7), new THREE.MeshBasicMaterial({ color: '#ffb050' }));
fire.position.set(18, 0.45, -14);
scene.add(fire);
const fireLight = new THREE.PointLight('#ff9a40', night ? 8 : 3, 9, 1.4);
fireLight.position.set(18, 1.2, -14);
scene.add(fireLight);
const collision = new CollisionWorld(colliders);
const area: CreatureAreaLike = {
  id: 'arena',
  kind: 'exterior',
  collision,
  groundAt: () => 0,
  walkable: (x, z) => Math.abs(x) < 44 && Math.abs(z) < 44,
};

// ───────────── Gruppen der Arena ─────────────
const GROUPS: EncounterDef[] = [
  {
    id: 'arena.den', name: 'Wolfsbau', area: 'arena', center: [-18, -14], leashRadius: 26, homeRadius: 10, resolvedBy: ['scare', 'calm'], xp: 100,
    monsters: [
      { id: 'w1', monster: 'wolf', pos: [-16, -12], yaw: 0.6 },
      { id: 'w2', monster: 'wolf', pos: [-20, -11.5], yaw: 0.2 },
      { id: 'alpha', monster: 'dire_wolf', name: 'Graufell', pos: [-18.5, -15.5], yaw: 0.4 },
    ],
  },
  {
    id: 'arena.camp', name: 'Goblinlager', area: 'arena', center: [18, -14], leashRadius: 26, homeRadius: 10, resolvedBy: ['scare'], xp: 50,
    monsters: [
      { id: 'g1', monster: 'goblin', pos: [16.5, -12.5] },
      { id: 'g2', monster: 'goblin', pos: [19.8, -15.6] },
      { id: 'a1', monster: 'goblin_archer', pos: [20, -11] },
    ],
  },
  {
    id: 'arena.ruin', name: 'Ruhelose Gebeine', area: 'arena', center: [18, 16], leashRadius: 24, homeRadius: 10, resolvedBy: ['rite'], xp: 150,
    monsters: [
      { id: 's1', monster: 'skeleton', pos: [16, 14], yaw: Math.PI },
      { id: 's2', monster: 'skeleton', pos: [20.5, 15], yaw: Math.PI },
      { id: 'cap', monster: 'skeleton_captain', name: 'Hauptmann Varn', pos: [18, 18.5], yaw: Math.PI },
    ],
  },
  {
    id: 'arena.spiders', name: 'Spinnennest', area: 'arena', center: [-18, 15], leashRadius: 22,
    monsters: [
      { id: 's1', monster: 'spider_small', pos: [-15.5, 13] },
      { id: 's2', monster: 'spider_small', pos: [-20.5, 12.5] },
      { id: 'queen', monster: 'spider', pos: [-18, 16] },
    ],
  },
  {
    id: 'arena.rats', name: 'Rattenloch', area: 'arena', center: [0, 22], leashRadius: 18,
    monsters: [{ id: 'r1', monster: 'rat', pos: [1, 22] }, { id: 'r2', monster: 'rat', pos: [-1, 23] }],
  },
  {
    id: 'arena.hall', name: 'Krummzahns Halle', area: 'arena', center: [0, -34], leashRadius: 18, homeRadius: 8, resolvedBy: ['parley'], xp: 150,
    parley: { dialog: 'dlg.krummzahn', speaker: 'Krummzahn', title: 'Goblinhäuptling', monster: 'boss' },
    monsters: [
      { id: 'boss', monster: 'goblin_boss', name: 'Krummzahn', pos: [0, -37], yaw: 0 },
      { id: 'worg', monster: 'worg', name: 'Schattenfang', pos: [2, -35.5], yaw: 0 },
      { id: 'g1', monster: 'goblin', pos: [-2.2, -35], yaw: 0 },
    ],
  },
];
const only = params.get('groups')?.split(',').map((s) => `arena.${s.trim()}`);
const groupsFor = (s: GameState) => GROUPS.filter((g) => (!only || only.includes(g.id)) && !s.world.encounters[g.id]?.done);

// ───────────── Spielfigur ─────────────
const player = new PlayerController(state.character.appearance, state.inventory.equipment);
scene.add(player.model.root);
player.teleport(0, 0, 0, Math.PI);
const inp = { forward: 0, strafe: 0, run: false, sneak: false };
const keys = new Set<string>();
let camYaw = Math.PI;
let camDist = 10;
let camHeight = 6;
const push = { x: 0, z: 0, t: 0 };
let hidden = false;
let running = false;

// ───────────── Oberfläche ─────────────
const ui = document.getElementById('ui')!;
const floats = new FloatLayer(ui);
const bar = new AbilityBar();
ui.appendChild(bar.el);
const logEl = document.getElementById('log')!;
const heroEl = document.getElementById('hero')!;
const listEl = document.getElementById('list')!;
const vignette = document.getElementById('vignette')!;
const noticedEl = document.getElementById('noticed')!;
const parleyEl = document.getElementById('parley')!;
const log: string[] = [];
function notify(text: string, kind = 'info'): void {
  log.push(`[${kind}] ${text}`);
  const d = document.createElement('div');
  d.className = kind;
  d.textContent = text;
  logEl.prepend(d);
  while (logEl.children.length > 12) logEl.lastElementChild?.remove();
}
const audio = new AudioEngine();
window.addEventListener('pointerdown', () => audio.init(), { once: true });
window.addEventListener('keydown', () => audio.init(), { once: true });

const screenOf = (p: THREE.Vector3) => {
  const v = p.clone().project(camera);
  if (v.z > 1) return null;
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
};

const fx = new CombatFx(scene, { groundAt: () => 0, quality: 'medium' });
fx.setViewport(window.innerHeight, camera.fov);

const creatures: CreatureSystem = new CreatureSystem({
  getState: () => state,
  getSettings: () => ({ difficulty: 'normal', quality: 'medium' }),
  scene,
  camera,
  area: () => area,
  player: { position: player.position, radius: 0.35 },
  audio,
  ui: { notify, floatText: (t, k, s) => floats.show(t, k, s) },
  screenOf,
  sneaking: () => inp.sneak,
  running: () => running,
  playerInvisible: () => false,
  playerHidden: () => hidden || state.player.hp <= 0,
  buffs: () => abilities.buffs(),
  playerDamaged: (amount, source) => {
    state.player.hp = Math.max(0, state.player.hp - amount);
    notify(`${source} erwischt dich: −${amount} Leben.`, 'warning');
    if (state.player.hp <= 0) faint();
  },
  pushPlayer: (dx, dz) => {
    push.x = dx;
    push.z = dz;
    push.t = 0.18;
  },
  groupResolved: (enc: string, how: ResolveHow) => {
    state.world.encounters[enc] = { done: true, outcome: how, day: state.world.day };
    const g = GROUPS.find((x) => x.id === enc);
    notify(`${g?.name ?? enc}: ${HOW_LABEL[how]}! (+${g?.xp ?? 0} EP)`, 'success');
  },
  startParley: (enc) => openParley(enc),
  fx,
  groups: (_area, s) => groupsFor(s),
});

const abilities: AbilitySystem = new AbilitySystem({
  getState: () => state,
  getSettings: () => ({ quality: 'medium' }),
  scene,
  camera,
  player: {
    position: player.position,
    get yaw() {
      return player.yaw;
    },
    radius: 0.35,
    get model() {
      return player.model;
    },
  },
  area: () => area,
  creatures: () => creatures,
  audio,
  ui: { notify, floatText: (t, k, s) => floats.show(t, k, s) },
  screenOf,
  running: () => running,
  blocked: () => (hidden ? 'Gerade im Gespräch.' : state.player.hp <= 0 ? 'Du bist bewusstlos.' : null),
  healPlayer: (amount) => {
    const before = state.player.hp;
    state.player.hp = Math.min(maxHpOf(state), state.player.hp + amount);
    return state.player.hp - before;
  },
  teleportPlayer: (x, z) => player.teleport(x, 0, z, player.yaw),
  refillStamina: () => {
    stamina = maxStaminaOf(state);
  },
  consumeItem: (id) => removeItem(state.inventory, id, 1),
  trackTarget: () => {
    const g = GROUPS.find((x) => x.id === 'arena.hall');
    return g && !state.world.encounters[g.id]?.done ? { x: g.center[0], z: g.center[1], label: 'Krummzahns Halle' } : null;
  },
  hiddenSpots: () => [{ x: -6, z: -28 }, { x: 8, z: 26 }],
  fx,
});
bar.onUse = (id) => useAbility(id);

function useAbility(id: string): void {
  const r = abilities.use(id);
  if (r.ok) {
    if (r.message) notify(r.message, 'success');
  } else notify(r.reason, 'warning');
}

function faint(): void {
  notify('Dir wird schwarz vor Augen … Du erwachst am Rand der Lichtung.', 'warning');
  creatures.onPlayerFainted();
  abilities.onPlayerFainted();
  state.player.hp = maxHpOf(state);
  player.teleport(0, 0, 0, Math.PI);
}

// Unterhandlung (Stellvertreter für dlg.krummzahn)
let parleyEnc: string | null = null;
function openParley(enc: string): void {
  parleyEnc = enc;
  hidden = true;
  parleyEl.style.display = 'block';
  parleyEl.innerHTML = '';
  const h2 = document.createElement('h2');
  h2.textContent = 'Krummzahn, Goblinhäuptling';
  const p = document.createElement('p');
  p.textContent = '„Wer stört Krummzahn auf seinem Thron? Rede, Langbein – oder Schattenfang hat heute Abend Fleisch!“';
  parleyEl.append(h2, p);
  const opt = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = fn;
    parleyEl.appendChild(b);
  };
  opt('[Überreden] „Zieht ab, und niemand muss bluten.“', () => closeParley('resolve'));
  opt('„Du bist ein stinkender Feigling!“ (Beleidigen)', () => closeParley('alert'));
  opt('„Ich gehe schon.“', () => closeParley('end'));
}
function closeParley(how: 'resolve' | 'alert' | 'end'): void {
  const enc = parleyEnc;
  parleyEnc = null;
  hidden = false;
  parleyEl.style.display = 'none';
  if (!enc) return;
  state.world.encounters[enc] = { ...(state.world.encounters[enc] ?? { done: false }), parleyDone: true };
  if (how === 'resolve') {
    state.world.encounters[enc] = { done: true, outcome: 'parley', day: state.world.day, parleyDone: true };
    creatures.groupResolved(enc, 'parley');
    notify('Krummzahn knurrt – und die Goblins ziehen ab.', 'success');
  } else if (how === 'alert') {
    creatures.alertGroup(enc);
    notify('„Packt ihn!“ Krummzahn hetzt seine Leute auf dich.', 'warning');
  } else creatures.parleyEnded(enc);
}

// Werkzeuge
const tools = document.getElementById('tools')!;
const tool = (label: string, fn: () => void) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = fn;
  tools.appendChild(b);
};
tool('Zur Mitte', () => player.teleport(0, 0, 0, player.yaw));
tool('Gruppen zurücksetzen', () => {
  state.world.encounters = {};
  creatures.setArea('arena');
});
tool('Volle Leben', () => (state.player.hp = maxHpOf(state)));

// ───────────── Eingabe ─────────────
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'x') inp.sneak = !inp.sneak;
  if (/^[1-8]$/.test(k)) {
    const id = idForKey(state, k);
    if (id) useAbility(id);
  }
  if (k === 'e') talk();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
let drag: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, y: e.clientY }));
window.addEventListener('pointerup', () => (drag = null));
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  camYaw -= (e.clientX - drag.x) * 0.006;
  camHeight = Math.max(2, Math.min(16, camHeight + (e.clientY - drag.y) * 0.02));
  drag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('wheel', (e) => (camDist = Math.max(4, Math.min(30, camDist + e.deltaY * 0.01))));
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  fx.setViewport(window.innerHeight, camera.fov);
});

function talk(): void {
  const t = creatures.parleyTarget();
  if (t) creatures.talkTo(t.encounter);
}

// ───────────── Schleife ─────────────
function tick(dt: number): void {
  dt = Math.min(dt, 0.1);
  const kf = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
  const ks = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
  const forward = kf || inp.forward;
  const strafe = ks || inp.strafe;
  const buffs = abilities.buffs();
  const wantsRun = (keys.has('shift') || inp.run) && !inp.sneak;
  const canRun = buffs.unstoppable || stamina > 1;
  const moving = Math.hypot(forward, strafe) > 0.05;
  running = wantsRun && canRun && moving;
  if (running && !buffs.unstoppable) stamina = Math.max(0, stamina - dt * 14);
  else stamina = Math.min(maxStaminaOf(state), stamina + dt * 8);
  const speedMul = (inp.sneak ? 0.55 : 1) * buffs.speedMul * creatures.playerSpeedFactor();
  player.update(
    dt,
    { forward, strafe, run: wantsRun, jump: false, cameraYaw: camYaw },
    { collision, groundAt: () => 0, hf: null, interiorFloor: null, extent: 44, obstacles: creatures.obstacles() },
    { speedMul, canRun, frozen: hidden || state.player.hp <= 0 },
  );
  if (push.t > 0) {
    const k = Math.min(1, dt / push.t);
    const r = collision.resolveCircle(player.position.x + push.x * k, player.position.z + push.z * k, 0.35, { fromX: player.position.x, fromZ: player.position.z });
    push.x *= 1 - k;
    push.z *= 1 - k;
    push.t -= dt;
    player.teleport(r.x, 0, r.z, player.yaw);
  }
  creatures.update(dt);
  abilities.update(dt);
  fx.update(dt);
  // Kamera
  const p = player.position;
  camera.position.set(p.x - Math.sin(camYaw) * camDist, p.y + camHeight, p.z - Math.cos(camYaw) * camDist);
  camera.lookAt(p.x, p.y + 1.3, p.z);
  applyCreatureTiers();
  // Oberfläche
  const th = creatures.nearbyThreat();
  vignette.style.opacity = String(Math.min(1, th.danger * 1.1));
  noticedEl.style.opacity = th.noticed ? '1' : '0';
}

// ───────────── Detailstufen der Kreaturen (wie im Spiel: creatureDetailTier nach Kameraabstand) ─────────────
const tierParam = params.get('tier') ?? 'auto';
const tierNear = qualityProfile((params.get('quality') ?? 'high') as GraphicsQuality).characterDetailDistance;
const _tw = new THREE.Vector3();
const tierCount = [0, 0, 0];
function applyCreatureTiers(): void {
  tierCount[0] = tierCount[1] = tierCount[2] = 0;
  scene.traverse((o) => {
    const m = o.userData.creatureModel as CreatureModel | undefined;
    if (!m || !m.setDetailTier) return;
    const cur = m.detailTier ?? 1;
    const n: DetailTier = tierParam === 'auto' ? creatureDetailTier(o.getWorldPosition(_tw).distanceTo(camera.position), cur, tierNear) : (Number(tierParam) as DetailTier);
    if (n !== cur) m.setDetailTier(n);
    tierCount[n]++;
  });
}

let uiT = 0;
function updateUi(dt: number): void {
  uiT -= dt;
  if (uiT > 0) return;
  uiT = 0.15;
  bar.update(abilities.slots());
  const hp = state.player.hp, max = maxHpOf(state);
  const eff = abilities.activeEffects().map((e) => `<span>${e.label} ${e.remaining}s</span>`).join('');
  heroEl.innerHTML = `<h1>${state.character.name} · Stufe ${state.character.hero.level}</h1>Leben ${hp}/${max}<div class="arena-hp"><div class="arena-hp__fill" style="width:${(100 * hp) / max}%"></div></div>Ausdauer ${Math.round(stamina)}${inp.sneak ? ' · <b>schleicht</b>' : ''}${running ? ' · rennt' : ''}<div id="effects">${eff}</div>`;
  listEl.textContent = creatures
    .debugList()
    .map((c) => `${c.name.padEnd(15).slice(0, 15)} ${c.mode.padEnd(11)} ${c.marker.padEnd(8)} ${c.dist.toFixed(1).padStart(5)} m`)
    .join('\n');
}

let last = performance.now();
function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;
  tick(dt);
  updateUi(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

creatures.setArea('arena');
if (!manual) requestAnimationFrame(frame);
else {
  tick(0.016);
  updateUi(1);
  renderer.render(scene, camera);
}

// ───────────── Steuerung für Playwright ─────────────
const arena = {
  state,
  creatures,
  abilities,
  log,
  teleport(x: number, z: number, yaw?: number) {
    player.teleport(x, 0, z, yaw ?? player.yaw);
  },
  face(x: number, z: number) {
    player.teleport(player.position.x, 0, player.position.z, Math.atan2(x - player.position.x, z - player.position.z));
  },
  input(o: Partial<typeof inp>) {
    Object.assign(inp, o);
  },
  cam(dist: number, height: number, yaw?: number) {
    camDist = dist;
    camHeight = height;
    if (yaw !== undefined) camYaw = yaw;
  },
  use(id: string) {
    const r = abilities.use(id);
    if (r.ok && r.message) notify(r.message, 'success');
    if (!r.ok) notify(r.reason, 'warning');
    return r;
  },
  key(k: string) {
    const id = idForKey(state, k);
    return id ? arena.use(id) : { ok: false, reason: 'leer' };
  },
  talk,
  parley(how: 'resolve' | 'alert' | 'end') {
    closeParley(how);
  },
  /** Zeit voranschreiten lassen (feste Schritte), dann einmal zeichnen */
  advance(seconds: number, step = 1 / 30) {
    for (let t = 0; t < seconds - 1e-6; t += step) tick(step);
    updateUi(1);
    renderer.render(scene, camera);
  },
  list: () => creatures.debugList(),
  /** Kreaturen je Detailstufe [Fern, Mittel, Fein] */
  tiers: () => tierCount.slice(),
  threat: () => creatures.nearbyThreat(),
  hp: () => state.player.hp,
  pos: () => ({ x: player.position.x, z: player.position.z, yaw: player.yaw }),
};
(window as unknown as { arena: typeof arena }).arena = arena;
