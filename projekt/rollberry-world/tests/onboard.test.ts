import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultAppearance } from '../src/data/races';
import { createBuildAtlas, setActiveBuildAtlas } from '../src/engine/builders/atlas';
import { GeometrySink } from '../src/engine/builders/sink';
import { planksTexture, plasterTexture } from '../src/engine/builders/textures';
import { CharacterModel } from '../src/engine/character';
import { AdaptiveResolution, LightPool, ShadowScheduler } from '../src/engine/graphics';
import { skipHiddenChildMatrices } from '../src/engine/matrixSkip';
import { qualityProfile } from '../src/engine/quality';
import type { LightAnchor } from '../src/engine/types';
import { collectCullableProps } from '../src/engine/world';

/**
 * Onboard-Grafik (Messung auf Intel Iris 5100): weniger Materialwechsel und Zeichenaufrufe, feste Lichterzahl,
 * gedrosselte Schattenkarte, Pixelbudget, Matrizen ausgeblendeter Teile überspringen.
 */

/** Canvas-Ersatz für Node (Breite/Höhe, Pixelpuffer) */
function installCanvasStub(): void {
  const g = globalThis as unknown as { document?: unknown };
  if (g.document) return;
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'createImageData') return (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
        if (k === 'createRadialGradient' || k === 'createLinearGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set: () => true,
    },
  );
  g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
}

beforeAll(() => installCanvasStub());

describe('Bau-Atlas (ein Material für einfache statische Teile)', () => {
  it('ordnet Bibliotheksmaterialien Ebenen zu und lässt Sonderfälle aus', () => {
    const plaster = plasterTexture();
    const planks = planksTexture();
    const atlas = createBuildAtlas([plaster, planks])!;
    expect(atlas).not.toBeNull();
    expect(atlas.layers).toBe(3);
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
    const a = atlas.eligible(std({ map: plaster.map, bumpMap: plaster.bump, bumpScale: 0.35, color: '#c08070', roughness: 0.95 }))!;
    expect(a.layer).toBe(1);
    expect(a.bumpScale).toBeCloseTo(0.35);
    expect(atlas.eligible(std({ map: planks.map, roughness: 0.85 }))!.layer).toBe(2);
    expect(atlas.eligible(std({ color: '#888888', roughness: 0.9 }))!.layer).toBe(0);
    // Sonderfälle behalten ihr Material
    expect(atlas.eligible(std({ map: plaster.map, transparent: true, opacity: 0.5 }))).toBeNull();
    expect(atlas.eligible(std({ color: '#fff', emissive: new THREE.Color('#ffaa00'), emissiveIntensity: 1 }))).toBeNull();
    // glatt/metallisch: eigene Glanzgruppe (Nässe-Abstimmung lässt sie aus)
    expect(atlas.eligible(std({ roughness: 0.2 }))!.shiny).toBe(true);
    expect(atlas.eligible(std({ roughness: 0.9, metalness: 0.7 }))!.shiny).toBe(true);
    expect(atlas.eligible(std({ roughness: 0.9 }))!.shiny).toBe(false);
    expect(atlas.material(THREE.FrontSide, true)).not.toBe(atlas.material(THREE.FrontSide, false));
    expect(atlas.material(THREE.FrontSide, true).metalness).toBeGreaterThan(0.5);
    expect(atlas.eligible(std({ map: plaster.map, bumpMap: planks.bump }))).toBeNull();
    expect(atlas.eligible(std({ map: new THREE.Texture() }))).toBeNull();
    const hooked = std({});
    hooked.onBeforeCompile = () => {};
    expect(atlas.eligible(hooked)).toBeNull();
    expect(atlas.eligible(new THREE.MeshBasicMaterial())).toBeNull();
  });

  it('führt verschieden getönte Materialien in EINE Charge zusammen (Farbe in den Vertex-Farben)', () => {
    const plaster = plasterTexture();
    const planks = planksTexture();
    const atlas = createBuildAtlas([plaster, planks])!;
    setActiveBuildAtlas(atlas);
    try {
      const sink = new GeometrySink();
      const red = new THREE.MeshStandardMaterial({ map: plaster.map, bumpMap: plaster.bump, bumpScale: 0.35, color: '#ff0000', roughness: 0.95 });
      const wood = new THREE.MeshStandardMaterial({ map: planks.map, bumpMap: planks.bump, bumpScale: 0.6, color: '#ffffff', roughness: 0.85 });
      const glow = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color('#ffaa00'), emissiveIntensity: 2 });
      const box = new THREE.BoxGeometry(2, 2, 2);
      sink.add(box, red, new THREE.Matrix4().makeTranslation(0, 1, 0));
      sink.add(box, wood, new THREE.Matrix4().makeTranslation(4, 1, 0));
      sink.add(box, glow, new THREE.Matrix4().makeTranslation(8, 1, 0));
      const { group } = sink.buildStatic(16);
      const batches = group.children as THREE.Mesh[];
      expect(batches.length).toBe(2);
      const at = batches.find((b) => (b.material as THREE.Material).name.startsWith('b1.atlas'))!;
      expect(at).toBeTruthy();
      const layer = at.geometry.getAttribute('atlasLayer');
      const surf = at.geometry.getAttribute('atlasSurf');
      const col = at.geometry.getAttribute('color');
      const layers = new Set<number>();
      let sawRed = false;
      for (let i = 0; i < layer.count; i++) {
        layers.add(layer.getX(i));
        if (layer.getX(i) === 1) {
          expect(surf.getX(i)).toBeCloseTo(0.95);
          expect(surf.getY(i)).toBeCloseTo(0.35);
          expect(col.getY(i)).toBeCloseTo(0);
          sawRed = true;
        } else {
          expect(surf.getX(i)).toBeCloseTo(0.85);
          expect(col.getX(i)).toBeCloseTo(1);
        }
      }
      expect([...layers].sort()).toEqual([1, 2]);
      expect(sawRed).toBe(true);
    } finally {
      setActiveBuildAtlas(null);
    }
  });
});

describe('Figuren teilen ihre Materialien', () => {
  it('alle Figuren denselben Satz je Stufe; nur die hervorgehobene bekommt einen eigenen', () => {
    const meshOf = (m: CharacterModel) => {
      let out: THREE.SkinnedMesh | null = null;
      m.root.traverse((o) => {
        if (!out && o instanceof THREE.SkinnedMesh && o.name === 'character-mesh') out = o;
      });
      return out!;
    };
    const a = new CharacterModel(defaultAppearance('human', 'm'), {}, { detail: 1 });
    const b = new CharacterModel(defaultAppearance('dwarf', 'f'), {}, { detail: 1 });
    const ma = () => meshOf(a).material as THREE.Material[];
    expect(ma()[0]).toBe((meshOf(b).material as THREE.Material[])[0]);
    a.setHighlight(true);
    expect(ma()[0]).not.toBe((meshOf(b).material as THREE.Material[])[0]);
    a.setHighlight(false);
    expect(ma()[0]).toBe((meshOf(b).material as THREE.Material[])[0]);
    a.dispose();
    // gemeinsame Materialien überleben das Freigeben einer Figur
    expect(((meshOf(b).material as THREE.Material[])[0] as THREE.MeshStandardMaterial).version).toBeGreaterThanOrEqual(0);
    b.dispose();
  });
});

describe('Feste Lichterzahl: Laterne und Lichtkugel im Pool', () => {
  const anchor = (x: number): LightAnchor => ({ pos: new THREE.Vector3(x, 2, 0), color: 0xffaa66, intensity: 1, distance: 6 }) as LightAnchor;
  it('eigene Lichter belegen die letzten Plätze, die Zahl sichtbarer Lichter ändert sich nie', () => {
    const scene = new THREE.Scene();
    const pool = new LightPool(scene, 6);
    pool.setMax(4);
    const lights = scene.children.filter((o) => (o as THREE.PointLight).isPointLight) as THREE.PointLight[];
    const visible = () => lights.filter((l) => l.visible).length;
    const n0 = visible();
    const anchors = [anchor(1), anchor(2), anchor(3), anchor(4), anchor(5)];
    const lantern = new THREE.Vector3(0, 1.2, 0.3);
    const orb = new THREE.Vector3(0.5, 2.1, 0);
    pool.setOverride('lantern', lantern, 3, undefined, 8);
    pool.setOverride('orb', orb, 7, undefined, 10);
    pool.setKey(new THREE.Vector3(0, 1.7, 1), 1.5);
    pool.update(0.016, 0, new THREE.Vector3(), anchors, () => 1);
    expect(visible()).toBe(n0);
    // Vorrang: Gesicht (Platz 3), Kugel (2), Laterne (1), ein Ankerlicht (0)
    expect(lights[3].intensity).toBeCloseTo(1.5);
    expect(lights[2].position.distanceTo(orb)).toBeLessThan(1e-6);
    expect(lights[1].position.distanceTo(lantern)).toBeLessThan(1e-6);
    expect(lights[0].intensity).toBeGreaterThan(0);
    pool.setOverride('lantern', null, 0);
    pool.setOverride('orb', null, 0);
    pool.setKey(new THREE.Vector3(), 0);
    pool.update(0.4, 0, new THREE.Vector3(), anchors, () => 1);
    expect(visible()).toBe(n0);
    expect(lights.slice(0, 4).every((l) => l.intensity > 0)).toBe(true);
  });
});

describe('Schattenkarte und Pixelbudget je Stufe', () => {
  it('bewegte Figuren frischen die Karte auf Mittel nur jedes zweite Bild auf, auf Hoch jedes', () => {
    const run = (q: 'high' | 'medium') => {
      const s = new ShadowScheduler();
      s.setQuality(q);
      const sun = new THREE.DirectionalLight();
      sun.castShadow = true;
      (sun.shadow as unknown as { map: unknown }).map = {};
      const npc = new THREE.Object3D();
      new THREE.Scene().add(npc);
      s.track(npc);
      const focus = new THREE.Vector3();
      s.update(sun, false, focus);
      const u0 = s.updates;
      for (let i = 0; i < 12; i++) {
        npc.position.x += 0.05;
        s.update(sun, false, focus);
      }
      return s.updates - u0;
    };
    expect(run('high')).toBe(12);
    expect(run('medium')).toBe(6);
  });

  it('Pixelbudget: Hoch ≥ Mittel ≥ Niedrig, Mittel etwa 1080p', () => {
    const h = qualityProfile('high').maxPixels, m = qualityProfile('medium').maxPixels, l = qualityProfile('low').maxPixels;
    expect(h).toBeGreaterThan(m);
    expect(m).toBeGreaterThan(l);
    expect(m).toBeGreaterThanOrEqual(1920 * 1080);
    expect(qualityProfile('medium').hdrFormat).toBe('compact');
    expect(qualityProfile('high').hdrFormat).toBe('half');
  });
});

describe('Matrizen ausgeblendeter Teile', () => {
  it('überspringt unsichtbare Kinder und erneuert sie beim Einblenden vollständig', () => {
    const scene = new THREE.Scene();
    skipHiddenChildMatrices(scene);
    const area = new THREE.Group();
    const child = new THREE.Object3D();
    area.add(child);
    scene.add(area);
    child.position.set(1, 0, 0);
    scene.updateMatrixWorld();
    expect(child.matrixWorld.elements[12]).toBeCloseTo(1);
    area.visible = false;
    area.position.set(10, 0, 0);
    child.position.set(2, 0, 0);
    scene.updateMatrixWorld();
    // ausgeblendet: nicht neu berechnet
    expect(child.matrixWorld.elements[12]).toBeCloseTo(1);
    area.visible = true;
    scene.updateMatrixWorld();
    expect(child.matrixWorld.elements[12]).toBeCloseTo(12);
  });
});

describe('Kleinkram aus der Ferne', () => {
  it('nur kleine Aufsammel-/Truhenobjekte, keine Türen oder Brunnen', () => {
    const box = (s: number) => new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial());
    const handles: Record<string, THREE.Object3D> = { 'pk.herb.1': box(0.3), 'chest.mill': box(1), 'door.tavern': box(1), 'ruin.wall': box(8), 'special.fountain': box(1) };
    const ids = collectCullableProps(handles).map((p) => Object.entries(handles).find(([, o]) => o === p.obj)![0]);
    expect(ids.sort()).toEqual(['chest.mill', 'pk.herb.1']);
  });
});

describe('Dynamische Auflösung mit GPU-Zeitmessung', () => {
  const run = (a: AdaptiveResolution, seconds: number, fps: number, cpuShare = 0.3) => {
    let changed = 0;
    const dt = 1 / fps;
    for (let t = 0; t < seconds; t += dt) if (a.sample(dt, dt * 1000 * cpuShare)) changed++;
    return changed;
  };
  it('senkt nicht, wenn die Grafikkarte Luft hat (CPU-gebunden, z. B. 30 Bilder/s bei 12 ms GPU)', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.gpuMs = 12;
    run(a, 20, 30);
    expect(a.scale).toBe(1);
    // ohne Messung wie bisher: Schätzung über die CPU-Zeit → senkt
    const b = new AdaptiveResolution();
    b.enabled = true;
    run(b, 20, 30);
    expect(b.scale).toBeLessThan(1);
  });

  it('wirkungslose Absenkungen sperren mit wachsender Dauer', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.verify = true;
    // 30 Bilder/s, egal welche Auflösung (CPU-gebunden ohne GPU-Messung): Beginn jeder Absenkungsrunde mitschreiben
    const dt = 1 / 30;
    const starts: number[] = [];
    let prev = 1;
    for (let t = 0; t < 900; t += dt) {
      a.sample(dt, dt * 1000 * 0.3);
      if (prev === 1 && a.scale < 1) starts.push(t);
      prev = a.scale;
    }
    expect(starts.length).toBeGreaterThanOrEqual(3);
    const gaps = starts.slice(1).map((t, k) => t - starts[k]);
    // Abstände wachsen (60 s, 120 s, 240 s …)
    for (let k = 1; k < gaps.length; k++) expect(gaps[k]).toBeGreaterThan(gaps[k - 1] * 1.5);
    expect(gaps[0]).toBeGreaterThan(55);
  });
});

describe('Schnelle Abstände beim Erzeugen der Welt', () => {
  it('polylineDistance entspricht pointPolyline (ohne Zwischenobjekte)', async () => {
    const { pointPolyline, polylineDistance } = await import('../src/core/math');
    const pts: [number, number][] = [[-50, -20], [-10, 5], [12, 3], [40, 30], [41, 80]];
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 200 - 100;
    for (let i = 0; i < 500; i++) {
      const x = rnd(), z = rnd();
      expect(polylineDistance(x, z, pts)).toBeCloseTo(pointPolyline(x, z, pts).d, 9);
    }
  });
});

describe('Dynamische Auflösung: zurück nach oben bei freier Grafikkarte', () => {
  it('CPU-gebunden (45 Bilder/s) mit kleiner GPU-Zeit: Auflösung steigt wieder auf 1', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    // nach einer grafiklastigen Szene unten
    a.scale = 0.5;
    a.gpuMs = 5;
    const dt = 1 / 45;
    for (let t = 0; t < 40; t += dt) a.sample(dt, 18);
    expect(a.scale).toBe(1);
  });
});

describe('Dynamische Auflösung: Wirkungskontrolle der Anhebung bei freier GPU', () => {
  /** CPU-gebunden; jede Anhebung über `knee` verlängert die Bildzeit (gemeinsames Strombudget der Onboard-Grafik) */
  const sim = (a: AdaptiveResolution, seconds: number, knee: number) => {
    let t = 0;
    let maxScale = a.scale;
    while (t < seconds) {
      const ms = 28 * (1 + Math.max(0, a.scale - knee) * 1.6);
      const dt = ms / 1000;
      a.sample(dt, 20);
      maxScale = Math.max(maxScale, a.scale);
      t += dt;
    }
    return maxScale;
  };

  it('macht schädliche Anhebungen rückgängig und hört damit auf', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.scale = 0.6;
    a.gpuMs = 8;
    const max = sim(a, 120, 0.65);
    // höchstens kurz über dem Knick, danach dort stehen geblieben
    expect(max).toBeLessThanOrEqual(0.75);
    expect(a.scale).toBeLessThanOrEqual(0.7);
  });

  it('schadet die Anhebung nicht, steigt die Auflösung weiter bis 1', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.scale = 0.6;
    a.gpuMs = 8;
    sim(a, 60, 2);
    expect(a.scale).toBe(1);
  });
});
