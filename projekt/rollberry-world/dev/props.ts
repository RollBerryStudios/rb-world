import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ITEMS } from '../src/data/items';
import { armsGeo } from '../src/engine/builders/figure_parts';
import { createHeightfield, type Heightfield } from '../src/world/heightfield';
import { createMaterialLibrary } from '../src/engine/builders/materials';
import { createBuildContext, finalizeBuildContext } from '../src/engine/builders/sink';
import { buildOutdoorProps } from '../src/engine/builders/props';
import { buildWorldObjects } from '../src/engine/builders/worldObjects';
import { buildInteriorArea } from '../src/engine/builders/interior';
import { createItemModel } from '../src/engine/builders/itemModel';
import type { BuiltArea, LightAnchor } from '../src/engine/types';

/**
 * Dev-Harness Teil B2:
 *   ?view=market|farm|cemetery|clearing|fisher   Außenrequisiten (+ &night=1, &b1=1 echte Gebäude von B1)
 *   ?interior=tavern|store|smithy|herbalist|temple|townhall|house_mahlstein|crypt  (+ &top=1 Draufsicht, &night=1)
 *   ?gallery=barrel:1,well,cart&cols=3&step=4&dist=9   einzelne Requisiten auf ebener Wiese
 *   ?arms=1&d=2                                  Waffen und Schilde der Figuren (d = Detailstufe)
 *   ?items=1                                     alle Gegenstandsmodelle
 *   &studio=1 Arbeitslicht im Innenraum   &hud=0 ohne Einblendungen
 *   &cam=x,y,z,tx,ty,tz  Kameraposition/-ziel   &open=1 Türen/Deckel offen, Amulett sichtbar
 */

const params = new URLSearchParams(location.search);
const info = document.getElementById('info')!;
if (params.get('hud') === '0') for (const id of ['info', 'nav']) document.getElementById(id)!.style.display = 'none';
const W = window.innerWidth;
const H = window.innerHeight;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, W / H, 0.05, 900);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const mats = createMaterialLibrary();
const night = params.has('night') ? Number(params.get('night') || 1) : 0;
const minute = night > 0.5 ? 23 * 60 : 11 * 60;
const open = params.get('open') === '1';

let area: BuiltArea | null = null;
let poolAnchors: LightAnchor[] = [];
const pool: THREE.PointLight[] = [];
const LIGHT_SCALE = Number(params.get('ls') ?? 3);
const LIGHT_DECAY = Number(params.get('decay') ?? 1.4);

function setCam(def: [number, number, number, number, number, number]) {
  const c = params.get('cam');
  const v = c ? c.split(',').map(Number) : def;
  camera.position.set(v[0], v[1], v[2]);
  controls.target.set(v[3], v[4], v[5]);
  controls.update();
}

function makePool(n: number) {
  for (let i = 0; i < n; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 10, LIGHT_DECAY);
    l.visible = false;
    scene.add(l);
    pool.push(l);
  }
}

function assignLights() {
  const p = camera.position;
  const cand = poolAnchors.filter((a) => !a.nightOnly || night > 0.3).filter((a) => !a.handle || area?.handles[a.handle]?.visible !== false);
  cand.sort((a, b) => a.pos.distanceToSquared(p) - b.pos.distanceToSquared(p));
  pool.forEach((l, i) => {
    const a = cand[i];
    if (!a) {
      l.visible = false;
      return;
    }
    l.visible = true;
    l.position.copy(a.pos);
    l.color.setHex(a.color);
    l.distance = a.distance * 1.3;
    l.userData.base = a.intensity * LIGHT_SCALE;
    l.userData.flicker = !!a.flicker;
    l.intensity = l.userData.base;
  });
}

// ───────────────────────────── Außenbereich ─────────────────────────────

function terrainMesh(hf: Heightfield): THREE.Mesh {
  const { positions, indices } = hf.triangulation();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  const col = new Float32Array(positions.length);
  const C: Record<string, string> = { grass: '#6a8a44', meadow: '#7a9a4c', road: '#8a7458', path: '#8a7a5a', cobble: '#8a8478', field: '#9a8450', water: '#4a6a72', forest: '#4a6234', rock: '#7a766c', sand: '#b8a882', farm: '#8a7048' };
  const c = new THREE.Color();
  for (let i = 0; i < positions.length / 3; i++) {
    const x = positions[i * 3];
    const z = positions[i * 3 + 2];
    c.set(C[hf.groundAt(x, z)] ?? '#6a8a44');
    c.multiplyScalar(0.92 + ((i * 7919) % 17) / 170);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

async function exterior(view: string) {
  const targets: Record<string, [number, number, number, number, number, number]> = {
    market: [16, 8.5, 17, 0, 1.2, 0],
    market2: [7, 3.2, 9, -3, 1.0, 1],
    stall: [-3.5, 2.6, 2.5, -8.5, 1.0, 5],
    stall2: [12.5, 2.4, 1.0, 8.5, 1.0, -5.5],
    farm: [-82, 5, 94, -96, 1.0, 104],
    farm2: [-112, 4, 104, -124, 1.2, 117],
    farm3: [-104, 4, 78, -114, 1.0, 88],
    cemetery: [-1, 5, -40, -10, 1.0, -49],
    clearing: [118, 8, -60, 105, 1.5, -76],
    fisher: [27, 3.5, 66, 22, 0.5, 78],
    smith: [30, 4, 24, 25, 0.8, 18],
    mill: [17, 3.5, -31, 21, 0.8, -38],
    road: [-6, 3, 18, -11, 1.2, 12],
    shrine: [66, 2.6, 4, 70, 1.0, 9],
    cart: [-56, 3, 63, -60, 0.8, 68],
    signs: [80, 3, 7, 84, 1.5, 2.8],
    lanterns: [-6, 4, 14, -11, 2, 10],
  };
  if (params.get('at')) {
    const [x, z, d] = params.get('at')!.split(',').map(Number);
    const dd = d || 6;
    targets.at = [x + dd * 0.8, dd * 0.55 + 0.6, z + dd * 0.8, x, 0.4, z];
  }
  const hf = createHeightfield(EICHENFURT.terrain);
  const t = targets[params.get('at') ? 'at' : view] ?? targets.market;
  const ty = hf.heightAt(t[3], t[5]);
  scene.background = new THREE.Color(night > 0.5 ? '#0c1424' : '#a8c4dc');
  scene.fog = new THREE.Fog(scene.background as THREE.Color, 90, 320);
  scene.add(terrainMesh(hf));
  const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#3a6a7a', roughness: 0.15, transparent: true, opacity: 0.8 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = EICHENFURT.terrain.waterLevel;
  scene.add(water);

  const ctx = createBuildContext(mats, hf);
  let b1 = false;
  if (params.get('b1') === '1') {
    try {
      const mod = await import('../src/engine/builders/buildings');
      mod.buildBuildings(EICHENFURT, ctx);
      b1 = true;
    } catch (err) {
      console.warn('B1 buildings nicht verfügbar', err);
    }
  }
  if (!b1) {
    // einfache Platzhalter für Gebäude
    const ph = new THREE.MeshLambertMaterial({ color: '#c8bca8' });
    for (const b of EICHENFURT.buildings) {
      const gy = hf.heightAt(b.pos[0], b.pos[1]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.size[0], 3 * b.floors, b.size[1]), ph);
      m.position.set(b.pos[0], gy + 1.5 * b.floors, b.pos[1]);
      m.rotation.y = b.rot;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }
  }
  const t0 = performance.now();
  buildOutdoorProps(EICHENFURT, ctx);
  buildWorldObjects(EICHENFURT, 'eichenfurt.exterior', ctx);
  area = finalizeBuildContext(ctx, 40);
  const ms = performance.now() - t0;
  scene.add(area.root);

  const sun = new THREE.DirectionalLight(night > 0.5 ? '#6a80b0' : '#fff2dc', night > 0.5 ? 0.35 : 2.6);
  sun.position.set(t[3] + 30, ty + 45, t[5] + 20);
  sun.target.position.set(t[3], ty, t[5]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -35;
  sc.right = sc.top = 35;
  sc.near = 1;
  sc.far = 150;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight(night > 0.5 ? '#2a3a5a' : '#c8dcf0', night > 0.5 ? '#1a1a14' : '#5a5040', night > 0.5 ? 0.35 : 1.1));
  poolAnchors = area.lights;
  makePool(8);
  setCam([t[0], t[1] + ty, t[2], t[3], t[4] + ty, t[5]]);
  return { ms, colliders: area.colliders.length, lights: area.lights.length, handles: Object.keys(area.handles).length };
}

// ───────────────────────────── Galerie einzelner Requisiten ─────────────────────────────

/** ?gallery=barrel:1,well,cart&cols=3&step=4&dist=9&yaw=0.6&h=0.9 – Requisiten auf ebener Wiese nebeneinander (typ:variante:drehung) */
function gallery(list: string) {
  const flat = { heightAt: () => 0, groundAt: () => 'grass', normalAt: () => new THREE.Vector3(0, 1, 0) } as unknown as Heightfield;
  const items = list.split(','), cols = Number(params.get('cols') ?? Math.min(3, items.length)), step = Number(params.get('step') ?? 4);
  const rows = Math.ceil(items.length / cols);
  const props = items.map((q, i) => {
    const [type, v, rot] = q.split(':');
    const x = ((i % cols) - (cols - 1) / 2) * step, z = (Math.floor(i / cols) - (rows - 1) / 2) * step;
    const line = type === 'fence' || type === 'hedge' || type === 'stone_wall';
    return { type, pos: [x, z], variant: Number(v ?? 0), rot: Number(rot ?? 0), color: params.get('color') ?? undefined, points: line ? [[x - step * 0.45, z], [x + step * 0.45, z]] : undefined };
  });
  const region = { ...EICHENFURT, props, readables: params.get('tablet') ? [{ kind: 'tablet', pos: props[0].pos }] : [] } as unknown as typeof EICHENFURT;
  const ctx = createBuildContext(mats, flat);
  const t0 = performance.now();
  buildOutdoorProps(region, ctx);
  area = finalizeBuildContext(ctx, 40);
  const ms = performance.now() - t0;
  scene.add(area.root);
  scene.background = new THREE.Color('#a8c4dc');
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: params.get('ground') ?? '#6f8a4a' }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const sun = new THREE.DirectionalLight('#fff2dc', 2.6);
  sun.position.set(14, 24, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  scene.add(ground, sun, new THREE.HemisphereLight('#c8dcf0', '#5a5040', 1.1));
  const d = Number(params.get('dist') ?? 9), yaw = Number(params.get('yaw') ?? 0.5), h = Number(params.get('h') ?? 0.8), el = Number(params.get('el') ?? 0.42);
  poolAnchors = area.lights;
  makePool(4);
  setCam([Math.sin(yaw) * d * Math.cos(el), h + d * Math.sin(el), Math.cos(yaw) * d * Math.cos(el), 0, h, 0]);
  let tris = 0;
  area.root.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && o.visible) tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; });
  return { ms, colliders: area.colliders.length, lights: area.lights.length, handles: Math.round(tris) };
}

// ───────────────────────────── Innenraum ─────────────────────────────

function interior(id: string) {
  const areaId = `eichenfurt.${id}`;
  const def = EICHENFURT.areas.find((a) => a.id === areaId)?.interior;
  if (!def) throw new Error(`unbekannter Innenraum ${id}`);
  scene.background = new THREE.Color('#050403');
  const t0 = performance.now();
  area = buildInteriorArea(EICHENFURT, areaId, mats);
  const ms = performance.now() - t0;
  scene.add(area.root);
  const amb: Record<string, [string, number]> = {
    tavern: ['#ffd8a8', 0.55], shop: ['#ffe0b8', 0.6], forge: ['#ffc8a0', 0.45], herbs: ['#e0f0c8', 0.55], temple: ['#dce4f0', 0.75], home: ['#ffe0b8', 0.55], hall: ['#ffe8c8', 0.6], crypt: ['#7a90c0', 0.5],
  };
  const [ac, ai] = amb[def.ambient] ?? ['#ffffff', 0.5];
  scene.add(new THREE.HemisphereLight(ac, '#3a2e24', ai * (night > 0.5 ? 0.45 : 1)));
  // &studio=1: neutrales Arbeitslicht zum Beurteilen der Modelle
  if (params.get('studio') === '1') {
    scene.add(new THREE.HemisphereLight('#ffffff', '#b8a890', 1.8));
    const key = new THREE.DirectionalLight('#fff2dc', 1.6);
    key.position.set(3, 6, 5);
    scene.add(key);
  }
  poolAnchors = area.lights;
  makePool(8);
  const [w, d] = def.size;
  if (params.get('top') === '1') {
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), def.height - 0.35)];
    setCam([0.01, Math.max(w, d) * 1.05, d * 0.35, 0, 0, 0]);
  } else {
    setCam([w * 0.18, Math.min(2.4, def.height - 0.5), d / 2 - 0.6, -w * 0.05, 1.1, -d * 0.2]);
  }
  if (open) {
    if (area.doors.exit) area.doors.exit.pivot.rotation.y = area.doors.exit.openAngle;
    for (const [k, o] of Object.entries(area.handles)) {
      const lid = o.getObjectByName('lid');
      if (lid && k.startsWith('chest')) {
        if (lid.userData.mode === 'slide') {
          lid.position.add(lid.userData.openOffset as THREE.Vector3);
          lid.rotation.y = lid.userData.openRotY ?? 0;
        } else lid.rotation.x = lid.userData.openRotX ?? -1.2;
      }
    }
    if (area.handles['temple.amulet']) area.handles['temple.amulet'].visible = true;
  }
  return { ms, colliders: area.colliders.length, lights: area.lights.length, handles: Object.keys(area.handles).length, doors: Object.keys(area.doors).join(',') };
}

// ───────────────────────────── Waffen ─────────────────────────────

/** ?arms=1&kinds=sword,mace&d=2 – Waffen und Nebenhand-Gegenstände der Figuren, aufrecht nebeneinander (d = Detailstufe) */
function arms() {
  const all = ITEMS.filter((i) => (i.slot === 'mainHand' || i.slot === 'offHand') && i.visual && i.visual.kind !== 'lute');
  const kinds = params.get('kinds')?.split(','), list = kinds ? all.filter((i) => kinds.includes(i.visual!.kind) || kinds.includes(i.id)) : all;
  const cols = Number(params.get('cols') ?? 11), sp = Number(params.get('sp') ?? 0.42), rowH = Number(params.get('rowh') ?? 1.75), d = Number(params.get('d') ?? 1) as 1 | 2;
  scene.background = new THREE.Color('#5c646c');
  const mk = (metal: boolean) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: metal ? 0.34 : 0.72, metalness: metal ? 0.75 : 0, envMapIntensity: metal ? 0.8 : 0.3 });
  const M = mk(true), V = mk(false), G = new THREE.MeshBasicMaterial({ vertexColors: true });
  let tris = 0;
  list.forEach((it, i) => {
    const v = it.visual!, a = armsGeo(v.kind, v.color, v.color2 ?? '#6a4a2a', v.color3 ?? '#b08a3a', d), g = new THREE.Group();
    for (const [geo, m] of [[a.metal, M], [a.matte, V], [a.glow, G]] as const) if (geo) { g.add(Object.assign(new THREE.Mesh(geo, m), { castShadow: true, receiveShadow: true })); tris += geo.index!.count / 3; }
    g.position.set((i % cols - (Math.min(cols, list.length) - 1) / 2) * sp, -Math.floor(i / cols) * rowH, 0);
    g.rotation.y = Number(params.get('ry') ?? (it.slot === 'offHand' ? -1.2 : -1.05));
    scene.add(g);
  });
  const sun = new THREE.DirectionalLight('#fff4e0', 1.9);
  sun.position.set(3, 5, 6);
  scene.add(sun, new THREE.HemisphereLight('#c8dcf0', '#5a5040', 0.35));
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
  const rows = Math.ceil(list.length / cols), y = Number(params.get('y') ?? 0.25) - ((rows - 1) * rowH) / 2, dist = Number(params.get('dist') ?? 6);
  setCam([0, y, dist, 0, y, 0]);
  return { count: list.length, tris };
}

// ───────────────────────────── Gegenstände ─────────────────────────────

function items() {
  scene.background = new THREE.Color('#2a2e34');
  // ?ids=a,b  Auswahl · ?from=0&n=20  Ausschnitt · ?cols= · ?sp= Abstand
  const ids = params.get('ids')?.split(','), from = Number(params.get('from') ?? 0), list = (ids ? ids.map((q) => ITEMS.find((i) => i.id === q)!) : ITEMS).slice(from, from + Number(params.get('n') ?? 999));
  const cols = Number(params.get('cols') ?? 9);
  const sp = Number(params.get('sp') ?? 0.8);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: '#5a6a4a', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  list.forEach((it, i) => {
    const m = createItemModel(it);
    const x = (i % cols) * sp - ((cols - 1) * sp) / 2;
    const z = Math.floor(i / cols) * sp - 3;
    m.position.set(x, 0, z);
    scene.add(m);
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 40;
    const c2 = cv.getContext('2d')!;
    c2.fillStyle = '#fff';
    c2.font = '22px monospace';
    c2.fillText(it.id, 4, 28);
    const sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false }));
    const ls = ids || params.has('n') ? sp / 0.8 : 1;
    sp2.scale.set(0.6 * ls, 0.095 * ls, 1);
    sp2.position.set(x + 0.08 * ls, 0.02, z + 0.36 * ls);
    scene.add(sp2);
  });
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.position.set(4, 8, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -8;
  sc.right = sc.top = 8;
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight('#c8dcf0', '#4a4030', 1.0));
  const rows = Math.ceil(list.length / cols), zm = ((rows - 1) * sp) / 2 - 3 + sp * 0.08, d = Number(params.get('dist') ?? (ids || params.has('n') ? Math.max(rows * 1.25, cols * 0.78) * sp : 0)), pt = Number(params.get('pitch') ?? 0.95);
  setCam(d ? [0, Math.sin(pt) * d, zm + Math.cos(pt) * d, 0, 0, zm] : [0, 5.2, 6.2, 0, 0, 0.6]);
  return { count: list.length };
}

function areaStats(a: BuiltArea) {
  let meshes = 0;
  let staticMeshes = 0;
  let tris = 0;
  a.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m as THREE.Mesh).isMesh && !(o as THREE.Points).isPoints) return;
    meshes++;
    if (o.parent?.name === 'static-merged') staticMeshes++;
    const g = (m as THREE.Mesh).geometry;
    const cnt = g.index ? g.index.count : g.getAttribute('position').count;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    tris += (cnt / 3) * inst;
  });
  return { areaMeshes: meshes, areaStatic: staticMeshes, areaTris: Math.round(tris) };
}

function colliderOverlay(a: BuiltArea) {
  const g = new THREE.Group();
  const mk = (tag?: string) => new THREE.LineBasicMaterial({ color: tag === 'wall' ? '#ff4040' : tag === 'fence' ? '#40ff40' : tag === 'furniture' ? '#40c0ff' : '#ffd040', depthTest: false });
  for (const c of a.colliders) {
    let geo: THREE.BufferGeometry;
    if (c.kind === 'box') geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(c.hw * 2, c.y1 - c.y0, c.hd * 2));
    else geo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(c.r, c.r, c.y1 - c.y0, 16));
    const l = new THREE.LineSegments(geo, mk(c.tag));
    l.position.set(c.x, (c.y0 + c.y1) / 2, c.z);
    if (c.kind === 'box') l.rotation.y = c.rot;
    l.renderOrder = 10;
    g.add(l);
  }
  const area = params.get('interior') ? `eichenfurt.${params.get('interior')}` : 'eichenfurt.exterior';
  const dot = new THREE.MeshBasicMaterial({ color: '#ff40ff', depthTest: false });
  for (const n of EICHENFURT.navNodes) {
    if (n.area !== area) continue;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), dot);
    m.position.set(n.pos[0], (n.y ?? 0) + 0.1, n.pos[1]);
    m.renderOrder = 11;
    g.add(m);
  }
  scene.add(g);
}

// ───────────────────────────── Start ─────────────────────────────

async function main() {
  let meta: Record<string, unknown> = {};
  try {
    if (params.get('arms')) meta = arms();
    else if (params.get('items')) meta = items();
    else if (params.get('interior')) meta = interior(params.get('interior')!);
    else if (params.get('gallery')) meta = gallery(params.get('gallery')!);
    else meta = await exterior(params.get('view') ?? 'market');
  } catch (err) {
    console.error(err);
    info.textContent = String(err);
    return;
  }
  await mats.ready;
  if (params.get('col') === '1' && area) colliderOverlay(area);
  if (area) meta = { ...meta, ...areaStats(area) };
  let last = performance.now();
  let frames = 0;
  let time = Number(params.get('t') ?? 3);
  const loop = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    controls.update();
    mats.update(night, minute);
    if (area) {
      if (frames % 20 === 0) assignLights();
      for (const l of pool) {
        if (!l.visible) continue;
        const b = l.userData.base as number;
        l.intensity = l.userData.flicker ? b * (0.88 + 0.08 * Math.sin(time * 13 + l.id) + 0.05 * Math.sin(time * 23.7 + l.id * 2)) : b;
      }
      area.update?.(dt, { time, minuteOfDay: minute, nightFactor: night, wind: 0.3, camera, playerPos: controls.target });
    }
    renderer.render(scene, camera);
    frames++;
    if (frames === 3) {
      const s = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ...meta };
      (window as unknown as { __stats: unknown }).__stats = s;
      console.log('[stats]', JSON.stringify(s));
      info.textContent = Object.entries(s).map(([k, v]) => `${k}: ${typeof v === 'number' ? Math.round(v * 10) / 10 : v}`).join('\n');
      (window as unknown as { __ready: boolean }).__ready = true;
    }
    requestAnimationFrame(loop);
  };
  loop();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

main();
