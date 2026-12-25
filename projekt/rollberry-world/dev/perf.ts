import * as THREE from 'three';
import { NPCS } from '../src/data/npcs';
import { defaultAppearance } from '../src/data/races';
import type { MonsterModelKind } from '../src/data/types';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { CharacterModel } from '../src/engine/character';
import { Graphics } from '../src/engine/graphics';
import { createCreatureModel, type CreatureModel } from '../src/engine/monsters';
import { NpcManager } from '../src/engine/npcs';
import { FrameStats, summarize, type FrameSample } from '../src/engine/perf';
import type { LightAnchor } from '../src/engine/types';
import { World, type AreaRuntime } from '../src/engine/world';
import { createNewGame } from '../src/systems/newgame';
import type { GameState } from '../src/systems/state';

/**
 * Reproduzierbare Leistungsmessung (Rolle P).
 *
 * Baut die echte Region wie `Game.switchRegion` (World + build + Shader-Vorkompilierung + NpcManager),
 * setzt Spielfigur und Kreaturenmodelle hinzu und fährt feste Kamerapfade (3rd-Person hinter der Figur,
 * am Ende eine Umkreisung). Gemessen wird pro Bild die CPU-Zeit für update + render (performance.now),
 * dazu renderer.info (Drawcalls, Dreiecke, Programme, Geometrien, Texturen), Schatten-Durchgang,
 * Shader-Kompilierzeit, Ladezeit und Speicher. Ergebnis als JSON in `window.__perf.result` und im Panel.
 *
 * URL-Parameter:
 *   views=a,b      Auswahl (Standard: alle)          frames=180   gemessene Bilder je Ansicht
 *   quality=high|medium|low                          warm=20      Aufwärmbilder je Ansicht (nicht gemessen)
 *   post=0|1       Nachbearbeitung (Standard: je Qualität)   creatures=0  ohne Kreaturenmodelle
 *   npcs=0         ohne Bewohner                     hold=<view>  nur anzeigen (Screenshot), nicht messen
 *   t=0..1         Position auf dem Pfad bei hold   precompile=sync|async|none (Standard async)
 */

const params = new URLSearchParams(location.search);
const info = document.getElementById('info')!;
const quality = (params.get('quality') ?? 'high') as 'high' | 'medium' | 'low';
const FRAMES = Number(params.get('frames') ?? 180);
const WARM = Number(params.get('warm') ?? 20);
const withCreatures = params.get('creatures') !== '0';
const withNpcs = params.get('npcs') !== '0';
const hold = params.get('hold');
const holdT = Number(params.get('t') ?? 0.35);
const precompileMode = (params.get('precompile') ?? 'async') as 'sync' | 'async' | 'none';
const postParam = params.get('post');
const wantBreakdown = params.get('breakdown') === '1';

const EXT = 'eichenfurt.exterior';
const MINE = 'eichenfurt.mine';
const TAVERN = 'eichenfurt.tavern';

interface ViewDef {
  area: string;
  hour: number;
  /** Wegpunkte der Spielfigur (x, z); Zwischenwege per Wegsuche des Bereichs */
  walk: [number, number][];
  /** Anteil der Bilder am Ende, in denen die Kamera die stehende Figur umkreist */
  orbit: number;
  /** Menü-Hintergrund: Kamera kreist weit über dem Dorf (wie Game.updateMenu) */
  menu?: boolean;
}

const VIEWS: Record<string, ViewDef> = {
  markt_tag: { area: EXT, hour: 12, walk: [[-20, 6], [-6, 9], [8, 6], [10, -6], [-4, -11]], orbit: 0.3 },
  markt_nacht: { area: EXT, hour: 22.5, walk: [[-20, 6], [-6, 9], [8, 6], [10, -6], [-4, -11]], orbit: 0.3 },
  wald: { area: EXT, hour: 14, walk: [[88, -22], [104, -29], [118, -36], [130, -44]], orbit: 0.3 },
  alte_warte: { area: EXT, hour: 18.5, walk: [[128, -110], [127.5, -124], [126, -134]], orbit: 0.35 },
  goblinlager: { area: EXT, hour: 10, walk: [[132, -46], [140, -53], [145, -57]], orbit: 0.35 },
  stollen: { area: MINE, hour: 12, walk: [[-6, 20], [-6, 12], [-4.5, 4], [-4, -4], [-3.5, -12]], orbit: 0.2 },
  taverne: { area: TAVERN, hour: 20.5, walk: [[0, 4.6], [-0.5, 1.2], [2.5, -1.5]], orbit: 0.45 },
  menue: { area: EXT, hour: 17.6, walk: [[2, -6]], orbit: 1, menu: true },
};

// ───────────────────────── Aufbau wie im Spiel ─────────────────────────

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const graphics = new Graphics(canvas);
const renderer = graphics.renderer;
const camera = graphics.camera;
renderer.info.autoReset = false;
// Ältere Stände (Vorher-Messung) haben diese Schnittstellen noch nicht → optional ansprechen
type GraphicsExt = Graphics & {
  setQuality?(q: 'high' | 'medium' | 'low'): void;
  render?(scene: THREE.Scene, camera: THREE.Camera): void;
  frameStart?(dt: number): void;
  post?: { enabled: boolean; setQuality(q: 'high' | 'medium' | 'low'): void; setTimeOfDay(n: number): void; setInterior?(on: boolean): void; compile?(): void; setDanger?(v: number): void; pulseHit?(s: number): void };
};
const gx = graphics as GraphicsExt;
gx.setQuality?.(quality);
if (postParam === '0') gx.post?.setQuality('low');
type WorldExt = World & {
  shadows?: { enabled: boolean; updates: number };
  trackShadowCaster?(o: THREE.Object3D): void;
  nature: World['nature'] & { cull?: { enabled: boolean } };
};

function makeState(hour: number): GameState {
  try {
    const s = createNewGame({ name: 'Messheld', appearance: defaultAppearance('human'), outfitId: 'traveler', id: 'perf', now: '2026-01-01T00:00:00.000Z' });
    s.world.minute = hour * 60;
    return s;
  } catch (e) {
    console.warn('createNewGame nicht verfügbar – Ersatzzustand', e);
    return {
      character: { name: 'Messheld', appearance: defaultAppearance('human'), outfit: 'traveler' },
      inventory: { items: [], equipment: {} },
      quests: {},
      world: { day: 1, minute: hour * 60, pickupsTaken: [], chests: {}, chestsOpened: [], dropped: [], flags: {}, encounters: {}, traps: {}, unlocked: [], found: [], checks: {} },
    } as unknown as GameState;
  }
}

const t0 = performance.now();
const world = new World(renderer, EICHENFURT, quality);
const wx = world as WorldExt;
const state = makeState(12);
let npcs: NpcManager | null = null;
let player: CharacterModel | null = null;
const creatures: { model: CreatureModel; area: string; x: number; z: number; yaw: number }[] = [];
const playerPos = new THREE.Vector3();
let elapsed = 0;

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

const load: Record<string, number> = {};

async function precompile(): Promise<void> {
  const t = performance.now();
  const before = renderer.info.programs?.length ?? 0;
  gx.post?.compile?.();
  const pre = (world as World & { precompile?: (r: THREE.WebGLRenderer, c: THREE.Camera, extra?: THREE.Object3D[], target?: THREE.WebGLRenderTarget | null) => Promise<void> }).precompile;
  if (precompileMode === 'none') {
    /* nichts */
  } else if (pre && precompileMode === 'async') {
    const target = (gx.post as { compileTarget?(): THREE.WebGLRenderTarget | null } | undefined)?.compileTarget?.() ?? null;
    await pre.call(world, renderer, camera, [], target);
    // ein Bild wie im Spiel hinter dem Ladebildschirm: übersetzt Schatten-Tiefenmaterialien und Nachbearbeitung
    if (params.get('warmframe') !== '0') {
      const a = world.active;
      camera.position.set(0, 3, 10);
      camera.lookAt(0, 1.5, 0);
      playerPos.set(0, a.groundAt(0, 0), 0);
      stepScene(DT, VIEWS.markt_tag, a, 0);
      renderFrame();
    }
  } else {
    renderer.compile(world.scene, camera);
  }
  load.compileMs = Math.round(performance.now() - t);
  load.programsAfterCompile = (renderer.info.programs?.length ?? 0) - before;
}

// ───────────────────────── Kamerapfade ─────────────────────────

interface Route {
  pts: THREE.Vector3[];
  len: number[];
  total: number;
}

function buildRoute(area: AreaRuntime, walk: [number, number][]): Route {
  const pts: THREE.Vector3[] = [new THREE.Vector3(walk[0][0], area.groundAt(walk[0][0], walk[0][1]), walk[0][1])];
  for (let i = 1; i < walk.length; i++) {
    const a = walk[i - 1], b = walk[i];
    const path = area.findPath?.({ x: a[0], z: a[1] }, { x: b[0], z: b[1] }, 0.4) ?? null;
    if (path && path.length) pts.push(...path);
    else pts.push(new THREE.Vector3(b[0], area.groundAt(b[0], b[1]), b[1]));
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { pts, len, total: len[len.length - 1] };
}

const _dir = new THREE.Vector3();
const _look = new THREE.Vector3();
let lastYaw = 0;

/** Setzt Figur + Kamera für Fortschritt t ∈ [0,1] */
function place(view: ViewDef, route: Route, area: AreaRuntime, t: number): { speed: number } {
  const walkEnd = 1 - view.orbit;
  let speed = 0;
  if (view.menu) {
    const a = t * Math.PI * 2 * 0.6;
    const focus = _look.set(2, 4, -6);
    camera.position.set(focus.x + Math.sin(a) * 62, 24 + Math.sin(a * 0.7) * 4, focus.z + Math.cos(a) * 62);
    camera.lookAt(focus);
    playerPos.copy(focus);
    if (player) player.root.visible = false;
    return { speed };
  }
  if (t < walkEnd && route.total > 0.5) {
    const d = (t / walkEnd) * route.total;
    let i = 1;
    while (i < route.len.length - 1 && route.len[i] < d) i++;
    const a = route.pts[i - 1], b = route.pts[i];
    const seg = Math.max(1e-6, route.len[i] - route.len[i - 1]);
    const k = Math.min(1, Math.max(0, (d - route.len[i - 1]) / seg));
    playerPos.lerpVectors(a, b, k);
    if (Math.hypot(b.x - a.x, b.z - a.z) > 0.01) {
      const want = Math.atan2(b.x - a.x, b.z - a.z);
      let dy = want - lastYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      lastYaw += dy * 0.12;
    }
    speed = 4.6;
  } else {
    const last = route.pts[route.pts.length - 1];
    playerPos.copy(last);
  }
  playerPos.y = area.groundAt(playerPos.x, playerPos.z);
  let camYaw = lastYaw;
  if (t >= walkEnd) camYaw = lastYaw + ((t - walkEnd) / Math.max(1e-6, view.orbit)) * Math.PI * 2;
  const interior = area.kind === 'interior';
  const back = interior ? 3.4 : 4.6;
  _dir.set(Math.sin(camYaw), 0, Math.cos(camYaw));
  camera.position.set(playerPos.x - _dir.x * back, playerPos.y + (interior ? 2.0 : 2.5), playerPos.z - _dir.z * back);
  _look.set(playerPos.x + _dir.x * 1.2, playerPos.y + 1.5, playerPos.z + _dir.z * 1.2);
  camera.lookAt(_look);
  if (player) {
    player.root.visible = true;
    player.root.position.copy(playerPos);
    player.root.rotation.y = lastYaw;
  }
  return { speed };
}

// ───────────────────────── Bildschleife ─────────────────────────

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
const DT = 1 / 60;

function stepScene(dt: number, view: ViewDef, area: AreaRuntime, speed: number): void {
  elapsed += dt;
  state.world.minute = view.hour * 60;
  (npcs?.update as ((...a: unknown[]) => void) | undefined)?.call(npcs, dt, state, area.id, playerPos, true, camera);
  world.update(
    dt,
    { time: elapsed, minuteOfDay: state.world.minute, nightFactor: world.sky.nightFactor, wind: 0.55 + Math.sin(elapsed * 0.13) * 0.25, camera, playerPos },
    (an, ar) => anchorWeight(an, ar),
  );
  player?.update(dt, { speed, running: speed > 3, airborne: false, activity: 'idle' });
  for (const c of creatures) {
    const vis = c.area === area.id && Math.hypot(c.x - playerPos.x, c.z - playerPos.z) < 80;
    c.model.root.visible = vis;
    if (vis) c.model.update(dt, { speed: 0, running: false, combat: false, lookAt: null });
  }
}

let shadowAcc = { ms: 0, calls: 0 };
{
  // Schatten-Durchgang separat messen (Zeit + Drawcalls)
  const sm = renderer.shadowMap as THREE.WebGLShadowMap & { render: (...a: unknown[]) => void };
  const orig = sm.render.bind(sm);
  sm.render = (...a: unknown[]) => {
    const c0 = renderer.info.render.calls;
    const s = performance.now();
    orig(...a);
    shadowAcc.ms += performance.now() - s;
    shadowAcc.calls += renderer.info.render.calls - c0;
  };
}

let matrixMs = 0;
function renderFrame(): void {
  // Matrizen getrennt messen (three würde sie sonst in render() aktualisieren)
  const sm = performance.now();
  world.scene.updateMatrixWorld();
  matrixMs = performance.now() - sm;
  world.scene.matrixWorldAutoUpdate = false;
  if (gx.post) {
    const a = world.active;
    gx.post.setInterior?.(a?.kind === 'interior');
    gx.post.setTimeOfDay(world.sky.nightFactor);
  }
  if (gx.render) gx.render(world.scene, camera);
  else renderer.render(world.scene, camera);
  world.scene.matrixWorldAutoUpdate = true;
}

function countObjects(): { objects: number; meshes: number; visibleMeshes: number; skinned: number; lights: number } {
  let objects = 0, meshes = 0, visibleMeshes = 0, skinned = 0, lights = 0;
  world.scene.traverse((o) => {
    objects++;
    if ((o as THREE.Mesh).isMesh) meshes++;
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned++;
  });
  world.scene.traverseVisible((o) => {
    if ((o as THREE.Mesh).isMesh) visibleMeshes++;
    if ((o as THREE.Light).isLight && (o as THREE.Light).intensity > 0) lights++;
  });
  return { objects, meshes, visibleMeshes, skinned, lights };
}

/** Aufschlüsselung der sichtbaren Meshes (Hauptkamera bzw. Schattenkamera) nach Namen: Drawcalls, Dreiecke */
function breakdown(): { main: string[]; shadow: string[] } {
  const fr = new THREE.Frustum();
  const m4 = new THREE.Matrix4();
  const keyOf = (o: THREE.Object3D) => {
    let p: THREE.Object3D | null = o;
    while (p && !p.name) p = p.parent;
    const n = p?.name ?? '?';
    return n.split('.').slice(0, 2).join('.').replace(/\d+$/, '#');
  };
  const run = (cam: THREE.Camera, shadow: boolean) => {
    cam.updateMatrixWorld();
    fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const rows = new Map<string, { calls: number; tris: number }>();
    world.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (shadow && !m.castShadow)) return;
      const im = m as THREE.InstancedMesh;
      if (im.isInstancedMesh && im.count === 0) return;
      if (m.frustumCulled && !fr.intersectsObject(m)) return;
      const g = m.geometry;
      const per = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      const dr = g.drawRange.count !== Infinity ? Math.min(per, g.drawRange.count / 3) : per;
      const tris = dr * (im.isInstancedMesh ? im.count : 1) * ((g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : 1);
      const calls = Array.isArray(m.material) ? Math.max(1, g.groups.length) : 1;
      const k = keyOf(m);
      const r = rows.get(k) ?? { calls: 0, tris: 0 };
      r.calls += calls;
      r.tris += tris;
      rows.set(k, r);
    });
    return [...rows.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 14).map(([k, r]) => `${k}: ${r.calls} calls, ${Math.round(r.tris / 1000)}k`);
  };
  return { main: run(camera, false), shadow: world.sky.sun.castShadow ? run(world.sky.sun.shadow.camera, true) : [] };
}

async function prepareView(name: string): Promise<{ view: ViewDef; area: AreaRuntime; route: Route; areaBuildMs: number }> {
  const view = VIEWS[name];
  const tb = performance.now();
  const area = world.setActiveArea(view.area);
  const areaBuildMs = Math.round(performance.now() - tb);
  state.world.minute = view.hour * 60;
  world.syncState(state);
  npcs?.snapAll(state);
  const route = buildRoute(area, view.walk);
  lastYaw = route.pts.length > 1 ? Math.atan2(route.pts[1].x - route.pts[0].x, route.pts[1].z - route.pts[0].z) : 0;
  return { view, area, route, areaBuildMs };
}

async function measureView(name: string): Promise<Record<string, unknown>> {
  const { view, area, route, areaBuildMs } = await prepareView(name);
  info.textContent = `Messe ${name} …`;
  // erstes Bild: enthält ggf. Shader-Kompilierung für neue Materialien
  const progBefore = renderer.info.programs?.length ?? 0;
  let p = place(view, route, area, 0);
  await nextFrame();
  let s = performance.now();
  stepScene(DT, view, area, p.speed);
  renderer.info.reset();
  renderFrame();
  const firstFrameMs = performance.now() - s;
  const newPrograms = (renderer.info.programs?.length ?? 0) - progBefore;
  for (let i = 0; i < WARM; i++) {
    await nextFrame();
    p = place(view, route, area, (i / WARM) * 0.02);
    stepScene(DT, view, area, p.speed);
    renderer.info.reset();
    renderFrame();
  }
  const stats = new FrameStats();
  const shUpd0 = wx.shadows?.updates ?? 0;
  const progBefore2 = renderer.info.programs?.length ?? 0;
  let hitchMax = 0;
  let bd: ReturnType<typeof breakdown> | null = null;
  for (let i = 0; i < FRAMES; i++) {
    const ts = await nextFrame();
    void ts;
    p = place(view, route, area, i / (FRAMES - 1));
    shadowAcc = { ms: 0, calls: 0 };
    s = performance.now();
    stepScene(DT, view, area, p.speed);
    const s2 = performance.now();
    renderer.info.reset();
    renderFrame();
    const s3 = performance.now();
    const sample: FrameSample = {
      frame: s3 - s,
      update: s2 - s,
      render: s3 - s2,
      shadow: shadowAcc.ms,
      matrix: matrixMs,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      shadowCalls: shadowAcc.calls,
    };
    stats.push(sample);
    hitchMax = Math.max(hitchMax, sample.frame);
    if (wantBreakdown && i === Math.floor(FRAMES * 0.35)) bd = breakdown();
  }
  const mem = renderer.info.memory;
  return {
    view: name,
    area: view.area,
    hour: view.hour,
    frames: FRAMES,
    areaBuildMs,
    firstFrameMs: Math.round(firstFrameMs * 10) / 10,
    newProgramsFirstFrame: newPrograms,
    newProgramsDuringRun: (renderer.info.programs?.length ?? 0) - progBefore2,
    shadowMapUpdates: wx.shadows ? (wx.shadows.enabled ? (wx.shadows.updates - shUpd0) : FRAMES) : FRAMES,
    activeLights: (world.lightPool as unknown as { activeCount?: number }).activeCount,
    ...summarize(stats),
    programs: renderer.info.programs?.length ?? 0,
    geometries: mem.geometries,
    textures: mem.textures,
    scene: countObjects(),
    ...(bd ? { breakdown: bd } : {}),
  };
}

async function main(): Promise<void> {
  await world.build((pr, t) => (info.textContent = `${Math.round(pr * 100)} % – ${t}`));
  load.worldBuildMs = Math.round(performance.now() - t0);
  const tn = performance.now();
  if (withNpcs) npcs = new NpcManager(world);
  if (params.get('prewarm') !== '0') (npcs as NpcManager & { prewarm?(): void })?.prewarm?.();
  if (params.get('cull') === '0' && wx.nature.cull) wx.nature.cull.enabled = false;
  if (params.get('shsched') === '0' && wx.shadows) wx.shadows.enabled = false;
  world.setActiveArea(world.exteriorId);
  world.syncState(state);
  npcs?.snapAll(state);
  load.npcSetupMs = Math.round(performance.now() - tn);
  const tp = performance.now();
  player = new CharacterModel(state.character.appearance, state.inventory.equipment ?? {}, { castShadow: true });
  world.scene.add(player.root);
  wx.trackShadowCaster?.(player.root);
  load.playerModelMs = Math.round(performance.now() - tp);
  // Innenräume, die gemessen werden, wie im Spiel beim ersten Betreten bauen (Zeit getrennt)
  const ti = performance.now();
  world.ensureArea(TAVERN);
  load.tavernBuildMs = Math.round(performance.now() - ti);
  const tm = performance.now();
  world.ensureArea(MINE);
  load.mineBuildMs = Math.round(performance.now() - tm);
  if (withCreatures) {
    const tc = performance.now();
    let seed = 0.11;
    for (const enc of EICHENFURT.encounters ?? []) {
      const area = world.peekArea(enc.area);
      if (!area) continue;
      for (const m of enc.monsters) {
        const model = createCreatureModel(m.monster as MonsterModelKind, { seed: (seed = (seed * 7.31 + 0.137) % 1) });
        model.root.position.set(m.pos[0], area.groundAt(m.pos[0], m.pos[1]), m.pos[1]);
        model.root.rotation.y = m.yaw ?? 0;
        model.root.visible = false;
        world.scene.add(model.root);
        creatures.push({ model, area: enc.area, x: m.pos[0], z: m.pos[1], yaw: m.yaw ?? 0 });
      }
    }
    load.creatureModelsMs = Math.round(performance.now() - tc);
    load.creatures = creatures.length;
  }
  world.setActiveArea(world.exteriorId);
  await precompile();
  load.totalMs = Math.round(performance.now() - t0);

  if (hold) {
    const { view, area, route } = await prepareView(hold);
    // Gefahr-/Treffer-Rand zur Ansicht (danger=0..1, hit=0..1)
    if (params.get('danger')) gx.post?.setDanger?.(Number(params.get('danger')));
    const loop = () => {
      const p = place(view, route, area, holdT);
      stepScene(DT, view, area, p.speed);
      renderer.info.reset();
      renderFrame();
      requestAnimationFrame(loop);
    };
    loop();
    // ein paar Bilder warten, bis Gras/Lichter verteilt sind
    for (let i = 0; i < 30; i++) await nextFrame();
    if (params.get('hit')) {
      gx.post?.pulseHit?.(Number(params.get('hit')));
      await nextFrame();
    }
    const r = renderer.info.render;
    (window as unknown as Record<string, unknown>).__perf = { done: true, hold, calls: r.calls, triangles: r.triangles };
    info.textContent = `${hold} · t=${holdT} · ${r.calls} Drawcalls · ${Math.round(r.triangles / 1000)}k Dreiecke`;
    if (params.get('panel') === '0') info.style.display = 'none';
    return;
  }

  const names = (params.get('views') ?? Object.keys(VIEWS).join(',')).split(',').filter((n) => VIEWS[n]);
  const views: Record<string, unknown>[] = [];
  for (const n of names) {
    views.push(await measureView(n));
    (window as unknown as Record<string, unknown>).__perf = { done: false, partial: { load, views } };
  }
  const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } }).memory;
  const result = {
    quality,
    post: gx.post?.enabled ?? false,
    pixelRatio: renderer.getPixelRatio(),
    size: renderer.getDrawingBufferSize(new THREE.Vector2()).toArray(),
    npcs: npcs?.list.length ?? 0,
    load,
    memory: perfMem ? { usedJSHeapMB: Math.round(perfMem.usedJSHeapSize / 1048576), totalJSHeapMB: Math.round(perfMem.totalJSHeapSize / 1048576) } : null,
    views,
  };
  (window as unknown as Record<string, unknown>).__perf = { done: true, result };
  info.textContent = JSON.stringify(result, null, 1);
  console.log('[perf]', JSON.stringify(result));
}

(window as unknown as Record<string, unknown>).__perf = { done: false };
(window as unknown as Record<string, unknown>).__perfApi = { world, renderer, camera, graphics, npcs: () => npcs, NPCS: NPCS.length };
main().catch((e) => {
  console.error(e);
  info.textContent = String(e?.stack ?? e);
  (window as unknown as Record<string, unknown>).__perf = { done: true, error: String(e?.stack ?? e) };
});
