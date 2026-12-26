import { describe, expect, it, vi } from 'vitest';
import { FrameLimiter } from '../src/engine/perf/frameLimiter';
import { InstanceGuard } from '../src/instanceGuard';
import { beginLaunch, endLaunch, markRunning } from '../src/launchGuard';
import { sanitizeSettings } from '../src/settings';

/** `sec` Sekunden lang Bilder mit `fps` werten; liefert, wie oft sich die Obergrenze geändert hat */
function run(l: FrameLimiter, sec: number, fps: number, cpuMs: number, gpuMs: number): number {
  let changes = 0;
  const dt = 1 / fps;
  for (let t = 0; t < sec; t += dt) if (l.sample(dt, cpuMs, gpuMs)) changes++;
  return changes;
}

describe('Bildratenbegrenzung', () => {
  it('Automatisch: 60 am Netzteil, 30 im Akkubetrieb', () => {
    const l = new FrameLimiter();
    expect(l.cap).toBe(60);
    expect(l.reason).toBe('default');
    l.onBattery = true;
    expect(l.cap).toBe(30);
    expect(l.reason).toBe('battery');
  });

  it('feste Wahl gilt unabhängig von Akku und Messung', () => {
    const l = new FrameLimiter();
    l.onBattery = true;
    l.setting = '60';
    expect(l.cap).toBe(60);
    l.setting = 'off';
    expect(l.cap).toBe(0);
    l.setting = '30';
    expect(l.cap).toBe(30);
    expect(l.reason).toBe('setting');
    expect(run(l, 20, 35, 20, 25)).toBe(0);
  });

  it('anhaltend unter 48 Bildern/s → gleichmäßige 30', () => {
    const l = new FrameLimiter();
    expect(run(l, 6, 38, 18, 24)).toBe(0);
    expect(l.cap).toBe(60);
    expect(run(l, 4, 38, 18, 24)).toBe(1);
    expect(l.cap).toBe(30);
    expect(l.reason).toBe('steady');
  });

  it('knapp unter 60 (z. B. 52 Bilder/s) bleibt bei 60', () => {
    const l = new FrameLimiter();
    expect(run(l, 30, 52, 14, 15)).toBe(0);
    expect(l.cap).toBe(60);
  });

  it('kurze Einbrüche lösen nichts aus', () => {
    const l = new FrameLimiter();
    for (let i = 0; i < 6; i++) {
      run(l, 3, 38, 18, 24);
      run(l, 1.2, 60, 8, 9);
    }
    expect(l.cap).toBe(60);
  });

  it('zurück auf 60 erst nach 20 s klarer Reserve (CPU und GPU)', () => {
    const l = new FrameLimiter();
    run(l, 10, 38, 18, 24);
    expect(l.cap).toBe(30);
    // bei 30 Bildern/s: GPU 14 ms → reicht nicht für 60
    expect(run(l, 30, 30, 6, 14)).toBe(0);
    expect(l.cap).toBe(30);
    expect(run(l, 15, 30, 6, 9)).toBe(0);
    expect(run(l, 6, 30, 6, 9)).toBe(1);
    expect(l.cap).toBe(60);
  });

  it('ohne GPU-Messung: strengere Schwelle über die CPU-Zeit', () => {
    const l = new FrameLimiter();
    run(l, 10, 38, 18, NaN);
    expect(l.cap).toBe(30);
    expect(run(l, 25, 30, 8, NaN)).toBe(0);
    expect(run(l, 25, 30, 5, NaN)).toBe(1);
    expect(l.cap).toBe(60);
  });

  it('kein Hin und Her: zweimal kurz nacheinander zu langsam → bleibt bei 30', () => {
    const l = new FrameLimiter();
    run(l, 10, 38, 18, 24);
    run(l, 25, 30, 5, 8);
    expect(l.cap).toBe(60);
    run(l, 10, 38, 18, 24);
    expect(l.cap).toBe(30);
    expect(run(l, 60, 30, 5, 8)).toBe(0);
    expect(l.cap).toBe(30);
  });

  it('Ladepausen (Bildabstand > 0,25 s) zählen nicht', () => {
    const l = new FrameLimiter();
    for (let i = 0; i < 40; i++) expect(l.sample(0.5, 30, 30)).toBe(false);
    expect(l.cap).toBe(60);
  });
});

/** Speicher wie localStorage, optional mit gesperrtem Zugriff */
function memStore(blocked = false) {
  const m = new Map<string, string>();
  const guard = () => {
    if (blocked) throw new Error('SecurityError');
  };
  return {
    getItem: (k: string) => (guard(), m.get(k) ?? null),
    setItem: (k: string, v: string) => (guard(), void m.set(k, v)),
    removeItem: (k: string) => (guard(), void m.delete(k)),
  };
}

describe('Sicherer Start', () => {
  it('erster Start und regulär beendete Sitzungen: normal', () => {
    const s = memStore();
    expect(beginLaunch(s, 0).safe).toBe(false);
    markRunning(s, 5_000);
    endLaunch(s);
    expect(beginLaunch(s, 60_000).safe).toBe(false);
  });

  it('beim Laden abgebrochen → abgesichert', () => {
    const s = memStore();
    beginLaunch(s, 0);
    const r = beginLaunch(s, 30_000);
    expect(r.safe).toBe(true);
    expect(r.reason).toMatch(/Laden/);
  });

  it('kurz nach dem Start abgestürzt → abgesichert; nach längerem Spiel nicht', () => {
    const s = memStore();
    beginLaunch(s, 0);
    markRunning(s, 10_000);
    expect(beginLaunch(s, 100_000).safe).toBe(true);
    markRunning(s, 200_000);
    expect(beginLaunch(s, 200_000 + 10 * 60_000).safe).toBe(false);
  });

  it('nur einmal: der abgesicherte Start markiert sich selbst neu', () => {
    const s = memStore();
    beginLaunch(s, 0);
    expect(beginLaunch(s, 1_000).safe).toBe(true);
    markRunning(s, 2_000);
    endLaunch(s);
    expect(beginLaunch(s, 3_000).safe).toBe(false);
  });

  it('gesperrter oder fehlender Speicher: kein Fehler, kein sicherer Start', () => {
    expect(beginLaunch(memStore(true)).safe).toBe(false);
    expect(beginLaunch(null).safe).toBe(false);
    expect(() => markRunning(memStore(true))).not.toThrow();
    expect(() => endLaunch(memStore(true))).not.toThrow();
  });

  it('kaputte Markierung wird ignoriert', () => {
    const s = memStore();
    s.setItem('eichenfurt.launch', '{kaputt');
    expect(beginLaunch(s).safe).toBe(false);
    s.setItem('eichenfurt.launch', JSON.stringify({ stage: 'x', t: 1 }));
    expect(beginLaunch(s).safe).toBe(false);
  });
});

describe('Einstellungen: Bildrate und Pause', () => {
  it('Vorgaben und gültige Werte', () => {
    const d = sanitizeSettings({});
    expect(d.frameLimit).toBe('auto');
    expect(d.pauseOnBlur).toBe(true);
    for (const v of ['auto', '30', '60', 'off'] as const) expect(sanitizeSettings({ frameLimit: v }).frameLimit).toBe(v);
    expect(sanitizeSettings({ pauseOnBlur: false }).pauseOnBlur).toBe(false);
  });

  it('ungültige Werte fallen auf die Vorgabe zurück', () => {
    const bad = sanitizeSettings({ frameLimit: '45' as never, pauseOnBlur: 'ja' as never });
    expect(bad.frameLimit).toBe('auto');
    expect(bad.pauseOnBlur).toBe(true);
  });
});

describe('Nur ein spielender Tab', () => {
  const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  let n = 0;
  const name = () => `test.instance.${n++}`;

  it('Tabs kennen einander; Übernahme: der andere sichert zuerst, dann geht es weiter', async () => {
    const ch = name();
    const a = new InstanceGuard(ch);
    const b = new InstanceGuard(ch);
    // warten, bis beide sich gemeldet haben – eine feste Zeit reichte auf einem ausgelasteten Rechner nicht immer
    await vi.waitFor(() => expect([a.otherTabs, b.otherTabs]).toEqual([1, 1]), { timeout: 3000, interval: 10 });
    const log: string[] = [];
    a.onTakenOver = () => log.push('a sichert');
    await b.claim(2000);
    log.push('b liest');
    expect(log).toEqual(['a sichert', 'b liest']);
    a.close();
    b.close();
  });

  it('ohne andere Tabs sofort; geschlossene Tabs werden vergessen', async () => {
    const ch = name();
    const a = new InstanceGuard(ch);
    const t0 = Date.now();
    await a.claim(2000);
    expect(Date.now() - t0).toBeLessThan(100);
    const b = new InstanceGuard(ch);
    await tick();
    b.leave();
    b.close();
    await tick();
    expect(a.otherTabs).toBe(0);
    a.close();
  });

  it('stumme Tabs halten nicht auf (Zeitlimit)', async () => {
    const ch = name();
    const a = new InstanceGuard(ch);
    // „eingefrorener“ Tab: meldet sich an, antwortet aber nie
    const frozen = new BroadcastChannel(ch);
    frozen.postMessage({ type: 'hello', id: 'eingefroren' });
    await tick();
    expect(a.otherTabs).toBe(1);
    const t0 = Date.now();
    await a.claim(120);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(100);
    expect(a.otherTabs).toBe(0);
    frozen.close();
    a.close();
  });

  it('ohne BroadcastChannel: kein Fehler', async () => {
    const a = new InstanceGuard('x', () => null);
    await a.claim();
    expect(a.otherTabs).toBe(0);
    const b = new InstanceGuard('x', () => {
      throw new Error('nicht unterstützt');
    });
    await b.claim();
    b.close();
  });
});
