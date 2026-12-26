import { afterEach, describe, expect, it } from 'vitest';
import { AdaptiveResolution, FramePacer, type GraphicsQuality } from '../src/engine/graphics';
import { classifyGpu, type GpuInfo } from '../src/engine/perf/gpu';
import { lowerQuality, qualityProfile } from '../src/engine/quality';
import { DEFAULT_SETTINGS, autoQualityInfo, loadSettings, migrateSettings, resolveAutoQuality, sanitizeSettings, setAutoQuality } from '../src/settings';

const run = (a: AdaptiveResolution, seconds: number, fps: number, cpuShare = 0.3) => {
  let changed = 0;
  const dt = 1 / fps;
  for (let t = 0; t < seconds; t += dt) if (a.sample(dt, dt * 1000 * cpuShare)) changed++;
  return changed;
};

const Q: GraphicsQuality[] = ['low', 'medium', 'high'];

describe('Qualitätsprofile', () => {
  it('Budgets steigen von Niedrig über Mittel nach Hoch', () => {
    const keys = ['pixelRatioCap', 'msaa', 'shadowDistance', 'pointLights', 'drawDistance', 'detailDistance', 'grassDistance', 'characterHideDistance'] as const;
    for (const k of keys) {
      expect(qualityProfile('low')[k]).toBeLessThanOrEqual(qualityProfile('medium')[k]);
      expect(qualityProfile('medium')[k]).toBeLessThanOrEqual(qualityProfile('high')[k]);
    }
    expect(qualityProfile('low').post).toBe(false);
    expect(qualityProfile('high').bloomLevels).toBeGreaterThan(qualityProfile('medium').bloomLevels);
    // Pixelverhältnis auf Hoch höchstens 1,5 (früher bis 2 = 4× Pixel auf Retina)
    expect(qualityProfile('high').pixelRatioCap).toBeLessThanOrEqual(1.5);
    // Sichtweite reicht über den Nebel hinaus (Tag: voll bei 400 m)
    for (const q of Q) expect(qualityProfile(q).drawDistance).toBeGreaterThan(400);
  });

  it('Abstufung endet bei Niedrig', () => {
    expect(lowerQuality('high')).toBe('medium');
    expect(lowerQuality('medium')).toBe('low');
    expect(lowerQuality('low')).toBe('low');
  });
});

describe('Grafikerkennung', () => {
  const gpu = (renderer: string, extra: Partial<GpuInfo> = {}): GpuInfo => ({ renderer, vendor: '', majorCaveat: false, mobile: false, ...extra });
  it('Software → Niedrig, integriert → Mittel, eigenständig → Hoch', () => {
    expect(classifyGpu(gpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).tier).toBe('low');
    expect(classifyGpu(gpu('llvmpipe (LLVM 15.0.7, 256 bits)')).tier).toBe('low');
    expect(classifyGpu(gpu('ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 Direct3D11 vs_5_0 ps_5_0, D3D11)', { majorCaveat: true })).tier).toBe('low');
    expect(classifyGpu(gpu('ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('low');
    expect(classifyGpu(gpu('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('medium');
    expect(classifyGpu(gpu('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('medium');
    expect(classifyGpu(gpu('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('medium');
    expect(classifyGpu(gpu('AMD Radeon 780M Graphics (radeonsi, gfx1103_r1, LLVM 17.0.6, DRM 3.57)')).tier).toBe('medium');
    expect(classifyGpu(gpu('ANGLE (NVIDIA, NVIDIA GeForce MX150 Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('medium');
    expect(classifyGpu(gpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('high');
    expect(classifyGpu(gpu('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('high');
    expect(classifyGpu(gpu('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)')).tier).toBe('high');
    expect(classifyGpu(gpu('ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)')).tier).toBe('high');
    expect(classifyGpu(gpu('Apple GPU')).tier).toBe('high');
    expect(classifyGpu(gpu('Apple GPU', { mobile: true })).tier).toBe('medium');
    expect(classifyGpu(gpu('Mali-T760', { mobile: true })).tier).toBe('low');
    // nicht erkannt → vorsichtig Mittel, Anhebung bis Hoch möglich
    expect(classifyGpu(gpu('')).tier).toBe('medium');
    expect(classifyGpu(gpu('')).ceiling).toBe('high');
    expect(classifyGpu(gpu('Unbekannte GPU 9000')).tier).toBe('medium');
    // Obergrenzen der Anhebung
    expect(classifyGpu(gpu('llvmpipe (LLVM 15.0.7, 256 bits)')).ceiling).toBe('low');
    expect(classifyGpu(gpu('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)')).ceiling).toBe('high');
    expect(classifyGpu(gpu('Apple GPU', { mobile: true })).ceiling).toBe('medium');
    expect(classifyGpu(gpu('Intel(R) UHD Graphics 620')).reason.length).toBeGreaterThan(5);
  });
});

describe('Dynamische Auflösung (Ergänzungen)', () => {
  it('reagiert nach dem Start schnell und anteilig', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.boost(6);
    // 20 fps bei Ziel 55: nach 0,5 s ein großer Schritt statt 10 %
    run(a, 0.55, 20);
    expect(a.scale).toBeLessThanOrEqual(0.65);
    expect(a.scale).toBeGreaterThanOrEqual(a.min);
    // ohne Boost: erst nach zwei 1-s-Fenstern 10 %
    const b = new AdaptiveResolution();
    b.enabled = true;
    run(b, 1.5, 20);
    expect(b.scale).toBe(1);
  });

  it('wertet übersprungene Bilder nicht', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.skip(1000);
    run(a, 5, 20);
    expect(a.scale).toBe(1);
  });

  it('gedeckelte Bildrate (Menü): senkt nur, wenn selbst das Ziel verfehlt wird, hebt nie', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.setTarget(30, false);
    run(a, 10, 30);
    expect(a.scale).toBe(1);
    run(a, 2.5, 20);
    expect(a.scale).toBeCloseTo(0.9);
    run(a, 20, 30);
    expect(a.scale).toBeCloseTo(0.9);
  });

  it('Wirkungskontrolle: bringt Absenken nichts (z. B. 30-Hz-Anzeige), zurück auf volle Auflösung', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    a.verify = true;
    // konstant 30 fps unabhängig von der Auflösung
    run(a, 7.5, 30);
    expect(a.scale).toBe(1);
    // danach ruht das Senken
    run(a, 20, 30);
    expect(a.scale).toBe(1);
    expect(a.floorSlow).toBe(0);
  });

  it('zählt langsame Fenster am Minimum (Grundlage der automatischen Abstufung)', () => {
    const a = new AdaptiveResolution();
    a.enabled = true;
    run(a, 12, 30);
    expect(a.scale).toBe(a.min);
    run(a, 3.2, 30);
    expect(a.floorSlow).toBeGreaterThanOrEqual(3);
    run(a, 1.2, 60);
    expect(a.floorSlow).toBe(0);
  });
});

describe('Rendern nur bei Bedarf', () => {
  it('Spiel jedes Bild, Menü ≈ 30, verdeckt ≈ 5 Bilder/s, unsichtbar gar nicht', () => {
    const count = (p: FramePacer, ms: number) => {
      let n = 0;
      for (let t = 0; t <= ms; t += 1000 / 60) {
        if (p.due(t)) {
          p.drawn(t);
          n++;
        }
      }
      return n;
    };
    const p = new FramePacer();
    expect(count(p, 1000)).toBeGreaterThanOrEqual(60);
    p.setDemand('menu');
    const menu = count(p, 1000);
    expect(menu).toBeGreaterThanOrEqual(29);
    expect(menu).toBeLessThanOrEqual(32);
    p.setDemand('covered');
    const cov = count(p, 1000);
    expect(cov).toBeGreaterThanOrEqual(5);
    expect(cov).toBeLessThanOrEqual(7);
    // erzwungenes Bild (Einstellung geändert) sofort
    p.drawn(0);
    p.force();
    expect(p.due(1)).toBe(true);
    p.setHidden(true);
    expect(p.due(1e6)).toBe(false);
    p.setHidden(false);
    expect(p.due(1e6)).toBe(true);
    expect(p.lastDrawn).toBe(0);
  });
});

describe('Einstellung „Automatisch“', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('neue Spieler: automatisch mit erkannter Stufe; alte Einstellungen werden sanft übernommen', () => {
    setAutoQuality('medium', 'Integrierte Grafik erkannt');
    expect(autoQualityInfo()).toMatchObject({ tier: 'medium', reason: 'Integrierte Grafik erkannt' });
    expect(DEFAULT_SETTINGS.autoQuality).toBe(true);
    expect({ ...DEFAULT_SETTINGS }.quality).toBe('medium');
    // bewusst gewählte niedrige Stufen bleiben manuell, der alte Grundwert „Hoch“ wird automatisch
    expect(migrateSettings({ quality: 'low' }).autoQuality).toBe(false);
    expect(migrateSettings({ quality: 'medium' }).autoQuality).toBe(false);
    expect(migrateSettings({ quality: 'high' }).autoQuality).toBe(true);
    expect(migrateSettings({ quality: 'high', autoQuality: false }).autoQuality).toBe(false);
    // 3.5: der Kompass ist nach der Umstellung einmalig aus, danach gilt die eigene Wahl
    expect(migrateSettings({ showCompass: true, autoQuality: true }).showCompass).toBe(false);
    expect(migrateSettings({ showCompass: true, autoQuality: true, uiVersion: 2 }).showCompass).toBe(true);
    expect(sanitizeSettings({ showCompass: true }).uiVersion).toBe(2);
    // Auflösen: automatisch → erkannte Stufe, manuell → eigene Wahl
    expect(resolveAutoQuality(sanitizeSettings({ quality: 'high', autoQuality: true })).quality).toBe('medium');
    expect(resolveAutoQuality(sanitizeSettings({ quality: 'high', autoQuality: false })).quality).toBe('high');
    // ausdrücklich gesetzte Stufe (z. B. Messlauf) wird von sanitize nicht überschrieben
    expect(sanitizeSettings({ quality: 'high', autoQuality: true }).quality).toBe('high');
    expect(sanitizeSettings({}).autoQuality).toBe(true);
  });

  it('lädt gespeicherte Einstellungen mit Übernahme', () => {
    setAutoQuality('low', 'Software-Darstellung');
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(loadSettings().quality).toBe('low');
    store.set('eichenfurt.settings', JSON.stringify({ quality: 'medium', fov: 70 }));
    const s = loadSettings();
    expect(s.quality).toBe('medium');
    expect(s.autoQuality).toBe(false);
    expect(s.fov).toBe(70);
    store.set('eichenfurt.settings', JSON.stringify({ quality: 'high' }));
    expect(loadSettings()).toMatchObject({ quality: 'low', autoQuality: true });
  });
});
