import { describe, expect, it } from 'vitest';
import { WEATHER_KINDS, WeatherSystem, weatherAt, weatherSeed, type WeatherKind } from '../src/engine/ambient/weather';

describe('Wetter (deterministisch)', () => {
  it('ist reine Funktion von Tag/Uhrzeit/Samen', () => {
    for (const [d, m] of [[1, 600], [3, 75.5], [12, 1300], [40, 5]] as const) {
      expect(weatherAt(d, m, 7)).toEqual(weatherAt(d, m, 7));
    }
    expect(weatherSeed('abc')).toBe(weatherSeed('abc'));
    expect(weatherSeed('abc')).not.toBe(weatherSeed('abd'));
  });

  it('erster Spieltag beginnt freundlich', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (let m = 9 * 60; m < 14 * 60; m += 30) {
        const w = weatherAt(1, m, seed);
        expect(w.rain).toBeLessThan(0.05);
        expect(w.storm).toBe(0);
      }
    }
  });

  it('hat eine glaubwürdige Verteilung (meist trocken, Gewitter selten)', () => {
    const count: Record<WeatherKind, number> = { clear: 0, cloudy: 0, fog: 0, drizzle: 0, rain: 0, storm: 0 };
    let n = 0;
    for (let seed = 0; seed < 4; seed++) {
      for (let d = 2; d < 60; d++) {
        for (let m = 0; m < 1440; m += 20) {
          count[weatherAt(d, m, seed).kind]++;
          n++;
        }
      }
    }
    const share = (k: WeatherKind) => count[k] / n;
    expect(share('clear') + share('cloudy')).toBeGreaterThan(0.5);
    expect(share('rain') + share('drizzle')).toBeGreaterThan(0.1);
    expect(share('rain') + share('drizzle')).toBeLessThan(0.4);
    expect(share('fog')).toBeGreaterThan(0.02);
    expect(share('storm')).toBeGreaterThan(0.003);
    expect(share('storm')).toBeLessThan(0.06);
    for (const k of WEATHER_KINDS) expect(count[k]).toBeGreaterThan(0);
  });

  it('ändert sich weich (keine Sprünge von Minute zu Minute)', () => {
    let prev = weatherAt(2, 0, 3);
    for (let t = 1; t < 1440 * 10; t++) {
      const w = weatherAt(2 + Math.floor(t / 1440), t % 1440, 3);
      expect(Math.abs(w.rain - prev.rain)).toBeLessThan(0.06);
      expect(Math.abs(w.cloudiness - prev.cloudiness)).toBeLessThan(0.06);
      expect(Math.abs(w.fog - prev.fog)).toBeLessThan(0.06);
      expect(Math.abs(w.wetness - prev.wetness)).toBeLessThan(0.08);
      prev = w;
    }
  });

  it('Nebel vor allem morgens', () => {
    let morning = 0, afternoon = 0;
    for (let d = 2; d < 120; d++) {
      morning += weatherAt(d, 6.5 * 60, 1).fog;
      afternoon += weatherAt(d, 15 * 60, 1).fog;
    }
    expect(morning).toBeGreaterThan(afternoon * 2);
  });

  it('Nässe bleibt nach dem Regen noch eine Weile', () => {
    // finde ein Regenende und prüfe, dass es danach noch nass ist
    let found = false;
    for (let t = 1440; t < 1440 * 60 && !found; t += 5) {
      const a = weatherAt(1 + Math.floor(t / 1440), t % 1440, 5);
      const b = weatherAt(1 + Math.floor((t + 5) / 1440), (t + 5) % 1440, 5);
      if (a.rain > 0.3 && b.rain < 0.3) {
        const later = t + 40;
        const c = weatherAt(1 + Math.floor(later / 1440), later % 1440, 5);
        expect(c.wetness).toBeGreaterThan(0.25);
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe('WeatherSystem', () => {
  it('Blitze/Donner sind deterministisch je Spielminute, Donner kommt später', () => {
    const run = () => {
      const ws = new WeatherSystem(9);
      ws.force('storm', 5, 600, 120);
      const ev: string[] = [];
      let minute = 600;
      for (let i = 0; i < 60 * 90; i++) {
        minute += 1 / 60;
        for (const e of ws.update(1 / 60, 5, minute)) ev.push(`${e.kind}@${Math.round(minute * 10)}:${Math.round(e.distance)}`);
      }
      return ev;
    };
    const a = run();
    expect(a).toEqual(run());
    const strikes = a.filter((e) => e.startsWith('lightning')).length;
    const thunders = a.filter((e) => e.startsWith('thunder')).length;
    expect(strikes).toBeGreaterThan(3);
    expect(thunders).toBeGreaterThan(0);
    expect(thunders).toBeLessThanOrEqual(strikes);
  });

  it('erzwungenes Wetter blendet ein, lässt sich speichern und laden', () => {
    const ws = new WeatherSystem(2);
    ws.force('fog', 3, 300, 200);
    expect(ws.stateAt(3, 300).fog).toBeLessThan(ws.stateAt(3, 340).fog);
    expect(ws.stateAt(3, 400).kind).toBe('fog');
    const saved = JSON.parse(JSON.stringify(ws.save()));
    const ws2 = new WeatherSystem(0);
    ws2.load(saved);
    expect(ws2.stateAt(3, 400)).toEqual(ws.stateAt(3, 400));
    ws2.force(null, 3, 400);
    expect(ws2.stateAt(3, 480)).toEqual(weatherAt(3, 480, 2));
  });

  it('Zeitsprünge (Schlaf) erzeugen keine nachgeholten Blitze', () => {
    const ws = new WeatherSystem(4);
    ws.force('storm', 2, 0, 1440);
    ws.update(0.016, 2, 100);
    const ev = ws.update(0.016, 2, 700);
    expect(ev.length).toBe(0);
  });
});
