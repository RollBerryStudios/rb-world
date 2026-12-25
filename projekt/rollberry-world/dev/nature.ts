import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EICHENFURT } from '../src/data/world/eichenfurt';
import { buildingLocalToWorld } from '../src/data/world/geometry';
import type { RegionDef } from '../src/data/types';
import { buildNature, SkySystem, SmokeSystem, type Quality } from '../src/engine/nature';
import type { Collider, SmokeAnchor } from '../src/engine/types';
import { createHeightfield, type Heightfield } from '../src/world/heightfield';

/**
 * Dev-Harness Natur & Atmosphäre.
 * URL: ?t=8.5 (Uhrzeit) &view=village|river|forest|clearing|ruin|farm|overview &q=low|medium|high
 *      &anim=1 (Zeit läuft) &town=1 (echte Gebäude aus builders/index.ts, falls vorhanden) &wind=0.5
 */

const params = new URLSearchParams(location.search);
const region: RegionDef = EICHENFURT;
const hf = createHeightfield(region.terrain);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;

// ───────────── Platzhalter-Gebäude + Ausweich-Collider ─────────────

const PROP_RADIUS: Record<string, number> = {
  fountain: 3.3, notice_board: 0.8, lamp_post: 0.25, bench: 1, barrel: 0.4, barrel_stack: 1.2, crate: 0.5, cart: 1.6,
  cart_broken: 1.6, wood_pile: 1.4, anvil_outdoor: 0.5, scrap_pile: 1, hay_bale: 0.8, trough: 1, well: 1.3, beehive: 0.4,
  chicken_coop: 1.6, scarecrow: 0.4, laundry_line: 0.3, boat: 1.6, fish_rack: 1.2, gravestone: 0.4, flower_bed: 1,
  signpost: 0.3, wayside_shrine: 0.8, apple_tree: 0.6, standing_stone: 0.8, altar_stone: 1.2, mill_sacks: 0.8,
  rock_big: 1.6, campfire_old: 1, brambles: 2.2, ruin_tower: 4.2, ruin_arch: 2.2, ruin_pillar: 0.6, rubble: 1.5,
  ruin_seal: 1.6, brazier_old: 0.4, ivy: 0.6, market_stall: 2.2,
};
const LINE_HALF: Record<string, number> = { fence: 0.12, stone_wall: 0.35, hedge: 0.55, ruin_wall: 0.6 };

function fakeColliders(r: RegionDef): Collider[] {
  const out: Collider[] = [];
  for (const b of r.buildings) {
    out.push({ kind: 'box', x: b.pos[0], z: b.pos[1], hw: b.size[0] / 2 + 0.3, hd: b.size[1] / 2 + 0.3, rot: b.rot, y0: 0, y1: 10, tag: 'building', id: b.id });
    for (const a of b.annexes ?? []) {
      const [x, z] = buildingLocalToWorld(b, a.pos[0], a.pos[1]);
      out.push({ kind: 'box', x, z, hw: a.size[0] / 2, hd: a.size[1] / 2, rot: b.rot, y0: 0, y1: 4, tag: 'building' });
    }
  }
  for (const p of r.props) {
    if (p.points && LINE_HALF[p.type] !== undefined) {
      for (let i = 0; i < p.points.length - 1; i++) {
        const [ax, az] = p.points[i];
        const [bx, bz] = p.points[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        out.push({ kind: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, hw: len / 2, hd: LINE_HALF[p.type], rot: Math.atan2(-(bz - az), bx - ax), y0: 0, y1: 2, tag: 'wall' });
      }
      continue;
    }
    if (p.type === 'ruin_floor') {
      const s = (p.scale ?? 10) / 2;
      out.push({ kind: 'box', x: p.pos[0], z: p.pos[1], hw: s, hd: s, rot: 0, y0: 0, y1: 0.3, tag: 'floor' });
      continue;
    }
    const rad = PROP_RADIUS[p.type];
    if (rad) out.push({ kind: 'circle', x: p.pos[0], z: p.pos[1], r: rad * (p.scale ?? 1), y0: 0, y1: 2, tag: 'prop' });
  }
  for (const s of r.specials) out.push({ kind: 'circle', x: s.pos[0], z: s.pos[1], r: 0.7, y0: 0, y1: 2, tag: 'prop' });
  for (const c of r.chests) if (c.area === 'eichenfurt.exterior') out.push({ kind: 'circle', x: c.pos[0], z: c.pos[1], r: 0.6, y0: 0, y1: 1, tag: 'prop' });
  for (const d of r.terrain.decks) {
    const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    out.push({ kind: 'box', x: (d.a[0] + d.b[0]) / 2, z: (d.a[1] + d.b[1]) / 2, hw: len / 2 + 1, hd: d.width / 2 + 0.5, rot: Math.atan2(-(d.b[1] - d.a[1]), d.b[0] - d.a[0]), y0: 0, y1: 2, tag: 'deck' });
  }
  return out;
}

const ROOF: Record<string, string> = { red: '#a5503c', brown: '#6e4a3a', slate: '#5e6672', thatch: '#b89a62', moss: '#6e6a48' };

function placeholderTown(r: RegionDef, h: Heightfield): { mesh: THREE.Mesh; smoke: SmokeAnchor[] } {
  const geos: THREE.BufferGeometry[] = [];
  const smoke: SmokeAnchor[] = [];
  const paint = (g: THREE.BufferGeometry, hex: string) => {
    const c = new THREE.Color(hex);
    const n = g.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  for (const b of r.buildings) {
    let base = -Infinity;
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
      const [x, z] = buildingLocalToWorld(b, (lx * b.size[0]) / 2, (lz * b.size[1]) / 2);
      base = Math.max(base, h.heightAt(x, z));
    }
    const wallH = b.floors * 2.9;
    const m = new THREE.Matrix4().makeRotationY(b.rot).setPosition(b.pos[0], base, b.pos[1]);
    const walls = new THREE.BoxGeometry(b.size[0], wallH + 2, b.size[1]).translate(0, wallH / 2 - 1, 0).applyMatrix4(m);
    geos.push(paint(walls, b.wallColor));
    const roofH = Math.min(b.size[0], b.size[1]) * 0.45;
    const shape = new THREE.Shape([new THREE.Vector2(-b.size[0] / 2 - 0.5, 0), new THREE.Vector2(b.size[0] / 2 + 0.5, 0), new THREE.Vector2(0, roofH)]);
    const roof = new THREE.ExtrudeGeometry(shape, { depth: b.size[1] + 1, bevelEnabled: false }).translate(0, wallH, -(b.size[1] + 1) / 2).applyMatrix4(m);
    geos.push(paint(roof, ROOF[b.roofColor] ?? '#777'));
    for (const ch of b.chimneys ?? []) {
      const [x, z] = buildingLocalToWorld(b, ch[0], ch[1]);
      smoke.push({ pos: new THREE.Vector3(x, base + wallH + roofH + 1.2, z), scale: 1 });
      const cg = new THREE.BoxGeometry(0.7, roofH + 1.6, 0.7).translate(x, base + wallH + (roofH + 1.6) / 2 - 0.2, z);
      geos.push(paint(cg, '#7a7068'));
    }
  }
  const merged = mergeGeometries(geos.map((g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.computeVertexNormals(); return g; }));
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'placeholder.town';
  return { mesh, smoke };
}

// ───────────── Aufbau ─────────────

const q0 = (params.get('q') as Quality) || 'high';
const sky = new SkySystem(scene, renderer);
sky.setQuality(q0);

let avoid: Collider[] = fakeColliders(region);
let smokeAnchors: SmokeAnchor[] = [];
let townArea: { update?: (dt: number, c: unknown) => void } | null = null;

/* eslint-disable @typescript-eslint/no-explicit-any */
async function maybeRealTown(): Promise<boolean> {
  if (params.get('town') !== '1') return false;
  const idx = Object.values(import.meta.glob('../src/engine/builders/index.ts'))[0];
  try {
    let area: any = null;
    if (idx) {
      const mod: any = await idx();
      area = mod.buildSettlement(region, hf, mod.createMaterialLibrary());
    } else {
      // Fallback: Einzel-Builder nach Abschnitt 2a zusammensetzen (jeweils optional)
      const mods = import.meta.glob(['../src/engine/builders/{sink,materials,buildings,bridge,ruin,backdrop,props,worldObjects}.ts']);
      const load = async (n: string): Promise<any> => {
        const l = mods[`../src/engine/builders/${n}.ts`];
        return l ? l() : null;
      };
      const sink = await load('sink');
      const matsMod = await load('materials');
      if (!sink || !matsMod) return false;
      const ctx = sink.createBuildContext(matsMod.createMaterialLibrary(), hf);
      const steps: [string, string, (m: any) => void][] = [
        ['buildings', 'buildBuildings', (m) => m.buildBuildings(region, ctx)],
        ['bridge', 'buildDecks', (m) => m.buildDecks(region, ctx)],
        ['ruin', 'buildRuin', (m) => m.buildRuin(region, ctx)],
        ['backdrop', 'buildBackdrop', (m) => m.buildBackdrop(region, ctx)],
        ['props', 'buildOutdoorProps', (m) => m.buildOutdoorProps(region, ctx)],
        ['worldObjects', 'buildWorldObjects', (m) => m.buildWorldObjects(region, 'eichenfurt.exterior', ctx)],
      ];
      for (const [file, fn, run] of steps) {
        try {
          const m = await load(file);
          if (m && typeof m[fn] === 'function') run(m);
        } catch (e) {
          console.warn(`Builder ${file} fehlgeschlagen:`, e);
        }
      }
      area = sink.finalizeBuildContext(ctx, 40);
    }
    scene.add(area.root);
    area.root.traverse((o: THREE.Object3D) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    avoid = area.colliders;
    smokeAnchors = area.smoke;
    townArea = area;
    return true;
  } catch (e) {
    console.warn('Echte Gebäude nicht verfügbar:', e);
    return false;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const realTown = await maybeRealTown();
if (!realTown) {
  const t = placeholderTown(region, hf);
  scene.add(t.mesh);
  smokeAnchors = t.smoke;
}

const tBuild = performance.now();
const nature = buildNature(region, hf, avoid, q0);
const buildMs = performance.now() - tBuild;
scene.add(nature.root);
const smoke = new SmokeSystem(smokeAnchors);
scene.add(smoke.object);

// Spieler-Platzhalter (für das Gras-Zentrum)
const player = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.1, 4, 8), new THREE.MeshLambertMaterial({ color: '#c04a3a' }));
player.castShadow = true;
scene.add(player);

// ───────────── Ansichten ─────────────

const VIEWS: Record<string, { cam: [number, number, number]; target: [number, number, number] }> = {
  village: { cam: [-24, 9, 30], target: [2, 1.5, -6] },
  river: { cam: [30, 4.5, 56], target: [44, 0.5, 26] },
  forest: { cam: [91, 3.4, -24], target: [99, 2.2, -50] },
  clearing: { cam: [104, 5, -56], target: [105, 1.5, -76] },
  ruin: { cam: [108, 13, -110], target: [127, 3, -137] },
  farm: { cam: [-80, 12, 70], target: [-108, 2, 98] },
  overview: { cam: [70, 110, 150], target: [0, 0, -20] },
};

const camParam = params.get('cam');
const tgtParam = params.get('tgt');
if (camParam && tgtParam) {
  const c = camParam.split(',').map(Number) as [number, number, number];
  const t = tgtParam.split(',').map(Number) as [number, number, number];
  VIEWS.custom = { cam: c, target: t };
}

function setView(name: string) {
  const v = VIEWS[name] ?? VIEWS.village;
  const [cx, cy, cz] = v.cam;
  const [tx, ty, tz] = v.target;
  camera.position.set(cx, hf.heightAt(cx, cz) + cy, cz);
  controls.target.set(tx, hf.heightAt(tx, tz) + ty, tz);
  controls.update();
}

// ───────────── UI ─────────────

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const timeEl = $<HTMLInputElement>('time');
const timeLbl = $<HTMLSpanElement>('timeLbl');
const animEl = $<HTMLInputElement>('anim');
const viewEl = $<HTMLSelectElement>('view');
const qEl = $<HTMLSelectElement>('quality');
const windEl = $<HTMLInputElement>('wind');
const intEl = $<HTMLInputElement>('interior');
const statsEl = $<HTMLDivElement>('stats');

let hours = parseFloat(params.get('t') ?? '10');
timeEl.value = String(hours);
animEl.checked = params.get('anim') === '1';
viewEl.value = params.get('view') ?? 'village';
qEl.value = q0;
windEl.value = params.get('wind') ?? '0.5';
setView(VIEWS.custom ? 'custom' : viewEl.value);

/** Dreiecke je sichtbarem Mesh (ohne Schattenpass) – für Budget-Prüfungen */
(window as unknown as { __breakdown: () => unknown }).__breakdown = () => {
  const rows: { name: string; inst: number; tris: number; shadow: boolean }[] = [];
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const per = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    rows.push({ name: m.name || m.type, inst, tris: Math.round(per * inst), shadow: m.castShadow });
  });
  rows.sort((a, b) => b.tris - a.tris);
  return rows;
};

timeEl.oninput = () => (hours = parseFloat(timeEl.value));
viewEl.onchange = () => setView(VIEWS.custom ? 'custom' : viewEl.value);

/** Dreiecke je sichtbarem Mesh (ohne Schattenpass) – für Budget-Prüfungen */
(window as unknown as { __breakdown: () => unknown }).__breakdown = () => {
  const rows: { name: string; inst: number; tris: number; shadow: boolean }[] = [];
  scene.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const per = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    rows.push({ name: m.name || m.type, inst, tris: Math.round(per * inst), shadow: m.castShadow });
  });
  rows.sort((a, b) => b.tris - a.tris);
  return rows;
};
qEl.onchange = () => {
  const q = qEl.value as Quality;
  sky.setQuality(q);
  nature.setQuality(q);
};
intEl.onchange = () => {
  sky.setInterior(intEl.checked, 0xffcf96);
  nature.root.visible = !intEl.checked;
  smoke.object.visible = !intEl.checked;
};

if (params.get('interior') === '1') {
  intEl.checked = true;
  intEl.onchange?.(new Event('change'));
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

(window as unknown as { __harness: unknown }).__harness = { controls, camera, sky, nature, smoke, setView, scene, renderer };

// ───────────── Schleife ─────────────

let lastT = performance.now();
let time = 0;
let frames = 0;
let fpsT = 0;
let fps = 0;
let updMs = 0;
const playerPos = new THREE.Vector3();
const info = (nature as unknown as { stats: Record<string, unknown> }).stats;

function frame() {
  const now = performance.now();
  const dt = Math.min((now - lastT) / 1000, 0.1);
  lastT = now;
  time += dt;
  if (animEl.checked) {
    hours = (hours + (dt * 60) / 60) % 24;
    timeEl.value = String(hours);
  }
  const minute = hours * 60;
  const hh = Math.floor(hours), mm = Math.floor((hours - hh) * 60);
  timeLbl.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  controls.update();
  playerPos.set(controls.target.x, hf.walkHeightAt(controls.target.x, controls.target.z), controls.target.z);
  player.position.copy(playerPos).add(new THREE.Vector3(0, 0.85, 0));
  const wind = parseFloat(windEl.value);
  const tu = performance.now();
  sky.update(minute, dt, playerPos, camera);
  nature.update?.(dt, { time, minuteOfDay: minute, nightFactor: sky.nightFactor, wind, camera, playerPos });
  smoke.update(dt, wind);
  townArea?.update?.(dt, { time, minuteOfDay: minute, nightFactor: sky.nightFactor, wind, camera, playerPos });
  updMs = updMs * 0.9 + (performance.now() - tu) * 0.1;
  renderer.render(scene, camera);

  frames++;
  fpsT += dt;
  if (fpsT > 0.5) {
    fps = frames / fpsT;
    frames = 0;
    fpsT = 0;
  }
  const ri = renderer.info.render;
  statsEl.textContent =
    `Drawcalls ${ri.calls}\nDreiecke  ${(ri.triangles / 1000).toFixed(1)}k\nFPS       ${fps.toFixed(1)}\n` +
    `Nacht     ${sky.nightFactor.toFixed(2)}\nBau       ${buildMs.toFixed(0)} ms\nBäume     ${info.trees}\nCollider  ${info.colliders}\n` +
    `Update    ${updMs.toFixed(2)} ms\nGebäude   ${realTown ? 'echt' : 'Platzhalter'}`;
  (window as unknown as { __nature: unknown }).__nature = {
    ready: true,
    calls: ri.calls,
    triangles: ri.triangles,
    buildMs,
    updMs,
    stats: info,
    frames: ((window as unknown as { __nature?: { frames?: number } }).__nature?.frames ?? 0) + 1,
  };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
