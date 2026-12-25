import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { World, type AreaRuntime } from '../src/engine/world';
import type { LightAnchor } from '../src/engine/types';
import type { GameState } from '../src/systems/state';
import { dungeonZoneAt } from '../src/world/dungeon';

/**
 * Dev-Seite der D&D-Welt (Teil W): baut die echte `World` (Außenbereich + Silberstollen) und zeigt
 * Ansichten mit Orbit-Kamera. URL-Parameter:
 *   ?view=<name>      Ansicht (siehe Links)          &hour=12        Uhrzeit
 *   &quality=high|medium|low                         &markers=1      Begegnungsmonster als Säulen
 *   &flags=a,b        Weltflags setzen               &unlocked=a,b   geöffnete Schlösser
 *   &traps=id:state   Fallenzustand (spotted|disarmed|triggered)     &found=a,b  entdeckte Verstecke
 *   &checks=id:success|failure                       &colliders=1    Kollider als Drahtgitter
 * window.__dnd: { world, renderer, camera, controls, setView(name), stats(), path(from, to, r) }
 */

const params = new URLSearchParams(location.search);
const info = document.getElementById('info')!;
const quality = (params.get('quality') ?? 'high') as 'high' | 'medium' | 'low';
const hour = Number(params.get('hour') ?? 12);
const list = (k: string) => (params.get(k) ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.08, 1400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const EXT = 'eichenfurt.exterior';
const MINE = 'eichenfurt.mine';

/** Ansichten: außen mit bodenrelativen Höhen, im Stollen absolut (lokale Meter) */
const VIEWS: Record<string, { area: string; cam: [number, number, number]; target: [number, number, number] }> = {
  den: { area: EXT, cam: [-130.5, 5, -25.5], target: [-142, 1.2, -37] },
  den_close: { area: EXT, cam: [-138.5, 2.2, -32], target: [-144.5, 1.2, -39.5] },
  den_path: { area: EXT, cam: [-127.5, 3.2, -6], target: [-133, 0.8, -15] },
  camp: { area: EXT, cam: [136, 7.5, -49], target: [150, 0.8, -61.5] },
  camp_close: { area: EXT, cam: [143.5, 2.6, -56.5], target: [152, 1.0, -63] },
  cart: { area: EXT, cam: [86.5, 3.2, 2.5], target: [80, 0.6, -5.5] },
  mine: { area: EXT, cam: [-35, 5.5, -82], target: [-43.5, 2.2, -95] },
  mine_close: { area: EXT, cam: [-40.6, 2.0, -89], target: [-44.4, 1.5, -95] },
  bounty: { area: EXT, cam: [29.2, 1.9, 4.2], target: [28.2, 1.4, -0.8] },
  tracks: { area: EXT, cam: [-69, 4, 139], target: [-80, 0.3, 131] },
  bones: { area: EXT, cam: [115.5, 3.0, -134.5], target: [120, 0.4, -139] },
  wolves_night: { area: EXT, cam: [102, 4, -24], target: [110, 0.6, -31] },
  m_entry: { area: MINE, cam: [-6, 1.7, 21.6], target: [-6, 1.2, 13] },
  m_gate: { area: MINE, cam: [-6.2, 1.8, 17.5], target: [-6, 1.3, 24] },
  m_cart: { area: MINE, cam: [-4.2, 1.9, 16.2], target: [-8, 0.4, 11.5] },
  m_junction: { area: MINE, cam: [-9.5, 2.3, 8.5], target: [-4, 0.9, 0.5] },
  m_darts: { area: MINE, cam: [-10.6, 1.7, 2.3], target: [-15.5, 0.6, 2] },
  m_webs: { area: MINE, cam: [-12.2, 1.7, 2.6], target: [-17, 1.2, 2] },
  m_spider: { area: MINE, cam: [-18, 2.4, 2], target: [-27, 0.5, 8] },
  m_spider2: { area: MINE, cam: [-22, 2.3, 8], target: [-25, 0.4, 15] },
  m_beam: { area: MINE, cam: [0.6, 2.2, 2.6], target: [10, 0.2, 2.6] },
  m_ledge: { area: MINE, cam: [13.5, 2.2, 4.5], target: [7.5, -0.3, 2] },
  m_rockfall: { area: MINE, cam: [-4.6, 1.8, -1.2], target: [-5.2, 0.4, -7.5] },
  m_guard: { area: MINE, cam: [-5, 2.4, -11.4], target: [-3, 0.9, -19.5] },
  m_cells: { area: MINE, cam: [-21.5, 2.1, -18.5], target: [-29.4, 1.0, -17] },
  m_warren: { area: MINE, cam: [7.5, 2.5, -18], target: [17.5, 0.6, -15] },
  m_pit: { area: MINE, cam: [22.4, 2.3, -12.6], target: [23, 0, -7.6] },
  m_hall: { area: MINE, cam: [21.2, 2.9, -3.8], target: [30.5, 1.2, 1.5] },
  m_hall2: { area: MINE, cam: [25, 3.4, 6.5], target: [31, 0.9, -2] },
  m_boulder: { area: MINE, cam: [-2.5, 1.9, 16.4], target: [3, 0.9, 16] },
  m_ante: { area: MINE, cam: [13, 2.3, 16.5], target: [21, 1.0, 16] },
  m_vault: { area: MINE, cam: [21.2, 2.0, 15.2], target: [31, 0.6, 16] },
  m_top: { area: MINE, cam: [0, 75, 2], target: [0, 0, 0] },
};

/** ?at=x,z,Abstand,Winkel,Höhe[,m] – freie Ansicht auf einen Punkt (Winkel in Grad, `m` = im Stollen) */
const at = params.get('at')?.split(',');
if (at) {
  const [x, z, d = 4, yaw = 30, h = 1.8] = at.slice(0, 5).map(Number), a = (yaw * Math.PI) / 180;
  VIEWS.at = { area: at[5] === 'm' ? MINE : EXT, cam: [x + Math.sin(a) * d, h, z + Math.cos(a) * d], target: [x, Number(at[6] ?? 0.6), z] };
}

const world = new World(renderer, EICHENFURT, quality);
let ready = false;
let current = at ? 'at' : (params.get('view') ?? 'm_entry');
if (params.get('hud') === '0') document.head.append(Object.assign(document.createElement('style'), { textContent: 'body > :not(canvas) { display: none !important }' }));

function fakeState(): GameState {
  const traps: Record<string, 'spotted' | 'disarmed' | 'triggered'> = {};
  for (const t of list('traps')) {
    const [id, st] = t.split(':');
    traps[id] = st as 'spotted' | 'disarmed' | 'triggered';
  }
  const checks: Record<string, { result: 'success' | 'failure'; day: number }> = {};
  for (const c of list('checks')) {
    const [id, r] = c.split(':');
    checks[id] = { result: r === 'failure' ? 'failure' : 'success', day: 1 };
  }
  const flags: Record<string, boolean> = {};
  for (const f of list('flags')) flags[f] = true;
  return {
    world: { day: 1, minute: hour * 60, pickupsTaken: [], chests: {}, chestsOpened: list('opened'), dropped: [], flags, encounters: {}, traps, unlocked: list('unlocked'), found: list('found'), checks },
  } as unknown as GameState;
}

function anchorWeight(a: LightAnchor, area: AreaRuntime): number {
  if (a.handle) {
    const h = area.built.handles[a.handle];
    if (!h || !h.visible) return 0;
  }
  const night = world.sky.nightFactor;
  if (a.nightOnly) return night > 0.05 ? night : 0;
  if (area.kind === 'exterior' && a.kind === 'magic') return 0.4 + night * 0.6;
  return 1;
}

const markers = new THREE.Group();
function placeMarkers(area: AreaRuntime): void {
  markers.removeFromParent();
  markers.clear();
  if (params.get('markers') !== '1') return;
  const mat = new THREE.MeshBasicMaterial({ color: 0xff3030 });
  for (const enc of EICHENFURT.encounters ?? []) {
    if (enc.area !== area.id) continue;
    for (const m of enc.monsters) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12), mat);
      c.position.set(m.pos[0], area.groundAt(m.pos[0], m.pos[1]) + 0.6, m.pos[1]);
      markers.add(c);
    }
  }
  if (params.get('colliders') === '1') {
    const wire = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
    for (const c of area.collision.colliders) {
      const h = Math.min(6, c.y1 - c.y0);
      const geo = c.kind === 'box' ? new THREE.BoxGeometry(c.hw * 2, h, c.hd * 2) : new THREE.CylinderGeometry(c.r, c.r, h, 10);
      const m = new THREE.Mesh(geo, wire);
      m.position.set(c.x, Math.max(c.y0, -1) + h / 2, c.z);
      if (c.kind === 'box') m.rotation.y = c.rot;
      markers.add(m);
    }
  }
  area.built.root.add(markers);
}

function setView(name: string): void {
  const v = VIEWS[name];
  if (!v) return;
  current = name;
  const area = world.setActiveArea(v.area);
  world.syncState(fakeState());
  // ?show=id,id – Handles unabhängig vom Spielstand zeigen
  for (const id of list('show')) if (area.built.handles[id]) area.built.handles[id].visible = true;
  placeMarkers(area);
  const g = (x: number, z: number) => (v.area === EXT ? area.groundAt(x, z) : 0);
  camera.position.set(v.cam[0], g(v.cam[0], v.cam[2]) + v.cam[1], v.cam[2]);
  controls.target.set(v.target[0], g(v.target[0], v.target[2]) + v.target[1], v.target[2]);
  controls.update();
}

let calls = 0;
let tris = 0;
let fps = 0;
let time = 0;
let last = performance.now();
let frames = 0;
let fpsT = 0;

function frame(): void {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;
  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    fps = Math.round(frames / fpsT);
    frames = 0;
    fpsT = 0;
  }
  controls.update();
  if (ready) {
    const a = world.active;
    world.update(dt, { time, minuteOfDay: hour * 60, nightFactor: world.sky.nightFactor, wind: 0.5, camera, playerPos: controls.target }, (an, ar) => anchorWeight(an, ar));
    renderer.render(world.scene, camera);
    calls = renderer.info.render.calls;
    tris = renderer.info.render.triangles;
    void a;
  }
  requestAnimationFrame(frame);
}

function stats() {
  const a = world.active;
  let meshes = 0;
  let sumTris = 0;
  a.built.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.visible) {
      meshes++;
      const g = m.geometry;
      sumTris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    }
  });
  return {
    view: current, area: a.id, calls, tris, fps, meshes, sumTris: Math.round(sumTris), colliders: a.collision.size, lights: a.built.lights.length,
    handles: Object.keys(a.built.handles).length, zone: a.interior?.dungeon ? dungeonZoneAt(a.interior.dungeon, controls.target.x, controls.target.z) : null,
  };
}

const links = Object.keys(VIEWS).map((k) => `<a href="?view=${k}&hour=${hour}${params.get('markers') ? '&markers=1' : ''}">${k}</a>`).join('');
setInterval(() => {
  if (!ready) return;
  const s = stats();
  info.innerHTML = `${s.area} · Ansicht ${s.view}${s.zone ? ` · Zone ${s.zone}` : ''}<br>Frame: ${s.calls} Drawcalls, ${Math.round(s.tris / 1000)}k Dreiecke · ${s.fps} fps · Bereich: ${s.meshes} Meshes, ${Math.round(s.sumTris / 1000)}k Dreiecke · Kollider ${s.colliders} · Lichtanker ${s.lights}<br>${links}`;
}, 500);

(window as unknown as Record<string, unknown>).__dnd = {
  world, renderer, camera, controls, setView, stats,
  path: (from: [number, number], to: [number, number], r = 0.4) => world.active.findPath?.({ x: from[0], z: from[1] }, { x: to[0], z: to[1] }, r)?.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) ?? null,
  get ready() {
    return ready;
  },
};

frame();
world
  .build((p, t) => (info.textContent = `${Math.round(p * 100)} % – ${t}`))
  .then(() => {
    world.ensureArea(MINE);
    ready = true;
    setView(current);
  })
  .catch((e) => {
    console.error(e);
    info.textContent = String(e?.stack ?? e);
    (window as unknown as Record<string, unknown>).__fatal = String(e?.stack ?? e);
  });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
