import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FACE_KEY_MAX, FACE_KEY_MIN, FIGURE_KNEE, FIGURE_MAX, FIGURE_SHOULDER_GLSL, faceKeyIntensity, figureShoulder, lightAtFace, pointLightAt } from '../src/engine/faceLight';
import { createCharacterMaterials } from '../src/engine/character/materials';
import { buildInterior, createMaterialLibrary } from '../src/engine/builders';
import texWorkerSource from '../src/engine/builders/texWorker.ts?raw';
import { EICHENFURT } from '../src/data/world/eichenfurt';

/** Bildfehler 3.3.1: schwarze Texturen aus dem Worker, überstrahlte Gesichter, Lichtschlitze im Regal */

beforeAll(() => {
  const create = () => ({
    width: 0, height: 0,
    getContext: () => new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => {
        if (k in t) return t[k];
        if (k === 'createImageData' || k === 'getImageData') return (...a: number[]) => { const [w, h] = a.length > 2 ? [a[2], a[3]] : a; return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
        if (/Gradient$/.test(k)) return () => ({ addColorStop: () => undefined });
        return () => undefined;
      },
      set: (t, k: string, v) => { t[k] = v; return true; },
    }),
  });
  (globalThis as unknown as { document?: unknown }).document ??= { createElement: create };
});

describe('Textur-Worker', () => {
  it('liest die Bilder aus dem Hauptspeicher, damit sie das Ende des Workers überstehen', () => {
    // Das Verhalten selbst zeigt nur ein Browser (Chromium 147/151, siehe referenzbilder.mjs --pruefen); hier zählt,
    // dass jede Leinwand, aus der ein ImageBitmap übergeben wird, im Hauptspeicher liegt
    const src = texWorkerSource;
    const flipped = src.slice(src.indexOf('function flipped'), src.indexOf('transferToImageBitmap'));
    expect(flipped).toContain("getContext('2d', { willReadFrequently: true })");
    expect(src.match(/transferToImageBitmap\(\)/g)).toHaveLength(1);
  });
});

describe('Belichtung der Gesichter', () => {
  it('Schulter: unten unverändert, stetig, monoton, nie über der Obergrenze', () => {
    expect(figureShoulder(0.2)).toBe(0.2);
    expect(figureShoulder(FIGURE_KNEE + 1e-6)).toBeCloseTo(FIGURE_KNEE, 5);
    let last = 0;
    for (let m = 0; m < 20; m += 0.01) {
      const v = figureShoulder(m);
      expect(v).toBeGreaterThanOrEqual(last);
      expect(v).toBeLessThanOrEqual(FIGURE_MAX);
      last = v;
    }
  });
  it('beide Figurenmaterialien (fein und vereinfacht) enthalten die Schulter hinter der Aufhellung', () => {
    for (const simple of [false, true]) {
      const m = createCharacterMaterials(undefined, undefined, simple);
      for (const mat of [m.matte, m.metal, m.scales]) {
        const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
        mat.onBeforeCompile(sh as never, null as never);
        const at = sh.fragmentShader.indexOf(FIGURE_SHOULDER_GLSL);
        expect(at).toBeGreaterThan(sh.fragmentShader.indexOf('* rbcFill;'));
      }
    }
  });
  it('Gesichtslicht füllt nur auf: im hellen Raum klein, im dunklen wie bisher', () => {
    expect(faceKeyIntensity(9)).toBe(FACE_KEY_MIN);
    expect(faceKeyIntensity(0)).toBe(FACE_KEY_MAX);
    expect(faceKeyIntensity(2.4)).toBeCloseTo(1, 5);
  });
  it('Licht am Gesicht: Lampen zählen mit Abstand, das Gesichtslicht selbst nicht', () => {
    const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 0);
    const near = new THREE.PointLight(0xffffff, 3, 10, 1.4), key = new THREE.PointLight(0xffffff, 1.6, 3, 1.4);
    near.position.set(0, 1, 0);
    const at = new THREE.Vector3();
    const base = lightAtFace(at, hemi, sun, [], null);
    expect(base).toBeCloseTo(1, 5);
    expect(lightAtFace(at, hemi, sun, [key], key)).toBeCloseTo(base, 5);
    expect(lightAtFace(at, hemi, sun, [near, key], key)).toBeGreaterThan(base + 1);
    expect(pointLightAt(3, 12, 10, 1.4)).toBe(0);
  });
});

describe('Regale', () => {
  it('durch keine Fuge der Rückwand sieht man die Wand dahinter', () => {
    const area = EICHENFURT.areas.find((a) => a.interior?.furniture.some((f) => f.type === 'bottle_shelf'))!;
    const shelf = area.interior!.furniture.find((f) => f.type === 'bottle_shelf')!;
    const built = buildInterior(EICHENFURT, area.id, createMaterialLibrary());
    built.root.updateMatrixWorld(true);
    // alle Dreiecke in Weltkoordinaten, die die Prüfzeile (y = 2,05, frei von Flaschen und Krügen) vor der Wand kreuzen
    const [sx, sz] = shelf.pos, back = sz - 0.18, Y = 2.05;
    const spans: [number, number][] = [];
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    built.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), idx = m.geometry.index, n = idx ? idx.count : p.count;
      for (let i = 0; i < n; i += 3) {
        for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(p, idx ? idx.getX(i + j) : i + j).applyMatrix4(m.matrixWorld);
        if (v.some((q) => q.z < back - 1e-4 || q.z > sz + 0.3) || Math.min(v[0].y, v[1].y, v[2].y) > Y || Math.max(v[0].y, v[1].y, v[2].y) < Y) continue;
        const xs: number[] = [];
        for (let j = 0; j < 3; j++) { const q = v[j], r = v[(j + 1) % 3]; if ((q.y - Y) * (r.y - Y) < 0) xs.push(q.x + ((r.x - q.x) * (Y - q.y)) / (r.y - q.y)); }
        if (xs.length === 2) spans.push([Math.min(...xs), Math.max(...xs)]);
      }
    });
    let gaps = 0;
    for (let x = sx - 1.2; x <= sx + 1.2; x += 0.0015) if (!spans.some(([l, r]) => l <= x && x <= r)) gaps++;
    expect(gaps).toBe(0);
  });
});
