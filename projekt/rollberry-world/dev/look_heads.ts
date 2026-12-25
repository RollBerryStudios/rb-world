import * as THREE from 'three';
import { CharacterModel, type Expression } from '../src/engine/character';
import { computeBody } from '../src/engine/character/proportions';
import { resolveOutfit } from '../src/engine/character/outfit';
import { MeshBuilder, skin1 } from '../src/engine/character/meshBuilder';
import { buildHead } from '../src/engine/character/head';
import {
  buildAmulet, buildArms, buildCloak, buildFeet, buildGarmentExtras, buildHands, buildLegs, buildNeck, buildSkirt, buildTail, buildTorso,
  makeCtx, tailPath,
} from '../src/engine/character/body';
import { B } from '../src/engine/character/rig';
import { defaultAppearance, RACES } from '../src/data/races';
import { NPCS } from '../src/data/npcs';
import type { Appearance, EquipmentMap, RaceId } from '../src/data/types';
import type { AnimActivity, AnimInput } from '../src/engine/types';

/**
 * Prüfbühne für Köpfe je Detailstufe (Rolle F1).
 *  /dev/look_heads.html?detail=2           – Nahaufnahmen aller Völker (m/w) in der feinen Stufe
 *  ?detail=0|1|2                           – Detailstufe des Neuaufbaus (MeshBuilder.detail)
 *  ?set=races|variants|hats|npc            – Auswahl
 *  ?only=dwarf  ?angle=0.4  ?cols=5  ?t=1.5 ?expr=happy ?act=sleep ?speak=1 ?dist=1
 * Die Figuren werden als CharacterModel gebaut (Skelett, Animator); das Netz wird danach mit der gewünschten
 * Detailstufe neu erzeugt (gleiche Knochen, da die Gesichtsknoten nicht von der Stufe abhängen).
 */

const params = new URLSearchParams(location.search);
const detail = Number(params.get('detail') ?? 2) as 0 | 1 | 2;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fb4c6');
scene.add(new THREE.HemisphereLight('#dfe8f0', '#5a5040', 1.25));
const sun = new THREE.DirectionalLight('#fff2dc', 2.4);
sun.position.set(6, 12, 9);
scene.add(sun);
const fill = new THREE.DirectionalLight('#c8d8ff', 0.5);
fill.position.set(-8, 5, 6);
scene.add(fill);

interface Entry {
  model: CharacterModel;
  label: string;
  input: AnimInput;
  tris: [number, number, number];
}
const entries: Entry[] = [];

function app(race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}): Appearance {
  const base = defaultAppearance(race, bt);
  return { ...base, ...over, raceOptions: { ...base.raceOptions, ...(over.raceOptions ?? {}) } };
}

/** Kopf-Dreiecke je Stufe */
function headTris(a: Appearance, eq: EquipmentMap): [number, number, number] {
  const out: number[] = [];
  for (const d of [0, 1, 2] as const) {
    const bs = computeBody(a);
    const o = resolveOutfit(eq);
    const mb = new MeshBuilder();
    mb.detail = d;
    buildHead(mb, bs, o.head ? { kind: o.head.kind, c1: o.head.c1, c2: o.head.c2, c3: o.head.c3 } : null);
    out.push(mb.triangleCount());
  }
  return out as [number, number, number];
}

/** Netz der Figur mit Detailstufe d neu aufbauen (wie CharacterModel.build, ohne Gegenstände) */
function rebuild(model: CharacterModel, a: Appearance, eq: EquipmentMap, d: 0 | 1 | 2): void {
  const mesh = model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh | undefined;
  if (!mesh) return;
  const bs = computeBody(a);
  const outfit = resolveOutfit(eq);
  const mb = new MeshBuilder();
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
  void skin1;
  const geo = mb.build();
  geo.boundingSphere = mesh.geometry.boundingSphere?.clone() ?? null;
  geo.boundingBox = mesh.geometry.boundingBox?.clone() ?? null;
  mesh.geometry.dispose();
  mesh.geometry = geo;
}

function add(a: Appearance, eq: EquipmentMap, x: number, z: number, act: string, label: string): void {
  const model = new CharacterModel(a, eq, {});
  rebuild(model, a, eq, detail);
  const input: AnimInput = { speed: 0, running: false, airborne: false, activity: act as AnimActivity };
  model.root.position.set(x, 0, z);
  const expr = params.get('expr');
  if (expr) model.setExpression(expr as Expression, 1);
  if (params.get('speak')) model.speak(1000);
  if (params.get('conv')) model.setConversation(true);
  scene.add(model.root);
  entries.push({ model, label, input, tris: headTris(a, eq) });
}

type Setup = { race: RaceId; bt: 'm' | 'f'; over?: Partial<Appearance>; eq: EquipmentMap };
const S = (race: RaceId, bt: 'm' | 'f', over: Partial<Appearance> = {}, eq: EquipmentMap = { body: 'shirt_plain' }): Setup => ({ race, bt, over, eq });
const RACESET: Setup[] = [
  S('human', 'm', { beardStyle: 'short', hairStyle: 'short', raceOptions: { scar: 'cheek' } }, { body: 'tunic_traveler' }),
  S('human', 'f', { hairStyle: 'ponytail', hairColor: '#9a3a1e', raceOptions: { freckles: 0.8 } }, { body: 'tunic_peasant' }),
  S('high_elf', 'm', { hairStyle: 'long', hairColor: '#e8d29a', raceOptions: { circlet: 'line' } }, { body: 'robe_scholar' }),
  S('high_elf', 'f', { hairStyle: 'braid', hairColor: '#d9d9e0', raceOptions: { earLength: 1.3 } }, { body: 'vestment_temple' }),
  S('wood_elf', 'm', { hairStyle: 'wild', hairColor: '#4a6a2a', raceOptions: { facepaint: 'stripes', paintColor: '#7a2a1a' } }, { body: 'jerkin_ranger' }),
  S('wood_elf', 'f', { hairStyle: 'long', hairColor: '#c25a2a', raceOptions: { facepaint: 'leaves' } }, { body: 'dress_green' }),
  S('dwarf', 'm', { beardStyle: 'braided', hairStyle: 'bald', hairColor: '#c25a2a', raceOptions: { beardLength: 1.4, beardRings: 'gold' } }, { body: 'tunic_artisan' }),
  S('dwarf', 'f', { hairStyle: 'braid', hairColor: '#7a3a1e' }, { body: 'chainmail' }),
  S('halfling', 'm', { hairStyle: 'curly', hairColor: '#5a3a22' }, { body: 'tunic_peasant' }),
  S('halfling', 'f', { hairStyle: 'bun', hairColor: '#b07a43', raceOptions: { cheeks: 1 } }, { body: 'dress_blue' }),
  S('gnome', 'm', { hairStyle: 'wild', hairColor: '#e6e6e0', beardStyle: 'mustache', raceOptions: { goggles: 'brass', noseSize: 1.4 } }, { body: 'doublet_fine' }),
  S('gnome', 'f', { hairStyle: 'mohawk', hairColor: '#e86a9a', raceOptions: { earSize: 1.3 } }, { body: 'gambeson' }),
  S('half_elf', 'm', { hairStyle: 'long', hairColor: '#8c8c8c', beardStyle: 'goatee' }, { body: 'jerkin_ranger' }),
  S('half_elf', 'f', { hairStyle: 'braid', hairColor: '#d6b06a', raceOptions: { freckles: 0.5 } }, { body: 'dress_green' }),
  S('orc', 'm', { hairStyle: 'mohawk', beardStyle: 'stubble', raceOptions: { warpaint: 'jaw', tuskLength: 1.4 } }, { body: 'leather_armor' }),
  S('orc', 'f', { hairStyle: 'topknot', raceOptions: { warpaint: 'eyes', scar: 'brow' } }, { body: 'tunic_artisan' }),
  S('tiefling', 'm', { hairStyle: 'short', hairColor: '#1c1410', beardStyle: 'goatee', raceOptions: { hornStyle: 'ram', eyeGlow: 'glow' } }, { body: 'robe_elder' }),
  S('tiefling', 'f', { hairStyle: 'long', hairColor: '#2a1a3a', skin: '#5a3a7a', raceOptions: { hornStyle: 'swept', eyeGlow: 'none', hornColor: '#d8c8b0' } }, { body: 'robe_scholar' }),
  S('dragonborn', 'm', { skin: '#a83a2a', raceOptions: { crest: 'spikes' } }, { body: 'chainmail' }),
  S('dragonborn', 'f', { skin: '#2a5aa8', raceOptions: { crest: 'frill', hornStyle: 'crown', bellyColor: '#c8c8c0' } }, { body: 'gambeson' }),
];
const VARIANTS: Setup[] = [
  S('human', 'm', { beardStyle: 'full', hairStyle: 'curly', raceOptions: { scar: 'brow' } }),
  S('human', 'm', { beardStyle: 'mustache', hairStyle: 'bald', raceOptions: { freckles: 1 } }),
  S('human', 'f', { hairStyle: 'bun', hairColor: '#e8d29a', raceOptions: { scar: 'cheek', freckles: 0.4 } }),
  S('human', 'f', { hairStyle: 'wild', hairColor: '#1c1410', facePreset: 'h3' }),
  S('human', 'm', { hairStyle: 'cropped', beardStyle: 'stubble', facePreset: 'h2' }),
  S('high_elf', 'm', { hairStyle: 'topknot', raceOptions: { earLength: 0.6, circlet: 'dot' } }),
  S('high_elf', 'f', { hairStyle: 'ponytail', raceOptions: { earLength: 1.4, circlet: 'none' }, facePreset: 'he2' }),
  S('wood_elf', 'm', { hairStyle: 'short', raceOptions: { facepaint: 'leaves', paintColor: '#d8d0b0', earLength: 1.3 } }),
  S('wood_elf', 'f', { hairStyle: 'braid', raceOptions: { facepaint: 'stripes', paintColor: '#2a3a5a', earLength: 0.7 } }),
  S('dwarf', 'm', { beardStyle: 'long', hairStyle: 'long', hairColor: '#8c8c8c', raceOptions: { beardLength: 1.6, beardRings: 'iron' } }),
  S('dwarf', 'm', { beardStyle: 'forked', hairStyle: 'wild', hairColor: '#1c1410', raceOptions: { beardLength: 0.5, beardRings: 'gold' } }),
  S('dwarf', 'm', { beardStyle: 'full', hairStyle: 'topknot', raceOptions: { beardRings: 'none' }, facePreset: 'dw2' }),
  S('dwarf', 'f', { beardStyle: 'short', hairStyle: 'bald', facePreset: 'dw3' }),
  S('dwarf', 'm', { beardStyle: 'mustache', hairStyle: 'short', raceOptions: { beardRings: 'gold' } }),
  S('halfling', 'm', { hairStyle: 'long', beardStyle: 'stubble', raceOptions: { cheeks: 0 } }),
  S('halfling', 'f', { hairStyle: 'ponytail', raceOptions: { cheeks: 1 }, facePreset: 'ha3' }),
  S('gnome', 'm', { hairStyle: 'bald', beardStyle: 'full', raceOptions: { noseSize: 0.7, earSize: 0.7, goggles: 'none' } }),
  S('gnome', 'f', { hairStyle: 'bun', hairColor: '#5a8ad8', raceOptions: { noseSize: 1.5, earSize: 1.4, goggles: 'brass' } }),
  S('gnome', 'm', { hairStyle: 'curly', hairColor: '#6ac86a', beardStyle: 'goatee', facePreset: 'gn4' }),
  S('half_elf', 'm', { hairStyle: 'ponytail', beardStyle: 'short', raceOptions: { earLength: 1.3, freckles: 0.9 } }),
  S('half_elf', 'f', { hairStyle: 'curly', raceOptions: { earLength: 0.6 }, facePreset: 'hf2' }),
  S('orc', 'm', { hairStyle: 'long', beardStyle: 'goatee', raceOptions: { tuskLength: 0.4, warpaint: 'eyes', scar: 'cheek' } }),
  S('orc', 'm', { hairStyle: 'braid', beardStyle: 'short', raceOptions: { tuskLength: 1.6, warpaint: 'none' }, facePreset: 'or3' }),
  S('orc', 'f', { hairStyle: 'mohawk', hairColor: '#5a3a22', raceOptions: { warpaint: 'jaw' } }),
  S('tiefling', 'm', { hairStyle: 'cropped', raceOptions: { hornStyle: 'straight', hornColor: '#8a7a6a', eyeGlow: 'none' } }),
  S('tiefling', 'f', { hairStyle: 'bun', skin: '#3a4a7a', raceOptions: { hornStyle: 'crown', hornColor: '#d8c8b0', eyeGlow: 'glow' } }),
  S('tiefling', 'm', { hairStyle: 'wild', skin: '#c86a5a', raceOptions: { hornStyle: 'swept', hornColor: '#3a2a4a' } }),
  S('tiefling', 'f', { hairStyle: 'braid', skin: '#d8a890', raceOptions: { hornStyle: 'ram', hornColor: '#4a3a30' } }),
  S('dragonborn', 'm', { skin: '#c8962a', raceOptions: { hornStyle: 'ram', snoutLength: 0.7, crest: 'none', bellyColor: '#a8a080' } }),
  S('dragonborn', 'f', { skin: '#6a3a8a', raceOptions: { hornStyle: 'swept', crest: 'frill', bellyColor: '#d8b878' }, facePreset: 'db2' }),
];
const HATS: Setup[] = [
  S('human', 'm', { hairStyle: 'long', beardStyle: 'full' }, { body: 'shirt_plain', head: 'helm_iron' }),
  S('human', 'f', { hairStyle: 'curly' }, { body: 'shirt_plain', head: 'hat_feather' }),
  S('dwarf', 'm', { hairStyle: 'wild', beardStyle: 'long' }, { body: 'shirt_plain', head: 'cap_wool' }),
  S('halfling', 'f', { hairStyle: 'long' }, { body: 'shirt_plain', head: 'kerchief' }),
  S('high_elf', 'f', { hairStyle: 'long' }, { body: 'shirt_plain', head: 'circlet_silver' }),
  S('wood_elf', 'm', { hairStyle: 'ponytail' }, { body: 'shirt_plain', head: 'hood_green' }),
  S('orc', 'm', { hairStyle: 'mohawk' }, { body: 'shirt_plain', head: 'helm_iron' }),
  S('gnome', 'f', { hairStyle: 'bun' }, { body: 'shirt_plain', head: 'hat_feather' }),
  S('tiefling', 'm', { hairStyle: 'wild', raceOptions: { hornStyle: 'ram' } }, { body: 'shirt_plain', head: 'cap_wool' }),
  S('half_elf', 'f', { hairStyle: 'braid' }, { body: 'shirt_plain', head: 'hood_green' }),
];

const FOCUS: Setup[] = [
  S('human', 'm', { beardStyle: 'short', hairStyle: 'short' }),
  S('human', 'f', { hairStyle: 'long', hairColor: '#8a5a32' }),
  S('high_elf', 'f', { hairStyle: 'braid', hairColor: '#e8d29a' }),
  S('dwarf', 'm', { beardStyle: 'braided', hairStyle: 'bald', hairColor: '#c25a2a', raceOptions: { beardRings: 'gold' } }),
  S('halfling', 'm', { hairStyle: 'curly', hairColor: '#5a3a22' }),
  S('orc', 'f', { hairStyle: 'long', hairColor: '#3b2516' }),
];
const set = params.get('set') ?? 'races';
const only = params.get('only');
const act = params.get('act') ?? 'idle';
if (set === 'npc') {
  NPCS.forEach((n, i) => add(n.appearance, n.equipment, (i % 10) * 3, Math.floor(i / 10) * 3, act, n.name.split(' ')[0]));
} else {
  const list = (set === 'variants' ? VARIANTS : set === 'hats' ? HATS : set === 'focus' ? FOCUS : RACESET).filter((s) => !only || s.race === only);
  list.forEach((s, i) => {
    const race = RACES.find((r) => r.id === s.race)!;
    add(app(s.race, s.bt, s.over), s.eq, (i % 10) * 3, Math.floor(i / 10) * 3, act, `${race.name} (${s.bt})`);
  });
}

// ───────────── Schleife ─────────────

let simTime = 0;
function step(dt: number): void {
  simTime += dt;
  for (const e of entries) e.model.update(dt, e.input);
}

const labels = document.getElementById('labels')!;
const info = document.getElementById('info')!;
const cam = new THREE.PerspectiveCamera(22, 1, 0.02, 50);
function render(): void {
  const w = window.innerWidth, h = window.innerHeight;
  const cols = Number(params.get('cols') ?? 5);
  const rows = Math.ceil(entries.length / cols);
  const cw = w / cols, ch = h / rows;
  const angle = Number(params.get('angle') ?? 0.35);
  const pitch = Number(params.get('pitch') ?? 0.08);
  const distK = Number(params.get('dist') ?? 1);
  renderer.setScissorTest(true);
  let html = '';
  entries.forEach((e, i) => {
    const cx = (i % cols) * cw;
    const cy = h - (Math.floor(i / cols) + 1) * ch;
    renderer.setViewport(cx, cy, cw, ch);
    renderer.setScissor(cx, cy, cw, ch);
    cam.aspect = cw / ch;
    const d = e.model.dims;
    const tgt = new THREE.Vector3(e.model.root.position.x, e.model.root.position.y + d.eyeHeight - 0.02 * d.height, e.model.root.position.z);
    const dist = (0.36 + d.height * 0.22) * distK;
    cam.position.set(tgt.x + Math.sin(angle) * dist, tgt.y + dist * pitch, tgt.z + Math.cos(angle) * dist);
    cam.lookAt(tgt);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    html += `<div class="lbl" style="left:${cx + 4}px;top:${h - cy - ch + 3}px">${e.label} · ${e.tris.join(' / ')}</div>`;
  });
  renderer.setScissorTest(false);
  labels.innerHTML = html;
  const mx = [0, 1, 2].map((q) => Math.max(...entries.map((e) => e.tris[q])));
  info.textContent = `Detail ${detail} · t=${simTime.toFixed(2)}s · Kopf-Dreiecke max fern/mittel/fein ${mx.join(' / ')} · Drawcalls ${renderer.info.render.calls}`;
}

const fixedT = Number(params.get('t') ?? 1.5);
const dt = 1 / 30;
for (let q = 0; q < Math.round(fixedT / dt); q++) step(dt);
// Prüfhilfen: Lider (?lid=0.88 = geschlossen) bzw. Kiefer (?jaw=0.14) nach der Simulation fest setzen
const lidP = params.get('lid');
const jawP = params.get('jaw');
if (lidP || jawP) {
  for (const e of entries) {
    const mesh = e.model.root.getObjectByName('character-mesh') as THREE.SkinnedMesh | undefined;
    if (!mesh) continue;
    if (lidP) mesh.skeleton.bones[B.LIDS].quaternion.setFromEuler(new THREE.Euler(Number(lidP), 0, 0));
    if (jawP) mesh.skeleton.bones[B.JAW].quaternion.setFromEuler(new THREE.Euler(Number(jawP), 0, 0));
    e.model.freeze.dirty = true;
  }
}
render();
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
