import * as THREE from 'three';
import { CharacterModel, type CharacterAction, type Expression } from '../src/engine/character';
import { B } from '../src/engine/character/rig';
import { setFigureWind } from '../src/engine/character/swing';
import type { GestureKind } from '../src/engine/character/gestures';
import { defaultAppearance } from '../src/data/races';
import { createCreatureModel, type CreatureAction } from '../src/engine/monsters';
import type { Appearance, EquipmentMap, MonsterModelKind, RaceId } from '../src/data/types';
import type { AnimActivity, AnimInput } from '../src/engine/types';

/**
 * Prüfbühne für Bewegung: EINE Figur, je Feld ein späterer Zeitpunkt desselben Ablaufs (Bildstreifen).
 *  /dev/motion.html?times=0,0.5,1&cols=3
 *  ?race=human&bt=f&hair=long&hc=%23…&beard=long  – Aussehen; &body=…&cloak=…&main=…&off=…&head=…  – Ausrüstung
 *  ?act=idle|walk|run|sit|…  &combat=1  &gest=point  &expr=happy  &conv=1
 *  ?script=stop@2,turn@1:3,jump@2,run@1,walk@1,look@1:1.2  – Ereignisse: Zeitpunkt[:Wert] (turn = Drehrate rad/s)
 *  &script=do:attack_melee@0 – Kampfaktion   ?monster=goblin_boss – Kreatur statt Figur
 *  ?view=full|upper|hands|head|cloak  &hand=L  &angle=…|&angles=…(je Feld)  &pitch=…  &dist=…  &detail=0|1|2
 *  ?warm=1  – Sekunden vor dem ersten Feld   &wind=4  – Wind (m/s)
 */
const P = new URLSearchParams(location.search);
const num = (k: string, d: number): number => Number(P.get(k) ?? d);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb4c6');
scene.add(new THREE.HemisphereLight('#dfe8f0', '#5a5040', 1.25));
const sun = new THREE.DirectionalLight('#fff2dc', 2.4);
sun.position.set(3, 6, 4.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -2.5;
sun.shadow.camera.right = sun.shadow.camera.top = 2.5;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight('#c8d8ff', 0.5);
fill.position.set(-8, 5, 6);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#6f7a52', roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const race = (P.get('race') ?? 'human') as RaceId, bt = (P.get('bt') ?? 'm') as 'm' | 'f';
const look: Appearance = { ...defaultAppearance(race, bt) };
if (P.get('hair')) look.hairStyle = P.get('hair') as Appearance['hairStyle'];
if (P.get('hc')) look.hairColor = P.get('hc')!;
if (P.get('beard')) look.beardStyle = P.get('beard') as Appearance['beardStyle'];
const eq: EquipmentMap = { body: P.get('body') ?? 'tunic_traveler', legs: P.get('legs') ?? 'trousers_wool', feet: P.get('feet') ?? 'boots_leather' };
for (const [k, s] of [['cloak', 'cloak'], ['head', 'head'], ['main', 'mainHand'], ['off', 'offHand']] as const) if (P.get(k)) (eq as Record<string, string>)[s] = P.get(k)!;
const model = new CharacterModel(look, eq, { castShadow: true, detail: num('detail', 2) as 0 | 1 | 2 });
// ?monster=goblin_boss – statt der Figur eine Kreatur auf demselben Skelett
const beast = P.get('monster') ? createCreatureModel(P.get('monster') as MonsterModelKind, { seed: 0.3 }) : null;
if (beast) {
  beast.setDetailTier?.(num('detail', 2) as 0 | 1 | 2, true);
}
const root = beast ? beast.root : model.root;
scene.add(root);
const input: AnimInput = { speed: 0, running: false, airborne: false, activity: 'idle' };
function act(a: string): void {
  input.speed = a === 'walk' ? 1.4 : a === 'run' ? 5.2 : 0;
  input.running = a === 'run';
  input.airborne = a === 'jump';
  input.activity = a === 'walk' || a === 'run' || a === 'jump' ? 'idle' : (a as AnimActivity);
}
const first = P.get('act') ?? 'idle';
act(first);
if (['sit', 'drink', 'read'].includes(first) && !P.get('stand')) {
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.45), new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.8 }));
  seat.position.set(0, 0.225, -0.05);
  seat.castShadow = seat.receiveShadow = true;
  scene.add(seat);
  model.root.position.y = 0.45;
  model.seatHeight = 0.45;
}
if (P.get('expr')) model.setExpression(P.get('expr') as Expression, 1);
if (P.get('combat')) model.setCombatStance(true);
if (P.get('conv')) model.setConversation(true);
if (P.get('gest')) model.gesture(P.get('gest') as GestureKind);
const events = (P.get('script') ?? '').split(',').filter(Boolean).map((e) => {
  const [what, at] = e.split('@');
  const [t, v] = at.split(':').map(Number);
  // Zeitpunkte zählen ab dem ersten Feld
  return { what, t: t + num('warm', 1.5), v: v ?? 1, done: false };
});
setFigureWind(1, 0.3, num('wind', 0));

let t = 0, turn = 0;
const DT = 1 / 60;
const target = new THREE.Vector3();
function step(): void {
  for (const e of events) {
    if (e.done || t < e.t) continue;
    e.done = true;
    if (e.what === 'turn') turn = e.v;
    else if (e.what === 'stop') act('idle');
    else if (e.what === 'look') input.lookAt = target.set(Math.sin(e.v) * 3, 1.5, Math.cos(e.v) * 3);
    else if (e.what.startsWith('gest')) model.gesture(e.what.slice(5) as GestureKind || undefined);
    else if (e.what.startsWith('do:')) beast ? beast.play(e.what.slice(3) as CreatureAction) : model.playAction(e.what.slice(3) as CharacterAction);
    else act(e.what);
  }
  root.rotation.y += turn * DT;
  if (beast) beast.update(DT, { speed: input.speed, running: input.running, combat: !!P.get('combat') });
  else model.update(DT, input);
  t += DT;
}
const times = (P.get('times') ?? '0').split(',').map(Number);
const cols = num('cols', times.length), rows = Math.ceil(times.length / cols);
const cw = innerWidth / cols, ch = innerHeight / rows;
const cam = new THREE.PerspectiveCamera(22, cw / ch, 0.02, 80);
const angles = P.get('angles')?.split(',').map(Number);
for (let t0 = 0; t0 < num('warm', 1.5); t0 += DT) step();
const start = t;
renderer.setScissorTest(true);
let html = '';
const mesh = (): THREE.SkinnedMesh => root.getObjectByName(beast ? 'creature-mesh' : 'character-mesh') as THREE.SkinnedMesh;
const at = (b: number): THREE.Vector3 => {
  const o = mesh().skeleton.bones[b];
  o.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
};
times.forEach((tt, i) => {
  while (t - start < tt - 1e-6) step();
  const x = (i % cols) * cw, y = innerHeight - (Math.floor(i / cols) + 1) * ch;
  renderer.setViewport(x, y, cw, ch);
  renderer.setScissor(x, y, cw, ch);
  const d = beast ? { height: beast.dims.height, shoulderHeight: beast.dims.eyeHeight * 0.88 } : model.dims, y0 = root.position.y;
  const view = P.get('view') ?? 'full';
  let dist = d.height * 2.75;
  const c = new THREE.Vector3(0, y0 + d.height * 0.52, 0);
  if (view === 'upper') { c.y = y0 + d.shoulderHeight - 0.05 * d.height; dist = d.height * 1.45; }
  else if (view === 'head') { c.copy(at(B.HEAD)); dist = d.height * 0.95; }
  else if (view === 'cloak') { c.y = y0 + d.height * 0.42; dist = d.height * 2.4; }
  else if (view === 'hands') { c.copy(at(P.get('hand') === 'L' ? B.PROP_L : B.PROP_R)); dist = 0.46 * Math.pow(d.height / 1.78, 0.7); }
  dist *= num('dist', 1);
  // Blickwinkel relativ zur Figur (dreht mit, außer ?fix=1)
  const a = (angles ? angles[i % angles.length] : num('angle', 0.4)) + (P.get('fix') ? 0 : root.rotation.y);
  const p = num('pitch', 0.12);
  cam.position.set(c.x + Math.sin(a) * dist * Math.cos(p), c.y + dist * Math.sin(p), c.z + Math.cos(a) * dist * Math.cos(p));
  cam.lookAt(c);
  renderer.render(scene, cam);
  html += `<div class="lbl" style="left:${x + 5}px;top:${innerHeight - y - ch + 3}px">${tt.toFixed(2)} s</div>`;
});
document.getElementById('labels')!.innerHTML = html;
(window as unknown as { __ready: boolean }).__ready = true;
