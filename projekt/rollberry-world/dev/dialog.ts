/**
 * Gesprächsbühne: zwei Figuren in einer Schankstube mit echtem Dialogfenster (src/ui/dialog.ts), echter Gesprächsregie
 * (DialogDirector: Kamera, Mimik, Lippen, Gesten, Blick) und einem echten Dialog aus src/data/dialogs (Berthold).
 *
 * Steuerung: wie im Spiel (1–9, E/Enter/Leertaste, V Verlauf, Esc beenden). R = Gespräch neu beginnen,
 * L = Aufstellung wechseln (Raummitte / Spieler mit dem Rücken zur Wand), T = Textgeschwindigkeit.
 * Prüfhaken: window.__dlg (siehe unten).
 */
import * as THREE from 'three';
import '@fontsource/cinzel/latin-400.css';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-400-italic.css';
import '@fontsource/alegreya/latin-500.css';
import '@fontsource/alegreya/latin-700.css';
import '../src/ui/styles.css';
import '../src/ui/hero.css';
import { DIALOG_MAP } from '../src/data/dialogs';
import { NPC_MAP } from '../src/data/npcs';
import { RACE_MAP, defaultAppearance } from '../src/data/races';
import type { Appearance, EquipmentMap } from '../src/data/types';
import { CharacterModel, EXPRESSIONS, type Expression, type GestureKind } from '../src/engine/character';
import { DialogDirector, dialogViewHints, type DialogSpeaker } from '../src/engine/dialogCamera';
import type { AnimInput } from '../src/engine/types';
import { chooseOption, startDialog, type DialogServices, type DialogView } from '../src/systems/dialog';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';
import type { Settings } from '../src/ui/api';
import type { UICtx } from '../src/ui/ctx';
import { DialogLayer, setDialogPhaseListener, type DialogViewCine } from '../src/ui/dialog';
import { CollisionWorld } from '../src/world/collision';

const DIALOG_ID = new URLSearchParams(location.search).get('dialog') ?? 'dlg.berthold';
const dbg = document.getElementById('dbg') as HTMLDivElement;

// ───────────────────────────── Bühne ─────────────────────────────

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a120b');
scene.fog = new THREE.Fog('#1a120b', 9, 18);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 60);

// Schankstube 6 × 5 m, Decke 2,9 m
const ROOM = { minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5, ceil: 2.9 };
const colliders: import('../src/engine/types').Collider[] = [];
function plankTexture(base: string, line: string, w = 256, h = 256, vertical = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(${40 + ((i * 37) % 30)}, ${26 + ((i * 17) % 18)}, 12, ${0.12 + ((i * 7) % 5) * 0.03})`;
    if (vertical) g.fillRect((i * w) / 8, 0, w / 8, h);
    else g.fillRect(0, (i * h) / 8, w, h / 8);
    g.fillStyle = line;
    if (vertical) g.fillRect((i * w) / 8, 0, 2, h);
    else g.fillRect(0, (i * h) / 8, w, 2);
  }
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
    g.fillRect(Math.random() * w, Math.random() * h, vertical ? 1 : 12 + Math.random() * 30, vertical ? 12 + Math.random() * 30 : 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const floorTex = plankTexture('#6a4a2e', 'rgba(20,12,6,0.6)');
floorTex.repeat.set(3, 3);
const wallTex = plankTexture('#8a6a48', 'rgba(30,20,10,0.5)', 256, 256, true);
wallTex.repeat.set(3, 1);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), new THREE.MeshStandardMaterial({ color: '#3a281a', roughness: 1 }));
ceil.rotation.x = Math.PI / 2;
ceil.position.y = ROOM.ceil;
scene.add(ceil);
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
function wall(x: number, z: number, w: number, rotY: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM.ceil), wallMat);
  m.position.set(x, ROOM.ceil / 2, z);
  m.rotation.y = rotY;
  m.receiveShadow = true;
  scene.add(m);
  // 30 cm dicke Wand außerhalb der Raumgrenze
  const nx = Math.round(Math.sin(rotY)), nz = Math.round(Math.cos(rotY));
  colliders.push({ kind: 'box', x: x - nx * 0.15, z: z - nz * 0.15, hw: nz !== 0 ? w / 2 : 0.15, hd: nz !== 0 ? 0.15 : w / 2, rot: 0, y0: 0, y1: 3.2, tag: 'wall' });
}
wall(0, ROOM.minZ, 6, 0);
wall(0, ROOM.maxZ, 6, Math.PI);
wall(ROOM.minX, 0, 5, Math.PI / 2);
wall(ROOM.maxX, 0, 5, -Math.PI / 2);
// Balken
const beamMat = new THREE.MeshStandardMaterial({ color: '#3a2616', roughness: 0.9 });
for (const x of [-1.8, 0, 1.8]) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 5), beamMat);
  b.position.set(x, ROOM.ceil - 0.11, 0);
  scene.add(b);
}
function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, collide = true): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  if (collide) colliders.push({ kind: 'box', x, z, hw: w / 2, hd: d / 2, rot: 0, y0: y - h / 2, y1: y + h / 2, tag: 'furniture' });
  return m;
}
// Theke, Tisch, Fässer, Kamin
box(-2.35, 0.55, -0.6, 0.6, 1.1, 2.6, '#5a3a22');
box(-2.35, 1.13, -0.6, 0.7, 0.06, 2.7, '#7a5232');
box(1.7, 0.74, -1.3, 1.3, 0.06, 0.8, '#6e4a2a');
for (const [x, z] of [[1.15, -1.65], [2.25, -1.65], [1.15, -0.95], [2.25, -0.95]] as const) box(x, 0.36, z, 0.07, 0.72, 0.07, '#4a3018', false);
colliders.push({ kind: 'box', x: 1.7, z: -1.3, hw: 0.65, hd: 0.4, rot: 0, y0: 0, y1: 0.78, tag: 'furniture' });
for (const [x, z] of [[2.55, 2.1], [2.0, 2.15]] as const) {
  const f = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 14), new THREE.MeshStandardMaterial({ color: '#6a4426', roughness: 0.8 }));
  f.position.set(x, 0.4, z);
  f.castShadow = true;
  scene.add(f);
  colliders.push({ kind: 'circle', x, z, r: 0.3, y0: 0, y1: 0.8 });
}
box(0.6, 0.6, ROOM.minZ + 0.25, 1.4, 1.2, 0.5, '#4a4440');
const ember = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.05), new THREE.MeshBasicMaterial({ color: '#ff8a30' }));
ember.position.set(0.6, 0.35, ROOM.minZ + 0.51);
scene.add(ember);

scene.add(new THREE.HemisphereLight('#ffd8a0', '#2a1a10', 0.55));
const fire = new THREE.PointLight('#ff9a48', 9, 9, 1.6);
fire.position.set(0.6, 0.7, ROOM.minZ + 0.9);
fire.castShadow = true;
scene.add(fire);
const candle = new THREE.PointLight('#ffc070', 4, 6, 1.8);
candle.position.set(1.7, 1.15, -1.3);
scene.add(candle);
const win = new THREE.DirectionalLight('#b8c8ff', 0.6);
win.position.set(3, 4, 2);
scene.add(win);
const torchLight = new THREE.PointLight('#ffa040', 3.5, 6, 1.8);
scene.add(torchLight);

const collision = new CollisionWorld(colliders);

// ───────────────────────────── Figuren ─────────────────────────────

const npcDef = NPC_MAP[DIALOG_MAP[DIALOG_ID]?.npc ?? 'berthold'] ?? NPC_MAP.berthold;
const playerApp: Appearance = { ...defaultAppearance('half_elf', 'f'), hairColor: '#7a3a1e' };
const playerEq: EquipmentMap = { body: 'leather_armor', mainHand: 'rapier', offHand: 'torch' };
const player = new CharacterModel(playerApp, playerEq, { castShadow: true });
const npc = new CharacterModel(npcDef.appearance, npcDef.equipment as EquipmentMap, { castShadow: true });
scene.add(player.root, npc.root);

type Layout = 'center' | 'wall';
let layout: Layout = (new URLSearchParams(location.search).get('layout') as Layout) ?? 'center';
function place(l: Layout): void {
  layout = l;
  const pp = l === 'center' ? new THREE.Vector3(-0.35, 0, 0.55) : new THREE.Vector3(0.1, 0, ROOM.maxZ - 0.42);
  const np = l === 'center' ? new THREE.Vector3(0.45, 0, -0.5) : new THREE.Vector3(-0.15, 0, ROOM.maxZ - 1.55);
  player.root.position.copy(pp);
  npc.root.position.copy(np);
  player.root.rotation.y = Math.atan2(np.x - pp.x, np.z - pp.z);
  npc.root.rotation.y = Math.atan2(pp.x - np.x, pp.z - np.z);
}
place(layout);

// ───────────────────────────── Spielkamera (vereinfachte Verfolgerkamera) ─────────────────────────────

const _v = new THREE.Vector3();
function gameCamera(): void {
  const yaw = player.root.rotation.y;
  const head = player.getHeadWorldPos(_v);
  const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const pos = head.clone().addScaledVector(back, 3.2).add(new THREE.Vector3(0, 0.5, 0));
  // an den Wänden einfangen
  const dir = pos.clone().sub(head);
  const len = dir.length();
  dir.normalize();
  const hit = collision.raycast([head.x, head.y, head.z], [dir.x, dir.y, dir.z], len);
  if (hit < len) pos.copy(head).addScaledVector(dir, Math.max(0.3, hit - 0.25));
  camera.position.copy(pos);
  camera.lookAt(head.x + Math.sin(yaw) * 2, head.y - 0.2, head.z + Math.cos(yaw) * 2);
  if (camera.fov !== settings.fov) {
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
  }
}

// ───────────────────────────── Dialog: echtes System + echtes Fenster ─────────────────────────────

const settings = { textSpeed: (new URLSearchParams(location.search).get('speed') ?? 'normal') as Settings['textSpeed'], fov: 62 };
let state: GameState = newState();
let view: DialogView | null = null;
let layer: DialogLayer | null = null;
const director = new DialogDirector({ cinematic: true });
setDialogPhaseListener((p) => director.onPhase(p));

function newState(): GameState {
  return createNewGame({ name: 'Liora', appearance: playerApp, outfitId: 'traveler', hero: { classId: 'bard', background: 'entertainer' } });
}

const notes: string[] = [];
function toast(t: string): void {
  notes.push(t);
  if (notes.length > 3) notes.shift();
}

const svc: DialogServices = {
  openTrade: (m) => toast(`Handel geöffnet: ${m}`),
  service: (k) => toast(`Dienst: ${k}`),
  notify: (t) => toast(t),
  sound: () => {},
  questEvents: (ev) => ev.forEach((e) => toast(`Auftrag: ${e.type} ${'quest' in e ? String(e.quest) : ''}`)),
  itemsGained: (i, q) => toast(`Erhalten: ${q}× ${i}`),
};

function toUI(v: DialogView): DialogViewCine {
  const def = DIALOG_MAP[v.dialogId];
  const hints = dialogViewHints(def, v.nodeId, v.text, v.options, state.dialog.visited);
  return {
    npcId: v.npcId,
    npcName: npcDef.name,
    npcTitle: npcDef.title,
    npcRace: RACE_MAP[npcDef.appearance.race]?.name,
    text: v.text,
    mood: hints.mood,
    playerName: state.character.name,
    options: v.options.map((o, i) => ({ ...o, ...hints.options[i] })),
  };
}

const uiRoot = document.createElement('div');
uiRoot.className = 'ui-root';
const uiEl = document.createElement('div');
uiEl.className = 'ui';
uiRoot.appendChild(uiEl);
document.body.appendChild(uiRoot);

const ctx = {
  api: {
    getSettings: () => ({ textSpeed: settings.textSpeed }) as Settings,
    chooseDialogOption(index: number) {
      if (!view) return;
      const next = chooseOption(state, view, index, svc);
      if (next.ended) {
        finish();
        return;
      }
      view = next;
      layer?.update(toUI(next));
    },
    endDialog() {
      view = null;
    },
  },
  root: uiEl,
  sound: () => {},
  hasLayer: (l: unknown) => l === layer,
  removeLayer: (l: DialogLayer) => {
    l.dispose();
    l.el.remove();
    if (l === layer) layer = null;
  },
} as unknown as UICtx;

function finish(): void {
  view = null;
  if (layer) {
    layer.dispose();
    layer.el.remove();
    layer = null;
  }
}

function talk(): void {
  finish();
  director.cancel(camera);
  const v = startDialog(state, DIALOG_ID, svc);
  if (v.ended) return;
  view = v;
  director.begin(player, npc, { collision, groundAt: () => 0, ceiling: ROOM.ceil, bounds: { minX: ROOM.minX + 0.2, maxX: ROOM.maxX - 0.2, minZ: ROOM.minZ + 0.2, maxZ: ROOM.maxZ - 0.2 } }, { cinematic: true });
  layer = new DialogLayer(ctx, toUI(v));
  uiEl.appendChild(layer.el);
}

window.addEventListener('keydown', (e) => {
  if (closeup) return;
  if (layer) {
    if (e.key === 'Escape') {
      layer.requestClose();
      return;
    }
    if (layer.onKey(e)) {
      e.preventDefault();
      return;
    }
  }
  if (e.key === 'r' || e.key === 'R') {
    state = newState();
    talk();
  } else if (e.key === 'l' || e.key === 'L') {
    place(layout === 'center' ? 'wall' : 'center');
    talk();
  } else if (e.key === 't' || e.key === 'T') {
    const order: Settings['textSpeed'][] = ['slow', 'normal', 'fast', 'instant'];
    settings.textSpeed = order[(order.indexOf(settings.textSpeed) + 1) % order.length];
    toast(`Textgeschwindigkeit: ${settings.textSpeed}`);
  }
});

// ───────────────────────────── Nahaufnahmen (Prüfung) ─────────────────────────────

let closeup: { who: 'npc' | 'player'; dist: number; side: number } | null = null;
function closeupCamera(): void {
  if (!closeup) return;
  const m = closeup.who === 'npc' ? npc : player;
  const head = m.getHeadWorldPos(new THREE.Vector3());
  const yaw = m.root.rotation.y + closeup.side;
  camera.position.set(head.x + Math.sin(yaw) * closeup.dist, head.y + 0.02, head.z + Math.cos(yaw) * closeup.dist);
  camera.lookAt(head.x, head.y - 0.01, head.z);
  camera.fov = 30;
  camera.updateProjectionMatrix();
}

// ───────────────────────────── Schleife ─────────────────────────────

const input: AnimInput = { speed: 0, running: false, airborne: false, activity: 'talk' };
let last = performance.now();
let paused = false;
function frame(now: number): void {
  const dt = paused ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  player.update(dt, input);
  npc.update(dt, input);
  const lp = player.getLanternWorldPos(_v);
  torchLight.visible = !!lp;
  if (lp) {
    torchLight.position.copy(lp);
    torchLight.intensity = 3.2 + Math.sin(now * 0.017) * 0.35 + Math.sin(now * 0.043) * 0.25;
  }
  fire.intensity = 8.5 + Math.sin(now * 0.011) * 0.8 + Math.sin(now * 0.031) * 0.5;
  if (closeup) closeupCamera();
  else {
    gameCamera();
    director.update(dt, camera);
  }
  renderer.render(scene, camera);
  const ci = director.camera.debugInfo;
  dbg.textContent = closeup
    ? ''
    : `${layout === 'wall' ? 'Rücken zur Wand' : 'Raummitte'} · Text ${settings.textSpeed} · Einstellung ${ci.speaker}/${ci.variant} · Seite ${ci.side} · Blende ${ci.weight.toFixed(2)}\n${notes.join('\n')}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

talk();

/** Abstand der Kamera zur nächsten Wand/Decke (m); negativ = außerhalb des Raums */
function cameraClearance(): number {
  const p = camera.position;
  return Math.min(p.x - ROOM.minX, ROOM.maxX - p.x, p.z - ROOM.minZ, ROOM.maxZ - p.z, ROOM.ceil - p.y, p.y);
}

declare global {
  interface Window {
    __dlg: unknown;
  }
}
window.__dlg = {
  director,
  player,
  npc,
  camera,
  get layer() {
    return layer;
  },
  get view() {
    return view;
  },
  talk,
  restart() {
    state = newState();
    talk();
  },
  place(l: Layout) {
    place(l);
    talk();
  },
  holdReply(on: boolean) {
    DialogLayer.holdReply = on;
  },
  speed(s: Settings['textSpeed']) {
    settings.textSpeed = s;
  },
  speaker(s: DialogSpeaker) {
    director.camera.setSpeaker(s, { force: true });
  },
  /** Nahaufnahme einer Figur mit Ausdruck (null = zurück zur Regie) */
  closeup(who: 'npc' | 'player' | null, expr?: Expression, opts: { dist?: number; side?: number; speak?: number; gesture?: GestureKind } = {}) {
    if (!who) {
      closeup = null;
      if (layer) layer.el.style.display = '';
      return;
    }
    closeup = { who, dist: opts.dist ?? 0.62, side: opts.side ?? 0.25 };
    if (layer) layer.el.style.display = 'none';
    const m = who === 'npc' ? npc : player;
    if (expr) m.setExpression(expr);
    if (opts.speak) m.speak(opts.speak);
    if (opts.gesture) m.gesture(opts.gesture);
  },
  expressions: EXPRESSIONS,
  pause(on: boolean) {
    paused = on;
  },
  clearance: cameraClearance,
  /** Simulation ohne Echtzeit vorspulen (Figuren, Regie, Kamera), dann ein Bild zeichnen */
  step(sec: number, fps = 30) {
    const dt = 1 / fps;
    for (let t = 0; t < sec; t += dt) {
      player.update(dt, input);
      npc.update(dt, input);
      if (closeup) closeupCamera();
      else {
        gameCamera();
        director.update(dt, camera);
      }
    }
    renderer.render(scene, camera);
  },
  options() {
    return Array.from(document.querySelectorAll('.dlg__opt')).map((b) => (b as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
  },
};
