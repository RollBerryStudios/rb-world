import * as THREE from 'three';
import { NPCS } from '../src/data/npcs';
import { defaultAppearance } from '../src/data/races';
import { EICHENFURT } from '../src/data/world/eichenfurt/index';
import { AudioEngine, type Surface } from '../src/engine/audio';
import { AmbientLife, BarkSystem, WeatherLook, WeatherSystem, WetSurfaces, breathChill, type AmbientQuality, type WeatherKind } from '../src/engine/ambient';
import { ThirdPersonCamera } from '../src/engine/camera';
import { CharacterModel } from '../src/engine/character';
import { Graphics } from '../src/engine/graphics';
import { natureUniforms } from '../src/engine/nature/uniforms';
import { NpcManager } from '../src/engine/npcs';
import type { LightAnchor } from '../src/engine/types';
import { World, type AreaRuntime } from '../src/engine/world';
import { createNewGame } from '../src/systems/newgame';
import { BarkLayer } from '../src/ui/barks';

/**
 * Prüfstand „Lebendige Welt“ (Rolle L): echte Region wie im Spiel, frei fliegen oder Figur steuern,
 * Uhrzeit/Wetter/Qualität umschalten, Zurufe testen, Kosten messen.
 * URL: ?place=dorf&hour=12&weather=rain&quality=high&mode=hero&clean=1&run=0
 * Für Playwright: window.__amb (ready, set(...), measure(frames), bark(id), stats()).
 */

const q = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const info = $('info');
if (q.get('clean') === '1') document.body.classList.add('clean');

const canvas = $<HTMLCanvasElement>('game-canvas');
if (q.get('auto') === '1') {
  // Bildschirmfotos ohne eigene Bildschleife: Zeichenpuffer behalten
  const orig = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, id: string, o?: object) => RenderingContext | null;
  (HTMLCanvasElement.prototype as unknown as { getContext: typeof orig }).getContext = function (id: string, o?: object) {
    return orig.call(this, id, id.startsWith('webgl') ? { ...(o ?? {}), preserveDrawingBuffer: true } : o);
  };
}
const graphics = new Graphics(canvas);
const renderer = graphics.renderer;
const camera = graphics.camera;
let quality = (q.get('quality') ?? 'high') as AmbientQuality;
(graphics as Graphics & { setQuality?(q: string): void }).setQuality?.(quality);

const world = new World(renderer, EICHENFURT, quality);
const state = createNewGame({ name: 'Prüferin', appearance: defaultAppearance('human', 'f'), outfitId: 'traveler', id: 'ambient-dev', now: '2026-01-01T00:00:00.000Z', hero: { classId: 'ranger', background: 'folk_hero', bonusTalent: 'ueberreden' } });
state.world.day = 7;
let hour = Number(q.get('hour') ?? 12);
let forced: WeatherKind | 'auto' = (q.get('weather') as WeatherKind) ?? 'auto';
let mode: 'fly' | 'hero' = q.get('mode') === 'hero' ? 'hero' : 'fly';
/** Nachbearbeitung (P) nur auf Wunsch: ?post=1 */
const usePost = q.get('post') === '1';
/** Automatisierung (Playwright): keine eigene Bildschleife, gezeichnet wird nur über __amb.step */
const auto = q.get('auto') === '1';

const PLACES: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
  dorf: { pos: [-26, 16, 34], look: [0, 4, -4] },
  markt: { pos: [9, 1.8, 12], look: [-2, 2.2, 0] },
  felder: { pos: [-8, 7, 46], look: [-30, 2, 70] },
  fluss: { pos: [55, 2.4, 20], look: [42, 0.4, 36] },
  warte: { pos: [113, 9, -110], look: [128, 4, -129] },
  hof: { pos: [-84, 9, 84], look: [-104, 3, 102] },
  lichtung: { pos: [94, 2.6, -63], look: [105, 1.4, -75] },
  bruecke: { pos: [30, 3.5, 2], look: [46, 2, 6] },
};

const audio = new AudioEngine();
let ambient!: AmbientLife;
let look!: WeatherLook;
let wet!: WetSurfaces;
let npcs!: NpcManager;
let hero: CharacterModel | null = null;
const weather = new WeatherSystem(1234);
const bark = new BarkSystem();
const barkLayer = new BarkLayer(document.body);
const tpc = new ThirdPersonCamera(camera);
const heroPos = new THREE.Vector3();
let heroYaw = 0;
let stepT = 0;
let elapsed = 0;
let lastCost = { ambient: 0, weather: 0 };

// ───────── Steuerung ─────────
const keys = new Set<string>();
let yaw = 0, pitch = 0, drag = false, lx = 0, ly = 0;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'KeyH') document.body.classList.toggle('clean');
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('mousedown', (e) => {
  drag = true;
  lx = e.clientX;
  ly = e.clientY;
  audio.init();
});
addEventListener('mouseup', () => (drag = false));
addEventListener('mousemove', (e) => {
  if (!drag) return;
  const dx = e.clientX - lx, dy = e.clientY - ly;
  lx = e.clientX;
  ly = e.clientY;
  if (mode === 'hero') tpc.rotate(dx, dy);
  else {
    yaw -= dx * 0.004;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - dy * 0.004));
  }
});

function gotoPlace(name: string): void {
  const p = PLACES[name] ?? PLACES.dorf;
  const g = world.hf.walkHeightAt(p.pos[0], p.pos[2]);
  camera.position.set(p.pos[0], g + p.pos[1], p.pos[2]);
  const gl = world.hf.walkHeightAt(p.look[0], p.look[2]);
  const d = new THREE.Vector3(p.look[0] - p.pos[0], gl + p.look[1] - camera.position.y, p.look[2] - p.pos[2]);
  yaw = Math.atan2(-d.x, -d.z);
  pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  heroPos.set(p.pos[0] + d.x * 0.25, 0, p.pos[2] + d.z * 0.25);
  heroPos.y = world.hf.walkHeightAt(heroPos.x, heroPos.z);
  heroYaw = Math.atan2(d.x, d.z);
  tpc.snapBehind(heroYaw);
  bark.reset();
  barkLayer.clear();
}

function surfaceAt(x: number, z: number): Surface {
  if (world.hf.waterDepthAt(x, z) > 0.03) return 'water';
  const g = world.hf.groundAt(x, z);
  if (g === 'cobble' || g === 'rock') return 'stone';
  if (g === 'road' || g === 'path' || g === 'field' || g === 'farm') return 'dirt';
  if (g === 'sand') return 'sand';
  return 'grass';
}

function moveFly(dt: number): void {
  const sp = (keys.has('ShiftLeft') ? 22 : 7) * dt;
  const f = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  if (keys.has('KeyW')) camera.position.addScaledVector(f, sp);
  if (keys.has('KeyS')) camera.position.addScaledVector(f, -sp);
  if (keys.has('KeyD')) camera.position.addScaledVector(r, sp);
  if (keys.has('KeyA')) camera.position.addScaledVector(r, -sp);
  if (keys.has('KeyE')) camera.position.y += sp;
  if (keys.has('KeyQ')) camera.position.y -= sp;
  camera.position.y = Math.max(camera.position.y, world.hf.heightAt(camera.position.x, camera.position.z) + 0.4);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

function moveHero(dt: number, area: AreaRuntime): { speed: number; running: boolean } {
  const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const str = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const running = keys.has('ShiftLeft');
  let speed = 0;
  if (fwd || str) {
    const cy = tpc.yaw;
    const dx = Math.sin(cy) * fwd - Math.cos(cy) * str, dz = Math.cos(cy) * fwd + Math.sin(cy) * str;
    const l = Math.hypot(dx, dz);
    speed = running ? 5.6 : 2.6;
    heroPos.x += (dx / l) * speed * dt;
    heroPos.z += (dz / l) * speed * dt;
    heroYaw = Math.atan2(dx, dz);
  }
  heroPos.y = area.groundAt(heroPos.x, heroPos.z);
  if (hero) {
    hero.root.position.copy(heroPos);
    hero.root.rotation.y = heroYaw;
    hero.update(dt, { speed, running, airborne: false, activity: 'idle' });
  }
  tpc.setMotion({ speed, running, grounded: true });
  tpc.update(dt, heroPos, 1.7, area.collision, area.groundAt);
  stepT -= dt * (speed > 0 ? 1 : 0);
  if (speed > 0 && stepT <= 0) {
    stepT = running ? 0.31 : 0.48;
    const s = surfaceAt(heroPos.x, heroPos.z);
    ambient.steps.step(heroPos, s, running, weather.state.wetness, 1 - 0.7 * world.sky.nightFactor);
    audio.footstep(s, running);
  }
  return { speed, running };
}

function anchorWeight(a: LightAnchor, area: AreaRuntime): number {
  if (a.handle) {
    const h = area.built.handles[a.handle];
    if (!h || !h.visible) return 0;
  }
  const night = world.sky.nightFactor;
  if (a.nightOnly) return night > 0.05 ? night : 0;
  return 1;
}

const _head = new THREE.Vector3();
const _proj = new THREE.Vector3();
function barkAnchor(id: string): { x: number; y: number; dist: number; occluded?: boolean } | null {
  const n = npcs.get(id);
  if (!n || !n.present || n.area !== world.activeId) return null;
  npcs.headPosition(n, _head);
  _head.y += 0.55;
  _proj.copy(_head).project(camera);
  if (_proj.z > 1 || _proj.z < -1) return null;
  const dist = camera.position.distanceTo(_head);
  const dir = _head.clone().sub(camera.position).normalize();
  const hit = world.active.collision.raycast([camera.position.x, camera.position.y, camera.position.z], [dir.x, dir.y, dir.z], dist);
  return { x: (_proj.x * 0.5 + 0.5) * innerWidth, y: (-_proj.y * 0.5 + 0.5) * innerHeight, dist, occluded: hit < dist - 0.6 };
}

function forceBark(id?: string): string | null {
  const area = world.activeId;
  const list = npcs.inArea(area).filter((n) => n.model?.root.visible !== false);
  const target = id ? npcs.get(id) : list.sort((a, b) => Math.hypot(a.x - camera.position.x, a.z - camera.position.z) - Math.hypot(b.x - camera.position.x, b.z - camera.position.z))[0];
  if (!target) return null;
  const cands = bark.candidates({ id: target.def.id, area, x: target.x, y: target.y, z: target.z, activity: target.activity, talking: false, voice: target.def.voice }, barkCtx());
  const b = cands[Math.floor(Math.random() * cands.length)];
  if (!b) return null;
  barkLayer.show(target.def.id, b.text, { duration: 6, name: target.def.name.split(' ')[0] });
  audio.voice(target.def.voice, 6);
  return `${target.def.id}: ${b.text}`;
}

function barkCtx() {
  const ground = mode === 'hero' ? heroPos : new THREE.Vector3(camera.position.x, world.hf.heightAt(camera.position.x, camera.position.z), camera.position.z);
  return { state, playerArea: world.activeId, playerPos: ground, minute: state.world.minute, weather: weather.state.kind, inside: false, danger: false, blocked: false };
}

function syncWeather(): void {
  if (forced === 'auto') weather.force(null, state.world.day, state.world.minute);
  else {
    // ganzer Tag, bereits voll eingeblendet (Prüfstand)
    weather.force(forced, state.world.day, -120, 30 * 60);
  }
}

// ───────── Bildschleife ─────────
let last = performance.now();
let paused = false;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) step(dt);
  requestAnimationFrame(frame);
}

function step(dt: number, render = true): void {
  elapsed += dt;
  if ($<HTMLInputElement>('run').checked) {
    hour = (hour + dt / 60) % 24;
    $<HTMLInputElement>('hour').value = String(hour);
  }
  state.world.minute = hour * 60;
  const area = world.active;
  graphics.frameStart(dt);
  let motion = { speed: 0, running: false };
  if (mode === 'hero') motion = moveHero(dt, area);
  else moveFly(dt);
  if (hero) hero.root.visible = mode === 'hero';
  const playerPos = mode === 'hero' ? heroPos : new THREE.Vector3(camera.position.x, world.hf.heightAt(camera.position.x, camera.position.z), camera.position.z);
  const tw = performance.now();
  const events = weather.update(dt, state.world.day, state.world.minute);
  const w = weather.state;
  lastCost.weather = performance.now() - tw;
  for (const e of events) {
    if (e.kind === 'thunder') {
      audio.thunder(e.distance, e.intensity, Math.sin(e.bearing));
      if (e.distance < 900) tpc.shake(0.04 * e.intensity, 0.8);
    }
  }
  npcs.update(dt, state, area.id, playerPos, true);
  world.update(dt, { time: elapsed, minuteOfDay: state.world.minute, nightFactor: world.sky.nightFactor, wind: 0.25 + 0.75 * w.windStrength, camera, playerPos }, anchorWeight);
  look.apply(w, world.sky.nightFactor, false);
  wet.apply(w.wetness);
  const ta = performance.now();
  ambient.update({ dt, time: elapsed, day: state.world.day, minute: state.world.minute, nightFactor: world.sky.nightFactor, playerPos, playerRunning: motion.running, camera, isInterior: false, weather: w });
  if (mode === 'hero') {
    const head = heroPos.clone();
    head.y += 1.62;
    ambient.steps.breathe(dt, head, Math.sin(heroYaw), Math.cos(heroYaw), breathChill(w, world.sky.nightFactor, state.world.minute), motion.running, 1 - 0.6 * world.sky.nightFactor);
  }
  lastCost.ambient = performance.now() - ta;
  const ev = bark.update(dt, npcs.inArea(area.id).map((n) => ({ id: n.def.id, area: n.area, x: n.x, y: n.y, z: n.z, activity: n.activity, talking: false, voice: n.def.voice })), barkCtx());
  if (ev) {
    barkLayer.show(ev.npc, ev.text, { duration: ev.duration, name: NPCS.find((d) => d.id === ev.npc)?.name.split(' ')[0] });
    audio.voice(ev.voice, ev.syllables);
  }
  barkLayer.update(dt, barkAnchor);
  audio.setWeather({ rain: w.rain, wind: w.windStrength, gust: w.gust, storm: w.storm, interior: false });
  audio.setAmbience({ interior: null, nightFactor: world.sky.nightFactor, river: 0.2, forest: 0.2, village: 0.5, fire: 0, forge: 0 });
  audio.update(dt);
  if (!render) return;
  renderer.info.reset();
  graphics.render(world.scene, camera, { post: usePost });
  if (Math.floor(elapsed * 4) !== Math.floor((elapsed - dt) * 4)) {
    const s = ambient.stats();
    $('hourv').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
    info.textContent =
      `Wetter: ${w.label}  Wolken ${w.cloudiness.toFixed(2)} Regen ${w.rain.toFixed(2)}\n` +
      `Nebel ${w.fog.toFixed(2)} Nässe ${w.wetness.toFixed(2)} Wind ${w.windStrength.toFixed(2)} Blitz ${w.lightningFlash.toFixed(2)}\n` +
      `Drawcalls ${renderer.info.render.calls}  Dreiecke ${(renderer.info.render.triangles / 1000).toFixed(0)}k\n` +
      `Ambient: ${s.drawObjects} Objekte, CPU ${lastCost.ambient.toFixed(2)} ms\n` +
      `Vögel ${s.birds} Insekten ${s.insects} Wasser ${s.water}\nRegentropfen ${s.rainDrops} Teilchen ${s.particles}`;
  }
}

// ───────── Panel ─────────
function wirePanel(): void {
  const placeSel = $<HTMLSelectElement>('place');
  for (const k of Object.keys(PLACES)) placeSel.add(new Option(k, k));
  placeSel.value = q.get('place') ?? 'dorf';
  placeSel.onchange = () => gotoPlace(placeSel.value);
  const hourIn = $<HTMLInputElement>('hour');
  hourIn.value = String(hour);
  hourIn.oninput = () => (hour = Number(hourIn.value));
  $<HTMLInputElement>('run').checked = q.get('run') === '1';
  const ws = $<HTMLSelectElement>('weather');
  ws.value = forced;
  ws.onchange = () => {
    forced = ws.value as WeatherKind | 'auto';
    syncWeather();
  };
  const qs = $<HTMLSelectElement>('quality');
  qs.value = quality;
  qs.onchange = () => {
    quality = qs.value as AmbientQuality;
    ambient.setQuality(quality);
  };
  const ms = $<HTMLSelectElement>('mode');
  ms.value = mode;
  ms.onchange = () => {
    mode = ms.value as 'fly' | 'hero';
    gotoPlace(placeSel.value);
  };
  $('bark').onclick = () => forceBark();
  $('sound').onclick = () => audio.init();
  $('hide').onclick = () => document.body.classList.add('clean');
}

async function measure(frames = 120): Promise<Record<string, number>> {
  paused = true;
  const run = async (withAmbient: boolean) => {
    ambient.object.visible = withAmbient;
    let calls = 0, cpu = 0, amb = 0, tris = 0;
    for (let i = 0; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      const t = performance.now();
      step(1 / 60);
      cpu += performance.now() - t;
      amb += lastCost.ambient + lastCost.weather;
      calls += renderer.info.render.calls;
      tris += renderer.info.render.triangles;
    }
    return { calls: calls / frames, cpu: cpu / frames, amb: amb / frames, tris: tris / frames };
  };
  const off = await run(false);
  const on = await run(true);
  ambient.object.visible = true;
  paused = false;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { callsOff: r(off.calls), callsOn: r(on.calls), extraCalls: r(on.calls - off.calls), frameCpuOff: r(off.cpu), frameCpuOn: r(on.cpu), ambientCpuMs: r(on.amb), trianglesOn: Math.round(on.tris), trianglesOff: Math.round(off.tris) };
}

async function main(): Promise<void> {
  const t0 = performance.now();
  await world.build((p, t) => (info.textContent = `${Math.round(p * 100)} % – ${t}`));
  world.setActiveArea(world.exteriorId);
  world.syncState(state);
  npcs = new NpcManager(world);
  npcs.snapAll(state);
  hero = new CharacterModel(state.character.appearance, state.inventory.equipment ?? {}, { castShadow: true });
  world.scene.add(hero.root);
  const tAmb = performance.now();
  ambient = new AmbientLife(world.scene, EICHENFURT, world.hf, quality, { audio });
  ambient.setLanterns(world.settlement.lights.filter((a) => a.nightOnly));
  const probe = q.get('probe') === '0' ? { roofPerches: 0, ruinPerches: 0 } : await ambient.probeSettlement(renderer, world.settlement.root);
  const ambBuildMs = performance.now() - tAmb;
  look = new WeatherLook(world.sky, world.scene, renderer, natureUniforms);
  wet = new WetSurfaces([world.settlement.root, world.nature.root]);
  syncWeather();
  wirePanel();
  gotoPlace(q.get('place') ?? 'dorf');
  (window as unknown as { __amb: unknown }).__amb = {
    ready: true,
    load: { worldMs: Math.round(tAmb - t0), ambientMs: Math.round(ambBuildMs), ...probe, wetMaterials: wet.materials, lanterns: ambient.habitat.lanterns.length, villagePerches: ambient.habitat.zones.village.perches.length },
    set(o: { hour?: number; weather?: WeatherKind | 'auto'; place?: string; quality?: AmbientQuality; mode?: 'fly' | 'hero' }) {
      if (o.hour !== undefined) hour = o.hour;
      if (o.weather) {
        forced = o.weather;
        syncWeather();
      }
      if (o.quality) ambient.setQuality((quality = o.quality));
      if (o.mode) mode = o.mode;
      if (o.place) gotoPlace(o.place);
    },
    view(px: number, py: number, pz: number, lx2: number, ly2: number, lz2: number) {
      camera.position.set(px, py, pz);
      const d = new THREE.Vector3(lx2 - px, ly2 - py, lz2 - pz);
      yaw = Math.atan2(-d.x, -d.z);
      pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    },
    weather: () => weather.state,
    stats: () => ambient.stats(),
    bark: forceBark,
    measure,
    /** n Bilder simulieren (nur das letzte wird gezeichnet) */
    step: (n: number) => {
      for (let i = 0; i < n; i++) step(1 / 30, i === n - 1);
    },
    gl: () => renderer.getContext().getContextAttributes(),
    cam: () => ({ fov: camera.fov, x: camera.position.x, y: camera.position.y, z: camera.position.z, hero: heroPos.toArray() }),
    snap: () => {
      step(1 / 30, true);
      return canvas.toDataURL('image/png');
    },
    flocks: () => ambient.debugFlocks(),
    npcPos: (id: string) => {
      const n = npcs.get(id);
      return n ? { x: n.x, y: n.y, z: n.z, area: n.area } : null;
    },
    perches: (zone: 'village' | 'ruin' | 'farm' = 'village') => ambient.habitat.zones[zone].perches.slice(0, 200),
    habitat: () => ({ village: ambient.habitat.zones.village.perches.length, ruin: ambient.habitat.zones.ruin.perches.length, flowers: ambient.habitat.flowers.length, glow: ambient.habitat.glow.length }),
  };
  if (!auto) requestAnimationFrame(frame);
  else step(1 / 30);
}

main().catch((e) => {
  console.error(e);
  info.textContent = `Fehler: ${e}`;
});
