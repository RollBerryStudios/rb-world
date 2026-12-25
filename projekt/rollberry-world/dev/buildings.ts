import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { createHeightfield } from '../src/world/heightfield';
import { createMaterialLibrary } from '../src/engine/builders/materials';
import { createBuildAtlasShell, setActiveBuildAtlas } from '../src/engine/builders/atlas';
import { extractAtlasData } from '../src/engine/builders/atlasData';
import { createBuildContext, finalizeBuildContext } from '../src/engine/builders/sink';
import { buildBuildings } from '../src/engine/builders/buildings';
import { buildDecks } from '../src/engine/builders/bridge';
import { buildRuin } from '../src/engine/builders/ruin';
import { buildBackdrop } from '../src/engine/builders/backdrop';
import type { AreaUpdateContext } from '../src/engine/types';

/**
 * Dev-Harness Teil B1: Gelände (einfach), alle Gebäude, Brücke/Steg, Ruine, Fernkulisse.
 * URL-Parameter: ?view=market|temple|mill|ruin|bridge|farm|castle|tavern|smithy|townhall|overview|pier|tower|stable|granary
 *                &night=1  &cam=x,y,z&target=x,y,z  &fov=50  &props=1 (B2-Requisiten, falls vorhanden)  &colliders=1
 */
const params = new URLSearchParams(location.search);
const night = params.get('night') === '1';
const info = document.getElementById('info')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = night ? 1.0 : 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const skyCol = night ? new THREE.Color('#0d1424') : new THREE.Color('#a8c4dc');
scene.background = skyCol;
scene.fog = new THREE.Fog(night ? 0x0d1424 : 0xb4c8da, night ? 40 : 160, night ? 420 : 900);

const camera = new THREE.PerspectiveCamera(Number(params.get('fov') ?? 50), window.innerWidth / window.innerHeight, 0.2, 2500);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const hf = createHeightfield(EICHENFURT.terrain);

// ── Gelände
{
  const { positions, indices } = hf.triangulation();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeVertexNormals();
  const n = positions.length / 3;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const k = hf.groundAt(x, z);
    switch (k) {
      case 'road': c.set('#8a7a5e'); break;
      case 'path': c.set('#8e8062'); break;
      case 'cobble': c.set('#8a8580'); break;
      case 'sand': c.set('#b8a880'); break;
      case 'water': c.set('#5a5a48'); break;
      case 'field': c.set('#8a7a40'); break;
      case 'rock': c.set('#7a766e'); break;
      case 'forest': c.set('#3e5a2c'); break;
      case 'meadow': c.set('#6a8a3a'); break;
      default: c.set('#5e8436');
    }
    c.multiplyScalar(0.9 + Math.min(0.2, Math.max(-0.2, (y - 1) * 0.01)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  m.receiveShadow = true;
  scene.add(m);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(480, 480), new THREE.MeshStandardMaterial({ color: '#3e6a80', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = EICHENFURT.terrain.waterLevel;
  scene.add(water);
}

// ── Licht
const sun = new THREE.DirectionalLight(night ? 0x8090c0 : 0xfff0d8, night ? 0.35 : 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera as THREE.OrthographicCamera;
sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 300;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(night ? 0x304060 : 0xc8dcf0, night ? 0x10141a : 0x5a5040, night ? 0.35 : 1.1);
scene.add(hemi);

// ── Bauen
const mats = createMaterialLibrary();
// wie im Spiel (World): gemeinsames Atlas-Material, Pixel folgen aus dem Textur-Worker; `atlas=0` schaltet ab
let texReady = mats.ready;
if (params.get('atlas') !== '0') {
  const shell = createBuildAtlasShell(mats.texturePairs);
  setActiveBuildAtlas(shell);
  texReady = mats.ready.then(() => {
    type Src = CanvasImageSource & { width: number; height: number };
    const data = mats.atlasData ?? extractAtlasData(mats.texturePairs.map((p) => ({ map: p.map.image as Src, bump: p.bump.image as Src })));
    if (data) shell.fill(data);
  });
}
const t0 = performance.now();
const ctx = createBuildContext(mats, hf);
ctx.groundAt = (x, z) => hf.heightAt(x, z);
const only = params.get('only');
if (!only || only === 'buildings') buildBuildings(EICHENFURT, ctx);
const tB = performance.now();
if (!only || only === 'decks') buildDecks(EICHENFURT, ctx);
if (!only || only === 'ruin') buildRuin(EICHENFURT, ctx);
if (!only || only === 'backdrop') buildBackdrop(EICHENFURT, ctx);
if (params.get('props') === '1') {
  const mods = import.meta.glob('../src/engine/builders/props.ts', { eager: true }) as Record<string, { buildOutdoorProps?: (r: typeof EICHENFURT, c: typeof ctx) => void }>;
  for (const m of Object.values(mods)) m.buildOutdoorProps?.(EICHENFURT, ctx);
}
const area = finalizeBuildContext(ctx, 40);
const t1 = performance.now();
scene.add(area.root);
mats.update(night ? 1 : 0, night ? 21 * 60 : 12 * 60);

// Kollider-Visualisierung
if (params.get('colliders') === '1') {
  const mat = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
  for (const c of area.colliders) {
    const h = Math.min(30, c.y1 - c.y0);
    const geo = c.kind === 'box' ? new THREE.BoxGeometry(c.hw * 2, h, c.hd * 2) : new THREE.CylinderGeometry(c.r, c.r, h, 12);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(c.x, c.y0 + h / 2, c.z);
    if (c.kind === 'box') m.rotation.y = c.rot;
    scene.add(m);
  }
}

// Anker sichtbar machen (Rauch = weiß, Licht = Farbe des Ankers)
if (params.get('anchors') === '1') {
  for (const sm of area.smoke) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.25 * sm.scale, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    m.position.copy(sm.pos);
    scene.add(m);
  }
  for (const l of area.lights) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: l.color }));
    m.position.copy(l.pos);
    scene.add(m);
  }
}
if (params.get('glow') === '1') {
  for (const id of ['rune.moon', 'rune.river', 'rune.oak']) {
    const g = area.handles[id]?.getObjectByName('glow');
    if (g) g.visible = true;
  }
}
if (params.get('seal') === 'open') {
  if (area.handles['ruin.seal.closed']) area.handles['ruin.seal.closed'].visible = false;
  if (area.handles['ruin.seal.open']) area.handles['ruin.seal.open'].visible = true;
}
if (params.get('doors') === 'open') {
  for (const d of Object.values(area.doors)) d.pivot.rotation.y = d.openAngle;
}

// Nachts: Lichtanker als echte Punktlichter (max. 8 nächste zum Ziel)
const pointLights: THREE.PointLight[] = [];
for (let i = 0; i < 8; i++) {
  const l = new THREE.PointLight(0xffaa66, 0, 10, 2);
  scene.add(l);
  pointLights.push(l);
}

// ── Kamera-Voreinstellungen
const views: Record<string, [number[], number[]]> = {
  overview: [[55, 60, 75], [0, 0, -5]],
  market: [[7, 2.8, 9], [-8, 4, -16]],
  tavern: [[-3, 3.2, -6], [-9, 4, -22]],
  store: [[9, 3.5, -5], [18, 4, -15]],
  smithy: [[8, 4, 6], [17, 2.5, 16]],
  townhall: [[-17, 5, -6], [-31, 5, -21]],
  temple: [[20, 8, -26], [3, 7, -50]],
  temple_front: [[6, 3, -30], [4, 8, -46]],
  mill: [[46, 7, -30], [31, 3, -40]],
  bridge: [[50, 5, 24], [46, 1.5, 6]],
  pier: [[30, 4, 88], [22, 0.5, 77]],
  tower: [[28, 4, 4], [33, 6, -4]],
  ruin: [[112, 22, -118], [128, 8, -140]],
  ruin_close: [[124.5, 10.2, -132], [129, 8.6, -143]],
  brambles: [[135.5, 9.6, -140.5], [137.6, 8.6, -146]],
  farm: [[-84, 12, 124], [-104, 2, 104]],
  stable: [[-46, 4, 2], [-50, 2, 15]],
  granary: [[-40, 4, -6], [-47, 2, -13]],
  houses: [[-12, 6, 40], [-4, 3, 28]],
  castle: [[0, 4, 0], [-150, 125, -300]],
  west: [[-20, 4, 10], [-34, 3, 30]],
  herbalist: [[-21, 3, 5], [-28, 2.5, 14]],
  baecker: [[-14, 4, -36], [-25, 3, -48]],
  farmhouse: [[-94, 4, 90], [-110, 3, 98]],
  barn: [[-94, 4, 100], [-100, 3.5, 114]],
  thorgrim: [[28, 3, 10], [33, 2.5, 21]],
  fisher: [[22, 3.5, 70], [14, 2.5, 77]],
  far: [[160, 120, 260], [-40, 40, -120]],
  doors_tav: [[-6, 2.5, -13], [-9, 1.8, -18]],
  roofs: [[10, 22, 10], [0, 6, -14]],
  belfry: [[12, 18, -32], [4, 17, -42]],
  sign: [[-7.5, 2.6, -14.2], [-9, 2.4, -16.5]],
  seal: [[128, 12.5, -135.5], [128, 8.5, -141]],
  runes: [[128, 10.5, -139.5], [128, 9.2, -145]],
  moon: [[125.2, 9.9, -141.2], [123, 9.1, -145]],
  ivy: [[148, 10, -144], [141.5, 9.5, -148]],
  dovecote: [[-101, 4.5, 108], [-108, 4, 104]],
};
const v = views[params.get('view') ?? 'overview'] ?? views.overview;
const camP = params.get('cam')?.split(',').map(Number) ?? v[0];
const tgtP = params.get('target')?.split(',').map(Number) ?? v[1];
camera.position.set(camP[0], camP[1], camP[2]);
controls.target.set(tgtP[0], tgtP[1], tgtP[2]);
controls.update();

function placeSun() {
  const t = controls.target;
  sun.position.set(t.x + 40, t.y + 70, t.z + 30);
  sun.target.position.copy(t);
  if (night) {
    const near = [...area.lights].filter((l) => !l.handle || area.handles[l.handle]?.visible !== false)
      .sort((a, b) => a.pos.distanceToSquared(t) - b.pos.distanceToSquared(t)).slice(0, 8);
    pointLights.forEach((pl, i) => {
      const a = near[i];
      if (!a) { pl.intensity = 0; return; }
      pl.position.copy(a.pos);
      pl.color.setHex(a.color);
      pl.intensity = a.intensity * 3;
      pl.distance = a.distance;
    });
  }
}

let tris = 0, calls = 0;
let last = performance.now();
let time = 0;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  controls.update();
  placeSun();
  const uctx: AreaUpdateContext = { time, minuteOfDay: night ? 21 * 60 : 12 * 60, nightFactor: night ? 1 : 0, wind: 0.3, camera, playerPos: controls.target };
  area.update?.(dt, uctx);
  renderer.render(scene, camera);
  calls = renderer.info.render.calls;
  tris = renderer.info.render.triangles;
  requestAnimationFrame(frame);
}

// Statistik: nur Bauwerke (eigene Szene ohne Gelände)
let sumTris = 0, meshes = 0;
area.root.traverse((o) => {
  const m = o as THREE.Mesh;
  if (m.isMesh) {
    meshes++;
    const g = m.geometry;
    sumTris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  }
});
const links = Object.keys(views).map((k) => `<a href="?view=${k}${night ? '&night=1' : ''}">${k}</a>`).join('');
setInterval(() => {
  info.innerHTML = `B1 Bauwerke: ${meshes} Meshes, ${Math.round(sumTris / 1000)}k Dreiecke gesamt · Bauzeit ${Math.round(tB - t0)} ms (Gebäude) / ${Math.round(t1 - t0)} ms<br>
  Frame: ${calls} Drawcalls, ${Math.round(tris / 1000)}k Dreiecke · Kollider ${area.colliders.length} · Lichter ${area.lights.length} · Rauch ${area.smoke.length} · Türen ${Object.keys(area.doors).length} · Handles ${Object.keys(area.handles).length}<br>${links}`;
}, 500);

(window as unknown as Record<string, unknown>).__b1 = {
  get stats() {
    return { calls, tris, meshes, sumTris, buildMs: t1 - t0, colliders: area.colliders.length, lights: area.lights.length, smoke: area.smoke.length, doors: Object.keys(area.doors), handles: Object.keys(area.handles) };
  },
  area,
  scene,
  camera,
  controls,
  renderer,
};
if (params.get('hud') === '0') info.style.display = 'none';
frame();
// erst fertig, wenn die Texturen da und zwei Bilder gezeichnet sind (für Bildschirmfotos)
void texReady.then(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
  (window as unknown as { __ready: boolean }).__ready = true;
}))));
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
