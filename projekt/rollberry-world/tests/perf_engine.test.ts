import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AdaptiveResolution, ShadowScheduler } from '../src/engine/graphics';
import { ShadowCull, SHADOW_PROXY_LAYER, ViewCull } from '../src/engine/nature/cull';
import { ScatterLayer, type ScatterItem } from '../src/engine/nature/scatter';
import { FrameStats, percentile, summarize } from '../src/engine/perf';
import { animDue, animInterval } from '../src/engine/perf/lod';

const run = (a: AdaptiveResolution, seconds: number, fps: number, cpuShare = 0.3) => {
  let changed = 0;
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) if (a.sample(dt, dt * 1000 * cpuShare)) changed++;
  return changed;
};

describe('AdaptiveResolution', () => {
  it('senkt bei dauerhaft langsamer GPU und hebt mit Hysterese wieder an', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    run(a, 2.5, 35);
    expect(a.scale).toBeCloseTo(0.9);
    run(a, 20, 35);
    expect(a.scale).toBe(a.min);
    // schnell genug: erst nach 6 s ein kleiner Schritt nach oben
    run(a, 5, 60);
    expect(a.scale).toBe(a.min);
    run(a, 1.5, 60);
    expect(a.scale).toBeCloseTo(a.min + 0.05);
  });

  it('senkt nicht, wenn die CPU bremst, und tut nichts, wenn abgeschaltet', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    run(a, 10, 30, 0.95);
    expect(a.scale).toBe(1);
    const b = new AdaptiveResolution();
    run(b, 10, 20);
    expect(b.scale).toBe(1);
  });

  it('sperrt das Anheben nach einem Pendeln', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    run(a, 2.5, 30); // 0.9
    run(a, 7, 60); // → 0.95
    expect(a.scale).toBeCloseTo(0.95);
    run(a, 2.5, 30); // sofort wieder langsam → 0.85, Anheben 30 s gesperrt
    expect(a.scale).toBeCloseTo(0.85);
    run(a, 20, 60);
    expect(a.scale).toBeCloseTo(0.85);
    run(a, 15, 60);
    expect(a.scale).toBeGreaterThan(0.85);
  });
});

describe('ShadowScheduler', () => {
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.position.set(10, 20, 5);
  sun.shadow.map = {} as THREE.WebGLRenderTarget; // „vorhanden“
  const focus = new THREE.Vector3();

  it('zeichnet bei Stillstand nur jedes n-te Bild, bei Bewegung sofort', () => {
    const s = new ShadowScheduler();
    s.setQuality('high');
    const npc = new THREE.Object3D();
    new THREE.Scene().add(npc);
    s.track(npc);
    const flags: boolean[] = [];
    for (let i = 0; i < 9; i++) {
      s.update(sun, false, focus);
      flags.push(sun.shadow.needsUpdate);
      sun.shadow.needsUpdate = false; // wie three nach dem Zeichnen
    }
    expect(sun.shadow.autoUpdate).toBe(false);
    expect(flags[0]).toBe(true);
    expect(flags.filter(Boolean).length).toBe(3);
    npc.position.x += 0.5;
    s.update(sun, false, focus);
    expect(sun.shadow.needsUpdate).toBe(true);
    sun.shadow.needsUpdate = false;
    sun.target.position.x += 1;
    s.update(sun, false, focus);
    expect(sun.shadow.needsUpdate).toBe(true);
  });

  it('innen nie, abgeschaltet jedes Bild', () => {
    const s = new ShadowScheduler();
    for (let i = 0; i < 5; i++) s.update(sun, true, focus);
    expect(sun.shadow.needsUpdate).toBe(false);
    s.enabled = false;
    s.update(sun, false, focus);
    expect(sun.shadow.autoUpdate).toBe(true);
  });
});

describe('Animations-LOD', () => {
  it('nah und im Gespräch jedes Bild, fern und außer Sicht seltener', () => {
    expect(animInterval(3, true, false)).toBe(1);
    expect(animInterval(60, false, true)).toBe(1);
    expect(animInterval(30, true, false)).toBeGreaterThan(1);
    expect(animInterval(60, false, false)).toBeGreaterThan(animInterval(60, true, false));
    const due = Array.from({ length: 8 }, (_, f) => animDue(f, 3, 4)).filter(Boolean).length;
    expect(due).toBe(2);
  });
});

function makeCamera(x: number, z: number, yaw: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1400);
  cam.position.set(x, 2, z);
  cam.lookAt(x + Math.sin(yaw) * 10, 2, z + Math.cos(yaw) * 10);
  cam.updateMatrixWorld();
  return cam;
}

describe('Vegetation: Sicht-Prüfung und Schatten-Stellvertreter', () => {
  const geo = new THREE.BoxGeometry(1, 4, 1).translate(0, 2, 0);
  const mats = { material: new THREE.MeshLambertMaterial(), depth: new THREE.MeshDepthMaterial() };
  const items: ScatterItem[] = [];
  for (let x = -100; x <= 100; x += 5) for (let z = -100; z <= 100; z += 5) items.push({ x, y: 0, z, rot: 0, s: 1 });

  it('zeichnet nur Zellen im Sichtkegel, Schatten auch hinter der Kamera', () => {
    const layer = new ScatterLayer('t', items, [{ geometry: geo, maxDist: 60, castShadow: true }], mats);
    const all = new ScatterLayer('a', items, [{ geometry: geo, maxDist: 60, castShadow: true }], mats);
    const view = new ViewCull();
    view.update(makeCamera(0, 0, 0));
    layer.update(0, 0, true, view);
    all.update(0, 0, true);
    const visible = layer.meshes[0].count;
    expect(visible).toBeGreaterThan(20);
    expect(visible).toBeLessThan(all.meshes[0].count * 0.6);
    // ein Objekt direkt vor der Kamera ist enthalten, eines weit hinten nicht
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const zs: number[] = [];
    for (let i = 0; i < visible; i++) {
      m.fromArray(layer.meshes[0].instanceMatrix.array, i * 16);
      pos.setFromMatrixPosition(m);
      zs.push(pos.z);
    }
    expect(zs).toContain(20);
    expect(zs.some((z) => z < -30)).toBe(false);
    // Hauptdurchgang wirft keine Schatten; Stellvertreter nur auf Ebene 1
    expect(layer.meshes[0].castShadow).toBe(false);
    const proxy = layer.shadowMesh!;
    expect(proxy.layers.isEnabled(SHADOW_PROXY_LAYER)).toBe(true);
    expect(proxy.layers.isEnabled(0)).toBe(false);
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    const ext = 38;
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 320 });
    sun.position.set(60, 120, 30);
    sun.target.position.set(0, 0, 0);
    sun.updateMatrixWorld();
    const sc = new ShadowCull();
    sc.update(sun);
    layer.updateShadow(0, 0, sc);
    expect(proxy.visible).toBe(true);
    expect(proxy.count).toBeGreaterThan(0);
    let behind = 0;
    for (let i = 0; i < proxy.count; i++) {
      m.fromArray(proxy.instanceMatrix.array, i * 16);
      pos.setFromMatrixPosition(m);
      if (pos.z < -10) behind++;
      expect(Math.hypot(pos.x, pos.z)).toBeLessThanOrEqual(60.01);
    }
    expect(behind).toBeGreaterThan(0);
    expect(proxy.count).toBeLessThan(all.meshes[0].count);
  });

  it('rechnet nur bei merklicher Drehung/Bewegung neu', () => {
    const view = new ViewCull();
    expect(view.update(makeCamera(0, 0, 0))).toBe(true);
    expect(view.update(makeCamera(0.3, 0, 0.03))).toBe(false);
    expect(view.update(makeCamera(0.3, 0, 0.3))).toBe(true);
    expect(view.update(makeCamera(3, 0, 0.3))).toBe(true);
  });
});

describe('Messwerkzeuge', () => {
  it('Median/P95 und Zusammenfassung', () => {
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    const st = new FrameStats(16);
    for (let i = 1; i <= 20; i++) st.push({ frame: i, update: 1, render: i - 1, shadow: 0, matrix: 0, calls: 100, triangles: 1000, shadowCalls: 0 });
    expect(st.count).toBe(16);
    const s = summarize(st);
    expect(s.cpu.frameMed).toBeGreaterThan(7);
    expect(s.info.callsMed).toBe(100);
  });
});
